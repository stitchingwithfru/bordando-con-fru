var INVENTORY_TRIAL_SHEET_NAME_ = "Solicitudes trial Inventario";
var INVENTORY_ORDER_ATTRIBUTION_SHEET_NAME_ = "Atribución pedidos";
var INVENTORY_TRIAL_DEDUPLICATION_WINDOW_MS_ = 10 * 60 * 1000;
var INVENTORY_TRIAL_LOCK_TIMEOUT_MS_ = 5 * 1000;
var INVENTORY_ATTRIBUTION_MAX_LENGTH_ = 160;
var INVENTORY_PAGE_URL_MAX_LENGTH_ = 500;
var INVENTORY_TRIAL_PRIVACY_NOTICE_VERSION_ = "inventory-trial-v1-2026-08-25";
var INVENTORY_TRIAL_EMAIL_MAX_ATTEMPTS_ = 3;
var INVENTORY_TRIAL_EMAIL_BATCH_LIMIT_ = 100;
var INVENTORY_TRIAL_EMAIL_SENDING_STALE_MS_ = 6 * 60 * 60 * 1000;
var INVENTORY_TRIAL_EMAIL_ERROR_MAX_LENGTH_ = 240;

var INVENTORY_TRIAL_BASE_HEADERS_ = [
  "reference",
  "created_at",
  "email",
  "source",
  "consent_launch_notice",
  "consent_marketing",
  "privacy_notice_version",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "ref",
  "page_url",
  "status",
  "processed_at",
  "notes",
  "trial_license_id",
];

var INVENTORY_TRIAL_EMAIL_HEADERS_ = [
  "confirmation_email_status",
  "confirmation_email_sent_at",
  "confirmation_email_attempts",
  "owner_notification_status",
  "owner_notification_sent_at",
  "owner_notification_attempts",
  "email_last_attempt_at",
  "email_last_error",
];

function inventoryTrialHeaders_() {
  return INVENTORY_TRIAL_BASE_HEADERS_.concat(INVENTORY_TRIAL_EMAIL_HEADERS_);
}

