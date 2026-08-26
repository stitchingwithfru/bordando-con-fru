import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

type SheetMock = {
  rows: unknown[][];
  appendRow(row: unknown[]): void;
  getLastRow(): number;
  getMaxColumns(): number;
  insertColumnsAfter(after: number, count: number): void;
  getRange(row: number, column: number, count: number, width: number): {
    getValues(): unknown[][];
    setValues(values: unknown[][]): void;
  };
};

const trialHeaders = [
  "reference", "created_at", "email", "source", "consent_launch_notice",
  "consent_marketing", "privacy_notice_version", "utm_source", "utm_medium",
  "utm_campaign", "utm_content", "ref", "page_url", "status", "processed_at",
  "notes", "trial_license_id", "confirmation_email_status",
  "confirmation_email_sent_at", "confirmation_email_attempts",
  "owner_notification_status", "owner_notification_sent_at",
  "owner_notification_attempts", "email_last_attempt_at", "email_last_error",
];

function createSheet(rows: unknown[][] = []): SheetMock {
  return {
    rows,
    appendRow(row) {
      this.rows.push(row);
    },
    getLastRow() {
      return this.rows.length + 1;
    },
    getMaxColumns() {
      return 25;
    },
    insertColumnsAfter() {},
    getRange(row, column, count, width) {
      const start = row - 2;
      return {
        getValues: () => {
          if (row === 1) {
            return [Array.from({ length: width }, (_, index) => trialHeaders[column - 1 + index] ?? "")];
          }
          return this.rows.slice(start, start + count).map((item) =>
            Array.from({ length: width }, (_, index) => item[column - 1 + index] ?? ""),
          );
        },
        setValues: (values) => {
          if (row === 1) return;
          values.forEach((valueRow, rowOffset) => {
            const target = this.rows[start + rowOffset];
            if (!target) return;
            valueRow.forEach((value, columnOffset) => {
              target[column - 1 + columnOffset] = value;
            });
          });
        },
      };
    },
  };
}

async function loadInventoryTrials(
  sheet: SheetMock,
  options: {
    tryLock?: (timeout: number) => boolean;
    releaseLock?: () => void;
    getUuid?: () => string;
  } = {},
) {
  const source = await readFile(
    path.resolve("google-apps-script/InventoryTrials.gs"),
    "utf8",
  );
  let uuidCounter = 0;
  const context: Record<string, any> = {
    console,
    getOrCreateSheet_: () => sheet,
    LockService: {
      getScriptLock: () => ({
        tryLock: options.tryLock ?? (() => true),
        releaseLock: options.releaseLock ?? (() => {}),
      }),
    },
    Session: { getScriptTimeZone: () => "Europe/Madrid" },
    Utilities: {
      formatDate: () => "20260825-173652",
      getUuid:
        options.getUuid ??
        (() => `${String(++uuidCounter).padStart(8, "0")}-0000-4000-8000-000000000000`),
    },
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return context;
}

test("genera referencias trial legibles y distintas dentro del mismo segundo", async () => {
  const context = await loadInventoryTrials(createSheet());
  const references = Array.from({ length: 20 }, () =>
    context.createInventoryTrialReference_(),
  );

  assert.equal(new Set(references).size, 20);
  for (const reference of references) {
    assert.match(reference, /^BCF-20260825-173652-[A-F0-9]{12}$/);
  }
});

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
    "pending",
    "",
    0,
    "pending",
    "",
    0,
    "",
    "",
  ]);
});

