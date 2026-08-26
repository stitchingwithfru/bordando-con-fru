import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

const baseHeaders = [
  "reference", "created_at", "email", "source", "consent_launch_notice",
  "consent_marketing", "privacy_notice_version", "utm_source", "utm_medium",
  "utm_campaign", "utm_content", "ref", "page_url", "status", "processed_at",
  "notes", "trial_license_id",
];

const emailHeaders = [
  "confirmation_email_status", "confirmation_email_sent_at",
  "confirmation_email_attempts", "owner_notification_status",
  "owner_notification_sent_at", "owner_notification_attempts",
  "email_last_attempt_at", "email_last_error",
];

type Mail = { to: string; subject: string; body: string; htmlBody: string };

function trialRow(index: number, overrides: Partial<Record<number, unknown>> = {}) {
  const row: unknown[] = [
    `BCF-TEST-${index}`, "2026-08-26T10:00:00.000Z",
    `persona-${index}@example.invalid`, "inventory_trial_request", false, false,
    "inventory-trial-v1-2026-08-25", "instagram", "social", "trial", "cta",
    "landing", "/inventario-profesional", "pending", "", "", "",
    "pending", "", 0, "pending", "", 0, "", "",
  ];
  for (const [key, value] of Object.entries(overrides)) row[Number(key)] = value;
  return row;
}

function createSheet(dataRows: unknown[][] = [], columnCount = 17) {
  const rows = [baseHeaders.slice(), ...dataRows.map((row) => row.slice(0, columnCount))];
  let maxColumns = columnCount;
  return {
    rows,
    getLastRow: () => rows.length,
    getLastColumn: () => Math.max(...rows.map((row) => row.length)),
    getMaxColumns: () => maxColumns,
    insertColumnsAfter(_after: number, count: number) {
      maxColumns += count;
      rows.forEach((row) => {
        while (row.length < maxColumns) row.push("");
      });
    },
    appendRow(values: unknown[]) {
      const row = values.slice();
      while (row.length < maxColumns) row.push("");
      rows.push(row);
    },
    getRange(row: number, column: number, count: number, width: number) {
      return {
        getValues: () => Array.from({ length: count }, (_, rowOffset) =>
          Array.from({ length: width }, (_, columnOffset) =>
            rows[row - 1 + rowOffset]?.[column - 1 + columnOffset] ?? "",
          ),
        ),
        setValues: (values: unknown[][]) => {
          values.forEach((valueRow, rowOffset) => {
            const target = rows[row - 1 + rowOffset];
            if (!target) throw new Error("row out of bounds");
            valueRow.forEach((value, columnOffset) => {
              target[column - 1 + columnOffset] = value;
            });
          });
        },
      };
    },
  };
}

async function loadContext({
  sheet = createSheet(),
  quota = 500,
  send = (_message: Mail) => {},
  triggerHandlers = ["actualizarBordadosWebDesdeConfig"],
}: {
  sheet?: ReturnType<typeof createSheet>;
  quota?: number;
  send?: (message: Mail) => void;
  triggerHandlers?: string[];
} = {}) {
  const source = await readFile(path.resolve("google-apps-script/InventoryTrials.gs"), "utf8");
  const sent: Mail[] = [];
  const createdTriggers: string[] = [];
  const ss = { getSheetByName: () => sheet };
  const context: Record<string, any> = {
    console,
    getOrCreateSheet_: () => sheet,
    LockService: {
      getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }),
    },
    MailApp: {
      getRemainingDailyQuota: () => quota,
      sendEmail: (message: Mail) => {
        sent.push(message);
        send(message);
      },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (name: string) =>
          name === "SPREADSHEET_ID" ? "spreadsheet" :
            name === "OWNER_EMAIL" ? "owner@example.invalid" : null,
      }),
    },
    SpreadsheetApp: { openById: () => ss },
    ScriptApp: {
      getProjectTriggers: () => triggerHandlers.map((handler) => ({
        getHandlerFunction: () => handler,
      })),
      newTrigger: (handler: string) => ({
        timeBased: () => ({
          everyMinutes: (minutes: number) => ({
            create: () => {
              assert.equal(minutes, 30);
              createdTriggers.push(handler);
            },
          }),
        }),
      }),
    },
    Session: { getScriptTimeZone: () => "Europe/Madrid" },
    Utilities: {
      formatDate: () => "20260826-120000",
      getUuid: () => "ABCDEF12-3456-4000-8000-123456789ABC",
    },
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return { context, sheet, ss, sent, createdTriggers };
}