function handleInventoryTrial_(ss, reference, submittedAt, source, data) {
  if (!isAllowedInventoryTrialSource_(source)) {
    return { ok: false, error: "Origen de solicitud de trial no válido." };
  }

  if (data.source && data.source !== source) {
    return { ok: false, error: "El origen de la solicitud no coincide con el tipo recibido." };
  }

  var email = String(data.email || "").trim().toLowerCase();
  if (!isInventoryTrialEmail_(email)) {
    return { ok: false, error: "Email de solicitud de trial no válido." };
  }

  var normalizedData = {
    consent_marketing: data.consent_marketing === true,
    privacy_notice_version: INVENTORY_TRIAL_PRIVACY_NOTICE_VERSION_,
    utm_source: normalizeInventoryUserText_(data.utm_source, INVENTORY_ATTRIBUTION_MAX_LENGTH_),
    utm_medium: normalizeInventoryUserText_(data.utm_medium, INVENTORY_ATTRIBUTION_MAX_LENGTH_),
    utm_campaign: normalizeInventoryUserText_(data.utm_campaign, INVENTORY_ATTRIBUTION_MAX_LENGTH_),
    utm_content: normalizeInventoryUserText_(data.utm_content, INVENTORY_ATTRIBUTION_MAX_LENGTH_),
    ref: normalizeInventoryUserText_(data.ref, INVENTORY_ATTRIBUTION_MAX_LENGTH_),
    page_url: sanitizeInventoryPageUrl_(data.page_url),
  };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(INVENTORY_TRIAL_LOCK_TIMEOUT_MS_)) {
    return { ok: false, error: "El registro está ocupado. Inténtalo de nuevo." };
  }

  try {
    var sheet = getOrCreateSheet_(ss, INVENTORY_TRIAL_SHEET_NAME_, inventoryTrialHeaders_());
    ensureInventoryTrialEmailSchemaOnSheet_(sheet);

    var duplicateReference = findRecentInventoryTrialDuplicate_(
      sheet,
      submittedAt,
      email,
      source,
      normalizedData,
    );
    if (duplicateReference) {
      return { ok: true, reference: duplicateReference, duplicate: true };
    }

    appendInventorySheetSafeRow_(sheet, [
      reference,
      submittedAt,
      email,
      source,
      source === "inventory_trial_waitlist",
      normalizedData.consent_marketing,
      normalizedData.privacy_notice_version,
      normalizedData.utm_source,
      normalizedData.utm_medium,
      normalizedData.utm_campaign,
      normalizedData.utm_content,
      normalizedData.ref,
      normalizedData.page_url,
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

    return { ok: true, reference: reference, duplicate: false };
  } finally {
    lock.releaseLock();
  }
}

function ensureInventoryTrialEmailSchemaOnSheet_(sheet) {
  var baseHeaders = sheet.getRange(1, 1, 1, INVENTORY_TRIAL_BASE_HEADERS_.length).getValues()[0];
  for (var baseIndex = 0; baseIndex < INVENTORY_TRIAL_BASE_HEADERS_.length; baseIndex += 1) {
    if (String(baseHeaders[baseIndex] || "") !== INVENTORY_TRIAL_BASE_HEADERS_[baseIndex]) {
      throw new Error("La cabecera A:Q de solicitudes trial no coincide con el contrato esperado.");
    }
  }

  if (typeof sheet.getMaxColumns === "function" && sheet.getMaxColumns() < 25) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), 25 - sheet.getMaxColumns());
  }

  var emailHeaders = sheet.getRange(1, 18, 1, INVENTORY_TRIAL_EMAIL_HEADERS_.length).getValues()[0];
  var headersAreBlank = emailHeaders.every(function (value) { return String(value || "") === ""; });
  if (headersAreBlank) {
    sheet.getRange(1, 18, 1, INVENTORY_TRIAL_EMAIL_HEADERS_.length).setValues([
      INVENTORY_TRIAL_EMAIL_HEADERS_.slice(),
    ]);
  } else {
    for (var emailHeaderIndex = 0; emailHeaderIndex < INVENTORY_TRIAL_EMAIL_HEADERS_.length; emailHeaderIndex += 1) {
      if (String(emailHeaders[emailHeaderIndex] || "") !== INVENTORY_TRIAL_EMAIL_HEADERS_[emailHeaderIndex]) {
        throw new Error("La cabecera R:Y de solicitudes trial no coincide con el contrato esperado.");
      }
    }
  }

  var dataRowCount = Math.max(0, sheet.getLastRow() - 1);
  if (dataRowCount === 0) return { legacyRows: 0 };

  var emailStateRange = sheet.getRange(2, 18, dataRowCount, INVENTORY_TRIAL_EMAIL_HEADERS_.length);
  var emailStateRows = emailStateRange.getValues();
  var legacyRows = 0;
  var changed = false;

  for (var rowIndex = 0; rowIndex < emailStateRows.length; rowIndex += 1) {
    var row = emailStateRows[rowIndex];
    var blank = row.every(function (value) { return String(value || "") === ""; });
    if (!blank) continue;
    emailStateRows[rowIndex] = ["legacy", "", 0, "legacy", "", 0, "", ""];
    legacyRows += 1;
    changed = true;
  }

  if (changed) emailStateRange.setValues(emailStateRows);
  return { legacyRows: legacyRows };
}

function migrateInventoryTrialEmailColumns() {
  var props = PropertiesService.getScriptProperties();
  var spreadsheetId = props.getProperty("SPREADSHEET_ID");
  if (!spreadsheetId) throw new Error("Falta SPREADSHEET_ID.");

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(INVENTORY_TRIAL_LOCK_TIMEOUT_MS_)) {
    throw new Error("No se pudo adquirir el bloqueo para migrar las columnas trial.");
  }

  try {
    var ss = SpreadsheetApp.openById(spreadsheetId);
    var sheet = ss.getSheetByName(INVENTORY_TRIAL_SHEET_NAME_);
    if (!sheet) throw new Error("No existe la pestaña de solicitudes trial.");
    return ensureInventoryTrialEmailSchemaOnSheet_(sheet);
  } finally {
    lock.releaseLock();
  }
}

