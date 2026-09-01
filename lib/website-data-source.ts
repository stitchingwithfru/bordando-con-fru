import type { WebsiteData } from "./phase1-data";

type WebsiteDataSnapshotRow = Readonly<{ payload: unknown }>;
type SupabaseReadError = Readonly<{ message: string }>;

const WEBSITE_DATA_KEYS = [
  "currentReading",
  "currentReadings",
  "nextReading",
  "previousReadings",
  "recommendedReadings",
  "productNews",
  "clubStatus",
  "myReadings",
  "readingChallenge",
  "bordadoResumen",
  "bordadoMesActual",
  "bordadoWips",
  "sals",
  "salDisenos",
] as const;

const ARRAY_KEYS = [
  "currentReadings",
  "previousReadings",
  "recommendedReadings",
  "productNews",
  "myReadings",
  "bordadoMesActual",
  "bordadoWips",
  "sals",
  "salDisenos",
] as const;

const NULLABLE_OBJECT_KEYS = ["currentReading", "nextReading", "bordadoResumen"] as const;
const OBJECT_KEYS = ["clubStatus", "readingChallenge"] as const;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateWebsiteDataPayload(payload: unknown): WebsiteData {
  if (!isObject(payload)) {
    throw new Error("El payload de Supabase no es un objeto WebsiteData válido.");
  }

  for (const key of WEBSITE_DATA_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(payload, key)) {
      throw new Error(`El payload de Supabase no contiene la propiedad superior ${key}.`);
    }
  }

  for (const key of ARRAY_KEYS) {
    if (!Array.isArray(payload[key])) {
      throw new Error(`El payload de Supabase requiere un array en ${key}.`);
    }
  }

  for (const key of NULLABLE_OBJECT_KEYS) {
    if (payload[key] !== null && !isObject(payload[key])) {
      throw new Error(`El payload de Supabase requiere un objeto o null en ${key}.`);
    }
  }

  for (const key of OBJECT_KEYS) {
    if (!isObject(payload[key])) {
      throw new Error(`El payload de Supabase requiere un objeto en ${key}.`);
    }
  }

  return payload as WebsiteData;
}

export function resolveWebsiteDataFromSupabaseResult(
  rows: readonly WebsiteDataSnapshotRow[] | null,
  error: SupabaseReadError | null,
): WebsiteData {
  if (error) {
    throw new Error(`No se pudieron obtener los datos públicos desde Supabase: ${error.message}`);
  }

  if (!rows || rows.length === 0) {
    throw new Error("Supabase no devolvió ningún snapshot activo de WebsiteData.");
  }

  if (rows.length !== 1) {
    throw new Error(`Supabase devolvió ${rows.length} snapshots activos; se esperaba exactamente uno.`);
  }

  return validateWebsiteDataPayload(rows[0].payload);
}
