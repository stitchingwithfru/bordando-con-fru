var INVENTORY_TRIAL_SHEET_NAME_ = "Solicitudes trial Inventario";
var INVENTORY_ORDER_ATTRIBUTION_SHEET_NAME_ = "Atribución pedidos";
var INVENTORY_TRIAL_DEDUPLICATION_WINDOW_MS_ = 10 * 60 * 1000;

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

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) {
    return { ok: false, error: "El registro está ocupado. Inténtalo de nuevo." };
  }

  try {
    var sheet = getOrCreateSheet_(ss, INVENTORY_TRIAL_SHEET_NAME_, [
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
    ]);

    var duplicateReference = findRecentInventoryTrialDuplicate_(
      sheet,
      submittedAt,
      email,
      source,
      data,
    );
    if (duplicateReference) {
      return { ok: true, reference: duplicateReference, duplicate: true };
    }

    sheet.appendRow([
      reference,
      submittedAt,
      email,
      source,
      source === "inventory_trial_waitlist",
      data.consent_marketing === true,
      String(data.privacy_notice_version || ""),
      String(data.utm_source || ""),
      String(data.utm_medium || ""),
      String(data.utm_campaign || ""),
      String(data.utm_content || ""),
      String(data.ref || ""),
      String(data.page_url || ""),
      "pending",
      "",
      "",
      "",
    ]);

    return { ok: true, reference: reference, duplicate: false };
  } finally {
    lock.releaseLock();
  }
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
      Boolean(row[5]) === (data.consent_marketing === true) &&
      String(row[6] || "") === String(data.privacy_notice_version || "") &&
      String(row[7] || "") === String(data.utm_source || "") &&
      String(row[8] || "") === String(data.utm_medium || "") &&
      String(row[9] || "") === String(data.utm_campaign || "") &&
      String(row[10] || "") === String(data.utm_content || "") &&
      String(row[11] || "") === String(data.ref || "") &&
      String(row[12] || "") === String(data.page_url || "")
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
    String(attribution.utm_source || ""),
    String(attribution.utm_medium || ""),
    String(attribution.utm_campaign || ""),
    String(attribution.utm_content || ""),
    String(attribution.ref || ""),
    String(attribution.landing || ""),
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

  sheet.appendRow([reference, submittedAt].concat(values));
  return { ok: true, saved: true };
}