function sanitizeInventoryTrialEmailError_(error) {
  var message = error && error.message ? error.message : String(error || "Error de correo desconocido.");
  return inventorySheetSafeText_(message
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, " ")
    .replace(/[^\s@]+@[^\s@]+/g, "[email oculto]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, INVENTORY_TRIAL_EMAIL_ERROR_MAX_LENGTH_));
}

function inventoryTrialEmailStatus_(value) {
  var status = inventoryComparableSheetText_(value);
  return ["legacy", "pending", "sending", "sent", "failed"].indexOf(status) >= 0
    ? status
    : "";
}

function inventoryTrialEmailAttemptable_(status, attempts, lastAttempt, now) {
  if (status === "pending" || status === "failed") {
    return attempts < INVENTORY_TRIAL_EMAIL_MAX_ATTEMPTS_;
  }
  if (status !== "sending" || attempts >= INVENTORY_TRIAL_EMAIL_MAX_ATTEMPTS_) return false;
  var lastAttemptTime = new Date(lastAttempt).getTime();
  return !isFinite(lastAttemptTime) || now.getTime() - lastAttemptTime >= INVENTORY_TRIAL_EMAIL_SENDING_STALE_MS_;
}

function findInventoryTrialRowByReference_(sheet, reference) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  var references = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var index = references.length - 1; index >= 0; index -= 1) {
    if (inventoryComparableSheetText_(references[index][0]) === reference) return index + 2;
  }
  return 0;
}

function claimInventoryTrialConfirmation_(sheet, reference, now) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(INVENTORY_TRIAL_LOCK_TIMEOUT_MS_)) return null;

  try {
    ensureInventoryTrialEmailSchemaOnSheet_(sheet);
    var rowNumber = reference
      ? findInventoryTrialRowByReference_(sheet, reference)
      : 0;
    var lastRow = sheet.getLastRow();
    var candidateRows = rowNumber ? [rowNumber] : [];
    if (!rowNumber) {
      for (var candidate = 2; candidate <= lastRow; candidate += 1) candidateRows.push(candidate);
    }

    for (var index = 0; index < candidateRows.length; index += 1) {
      var candidateRow = candidateRows[index];
      var values = sheet.getRange(candidateRow, 1, 1, 25).getValues()[0];
      var status = inventoryTrialEmailStatus_(values[17]);
      if (inventoryTrialEmailStatus_(values[20]) === "sending") continue;
      var attempts = Number(values[19] || 0);
      if (!inventoryTrialEmailAttemptable_(status, attempts, values[23], now)) continue;
      if (!isAllowedInventoryTrialSource_(inventoryComparableSheetText_(values[3]))) continue;
      if (!isInventoryTrialEmail_(String(values[2] || "").toLowerCase())) continue;

      var claimAt = now.toISOString();
      sheet.getRange(candidateRow, 18, 1, 8).setValues([[
        "sending",
        values[18] || "",
        attempts + 1,
        values[20],
        values[21],
        values[22],
        claimAt,
        "",
      ]]);

      return {
        rowNumber: candidateRow,
        reference: inventoryComparableSheetText_(values[0]),
        email: String(values[2] || "").toLowerCase(),
        source: inventoryComparableSheetText_(values[3]),
        claimAt: claimAt,
      };
    }
    return null;
  } finally {
    lock.releaseLock();
  }
}

