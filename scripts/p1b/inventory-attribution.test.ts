import assert from "node:assert/strict";
import test from "node:test";
import {
  captureInventoryFirstTouch,
  INVENTORY_ATTRIBUTION_STORAGE_KEY,
  INVENTORY_ATTRIBUTION_TTL_MS,
  INVENTORY_INTERNAL_CONTEXT_STORAGE_KEY,
  readInventoryAttribution,
} from "../../lib/inventory-attribution";

class MemoryStorage {
  values = new Map<string, string>();

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
  }

  removeItem(key: string) {
    this.values.delete(key);
  }
}

test("captura el first-touch con sus parámetros y landing inicial", () => {
  const storage = new MemoryStorage();
  const now = Date.parse("2026-08-25T10:00:00Z");
  const attribution = captureInventoryFirstTouch(
    "https://www.stitchingwithfru.com/inventario-profesional?utm_source=instagram&utm_medium=paid&utm_campaign=lanzamiento&utm_content=video-1&ref=perfil",
    storage,
    now,
  );

  assert.ok(attribution);
  assert.equal(attribution.utm_source, "instagram");
  assert.equal(attribution.utm_medium, "paid");
  assert.equal(attribution.utm_campaign, "lanzamiento");
  assert.equal(attribution.utm_content, "video-1");
  assert.equal(attribution.ref, "perfil");
  assert.equal(attribution.landing, "/inventario-profesional");
  assert.equal(
    Date.parse(attribution.expires_at) - Date.parse(attribution.captured_at),
    INVENTORY_ATTRIBUTION_TTL_MS,
  );
});

test("una atribución válida no se sobrescribe por navegación posterior", () => {
  const storage = new MemoryStorage();
  const now = Date.parse("2026-08-25T10:00:00Z");
  const first = captureInventoryFirstTouch(
    "https://www.stitchingwithfru.com/inventario-profesional?utm_source=instagram",
    storage,
    now,
  );
  const second = captureInventoryFirstTouch(
    "https://www.stitchingwithfru.com/herramientas/inventario?utm_source=email",
    storage,
    now + 1_000,
  );

  assert.ok(first);
  assert.deepEqual(second, first);
  assert.ok(second);
  assert.equal(second.utm_source, "instagram");
});

test("el first-touch es válido hasta antes de 30 días y expira exactamente en el límite", () => {
  const storage = new MemoryStorage();
  const now = Date.parse("2026-08-25T10:00:00Z");
  const first = captureInventoryFirstTouch(
    "https://www.stitchingwithfru.com/inventario-profesional?utm_source=instagram&ref=perfil",
    storage,
    now,
  );

  assert.ok(first);
  assert.equal(
    readInventoryAttribution(storage, now + INVENTORY_ATTRIBUTION_TTL_MS - 1)?.ref,
    "perfil",
  );
  assert.equal(
    readInventoryAttribution(storage, now + INVENTORY_ATTRIBUTION_TTL_MS),
    null,
  );

  const replacement = captureInventoryFirstTouch(
    "https://www.stitchingwithfru.com/inventario-profesional?utm_source=newsletter&ref=nueva",
    storage,
    now + INVENTORY_ATTRIBUTION_TTL_MS + 1,
  );
  assert.ok(replacement);
  assert.equal(replacement.utm_source, "newsletter");
  assert.equal(replacement.ref, "nueva");

  const internal = captureInventoryFirstTouch(
    "https://www.stitchingwithfru.com/inventario-profesional?ref=trial_expired",
    storage,
    now + INVENTORY_ATTRIBUTION_TTL_MS + 2,
  );
  assert.equal(internal?.ref, "nueva");
});

test("una atribución expirada se elimina y permite un first-touch nuevo", () => {
  const storage = new MemoryStorage();
  const now = Date.parse("2026-08-25T10:00:00Z");
  captureInventoryFirstTouch(
    "https://www.stitchingwithfru.com/inventario-profesional?utm_source=instagram",
    storage,
    now,
  );

  assert.equal(
    readInventoryAttribution(storage, now + INVENTORY_ATTRIBUTION_TTL_MS + 1),
    null,
  );

  const next = captureInventoryFirstTouch(
    "https://www.stitchingwithfru.com/herramientas/inventario?utm_source=newsletter",
    storage,
    now + INVENTORY_ATTRIBUTION_TTL_MS + 2,
  );
  assert.ok(next);
  assert.equal(next.utm_source, "newsletter");
});

test("trial_expired se conserva como contexto interno sin destruir el ref original", () => {
  const storage = new MemoryStorage();
  const now = Date.parse("2026-08-25T10:00:00Z");
  captureInventoryFirstTouch(
    "https://www.stitchingwithfru.com/inventario-profesional?ref=instagram-bio",
    storage,
    now,
  );
  const result = captureInventoryFirstTouch(
    "https://www.stitchingwithfru.com/inventario-profesional?ref=trial_expired",
    storage,
    now + 10_000,
  );

  assert.ok(result);
  assert.equal(result.ref, "instagram-bio");
  assert.match(
    storage.getItem(INVENTORY_INTERNAL_CONTEXT_STORAGE_KEY) ?? "",
    /trial_expired/,
  );
  assert.ok(storage.getItem(INVENTORY_ATTRIBUTION_STORAGE_KEY));
});

test("la navegación sin parámetros no ocupa el first-touch", () => {
  const storage = new MemoryStorage();
  const now = Date.parse("2026-08-25T10:00:00Z");

  const empty = captureInventoryFirstTouch(
    "https://www.stitchingwithfru.com/inventario-profesional",
    storage,
    now,
  );
  assert.equal(empty, null);
  assert.equal(storage.getItem(INVENTORY_ATTRIBUTION_STORAGE_KEY), null);

  const attributed = captureInventoryFirstTouch(
    "https://www.stitchingwithfru.com/inventario-profesional?utm_source=newsletter",
    storage,
    now + 1_000,
  );
  assert.ok(attributed);
  assert.equal(attributed.utm_source, "newsletter");
});

test("trial_expired sin adquisición solo guarda contexto interno", () => {
  const storage = new MemoryStorage();
  const result = captureInventoryFirstTouch(
    "https://www.stitchingwithfru.com/inventario-profesional?ref=trial_expired",
    storage,
    Date.parse("2026-08-25T10:00:00Z"),
  );

  assert.equal(result, null);
  assert.equal(storage.getItem(INVENTORY_ATTRIBUTION_STORAGE_KEY), null);
  assert.match(
    storage.getItem(INVENTORY_INTERNAL_CONTEXT_STORAGE_KEY) ?? "",
    /trial_expired/,
  );
});
