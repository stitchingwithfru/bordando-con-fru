import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

type SheetMock = {
  rows: unknown[][];
  appendRow(row: unknown[]): void;
  getLastRow(): number;
  getRange(row: number, column: number, count: number, width: number): {
    getValues(): unknown[][];
  };
};

function createSheet(rows: unknown[][] = []): SheetMock {
  return {
    rows,
    appendRow(row) {
      this.rows.push(row);
    },
    getLastRow() {
      return this.rows.length + 1;
    },
    getRange(row, _column, count, width) {
      const start = row - 2;
      return {
        getValues: () =>
          this.rows.slice(start, start + count).map((item) =>
            Array.from({ length: width }, (_, index) => item[index] ?? ""),
          ),
      };
    },
  };
}

async function loadInventoryTrials(sheet: SheetMock) {
  const source = await readFile(
    path.resolve("google-apps-script/InventoryTrials.gs"),
    "utf8",
  );
  const context: Record<string, any> = {
    console,
    getOrCreateSheet_: () => sheet,
    LockService: {
      getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }),
    },
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return context;
}

test("solo acepta los dos source permitidos", async () => {
  const context = await loadInventoryTrials(createSheet());
  assert.equal(context.isAllowedInventoryTrialSource_("inventory_trial_waitlist"), true);
  assert.equal(context.isAllowedInventoryTrialSource_("inventory_trial_request"), true);
  assert.equal(context.isAllowedInventoryTrialSource_("inventory_order"), false);
  assert.equal(context.isAllowedInventoryTrialSource_("anything"), false);
});

test("escribe todos los campos del contrato trial y normaliza el email", async () => {
  const sheet = createSheet();
  const context = await loadInventoryTrials(sheet);
  const result = context.handleInventoryTrial_(
    {},
    "BCF-TRIAL-1",
    "2026-08-25T10:00:00.000Z",
    "inventory_trial_waitlist",
    {
      email: " PERSONA@Example.COM ",
      source: "inventory_trial_waitlist",
      consent_marketing: true,
      privacy_notice_version: "inventory-trial-v1-2026-08-25",
      utm_source: "instagram",
      utm_medium: "paid",
      utm_campaign: "launch",
      utm_content: "reel",
      ref: "bio",
      page_url: "/inventario-profesional",
    },
  );

  assert.equal(result.ok, true);
  assert.deepEqual(Array.from(sheet.rows[0]), [
    "BCF-TRIAL-1",
    "2026-08-25T10:00:00.000Z",
    "persona@example.com",
    "inventory_trial_waitlist",
    true,
    true,
    "inventory-trial-v1-2026-08-25",
    "instagram",
    "paid",
    "launch",
    "reel",
    "bio",
    "/inventario-profesional",
    "pending",
    "",
    "",
    "",
  ]);
});

test("deduplica una solicitud idéntica reciente sin añadir otra fila", async () => {
  const existing = [
    "BCF-ORIGINAL",
    "2026-08-25T10:00:00.000Z",
    "persona@example.com",
    "inventory_trial_request",
    false,
    false,
    "inventory-trial-v1-2026-08-25",
    "instagram",
    "paid",
    "launch",
    "reel",
    "bio",
    "/inventario-profesional",
    "pending",
    "",
    "",
    "",
  ];
  const sheet = createSheet([existing]);
  const context = await loadInventoryTrials(sheet);
  const result = context.handleInventoryTrial_(
    {},
    "BCF-SECOND",
    "2026-08-25T10:05:00.000Z",
    "inventory_trial_request",
    {
      email: "persona@example.com",
      source: "inventory_trial_request",
      privacy_notice_version: "inventory-trial-v1-2026-08-25",
      utm_source: "instagram",
      utm_medium: "paid",
      utm_campaign: "launch",
      utm_content: "reel",
      ref: "bio",
      page_url: "/inventario-profesional",
    },
  );

  assert.equal(result.reference, "BCF-ORIGINAL");
  assert.equal(result.duplicate, true);
  assert.equal(sheet.rows.length, 1);
});

test("no deduplica si cambia el consentimiento de marketing", async () => {
  const existing = [
    "BCF-ORIGINAL",
    "2026-08-25T10:00:00.000Z",
    "persona@example.com",
    "inventory_trial_request",
    false,
    false,
    "inventory-trial-v1-2026-08-25",
    "instagram",
    "",
    "",
    "",
    "",
    "/inventario-profesional",
    "pending",
    "",
    "",
    "",
  ];
  const sheet = createSheet([existing]);
  const context = await loadInventoryTrials(sheet);
  const result = context.handleInventoryTrial_(
    {},
    "BCF-NEW-CONSENT",
    "2026-08-25T10:02:00.000Z",
    "inventory_trial_request",
    {
      email: "persona@example.com",
      source: "inventory_trial_request",
      consent_marketing: true,
      privacy_notice_version: "inventory-trial-v1-2026-08-25",
      utm_source: "instagram",
      page_url: "/inventario-profesional",
    },
  );

  assert.equal(result.duplicate, false);
  assert.equal(sheet.rows.length, 2);
});

test("la atribución del pedido es opcional y no altera pedidos históricos", async () => {
  const sheet = createSheet();
  const context = await loadInventoryTrials(sheet);

  const absentResult = vm.runInContext(
    "saveInventoryOrderAttribution_({}, 'BCF-1', '2026-08-25', {})",
    context,
  );
  assert.equal(absentResult.ok, true);
  assert.equal(absentResult.saved, false);
  assert.equal(sheet.rows.length, 0);

  const result = context.saveInventoryOrderAttribution_(
    {},
    "BCF-2",
    "2026-08-25T10:00:00.000Z",
    { attribution: { utm_source: "instagram", landing: "/inventario-profesional" } },
  );
  assert.equal(result.saved, true);
  assert.deepEqual(Array.from(sheet.rows[0]), [
    "BCF-2",
    "2026-08-25T10:00:00.000Z",
    "instagram",
    "",
    "",
    "",
    "",
    "/inventario-profesional",
  ]);
});
