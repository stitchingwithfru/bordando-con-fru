import assert from "node:assert/strict";
import test from "node:test";
import { createInventoryTrialPostHandler } from "../../lib/inventory-trial-handler";
import { INVENTORY_TRIAL_CUTOFF_MS } from "../../lib/inventory-trial";

const originalWebhook = process.env.GOOGLE_APPS_SCRIPT_WEBHOOK_URL;
const originalSecret = process.env.FORMS_SHARED_SECRET;

test.afterEach(() => {
  if (originalWebhook === undefined) delete process.env.GOOGLE_APPS_SCRIPT_WEBHOOK_URL;
  else process.env.GOOGLE_APPS_SCRIPT_WEBHOOK_URL = originalWebhook;

  if (originalSecret === undefined) delete process.env.FORMS_SHARED_SECRET;
  else process.env.FORMS_SHARED_SECRET = originalSecret;
});

function configureServer() {
  process.env.GOOGLE_APPS_SCRIPT_WEBHOOK_URL =
    "https://script.google.com/macros/s/test/exec";
  process.env.FORMS_SHARED_SECRET = "server-only-test-secret";
}

function request(body: unknown) {
  return new Request("https://stitchingwithfru.com/api/inventory-trial", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("normaliza email, clasifica waitlist server-side y propaga atribución", async () => {
  configureServer();
  let upstreamPayload: Record<string, any> | undefined;
  const handler = createInventoryTrialPostHandler({
    now: () => INVENTORY_TRIAL_CUTOFF_MS - 1,
    fetchImpl: async (_input, init) => {
      upstreamPayload = JSON.parse(String(init?.body));
      return Response.json({ ok: true, reference: "BCF-TRIAL-1" });
    },
  });

  const response = await handler(
    request({
      email: "  PERSONA@Ejemplo.COM ",
      consent_marketing: true,
      attribution: {
        utm_source: "instagram",
        utm_medium: "paid",
        utm_campaign: "septiembre",
        utm_content: "reel-1",
        ref: "bio",
        ignored: "no debe salir",
      },
      page_url:
        "https://www.stitchingwithfru.com/inventario-profesional?utm_source=instagram",
      unexpected: "ignored",
      created_at: "cliente-no-controla",
      status: "approved",
      source: "inventory_trial_request",
      privacy_notice_version: "hostile-client-version",
    }),
  );
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.source, "inventory_trial_waitlist");
  assert.equal(result.reference, "BCF-TRIAL-1");
  assert.equal(upstreamPayload?.secret, "server-only-test-secret");
  assert.equal(upstreamPayload?.type, "inventory_trial_waitlist");
  assert.equal(upstreamPayload?.data.email, "persona@ejemplo.com");
  assert.equal(upstreamPayload?.data.consent_launch_notice, true);
  assert.equal(upstreamPayload?.data.consent_marketing, true);
  assert.equal(upstreamPayload?.data.utm_source, "instagram");
  assert.equal(
    upstreamPayload?.data.privacy_notice_version,
    "inventory-trial-v1-2026-08-25",
  );
  assert.equal(
    upstreamPayload?.data.page_url,
    "https://www.stitchingwithfru.com/inventario-profesional?utm_source=instagram",
  );
  assert.equal("ignored" in upstreamPayload!.data, false);
  assert.equal("unexpected" in upstreamPayload!.data, false);
  assert.equal("created_at" in upstreamPayload!.data, false);
  assert.equal("status" in upstreamPayload!.data, false);
  assert.equal(JSON.stringify(result).includes("server-only-test-secret"), false);
});

test("clasifica como request exactamente desde el cutoff", async () => {
  configureServer();
  let upstreamPayload: Record<string, any> | undefined;
  const handler = createInventoryTrialPostHandler({
    now: () => INVENTORY_TRIAL_CUTOFF_MS,
    fetchImpl: async (_input, init) => {
      upstreamPayload = JSON.parse(String(init?.body));
      return Response.json({ ok: true, reference: "BCF-TRIAL-2" });
    },
  });

  const response = await handler(request({ email: "persona@example.com" }));
  const result = await response.json();
  assert.equal(result.source, "inventory_trial_request");
  assert.equal(upstreamPayload?.data.consent_launch_notice, false);
});

test("rechaza emails inválidos y emails demasiado largos", async () => {
  configureServer();
  let calls = 0;
  const handler = createInventoryTrialPostHandler({
    fetchImpl: async () => {
      calls += 1;
      return Response.json({ ok: true });
    },
  });

  const invalid = await handler(request({ email: "sin-arroba" }));
  const tooLong = await handler(
    request({ email: `${"a".repeat(250)}@example.com` }),
  );

  assert.equal(invalid.status, 400);
  assert.equal(tooLong.status, 400);
  assert.equal(calls, 0);
});

test("el honeypot responde de forma neutra sin llamar a Apps Script", async () => {
  delete process.env.GOOGLE_APPS_SCRIPT_WEBHOOK_URL;
  delete process.env.FORMS_SHARED_SECRET;
  let calls = 0;
  const handler = createInventoryTrialPostHandler({
    fetchImpl: async () => {
      calls += 1;
      return Response.json({ ok: true });
    },
  });

  const response = await handler(
    request({ email: "bot@example.com", website: "https://spam.example" }),
  );
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.reference, null);
  assert.equal(calls, 0);
});