test("extiende exclusivamente R:Y y conserva A:Q byte a byte", async () => {
  const sheet = createSheet([], 17);
  const before = JSON.stringify(sheet.rows[0].slice(0, 17));
  const { context } = await loadContext({ sheet });
  const result = context.ensureInventoryTrialEmailSchemaOnSheet_(sheet);

  assert.equal(result.legacyRows, 0);
  assert.equal(JSON.stringify(sheet.rows[0].slice(0, 17)), before);
  assert.deepEqual(sheet.rows[0].slice(17, 25), emailHeaders);
  assert.equal(sheet.getMaxColumns(), 25);
});

test("guarda la solicitud antes del correo y deja los estados iniciales pendientes", async () => {
  const sheet = createSheet([], 17);
  let observedRows = 0;
  const { context, ss, sent } = await loadContext({
    sheet,
    quota: 2,
    send: () => {
      observedRows = sheet.rows.length - 1;
      assert.equal(sheet.rows[1][17], "sending");
    },
  });
  const result = context.handleInventoryTrial_(
    ss, "BCF-SAVE-FIRST", "2026-08-26T10:00:00.000Z",
    "inventory_trial_request", { email: "persona@example.invalid" },
  );
  assert.equal(result.ok, true);
  assert.deepEqual(Array.from(sheet.rows[1].slice(17, 25)), ["pending", "", 0, "pending", "", 0, "", ""]);
  context.attemptInventoryTrialConfirmation_(ss, result.reference, true);

  assert.equal(observedRows, 1);
  assert.equal(sent.length, 1);
  assert.equal(sheet.rows[1][17], "sent");
  assert.equal(sheet.rows[1][19], 1);
  assert.ok(sheet.rows[1][18]);
  assert.equal(sheet.rows[1][16], "");
});

test("un duplicado no crea fila ni reenvía una confirmación ya sent", async () => {
  const sheet = createSheet([], 17);
  const { context, ss, sent } = await loadContext({ sheet, quota: 2 });
  const payload = { email: "persona@example.invalid", utm_source: "instagram" };
  const first = context.handleInventoryTrial_(ss, "BCF-FIRST", "2026-08-26T10:00:00.000Z", "inventory_trial_request", payload);
  context.attemptInventoryTrialConfirmation_(ss, first.reference, true);
  const duplicate = context.handleInventoryTrial_(ss, "BCF-DUP", "2026-08-26T10:05:00.000Z", "inventory_trial_request", payload);
  context.attemptInventoryTrialConfirmation_(ss, duplicate.reference, true);

  assert.equal(duplicate.duplicate, true);
  assert.equal(sheet.rows.length - 1, 1);
  assert.equal(sent.length, 1);
  assert.equal(sheet.rows[1][19], 1);
});

