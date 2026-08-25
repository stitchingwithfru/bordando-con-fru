import { NextResponse } from "next/server";
// Kept outside the Route Handler module so its helpers remain directly testable.
import {
  getInventoryTrialSource,
  INVENTORY_TRIAL_PRIVACY_VERSION,
} from "@/lib/inventory-trial";

const MAX_BODY_BYTES = 16_384;
const EMAIL_MAX_LENGTH = 254;
const ATTRIBUTION_MAX_LENGTH = 160;
const PAGE_URL_MAX_LENGTH = 500;
const UPSTREAM_TIMEOUT_MS = 15_000;
const ALLOWED_PAGE_URL_HOSTS = new Set([
  "stitchingwithfru.com",
  "www.stitchingwithfru.com",
]);

type TrialRequestBody = {
  email?: unknown;
  website?: unknown;
  consent_marketing?: unknown;
  privacy_notice_version?: unknown;
  attribution?: unknown;
  page_url?: unknown;
};

type HandlerDependencies = {
  now?: () => number;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

function isEmail(value: string) {
  return (
    value.length <= EMAIL_MAX_LENGTH &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
  );
}

function cleanString(value: unknown, maxLength: number) {
  return typeof value === "string"
    ? value
        .replace(/[\u0000-\u001F\u007F-\u009F]/g, "")
        .trim()
        .slice(0, maxLength)
    : "";
}

export function sanitizeInventoryPageUrl(value: unknown) {
  const cleaned = cleanString(value, PAGE_URL_MAX_LENGTH);
  if (!cleaned) return "";

  try {
    const parsed = new URL(cleaned, "https://www.stitchingwithfru.com");
    const isRelativePath = cleaned.startsWith("/") && !cleaned.startsWith("//");
    const isAllowedAbsoluteUrl =
      parsed.protocol === "https:" && ALLOWED_PAGE_URL_HOSTS.has(parsed.hostname);

    return isRelativePath || isAllowedAbsoluteUrl ? cleaned : "";
  } catch {
    return "";
  }
}

export function sanitizeInventoryAttribution(value: unknown) {
  const data =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  return {
    utm_source: cleanString(data.utm_source, ATTRIBUTION_MAX_LENGTH),
    utm_medium: cleanString(data.utm_medium, ATTRIBUTION_MAX_LENGTH),
    utm_campaign: cleanString(data.utm_campaign, ATTRIBUTION_MAX_LENGTH),
    utm_content: cleanString(data.utm_content, ATTRIBUTION_MAX_LENGTH),
    ref: cleanString(data.ref, ATTRIBUTION_MAX_LENGTH),
  };
}

export function createInventoryTrialPostHandler({
  now = Date.now,
  fetchImpl = fetch,
  timeoutMs = UPSTREAM_TIMEOUT_MS,
}: HandlerDependencies = {}) {
  return async function POST(request: Request) {
    const contentLength = Number(request.headers.get("content-length") || "0");
    if (contentLength > MAX_BODY_BYTES) {
      return NextResponse.json(
        { ok: false, error: "La solicitud es demasiado grande." },
        { status: 413 },
      );
    }

    let rawBody: string;
    try {
      rawBody = await request.text();
    } catch {
      return NextResponse.json(
        { ok: false, error: "No he podido leer los datos enviados." },
        { status: 400 },
      );
    }

    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return NextResponse.json(
        { ok: false, error: "La solicitud es demasiado grande." },
        { status: 413 },
      );
    }

    let body: TrialRequestBody;
    try {
      body = JSON.parse(rawBody) as TrialRequestBody;
    } catch {
      return NextResponse.json(
        { ok: false, error: "No he podido leer los datos enviados." },
        { status: 400 },
      );
    }

    const honeypot = cleanString(body.website, 200);
    if (honeypot) {
      return NextResponse.json({ ok: true, reference: null });
    }

    const email = cleanString(body.email, EMAIL_MAX_LENGTH + 1).toLowerCase();
    if (!isEmail(email)) {
      return NextResponse.json(
        { ok: false, error: "Introduce un email válido para continuar." },
        { status: 400 },
      );
    }

    const webhookUrl = process.env.GOOGLE_APPS_SCRIPT_WEBHOOK_URL;
    const secret = process.env.FORMS_SHARED_SECRET;
    if (!webhookUrl || !secret) {
      return NextResponse.json(
        {
          ok: false,
          error: "La solicitud de prueba no está configurada en el servidor.",
        },
        { status: 500 },
      );
    }

    const currentTime = now();
    const source = getInventoryTrialSource(currentTime);
    const attribution = sanitizeInventoryAttribution(body.attribution);
    const payload = {
      secret,
      source: "bordando-con-fru-web",
      submittedAt: new Date(currentTime).toISOString(),
      type: source,
      data: {
        email,
        source,
        consent_launch_notice: source === "inventory_trial_waitlist",
        consent_marketing: body.consent_marketing === true,
        privacy_notice_version: INVENTORY_TRIAL_PRIVACY_VERSION,
        ...attribution,
        page_url: sanitizeInventoryPageUrl(body.page_url),
      },
    };

    let upstreamResponse: Response;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      upstreamResponse = await fetchImpl(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        cache: "no-store",
        signal: controller.signal,
      });
    } catch {
      return NextResponse.json(
        {
          ok: false,
          error:
            "No he podido conectar con el registro de solicitudes. Inténtalo de nuevo en unos minutos.",
        },
        { status: 502 },
      );
    } finally {
      clearTimeout(timeout);
    }

    let upstreamData: {
      ok?: boolean;
      error?: string;
      reference?: string;
    } = {};
    try {
      upstreamData = (await upstreamResponse.json()) as typeof upstreamData;
    } catch {
      // A non-JSON upstream response is handled as a generic error below.
    }

    if (!upstreamResponse.ok || upstreamData.ok !== true) {
      return NextResponse.json(
        {
          ok: false,
          error:
            upstreamData.error ||
            "La solicitud ha llegado al registro, pero no se ha podido guardar.",
        },
        { status: 502 },
      );
    }

    return NextResponse.json({
      ok: true,
      source,
      reference: upstreamData.reference ?? null,
    });
  };
}