function finishInventoryTrialConfirmation_(sheet, claim, sent, error, now) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(INVENTORY_TRIAL_LOCK_TIMEOUT_MS_)) {
    throw new Error("No se pudo guardar el resultado del correo trial.");
  }

  try {
    var values = sheet.getRange(claim.rowNumber, 18, 1, 8).getValues()[0];
    if (inventoryTrialEmailStatus_(values[0]) !== "sending" || String(values[6] || "") !== claim.claimAt) {
      return false;
    }
    values[0] = sent ? "sent" : "failed";
    if (sent) values[1] = now.toISOString();
    values[6] = now.toISOString();
    values[7] = sent ? "" : sanitizeInventoryTrialEmailError_(error);
    sheet.getRange(claim.rowNumber, 18, 1, 8).setValues([values]);
    return true;
  } finally {
    lock.releaseLock();
  }
}

function inventoryTrialConfirmationContent_(source, reference) {
  var accessText = source === "inventory_trial_waitlist"
    ? "Recibirás las instrucciones cuando puedas activarla."
    : "Recibirás las instrucciones necesarias para acceder.";
  var plain = [
    "Hola,",
    "",
    "Hemos recibido tu solicitud de prueba de Inventario Profesional.",
    "La prueba todavía no ha comenzado.",
    accessText,
    "Las 24 horas empiezan en el primer acceso autenticado efectivo, no al enviar esta solicitud.",
    "Referencia: " + reference,
    "",
    "Gracias.",
  ].join("\n");
  var html = [
    "<p>Hola,</p>",
    "<p>Hemos recibido tu solicitud de prueba de Inventario Profesional.</p>",
    "<p>La prueba todavía no ha comenzado.</p>",
    "<p>" + escapeInventoryTrialHtml_(accessText) + "</p>",
    "<p>Las 24 horas empiezan en el primer acceso autenticado efectivo, no al enviar esta solicitud.</p>",
    "<p><strong>Referencia:</strong> " + escapeInventoryTrialHtml_(reference) + "</p>",
    "<p>Gracias.</p>",
  ].join("");
  return { plain: plain, html: html };
}

function escapeInventoryTrialHtml_(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sendInventoryTrialConfirmation_(claim) {
  var content = inventoryTrialConfirmationContent_(claim.source, claim.reference);
  MailApp.sendEmail({
    to: claim.email,
    subject: "Solicitud de prueba recibida · Inventario Profesional · " + claim.reference,
    body: content.plain,
    htmlBody: content.html,
  });
}

function attemptInventoryTrialConfirmation_(ss, reference, preserveOwnerQuota) {
  var quota = Number(MailApp.getRemainingDailyQuota() || 0);
  if (quota <= (preserveOwnerQuota === false ? 0 : 1)) {
    return { sent: false, pending: true, reason: "quota" };
  }

  var sheet = ss.getSheetByName(INVENTORY_TRIAL_SHEET_NAME_);
  if (!sheet) return { sent: false, pending: false, reason: "missing_sheet" };
  var claim = claimInventoryTrialConfirmation_(sheet, reference, new Date());
  if (!claim) return { sent: false, pending: false, reason: "not_attemptable" };

  try {
    sendInventoryTrialConfirmation_(claim);
    finishInventoryTrialConfirmation_(sheet, claim, true, null, new Date());
    return { sent: true, reference: claim.reference };
  } catch (error) {
    finishInventoryTrialConfirmation_(sheet, claim, false, error, new Date());
    return { sent: false, pending: true, reason: "send_failed" };
  }
}

function claimInventoryTrialOwnerSummary_(sheet, now) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(INVENTORY_TRIAL_LOCK_TIMEOUT_MS_)) return null;

  try {
    ensureInventoryTrialEmailSchemaOnSheet_(sheet);
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return null;
    var rows = sheet.getRange(2, 1, lastRow - 1, 25).getValues();
    var claims = [];
    var claimAt = now.toISOString();

    for (var index = 0; index < rows.length; index += 1) {
      var row = rows[index];
      var status = inventoryTrialEmailStatus_(row[20]);
      if (inventoryTrialEmailStatus_(row[17]) === "sending") continue;
      var attempts = Number(row[22] || 0);
      if (!inventoryTrialEmailAttemptable_(status, attempts, row[23], now)) continue;
      var rowNumber = index + 2;
      sheet.getRange(rowNumber, 21, 1, 5).setValues([[
        "sending",
        row[21] || "",
        attempts + 1,
        claimAt,
        "",
      ]]);
      claims.push({
        rowNumber: rowNumber,
        claimAt: claimAt,
        reference: inventoryComparableSheetText_(row[0]),
        createdAt: row[1],
        email: String(row[2] || ""),
        source: inventoryComparableSheetText_(row[3]),
        consentMarketing: Boolean(row[5]),
        attribution: row.slice(7, 13).map(inventoryComparableSheetText_),
      });
    }
    return claims.length ? claims : null;
  } finally {
    lock.releaseLock();
  }
}

