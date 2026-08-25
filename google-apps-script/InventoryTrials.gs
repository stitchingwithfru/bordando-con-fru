var INVENTORY_TRIAL_SHEET_NAME_ = "Solicitudes trial Inventario";
var INVENTORY_ORDER_ATTRIBUTION_SHEET_NAME_ = "Atribución pedidos";
var INVENTORY_TRIAL_DEDUPLICATION_WINDOW_MS_ = 10 * 60 * 1000;
var INVENTORY_TRIAL_LOCK_TIMEOUT_MS_ = 5 * 1000;
var INVENTORY_ATTRIBUTION_MAX_LENGTH_ = 160;
var INVENTORY_PAGE_URL_MAX_LENGTH_ = 500;
var INVENTORY_TRIAL_PRIVACY_NOTICE_VERSION_ = "inventory-trial-v1-2026-08-25";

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
    ]);

    return { ok: true, reference: reference, duplicate: false };
  } finally {
    lock.releaseLock();
  }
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
