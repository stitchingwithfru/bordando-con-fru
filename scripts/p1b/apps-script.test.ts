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

test("rechaza source vacío, un tercer tipo y contradicción entre type y data.source", async () => {
  const context = await loadInventoryTrials(createSheet());

  for (const source of ["", "inventory_trial_waitlist_extra", "inventory_order"]) {
    const result = context.handleInventoryTrial_(
      {},
      "BCF-INVALID",
      "2026-08-25T10:00:00.000Z",
      source,
      { email: "persona@example.invalid" },
    );
    assert.equal(result.ok, false);
  }

  const mismatch = context.handleInventoryTrial_(
    {},
    "BCF-MISMATCH",
    "2026-08-25T10:00:00.000Z",
    "inventory_trial_waitlist",
    {
      email: "persona@example.invalid",
      source: "inventory_trial_request",
    },
  );
  assert.equal(mismatch.ok, false);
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

test("una solicitud distinta legítima dentro de diez minutos sí crea fila", async () => {
  const sheet = createSheet();
  const context = await loadInventoryTrials(sheet);
  const base = {
    email: "persona@example.invalid",
    source: "inventory_trial_request",
    privacy_notice_version: "inventory-trial-v1-2026-08-25",
    utm_source: "instagram",
    page_url: "/inventario-profesional",
  };

  context.handleInventoryTrial_(
    {},
    "BCF-FIRST",
    "2026-08-25T10:00:00.000Z",
    "inventory_trial_request",
    base,
  );
  const result = context.handleInventoryTrial_(
    {},
    "BCF-SECOND",
    "2026-08-25T10:01:00.000Z",
    "inventory_trial_request",
    { ...base, utm_source: "newsletter" },
  );

  assert.equal(result.duplicate, false);
  assert.equal(sheet.rows.length, 2);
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

test("trial request conserva marketing=false y prevalecen campos de servidor", async () => {
  const sheet = createSheet();
  const context = await loadInventoryTrials(sheet);
  const result = context.handleInventoryTrial_(
    {},
    "BCF-REQUEST",
    "2026-09-01T00:00:00.000Z",
    "inventory_trial_request",
    {
      email: "PERSONA@EXAMPLE.INVALID",
      source: "inventory_trial_request",
      consent_launch_notice: true,
      consent_marketing: false,
      privacy_notice_version: "inventory-trial-v1-2026-08-25",
      status: "approved",
      processed_at: "cliente",
      notes: "cliente",
      trial_license_id: "cliente",
      unexpected: "cliente",
    },
  );

  assert.equal(result.ok, true);
  assert.equal(sheet.rows[0][2], "persona@example.invalid");
  assert.equal(sheet.rows[0][4], false);
  assert.equal(sheet.rows[0][5], false);
  assert.equal(sheet.rows[0][13], "pending");
  assert.deepEqual(Array.from(sheet.rows[0].slice(14)), ["", "", ""]);
  assert.equal(sheet.rows[0].length, 17);
});

test("neutraliza fórmulas, controles, longitudes y page_url externa", async () => {
  const sheet = createSheet();
  const context = await loadInventoryTrials(sheet);
  const result = context.handleInventoryTrial_(
    {},
    "BCF-SAFE",
    "2026-08-25T10:00:00.000Z",
    "inventory_trial_waitlist",
    {
      email: "formula@example.invalid",
      source: "inventory_trial_waitlist",
      privacy_notice_version: "=HYPERLINK(\"https://evil.invalid\")",
      utm_source: `=${"x".repeat(300)}`,
      utm_medium: "+cmd",
      utm_campaign: "-1+1",
      utm_content: "@SUM(A:A)",
      ref: "bio\u0000\u0007seguro",
      page_url: "https://evil.invalid/inventario",
    },
  );

  assert.equal(result.ok, true);
  assert.match(String(sheet.rows[0][6]), /^'=/);
  assert.match(String(sheet.rows[0][7]), /^'=/);
  assert.equal(String(sheet.rows[0][7]).slice(1).length, 160);
  assert.equal(sheet.rows[0][8], "'+cmd");
  assert.equal(sheet.rows[0][9], "'-1+1");
  assert.equal(sheet.rows[0][10], "'@SUM(A:A)");
  assert.equal(sheet.rows[0][11], "bioseguro");
  assert.equal(sheet.rows[0][12], "");
});

test("deduplica también cuando la fila contiene texto neutralizado", async () => {
  const sheet = createSheet();
  const context = await loadInventoryTrials(sheet);
  const data = {
    email: "formula@example.invalid",
    source: "inventory_trial_waitlist",
    privacy_notice_version: "inventory-trial-v1-2026-08-25",
    utm_source: "=campaign",
    page_url: "/inventario-profesional",
  };

  context.handleInventoryTrial_(
    {},
    "BCF-FORMULA-FIRST",
    "2026-08-25T10:00:00.000Z",
    "inventory_trial_waitlist",
    data,
  );
  const duplicate = context.handleInventoryTrial_(
    {},
    "BCF-FORMULA-SECOND",
    "2026-08-25T10:01:00.000Z",
    "inventory_trial_waitlist",
    data,
  );

  assert.equal(duplicate.reference, "BCF-FORMULA-FIRST");
  assert.equal(duplicate.duplicate, true);
  assert.equal(sheet.rows.length, 1);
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

test("la atribución de pedido aplica el mismo hardening centralizado", async () => {
  const sheet = createSheet();
  const context = await loadInventoryTrials(sheet);
  const result = context.saveInventoryOrderAttribution_(
    {},
    "BCF-ORDER-SAFE",
    "2026-08-25T10:00:00.000Z",
    {
      attribution: {
        utm_source: "=IMPORTDATA(\"https://evil.invalid\")",
        utm_medium: "+cmd",
        utm_campaign: `campaign\u0000${"x".repeat(300)}`,
        ref: "@ref",
        landing: "https://evil.invalid/inventario",
      },
    },
  );

  assert.equal(result.saved, true);
  assert.match(String(sheet.rows[0][2]), /^'=/);
  assert.equal(sheet.rows[0][3], "'+cmd");
  assert.equal(String(sheet.rows[0][4]).length, 160);
  assert.equal(String(sheet.rows[0][4]).includes("\u0000"), false);
  assert.equal(sheet.rows[0][6], "'@ref");
  assert.equal(sheet.rows[0][7], "");
});

test("Código.gs aísla un fallo de atribución después de guardar el pedido", async () => {
  const source = await readFile(
    path.resolve("google-apps-script/Código.gs"),
    "utf8",
  );
  const inventoryBranch = source.match(
    /if \(type === "inventory_order"\) \{([\s\S]*?)\n    \}/,
  )?.[1];

  assert.ok(inventoryBranch);
  assert.ok(inventoryBranch.indexOf("saveInventoryOrder_(") >= 0);
  assert.ok(inventoryBranch.indexOf("try {") > inventoryBranch.indexOf("saveInventoryOrder_("));
  assert.ok(inventoryBranch.indexOf("saveInventoryOrderAttribution_(") > inventoryBranch.indexOf("try {"));
  assert.ok(inventoryBranch.indexOf("catch (attributionError)") > inventoryBranch.indexOf("saveInventoryOrderAttribution_("));
  assert.ok(inventoryBranch.indexOf("saveOrderConfirmations_(") > inventoryBranch.indexOf("catch (attributionError)"));
});
