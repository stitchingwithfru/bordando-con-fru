export function sanitizeInventoryOrderAttribution(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const attribution = value as Record<string, unknown>;
  const clean = (key: string, maxLength = 160) =>
    typeof attribution[key] === "string"
      ? attribution[key]
          .replace(/[\u0000-\u001F\u007F-\u009F]/g, "")
          .trim()
          .slice(0, maxLength)
      : "";
  const landing = clean("landing", 500);

  const sanitized = {
    utm_source: clean("utm_source"),
    utm_medium: clean("utm_medium"),
    utm_campaign: clean("utm_campaign"),
    utm_content: clean("utm_content"),
    ref: clean("ref"),
    landing: landing.startsWith("/") && !landing.startsWith("//") ? landing : "",
  };

  return Object.values(sanitized).some(Boolean) ? sanitized : null;
}