function inventoryTrialOwnerSummaryContent_(claims) {
  var plainLines = ["Nuevas solicitudes de prueba de Inventario Profesional: " + claims.length, ""];
  var htmlRows = [];
  claims.forEach(function (claim) {
    var attributionText = claim.attribution.filter(Boolean).join(" · ") || "Sin atribución";
    plainLines.push([
      "Referencia: " + claim.reference,
      "Fecha: " + claim.createdAt,
      "Email: " + claim.email,
      "Origen: " + claim.source,
      "Marketing: " + (claim.consentMarketing ? "Sí" : "No"),
      "Atribución: " + attributionText,
      "",
    ].join("\n"));
    htmlRows.push([
      "<li>",
      "<strong>Referencia:</strong> " + escapeInventoryTrialHtml_(claim.reference) + "<br>",
      "<strong>Fecha:</strong> " + escapeInventoryTrialHtml_(claim.createdAt) + "<br>",
      "<strong>Email:</strong> " + escapeInventoryTrialHtml_(claim.email) + "<br>",
      "<strong>Origen:</strong> " + escapeInventoryTrialHtml_(claim.source) + "<br>",
      "<strong>Marketing:</strong> " + (claim.consentMarketing ? "Sí" : "No") + "<br>",
      "<strong>Atribución:</strong> " + escapeInventoryTrialHtml_(attributionText),
      "</li>",
    ].join(""));
  });
  return {
    plain: plainLines.join("\n"),
    html: "<p>Nuevas solicitudes de prueba de Inventario Profesional: <strong>" + claims.length + "</strong></p><ul>" + htmlRows.join("") + "</ul>",
  };
}

function finishInventoryTrialOwnerSummary_(sheet, claims, sent, error, now) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(INVENTORY_TRIAL_LOCK_TIMEOUT_MS_)) {
    throw new Error("No se pudo guardar el resultado del resumen trial.");
  }

  try {
    claims.forEach(function (claim) {
      var values = sheet.getRange(claim.rowNumber, 21, 1, 5).getValues()[0];
      if (inventoryTrialEmailStatus_(values[0]) !== "sending" || String(values[3] || "") !== claim.claimAt) return;
      values[0] = sent ? "sent" : "failed";
      if (sent) values[1] = now.toISOString();
      values[3] = now.toISOString();
      values[4] = sent ? "" : sanitizeInventoryTrialEmailError_(error);
      sheet.getRange(claim.rowNumber, 21, 1, 5).setValues([values]);
    });
  } finally {
    lock.releaseLock();
  }
}

function attemptInventoryTrialOwnerSummary_(ss, ownerEmail) {
  if (!ownerEmail || Number(MailApp.getRemainingDailyQuota() || 0) < 1) {
    return { sent: false, pending: true, reason: "quota_or_owner" };
  }
  var sheet = ss.getSheetByName(INVENTORY_TRIAL_SHEET_NAME_);
  if (!sheet) return { sent: false, pending: false, reason: "missing_sheet" };
  var claims = claimInventoryTrialOwnerSummary_(sheet, new Date());
  if (!claims) return { sent: false, pending: false, reason: "nothing_pending" };
  var content = inventoryTrialOwnerSummaryContent_(claims);

  try {
    MailApp.sendEmail({
      to: ownerEmail,
      subject: claims.length + " solicitudes nuevas · Inventario Profesional",
      body: content.plain,
      htmlBody: content.html,
    });
    finishInventoryTrialOwnerSummary_(sheet, claims, true, null, new Date());
    return { sent: true, count: claims.length };
  } catch (error) {
    finishInventoryTrialOwnerSummary_(sheet, claims, false, error, new Date());
    return { sent: false, pending: true, reason: "send_failed", count: claims.length };
  }
}

