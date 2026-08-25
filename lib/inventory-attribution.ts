export const INVENTORY_ATTRIBUTION_STORAGE_KEY =
  "bcf_inventory_first_touch_v1";
export const INVENTORY_INTERNAL_CONTEXT_STORAGE_KEY =
  "bcf_inventory_internal_context_v1";
export const INVENTORY_ATTRIBUTION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const INTERNAL_REFS = new Set(["trial_expired"]);

export type InventoryAttribution = {
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_content: string;
  ref: string;
  captured_at: string;
  expires_at: string;
  landing: string;
};

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function clean(value: string | null, maxLength = 500) {
  return (value ?? "")
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, "")
    .trim()
    .slice(0, maxLength);
}

function isValidAttribution(
  value: unknown,
  now = Date.now(),
): value is InventoryAttribution {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;

  const candidate = value as Partial<InventoryAttribution>;
  const expiresAt = Date.parse(candidate.expires_at ?? "");

  return (
    typeof candidate.utm_source === "string" &&
    typeof candidate.utm_medium === "string" &&
    typeof candidate.utm_campaign === "string" &&
    typeof candidate.utm_content === "string" &&
    typeof candidate.ref === "string" &&
    typeof candidate.captured_at === "string" &&
    typeof candidate.expires_at === "string" &&
    typeof candidate.landing === "string" &&
    Number.isFinite(expiresAt) &&
    expiresAt > now
  );
}

export function readInventoryAttribution(
  storage: StorageLike,
  now = Date.now(),
): InventoryAttribution | null {
  const raw = storage.getItem(INVENTORY_ATTRIBUTION_STORAGE_KEY);
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (isValidAttribution(parsed, now)) return parsed;
  } catch {
    // A malformed value is discarded below.
  }

  storage.removeItem(INVENTORY_ATTRIBUTION_STORAGE_KEY);
  return null;
}

export function captureInventoryFirstTouch(
  href: string,
  storage: StorageLike,
  now = Date.now(),
): InventoryAttribution | null {
  const existing = readInventoryAttribution(storage, now);
  const url = new URL(href, "https://stitchingwithfru.com");
  const incomingRef = clean(url.searchParams.get("ref"), 160);

  if (incomingRef && INTERNAL_REFS.has(incomingRef)) {
    storage.setItem(
      INVENTORY_INTERNAL_CONTEXT_STORAGE_KEY,
      JSON.stringify({ ref: incomingRef, captured_at: new Date(now).toISOString() }),
    );
  }

  if (existing) return existing;

  const acquisition = {
    utm_source: clean(url.searchParams.get("utm_source"), 160),
    utm_medium: clean(url.searchParams.get("utm_medium"), 160),
    utm_campaign: clean(url.searchParams.get("utm_campaign"), 160),
    utm_content: clean(url.searchParams.get("utm_content"), 160),
    ref: INTERNAL_REFS.has(incomingRef) ? "" : incomingRef,
  };

  if (!Object.values(acquisition).some(Boolean)) return null;

  const capturedAt = new Date(now);
  const attribution: InventoryAttribution = {
    ...acquisition,
    captured_at: capturedAt.toISOString(),
    expires_at: new Date(
      capturedAt.getTime() + INVENTORY_ATTRIBUTION_TTL_MS,
    ).toISOString(),
    landing: clean(url.pathname, 500) || "/",
  };

  storage.setItem(
    INVENTORY_ATTRIBUTION_STORAGE_KEY,
    JSON.stringify(attribution),
  );

  return attribution;
}

export function getBrowserInventoryAttribution() {
  if (typeof window === "undefined") return null;
  try {
    return readInventoryAttribution(window.localStorage);
  } catch {
    return null;
  }
}