test("limita strings de atribución y page_url", async () => {
  configureServer();
  let upstreamPayload: Record<string, any> | undefined;
  const handler = createInventoryTrialPostHandler({
    fetchImpl: async (_input, init) => {
      upstreamPayload = JSON.parse(String(init?.body));
      return Response.json({ ok: true, reference: "BCF-TRIAL-3" });
    },
  });

  await handler(
    request({
      email: "persona@example.com",
      attribution: { utm_source: `newsletter\u0000${"x".repeat(500)}` },
      page_url: `https://www.stitchingwithfru.com/${"p".repeat(900)}`,
    }),
  );

  assert.equal(upstreamPayload?.data.utm_source.length, 160);
  assert.equal(upstreamPayload?.data.utm_source.includes("\u0000"), false);
  assert.equal(upstreamPayload?.data.page_url.length, 500);
});

test("descarta URLs externas o esquemas inesperados en page_url", async () => {
  configureServer();
  const captured: string[] = [];
  const handler = createInventoryTrialPostHandler({
    fetchImpl: async (_input, init) => {
      captured.push(JSON.parse(String(init?.body)).data.page_url);
      return Response.json({ ok: true, reference: "BCF-TRIAL-URL" });
    },
  });

  await handler(
    request({ email: "persona@example.com", page_url: "https://evil.invalid/a" }),
  );
  await handler(
    request({ email: "persona@example.com", page_url: "javascript:alert(1)" }),
  );
  await handler(
    request({ email: "persona@example.com", page_url: "/inventario-profesional" }),
  );

  assert.deepEqual(captured, ["", "", "/inventario-profesional"]);
});

test("rechaza payload real excesivo aunque falte content-length", async () => {
  configureServer();
  let calls = 0;
  const handler = createInventoryTrialPostHandler({
    fetchImpl: async () => {
      calls += 1;
      return Response.json({ ok: true });
    },
  });

  const response = await handler(
    request({ email: "persona@example.com", padding: "x".repeat(17_000) }),
  );

  assert.equal(response.status, 413);
  assert.equal(calls, 0);
});

test("el timeout upstream predeterminado cancela exactamente a los quince segundos", async (t) => {
  configureServer();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let fetchStarted!: () => void;
  let aborted = false;
  const started = new Promise<void>((resolve) => {
    fetchStarted = resolve;
  });
  const handler = createInventoryTrialPostHandler({
    fetchImpl: async (_input, init) => {
      fetchStarted();
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          aborted = true;
          reject(new Error("aborted"));
        });
      });
    },
  });

  const pendingResponse = handler(request({ email: "persona@example.com" }));
  await started;
  t.mock.timers.tick(14_999);
  assert.equal(aborted, false);
  t.mock.timers.tick(1);

  const response = await pendingResponse;
  assert.equal(aborted, true);
  assert.equal(response.status, 502);
});

test("cancela el webhook cuando supera el timeout aislado", async () => {
  configureServer();
  const handler = createInventoryTrialPostHandler({
    timeoutMs: 5,
    fetchImpl: async (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new Error("aborted")),
        );
      }),
  });

  const response = await handler(request({ email: "persona@example.com" }));
  assert.equal(response.status, 502);
});

test("traduce fallos de red y errores de Apps Script a 502", async () => {
  configureServer();
  const networkHandler = createInventoryTrialPostHandler({
    fetchImpl: async () => {
      throw new Error("offline");
    },
  });
  const upstreamHandler = createInventoryTrialPostHandler({
    fetchImpl: async () =>
      Response.json({ ok: false, error: "sheet unavailable" }),
  });

  assert.equal(
    (await networkHandler(request({ email: "persona@example.com" }))).status,
    502,
  );
  assert.equal(
    (await upstreamHandler(request({ email: "persona@example.com" }))).status,
    502,
  );
});
