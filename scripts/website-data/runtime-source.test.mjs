import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  resolveWebsiteDataFromSupabaseResult,
  validateWebsiteDataPayload,
} from "../../lib/website-data-source.ts";

function minimalPayload() {
  return {
    currentReading: null,
    currentReadings: [],
    nextReading: null,
    previousReadings: [],
    recommendedReadings: [],
    productNews: [],
    clubStatus: {},
    myReadings: [],
    readingChallenge: {},
    bordadoResumen: null,
    bordadoMesActual: [],
    bordadoWips: [],
    sals: [],
    salDisenos: [],
  };
}

test("el runtime público no conserva selector ni lector WebsiteData de Apps Script", async () => {
  const runtimeSource = await readFile("lib/phase1-data.ts", "utf8");

  assert.doesNotMatch(runtimeSource, /WEBSITE_DATA_SOURCE/);
  assert.doesNotMatch(runtimeSource, /mode=website-data/);
  assert.doesNotMatch(runtimeSource, /getWebsiteDataFromAppsScript/);
  assert.doesNotMatch(runtimeSource, /GOOGLE_APPS_SCRIPT_WEBHOOK_URL/);
  assert.match(runtimeSource, /return getWebsiteDataFromSupabase\(\)/);
});

test("la ausencia o valores obsoletos de WEBSITE_DATA_SOURCE no intervienen en la lectura", () => {
  const originalValue = process.env.WEBSITE_DATA_SOURCE;

  try {
    for (const value of [undefined, "apps-script", "otro"]) {
      if (value === undefined) delete process.env.WEBSITE_DATA_SOURCE;
      else process.env.WEBSITE_DATA_SOURCE = value;

      const payload = minimalPayload();
      assert.equal(resolveWebsiteDataFromSupabaseResult([{ payload }], null), payload);
    }
  } finally {
    if (originalValue === undefined) delete process.env.WEBSITE_DATA_SOURCE;
    else process.env.WEBSITE_DATA_SOURCE = originalValue;
  }
});

test("un fallo Supabase se propaga sin proveedor alternativo", () => {
  assert.throws(
    () => resolveWebsiteDataFromSupabaseResult(null, { message: "Supabase no disponible" }),
    /No se pudieron obtener los datos públicos desde Supabase: Supabase no disponible/,
  );
});

test("la lectura exige exactamente un snapshot activo", () => {
  assert.throws(
    () => resolveWebsiteDataFromSupabaseResult([], null),
    /ningún snapshot activo/,
  );
  assert.throws(
    () =>
      resolveWebsiteDataFromSupabaseResult(
        [{ payload: minimalPayload() }, { payload: minimalPayload() }],
        null,
      ),
    /2 snapshots activos/,
  );
});

test("un snapshot histórico real conserva su payload sin seleccionar un proveedor externo", async () => {
  const payload = JSON.parse(await readFile("website-data-backup.json", "utf8"));
  const historicalRow = {
    payload,
    source: "apps_script:website-data",
  };

  assert.equal(resolveWebsiteDataFromSupabaseResult([historicalRow], null), payload);
  assert.ok(Array.isArray(payload.sals));
  assert.ok(Array.isArray(payload.productNews));
  assert.ok(Array.isArray(payload.bordadoWips));
});

test("las integraciones Apps Script supervivientes son POST y no solicitan WebsiteData", async () => {
  const paths = [
    "app/api/forms/route.ts",
    "app/api/reading-proposal/route.ts",
    "app/api/lead-magnet/route.ts",
    "lib/inventory-trial-handler.ts",
  ];

  for (const path of paths) {
    const source = await readFile(path, "utf8");
    assert.match(source, /GOOGLE_APPS_SCRIPT_WEBHOOK_URL/);
    assert.match(source, /method:\s*["']POST["']/);
    assert.doesNotMatch(source, /mode=website-data/);
  }
});

test("los consumidores públicos representativos siguen conectados al lector WebsiteData común", async () => {
  const paths = [
    "app/club-de-lectura/page.tsx",
    "app/mis-lecturas/page.tsx",
    "app/mis-bordados/page.tsx",
    "app/mis-bordados/wips/page.tsx",
    "app/sals/page.tsx",
    "components/HomeNewsSection.tsx",
  ];

  for (const path of paths) {
    const source = await readFile(path, "utf8");
    assert.match(source, /getWebsiteData/);
  }
});

test("un payload Supabase mínimo válido se acepta sin transformación", () => {
  const payload = minimalPayload();
  assert.equal(validateWebsiteDataPayload(payload), payload);
});

test("payloads Supabase con forma mínima inválida se rechazan", () => {
  assert.throws(() => validateWebsiteDataPayload(null), /no es un objeto/);

  const missingProperty = minimalPayload();
  delete missingProperty.productNews;
  assert.throws(() => validateWebsiteDataPayload(missingProperty), /productNews/);

  const invalidArray = { ...minimalPayload(), sals: {} };
  assert.throws(() => validateWebsiteDataPayload(invalidArray), /array en sals/);

  const invalidNullableObject = { ...minimalPayload(), nextReading: [] };
  assert.throws(() => validateWebsiteDataPayload(invalidNullableObject), /objeto o null en nextReading/);

  const invalidObject = { ...minimalPayload(), clubStatus: null };
  assert.throws(() => validateWebsiteDataPayload(invalidObject), /objeto en clubStatus/);
});