test("un fallo no pierde la fila, se recupera y respeta el máximo de tres intentos", async () => {
  const sheet = createSheet([trialRow(1)], 25);
  let failures = 0;
  const { context, ss, sent } = await loadContext({
    sheet,
    quota: 2,
    send: () => {
      if (failures < 2) {
        failures += 1;
        throw new Error("fallo =hostil persona@example.invalid");
      }
    },
  });
  const reference = String(sheet.rows[1][0]);
  assert.equal(context.attemptInventoryTrialConfirmation_(ss, reference, true).sent, false);
  assert.equal(sheet.rows[1][17], "failed");
  assert.match(String(sheet.rows[1][24]), /^'?fallo/);
  assert.doesNotMatch(String(sheet.rows[1][24]), /persona@/);
  assert.equal(context.attemptInventoryTrialConfirmation_(ss, reference, true).sent, false);
  assert.equal(context.attemptInventoryTrialConfirmation_(ss, reference, true).sent, true);
  assert.equal(sheet.rows[1][19], 3);
  assert.equal(context.attemptInventoryTrialConfirmation_(ss, reference, true).sent, false);
  assert.equal(sent.length, 3);
  assert.equal(sheet.rows.length - 1, 1);
});

test("cuota cero no cuenta intentos y una unidad queda reservada al resumen", async () => {
  const zeroSheet = createSheet([trialRow(1)], 25);
  const zero = await loadContext({ sheet: zeroSheet, quota: 0 });
  const zeroResult = zero.context.processInventoryTrialEmails_(zero.ss, "owner@example.invalid");
  assert.equal(zeroResult.confirmationAttempts, 0);
  assert.equal(zero.sent.length, 0);
  assert.equal(zeroSheet.rows[1][19], 0);

  const reserveSheet = createSheet([trialRow(2)], 25);
  const reserve = await loadContext({ sheet: reserveSheet, quota: 1 });
  const reserveResult = reserve.context.processInventoryTrialEmails_(reserve.ss, "owner@example.invalid");
  assert.equal(reserveResult.confirmationAttempts, 0);
  assert.equal(reserveResult.ownerSent, true);
  assert.equal(reserve.sent.length, 1);
  assert.match(reserve.sent[0].subject, /1 solicitudes nuevas/);
  assert.equal(reserveSheet.rows[1][17], "pending");
  assert.equal(reserveSheet.rows[1][20], "sent");
});

test("81 solicitudes producen 81 confirmaciones y un único resumen", async () => {
  const sheet = createSheet(Array.from({ length: 81 }, (_, index) => trialRow(index + 1)), 25);
  const { context, ss, sent } = await loadContext({ sheet, quota: 82 });
  const result = context.processInventoryTrialEmails_(ss, "owner@example.invalid");

  assert.equal(result.confirmationsSent, 81);
  assert.equal(result.ownerSent, true);
  assert.equal(result.ownerCount, 81);
  assert.equal(sent.filter((mail) => mail.subject.startsWith("Solicitud de prueba recibida")).length, 81);
  assert.equal(sent.filter((mail) => mail.subject.includes("solicitudes nuevas")).length, 1);
  assert.ok(sheet.rows.slice(1).every((row) => row[17] === "sent" && row[20] === "sent"));
});

test("dos claims concurrentes no pueden enviar dos veces", async () => {
  const sheet = createSheet([trialRow(1)], 25);
  const { context } = await loadContext({ sheet });
  const reference = String(sheet.rows[1][0]);
  const first = context.claimInventoryTrialConfirmation_(sheet, reference, new Date("2026-08-26T10:00:00Z"));
  const second = context.claimInventoryTrialConfirmation_(sheet, reference, new Date("2026-08-26T10:00:01Z"));
  assert.ok(first);
  assert.equal(second, null);

  const ownerWhileConfirmation = context.claimInventoryTrialOwnerSummary_(sheet, new Date("2026-08-26T10:00:01Z"));
  assert.equal(ownerWhileConfirmation, null);
});

test("recupera sending abandonado solo después de seis horas", async () => {
  const row = trialRow(1, { 17: "sending", 19: 1, 23: "2026-08-26T04:00:00.000Z" });
  const sheet = createSheet([row], 25);
  const { context } = await loadContext({ sheet });
  assert.equal(
    context.claimInventoryTrialConfirmation_(sheet, String(row[0]), new Date("2026-08-26T09:59:59.999Z")),
    null,
  );
  assert.ok(context.claimInventoryTrialConfirmation_(sheet, String(row[0]), new Date("2026-08-26T10:00:00.000Z")));
  assert.equal(sheet.rows[1][19], 2);
});

test("escapa HTML, diferencia waitlist/request y no añade contenido promocional", async () => {
  const { context } = await loadContext();
  for (const source of ["inventory_trial_waitlist", "inventory_trial_request"]) {
    const content = context.inventoryTrialConfirmationContent_(source, "<REF&>");
    assert.match(content.html, /&lt;REF&amp;&gt;/);
    assert.doesNotMatch(content.html, /<REF&>/);
    assert.match(content.plain, /24 horas empiezan en el primer acceso autenticado efectivo/);
    assert.doesNotMatch(content.plain + content.html, /descuento|oferta|publicidad|comprar/i);
  }
  assert.match(
    context.inventoryTrialConfirmationContent_("inventory_trial_waitlist", "REF").plain,
    /cuando puedas activarla/,
  );
  assert.match(
    context.inventoryTrialConfirmationContent_("inventory_trial_request", "REF").plain,
    /instrucciones necesarias para acceder/,
  );
});

test("el resumen escapa atribución y su fallo no altera confirmaciones enviadas", async () => {
  const row = trialRow(1, { 7: "<img src=x onerror=1>", 17: "sent", 18: "2026-08-26T10:00:00Z", 19: 1 });
  const sheet = createSheet([row], 25);
  const { context, ss } = await loadContext({
    sheet,
    quota: 1,
    send: () => { throw new Error("owner failed"); },
  });
  const result = context.attemptInventoryTrialOwnerSummary_(ss, "owner@example.invalid");
  assert.equal(result.sent, false);
  assert.equal(sheet.rows[1][17], "sent");
  assert.equal(sheet.rows[1][20], "failed");
  assert.equal(sheet.rows[1][22], 1);
  const content = context.inventoryTrialOwnerSummaryContent_([{
    reference: "REF", createdAt: "date", email: "x@example.invalid",
    source: "inventory_trial_request", consentMarketing: false,
    attribution: ["<img src=x onerror=1>"],
  }]);
  assert.match(content.html, /&lt;img/);
  assert.doesNotMatch(content.html, /<img/);
});

test("las filas legacy no se envían automáticamente y A:Q permanece intacto", async () => {
  const oldRow = trialRow(1).slice(0, 17);
  const sheet = createSheet([oldRow], 17);
  const before = JSON.stringify(sheet.rows[1].slice(0, 17));
  const { context, ss, sent } = await loadContext({ sheet, quota: 20 });
  const migration = context.ensureInventoryTrialEmailSchemaOnSheet_(sheet);
  const result = context.processInventoryTrialEmails_(ss, "owner@example.invalid");

  assert.equal(migration.legacyRows, 1);
  assert.equal(result.confirmationsSent, 0);
  assert.equal(result.ownerSent, false);
  assert.equal(sent.length, 0);
  assert.equal(JSON.stringify(sheet.rows[1].slice(0, 17)), before);
  assert.deepEqual(sheet.rows[1].slice(17, 25), ["legacy", "", 0, "legacy", "", 0, "", ""]);
});

test("Formula Injection queda neutralizada también en errores de correo", async () => {
  const { context } = await loadContext();
  for (const value of ["=cmd", "+cmd", "-cmd", "@cmd"]) {
    assert.equal(context.sanitizeInventoryTrialEmailError_({ message: value }), "'" + value);
  }
});

test("la instalación del trigger es idempotente y rechaza duplicados previos", async () => {
  const existing = await loadContext({
    triggerHandlers: ["actualizarBordadosWebDesdeConfig", "procesarCorreosTrialInventario"],
  });
  assert.equal(existing.context.installInventoryTrialEmailTrigger().triggerCount, 1);
  assert.equal(existing.createdTriggers.length, 0);

  const missing = await loadContext();
  missing.context.installInventoryTrialEmailTrigger();
  assert.deepEqual(missing.createdTriggers, ["procesarCorreosTrialInventario"]);

  const duplicate = await loadContext({
    triggerHandlers: ["procesarCorreosTrialInventario", "procesarCorreosTrialInventario"],
  });
  assert.throws(() => duplicate.context.installInventoryTrialEmailTrigger(), /más de un trigger/);
});

test("Código.gs aísla el correo del éxito de captación", async () => {
  const source = await readFile(path.resolve("google-apps-script/Código.gs"), "utf8");
  const branch = source.match(
    /if \(\s*type === "inventory_trial_waitlist"[\s\S]*?return json_\(\{ ok: true, reference: result\.reference \|\| trialReference \}\);/,
  )?.[0];
  assert.ok(branch);
  assert.ok(branch.indexOf("handleInventoryTrial_(") < branch.indexOf("attemptInventoryTrialConfirmation_("));
  assert.ok(branch.indexOf("try {") < branch.indexOf("attemptInventoryTrialConfirmation_("));
  assert.ok(branch.indexOf("catch (trialEmailError)") > branch.indexOf("attemptInventoryTrialConfirmation_("));
});