function processInventoryTrialEmails_(ss, ownerEmail) {
  var initialQuota = Math.max(0, Number(MailApp.getRemainingDailyQuota() || 0));
  var confirmationCapacity = Math.max(0, Math.min(
    INVENTORY_TRIAL_EMAIL_BATCH_LIMIT_,
    initialQuota - 1
  ));
  var confirmationAttempts = 0;
  var confirmationsSent = 0;

  for (var index = 0; index < confirmationCapacity; index += 1) {
    var sheet = ss.getSheetByName(INVENTORY_TRIAL_SHEET_NAME_);
    if (!sheet) break;
    var claim = claimInventoryTrialConfirmation_(sheet, "", new Date());
    if (!claim) break;
    confirmationAttempts += 1;
    try {
      sendInventoryTrialConfirmation_(claim);
      finishInventoryTrialConfirmation_(sheet, claim, true, null, new Date());
      confirmationsSent += 1;
    } catch (error) {
      finishInventoryTrialConfirmation_(sheet, claim, false, error, new Date());
    }
  }

  var ownerResult = initialQuota - confirmationAttempts >= 1
    ? attemptInventoryTrialOwnerSummary_(ss, ownerEmail)
    : { sent: false, pending: true, reason: "quota" };
  return {
    quota: initialQuota,
    confirmationAttempts: confirmationAttempts,
    confirmationsSent: confirmationsSent,
    ownerSent: ownerResult.sent === true,
    ownerCount: ownerResult.count || 0,
  };
}

function procesarCorreosTrialInventario() {
  var props = PropertiesService.getScriptProperties();
  var spreadsheetId = props.getProperty("SPREADSHEET_ID");
  var ownerEmail = props.getProperty("OWNER_EMAIL");
  if (!spreadsheetId || !ownerEmail) throw new Error("Falta configuración para procesar correos trial.");
  return processInventoryTrialEmails_(SpreadsheetApp.openById(spreadsheetId), ownerEmail);
}

function installInventoryTrialEmailTrigger() {
  var handler = "procesarCorreosTrialInventario";
  var matching = ScriptApp.getProjectTriggers().filter(function (trigger) {
    return trigger.getHandlerFunction() === handler;
  });
  if (matching.length > 1) throw new Error("Existe más de un trigger de correos trial.");
  if (matching.length === 0) {
    ScriptApp.newTrigger(handler).timeBased().everyMinutes(30).create();
  }
  return { triggerCount: 1 };
}

function normalizeInventoryUserText_(value, maxLength) {
  if (typeof value !== "string") return "";

  return value
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, "")
    .trim()
    .slice(0, maxLength);
}