test("la referencia y la versión de privacidad no pueden sobrescribirse desde data", async () => {
  const sheet = createSheet();
  const context = await loadInventoryTrials(sheet);
  const result = context.handleInventoryTrial_(
    {},
    "BCF-SERVER-ONLY",
    "2026-08-25T10:00:00.000Z",
    "inventory_trial_waitlist",
    {
      email: "persona@example.invalid",
      reference: "=CLIENT-REFERENCE",
      privacy_notice_version: "=CLIENT-PRIVACY",
    },
  );

  assert.equal(result.reference, "BCF-SERVER-ONLY");
  assert.equal(sheet.rows[0][0], "BCF-SERVER-ONLY");
  assert.equal(sheet.rows[0][6], "inventory-trial-v1-2026-08-25");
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

test("la ventana deduplica dentro y exactamente a diez minutos, pero no después", async () => {
  const base = {
    email: "ventana@example.invalid",
    source: "inventory_trial_request",
    privacy_notice_version: "valor-hostil-ignorado",
    utm_source: "newsletter",
    page_url: "/inventario-profesional",
  };

  for (const [submittedAt, expectedDuplicate] of [
    ["2026-08-25T10:09:59.999Z", true],
    ["2026-08-25T10:10:00.000Z", true],
    ["2026-08-25T10:10:00.001Z", false],
  ] as const) {
    const existing = [
      "BCF-WINDOW-ORIGINAL",
      "2026-08-25T10:00:00.000Z",
      "ventana@example.invalid",
      "inventory_trial_request",
      false,
      false,
      "inventory-trial-v1-2026-08-25",
      "newsletter",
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
      `BCF-WINDOW-${submittedAt}`,
      submittedAt,
      "inventory_trial_request",
      base,
    );

    assert.equal(result.duplicate, expectedDuplicate);
    assert.equal(sheet.rows.length, expectedDuplicate ? 1 : 2);
  }
});

test("la deduplicación consulta exactamente las últimas cien filas", async () => {
  const oldMatchingRow = [
    "BCF-ROW-101",
    "2026-08-25T10:00:00.000Z",
    "scope@example.invalid",
    "inventory_trial_request",
    false,
    false,
    "inventory-trial-v1-2026-08-25",
    "scope",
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
  const newerRows = Array.from({ length: 100 }, (_, index) => [
    `BCF-NOISE-${index}`,
    "2026-08-25T10:00:00.000Z",
    `noise-${index}@example.invalid`,
    "inventory_trial_request",
    false,
    false,
    "inventory-trial-v1-2026-08-25",
    "scope",
    "",
    "",
    "",
    "",
    "/inventario-profesional",
    "pending",
    "",
    "",
    "",
  ]);
  const sheet = createSheet([oldMatchingRow, ...newerRows]);
  const context = await loadInventoryTrials(sheet);
  const result = context.handleInventoryTrial_(
    {},
    "BCF-NEW-AFTER-100",
    "2026-08-25T10:05:00.000Z",
    "inventory_trial_request",
    {
      email: "scope@example.invalid",
      source: "inventory_trial_request",
      utm_source: "scope",
      page_url: "/inventario-profesional",
    },
  );

  assert.equal(result.duplicate, false);
  assert.equal(sheet.rows.length, 102);
});

test("veinte solicitudes distintas e idénticas conservan referencias correctas", async () => {
  const distinctSheet = createSheet();
  const distinctContext = await loadInventoryTrials(distinctSheet);
  const distinctResults = Array.from({ length: 20 }, (_, index) => {
    const reference = distinctContext.createInventoryTrialReference_();
    return distinctContext.handleInventoryTrial_(
      {},
      reference,
      "2026-08-25T10:00:00.000Z",
      "inventory_trial_request",
      { email: `distinct-${index}@example.invalid`, utm_source: `source-${index}` },
    );
  });
  assert.equal(distinctSheet.rows.length, 20);
  assert.equal(new Set(distinctResults.map((result) => result.reference)).size, 20);

  const identicalSheet = createSheet();
  const identicalContext = await loadInventoryTrials(identicalSheet);
  const identicalResults = Array.from({ length: 20 }, () =>
    identicalContext.handleInventoryTrial_(
      {},
      identicalContext.createInventoryTrialReference_(),
      "2026-08-25T10:00:00.000Z",
      "inventory_trial_request",
      { email: "identical@example.invalid", utm_source: "same" },
    ),
  );
  assert.equal(identicalSheet.rows.length, 1);
  assert.equal(new Set(identicalResults.map((result) => result.reference)).size, 1);
});

test("un fallo de bloqueo o persistencia no produce falso éxito y siempre libera", async () => {
  const blockedSheet = createSheet();
  const blockedContext = await loadInventoryTrials(blockedSheet, {
    tryLock: () => false,
  });
  const blocked = blockedContext.handleInventoryTrial_(
    {},
    "BCF-BLOCKED",
    "2026-08-25T10:00:00.000Z",
    "inventory_trial_request",
    { email: "blocked@example.invalid" },
  );
  assert.equal(blocked.ok, false);
  assert.equal(blockedSheet.rows.length, 0);

  let released = false;
  const failingSheet = createSheet();
  failingSheet.appendRow = () => {
    throw new Error("persist failed");
  };
  const failingContext = await loadInventoryTrials(failingSheet, {
    releaseLock: () => {
      released = true;
    },
  });
  assert.throws(() =>
    failingContext.handleInventoryTrial_(
      {},
      "BCF-PERSIST-FAIL",
      "2026-08-25T10:00:00.000Z",
      "inventory_trial_request",
      { email: "persist@example.invalid" },
    ),
  );
  assert.equal(released, true);
});

test("el bloqueo de script espera cinco segundos y termina antes que el upstream", async () => {
  let receivedTimeout = 0;
  const context = await loadInventoryTrials(createSheet(), {
    tryLock: (timeout: number) => {
      receivedTimeout = timeout;
      return false;
    },
  });
  const result = context.handleInventoryTrial_(
    {},
    "BCF-LOCK-TIMEOUT",
    "2026-08-25T10:00:00.000Z",
    "inventory_trial_request",
    { email: "lock-timeout@example.invalid" },
  );

  assert.equal(result.ok, false);
  assert.equal(receivedTimeout, 5_000);

  const handlerSource = await readFile(
    path.resolve("lib/inventory-trial-handler.ts"),
    "utf8",
  );
  const upstreamMatch = handlerSource.match(
    /const UPSTREAM_TIMEOUT_MS = ([\d_]+);/,
  );
  assert.ok(upstreamMatch);
  const upstreamTimeout = Number(upstreamMatch[1].replaceAll("_", ""));
  assert.equal(upstreamTimeout, 15_000);
  assert.ok(receivedTimeout < upstreamTimeout);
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
  assert.deepEqual(Array.from(sheet.rows[0].slice(14, 17)), ["", "", ""]);
  assert.deepEqual(Array.from(sheet.rows[0].slice(17)), [
    "pending",
    "",
    0,
    "pending",
    "",
    0,
    "",
    "",
  ]);
  assert.equal(sheet.rows[0].length, 25);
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
  assert.equal(sheet.rows[0][6], "inventory-trial-v1-2026-08-25");
  assert.match(String(sheet.rows[0][7]), /^'=/);
  assert.equal(String(sheet.rows[0][7]).slice(1).length, 160);
  assert.equal(sheet.rows[0][8], "'+cmd");
  assert.equal(sheet.rows[0][9], "'-1+1");
  assert.equal(sheet.rows[0][10], "'@SUM(A:A)");
  assert.equal(sheet.rows[0][11], "bioseguro");
  assert.equal(sheet.rows[0][12], "");
});

test("la frontera común neutraliza toda la matriz de prefijos de fórmula", async () => {
  const sheet = createSheet();
  const context = await loadInventoryTrials(sheet);
  const formulas = [
    '=IMPORTXML("https://example.invalid","//*")',
    "+1+1",
    "-1+1",
    "@SUM(1,1)",
  ];
  const prefixes = ["", " ", "\t", "\r", "\n"];

  for (const prefix of prefixes) {
    for (const formula of formulas) {
      const normalized = context.normalizeInventoryUserText_(prefix + formula, 500);
      context.appendInventorySheetSafeRow_(sheet, [normalized]);
      assert.equal(sheet.rows.at(-1)?.[0], "'" + formula);
    }
  }

  assert.equal(sheet.rows.length, 20);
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
