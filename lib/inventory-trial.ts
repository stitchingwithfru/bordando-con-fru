export const INVENTORY_TRIAL_CUTOFF_ISO = "2026-09-01T00:00:00+02:00";
export const INVENTORY_TRIAL_CUTOFF_MS = Date.parse(INVENTORY_TRIAL_CUTOFF_ISO);
export const INVENTORY_TRIAL_PRIVACY_VERSION = "inventory-trial-v1-2026-08-25";

export type InventoryTrialSource =
  | "inventory_trial_waitlist"
  | "inventory_trial_request";

export function getInventoryTrialSource(
  now: number | Date = Date.now(),
): InventoryTrialSource {
  const timestamp = now instanceof Date ? now.getTime() : now;
  return timestamp < INVENTORY_TRIAL_CUTOFF_MS
    ? "inventory_trial_waitlist"
    : "inventory_trial_request";
}

export function isInventoryTrialSource(
  value: unknown,
): value is InventoryTrialSource {
  return (
    value === "inventory_trial_waitlist" ||
    value === "inventory_trial_request"
  );
}