function inventorySheetSafeText_(value) {
  var text = String(value || "");
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function appendInventorySheetSafeRow_(sheet, values) {
  sheet.appendRow(values.map(function (value) {
    return typeof value === "string" ? inventorySheetSafeText_(value) : value;
  }));
}

function createInventoryTrialReference_() {
  var timestamp = Utilities.formatDate(
    new Date(),
    Session.getScriptTimeZone(),
    "yyyyMMdd-HHmmss"
  );
  var suffix = Utilities.getUuid().replace(/-/g, "").slice(0, 12).toUpperCase();
  return "BCF-" + timestamp + "-" + suffix;
}

function inventoryComparableSheetText_(value) {
  var text = String(value || "");
  return /^'[=+\-@]/.test(text) ? text.slice(1) : text;
}

function sanitizeInventoryPageUrl_(value) {
  var text = normalizeInventoryUserText_(value, INVENTORY_PAGE_URL_MAX_LENGTH_);
  if (!text) return "";

  if (/^\/(?!\/)/.test(text)) return text;
  if (/^https:\/\/(?:www\.)?stitchingwithfru\.com(?:[\/?#]|$)/i.test(text)) {
    return text;
  }

  return "";
}

function sanitizeInventoryLanding_(value) {
  var text = normalizeInventoryUserText_(value, INVENTORY_PAGE_URL_MAX_LENGTH_);
  return /^\/(?!\/)/.test(text) ? text : "";
}

function isAllowedInventoryTrialSource_(source) {
  return (
    source === "inventory_trial_waitlist" ||
    source === "inventory_trial_request"
  );
}

function isInventoryTrialEmail_(email) {
  return (
    email.length > 3 &&
    email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
}

function findRecentInventoryTrialDuplicate_(sheet, submittedAt, email, source, data) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return "";

  var firstRow = Math.max(2, lastRow - 99);
  var rowCount = lastRow - firstRow + 1;
  var rows = sheet.getRange(firstRow, 1, rowCount, 17).getValues();
  var submittedTime = new Date(submittedAt).getTime();

  if (!isFinite(submittedTime)) submittedTime = new Date().getTime();

  for (var index = rows.length - 1; index >= 0; index -= 1) {
    var row = rows[index];
    var rowTime = new Date(row[1]).getTime();
    if (
      !isFinite(rowTime) ||
      Math.abs(submittedTime - rowTime) > INVENTORY_TRIAL_DEDUPLICATION_WINDOW_MS_
    ) {
      continue;
    }

    if (
      String(row[2] || "").toLowerCase() === email &&
      String(row[3] || "") === source &&
      Boolean(row[5]) === data.consent_marketing &&
      inventoryComparableSheetText_(row[6]) === data.privacy_notice_version &&
      inventoryComparableSheetText_(row[7]) === data.utm_source &&
      inventoryComparableSheetText_(row[8]) === data.utm_medium &&
      inventoryComparableSheetText_(row[9]) === data.utm_campaign &&
      inventoryComparableSheetText_(row[10]) === data.utm_content &&
      inventoryComparableSheetText_(row[11]) === data.ref &&
      inventoryComparableSheetText_(row[12]) === data.page_url
    ) {
      return String(row[0] || "");
    }
  }

  return "";
}

function saveInventoryOrderAttribution_(ss, reference, submittedAt, data) {
  var attribution = data && data.attribution;
  if (!attribution || typeof attribution !== "object" || Array.isArray(attribution)) {
    return { ok: true, saved: false };
  }

  var values = [
    normalizeInventoryUserText_(attribution.utm_source, INVENTORY_ATTRIBUTION_MAX_LENGTH_),
    normalizeInventoryUserText_(attribution.utm_medium, INVENTORY_ATTRIBUTION_MAX_LENGTH_),
    normalizeInventoryUserText_(attribution.utm_campaign, INVENTORY_ATTRIBUTION_MAX_LENGTH_),
    normalizeInventoryUserText_(attribution.utm_content, INVENTORY_ATTRIBUTION_MAX_LENGTH_),
    normalizeInventoryUserText_(attribution.ref, INVENTORY_ATTRIBUTION_MAX_LENGTH_),
    sanitizeInventoryLanding_(attribution.landing),
  ];

  if (!values.some(function (value) { return Boolean(value); })) {
    return { ok: true, saved: false };
  }

  var sheet = getOrCreateSheet_(ss, INVENTORY_ORDER_ATTRIBUTION_SHEET_NAME_, [
    "reference",
    "created_at",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "ref",
    "landing",
  ]);

  appendInventorySheetSafeRow_(sheet, [reference, submittedAt].concat(values));
  return { ok: true, saved: true };
}
