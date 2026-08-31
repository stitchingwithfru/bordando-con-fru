import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { WebsiteData } from "@/lib/phase1-data";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  analyzeWebsiteData,
  canonicalizeJson,
  sha256Hex,
  type WebsiteDataValidationReport,
} from "@/scripts/website-data/website-data.mjs";

const ACTOR_SYSTEM = "public_personal_reading_progress";
const MANAGED_PATHS = ["myReadings", "readingChallenge"] as const;
const UUID_V7_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const IDEMPOTENCY_FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

type PersonalReadingState = "leyendo" | "pausado" | "terminado" | "abandonado";
type PersonalReadingFormat = "fisico" | "digital";

type PersonalReading = {
  id: string;
  publicId: string;
  title: string;
  author: string;
  coverUrl: string;
  localCoverPath: string | null;
  goodreadsUrl: string;
  genres: string[];
  format: PersonalReadingFormat;
  totalPages: number | null;
  startsOn: string;
  endsOn: string | null;
  state: PersonalReadingState;
  visible: boolean;
  sortOrder: number;
  rowVersion: number;
};

type PersonalProgress = {
  readingId: string;
  observedAt: string;
  pageValue: number | null;
  percentageValue: number | null;
  resultingState: PersonalReadingState;
  note: string;
  requestId: string;
};

type PersonalSettings = {
  year: number;
  goal: number;
};

type PersonalDomain = {
  readings: PersonalReading[];
  progress: PersonalProgress[];
  settings: PersonalSettings;
};

type ActiveSnapshot = {
  id: string;
  version: number;
  sourceChecksum: string;
  payload: unknown;
};

type AuthoritativeState = {
  domain: PersonalDomain;
  active: ActiveSnapshot;
};

export type ReadingProgressInput = {
  publicReadingId: string;
  pageValue: unknown;
  percentageValue: unknown;
  resultingState: unknown;
  note: unknown;
  idempotencyKey: string;
};

type PersonalProjection = Pick<WebsiteData, "myReadings" | "readingChallenge">;

type RpcArguments = {
  p_reading_id: string;
  p_observed_at: string;
  p_page_value: number | null;
  p_percentage_value: number | null;
  p_resulting_state: PersonalReadingState;
  p_note: string;
  p_final_date: string | null;
  p_actor_system: typeof ACTOR_SYSTEM;
  p_progress_request_id: string;
  p_expected_base_snapshot_id: string;
  p_expected_base_version: number;
  p_expected_base_checksum: string;
  p_candidate_payload: WebsiteData;
  p_candidate_checksum: string;
  p_personal_observation: PersonalProjection;
  p_personal_fingerprint: string;
  p_managed_paths: string[];
  p_request_id: string;
  p_validation_report: WebsiteDataValidationReport;
};

type ProgressDependencies = {
  readState(): Promise<AuthoritativeState>;
  invokeRpc(arguments_: RpcArguments): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
};

export class PersonalReadingProgressError extends Error {
  constructor(
    public readonly code: "invalid" | "not-found" | "conflict" | "unavailable",
    message: string,
  ) {
    super(message);
    this.name = "PersonalReadingProgressError";
  }
}

function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new PersonalReadingProgressError("unavailable", "Supabase devolvió datos personales no válidos.");
  }
  return value as Record<string, unknown>;
}

function text(row: Record<string, unknown>, key: string): string {
  if (typeof row[key] !== "string") throw new PersonalReadingProgressError("unavailable", `Supabase devolvió ${key} no válido.`);
  return row[key];
}

function nullableText(row: Record<string, unknown>, key: string): string | null {
  return row[key] === null ? null : text(row, key);
}

function numberValue(row: Record<string, unknown>, key: string): number {
  const value = Number(row[key]);
  if (!Number.isFinite(value)) throw new PersonalReadingProgressError("unavailable", `Supabase devolvió ${key} no válido.`);
  return value;
}

function isPersonalReadingState(value: string): value is PersonalReadingState {
  return value === "leyendo" || value === "pausado" || value === "terminado" || value === "abandonado";
}

function parseReading(value: unknown): PersonalReading {
  const row = object(value);
  const format = text(row, "format");
  const state = text(row, "state");
  if (format !== "fisico" && format !== "digital") throw new PersonalReadingProgressError("unavailable", "La lectura tiene un formato no válido.");
  if (!isPersonalReadingState(state)) throw new PersonalReadingProgressError("unavailable", "La lectura tiene un estado no válido.");
  return {
    id: text(row, "id"),
    publicId: text(row, "public_id"),
    title: text(row, "title"),
    author: text(row, "author"),
    coverUrl: text(row, "cover_url"),
    localCoverPath: nullableText(row, "local_cover_path"),
    goodreadsUrl: text(row, "goodreads_url"),
    genres: Array.isArray(row.genres) && row.genres.every((item) => typeof item === "string") ? row.genres : [],
    format,
    totalPages: row.total_pages === null ? null : numberValue(row, "total_pages"),
    startsOn: text(row, "starts_on"),
    endsOn: nullableText(row, "ends_on"),
    state,
    visible: row.visible === true,
    sortOrder: numberValue(row, "sort_order"),
    rowVersion: numberValue(row, "row_version"),
  };
}

function parseProgress(value: unknown): PersonalProgress {
  const row = object(value);
  const state = text(row, "resulting_state");
  if (!isPersonalReadingState(state)) throw new PersonalReadingProgressError("unavailable", "El progreso tiene un estado no válido.");
  const observedAt = new Date(text(row, "observed_at"));
  if (Number.isNaN(observedAt.valueOf())) throw new PersonalReadingProgressError("unavailable", "El progreso tiene una fecha no válida.");
  return {
    readingId: text(row, "reading_id"),
    observedAt: observedAt.toISOString(),
    pageValue: row.page_value === null ? null : numberValue(row, "page_value"),
    percentageValue: row.percentage_value === null ? null : numberValue(row, "percentage_value"),
    resultingState: state,
    note: text(row, "note"),
    requestId: text(row, "request_id"),
  };
}

function parseSettings(value: unknown): PersonalSettings {
  const row = object(value);
  return { year: numberValue(row, "challenge_year"), goal: numberValue(row, "challenge_goal") };
}

function finiteNumber(value: unknown): number | null {
  if (value === "" || value === null || value === undefined) return null;
  if (typeof value !== "number" && typeof value !== "string") return Number.NaN;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function latest(events: PersonalProgress[]): PersonalProgress | null {
  return [...events].sort((left, right) =>
    right.observedAt.localeCompare(left.observedAt) || right.requestId.localeCompare(left.requestId),
  )[0] ?? null;
}

function projectPersonalDomain(domain: PersonalDomain): PersonalProjection {
  const myReadings = domain.readings
    .filter((reading) => reading.visible)
    .sort((left, right) => left.sortOrder - right.sortOrder || left.publicId.localeCompare(right.publicId))
    .map((reading) => {
      const progress = latest(domain.progress.filter((event) => event.readingId === reading.id));
      const finished = reading.state === "terminado";
      const page = finished ? reading.totalPages ?? 0 : progress?.pageValue ?? 0;
      const percentage = finished ? 100 : progress?.percentageValue ?? 0;
      const progressPercent = finished
        ? 100
        : reading.format === "fisico"
          ? clamp(reading.totalPages ? page * 100 / reading.totalPages : 0)
          : clamp(percentage);
      return {
        id: reading.publicId,
        titulo: reading.title,
        autor: reading.author,
        portada_url: reading.coverUrl,
        portada_local: reading.localCoverPath ?? "",
        goodreads_url: reading.goodreadsUrl,
        generos: reading.genres.join(", "),
        formato: reading.format,
        paginas_totales: reading.totalPages ?? 0,
        fecha_inicio: reading.startsOn,
        fecha_fin: reading.endsOn ?? "",
        estado: reading.state,
        pagina_actual: page,
        porcentaje_actual: percentage,
        progressPercent,
        ultimo_progreso: progress?.observedAt ?? "",
        nota: progress?.note ?? "",
      };
    });
  const completed = domain.readings.filter((reading) =>
    reading.state === "terminado" && reading.endsOn?.startsWith(`${domain.settings.year}-`),
  ).length;
  return {
    myReadings,
    readingChallenge: {
      year: domain.settings.year,
      goal: domain.settings.goal,
      completed,
      progressPercent: domain.settings.goal === 0 ? 0 : clamp(completed * 100 / domain.settings.goal),
    },
  };
}

function deterministicUuid(identity: unknown): string {
  const digest = sha256Hex(canonicalizeJson({ namespace: "personal_readings", identity }));
  const characters = digest.slice(0, 32).split("");
  characters[12] = "5";
  characters[16] = ((Number.parseInt(characters[16] ?? "0", 16) & 3) | 8).toString(16);
  const value = characters.join("");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}

export function observedAtFromIdempotencyKey(idempotencyKey: string, now = new Date()): string {
  if (!UUID_V7_PATTERN.test(idempotencyKey)) {
    throw new PersonalReadingProgressError("invalid", "Idempotency-Key debe ser un UUID v7 válido.");
  }
  const timestamp = Number.parseInt(idempotencyKey.replaceAll("-", "").slice(0, 12), 16);
  const age = now.getTime() - timestamp;
  if (!Number.isSafeInteger(timestamp) || age > IDEMPOTENCY_MAX_AGE_MS || age < -IDEMPOTENCY_FUTURE_TOLERANCE_MS) {
    throw new PersonalReadingProgressError("invalid", "Idempotency-Key está fuera de su ventana válida.");
  }
  return new Date(timestamp).toISOString();
}

function madridCalendarDate(instant: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(instant));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function normalizeInput(input: ReadingProgressInput, reading: PersonalReading, now: Date) {
  const state = typeof input.resultingState === "string" ? input.resultingState.trim().toLowerCase() : "";
  if (!isPersonalReadingState(state)) throw new PersonalReadingProgressError("invalid", "Selecciona un estado válido.");
  if (input.note !== undefined && input.note !== null && typeof input.note !== "string") {
    throw new PersonalReadingProgressError("invalid", "La nota debe ser texto.");
  }
  const note = typeof input.note === "string" ? input.note.trim() : "";
  const observedAt = observedAtFromIdempotencyKey(input.idempotencyKey, now);
  let pageValue = finiteNumber(input.pageValue);
  let percentageValue = finiteNumber(input.percentageValue);

  if (reading.format === "fisico") {
    if (state === "terminado") pageValue = reading.totalPages;
    percentageValue = null;
    if (pageValue === null || !Number.isSafeInteger(pageValue) || pageValue < 0 || reading.totalPages === null || pageValue > reading.totalPages) {
      throw new PersonalReadingProgressError("invalid", "Indica una página actual válida.");
    }
  } else {
    if (state === "terminado") percentageValue = 100;
    pageValue = null;
    if (percentageValue === null || !Number.isFinite(percentageValue) || percentageValue < 0 || percentageValue > 100) {
      throw new PersonalReadingProgressError("invalid", "Indica un porcentaje entre 0 y 100.");
    }
  }

  return {
    state,
    note,
    observedAt,
    pageValue,
    percentageValue,
    finalDate: state === "terminado" || state === "abandonado" ? madridCalendarDate(observedAt) : null,
  };
}

function sameProgress(left: PersonalProgress, right: PersonalProgress): boolean {
  return left.readingId === right.readingId
    && left.observedAt === right.observedAt
    && left.pageValue === right.pageValue
    && left.percentageValue === right.percentageValue
    && left.resultingState === right.resultingState
    && left.note === right.note
    && left.requestId === right.requestId;
}

export function createPersonalReadingProgressService(dependencies: ProgressDependencies, now: () => Date = () => new Date()) {
  return {
    async record(input: ReadingProgressInput): Promise<{ reference: string; idempotent: boolean }> {
      const publicReadingId = String(input.publicReadingId ?? "").trim();
      if (!/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(publicReadingId)) {
        throw new PersonalReadingProgressError("invalid", "Selecciona una lectura válida.");
      }

      const state = await dependencies.readState();
      const reading = state.domain.readings.find((item) => item.publicId === publicReadingId);
      if (!reading) throw new PersonalReadingProgressError("not-found", "No se ha encontrado la lectura.");

      const normalized = normalizeInput(input, reading, now());
      const progressRequestId = deterministicUuid({ kind: "public-progress", idempotencyKey: input.idempotencyKey });
      const nextProgress: PersonalProgress = {
        readingId: reading.id,
        observedAt: normalized.observedAt,
        pageValue: normalized.pageValue,
        percentageValue: normalized.percentageValue,
        resultingState: normalized.state,
        note: normalized.note,
        requestId: progressRequestId,
      };
      const existing = state.domain.progress.find((event) => event.requestId === progressRequestId);
      if (existing) {
        if (!sameProgress(existing, nextProgress)) {
          throw new PersonalReadingProgressError("conflict", "Idempotency-Key ya está asociado a otro progreso.");
        }
        return { reference: input.idempotencyKey, idempotent: true };
      }

      if (!reading.visible || (reading.state !== "leyendo" && reading.state !== "pausado")) {
        throw new PersonalReadingProgressError("conflict", "La lectura ya no está disponible para actualizar progreso.");
      }

      const nextReading: PersonalReading = {
        ...reading,
        state: normalized.state,
        endsOn: normalized.finalDate,
        rowVersion: reading.rowVersion + 1,
      };
      const nextDomain: PersonalDomain = {
        ...state.domain,
        readings: state.domain.readings.map((item) => item.id === reading.id ? nextReading : item),
        progress: [...state.domain.progress, nextProgress],
      };

      const activeAnalysis = analyzeWebsiteData(state.active.payload);
      if (activeAnalysis.report.result !== "PASS" || activeAnalysis.data === null || activeAnalysis.report.checksum !== state.active.sourceChecksum) {
        throw new PersonalReadingProgressError("unavailable", "El WebsiteData activo no es válido o su checksum no coincide.");
      }
      const projection = projectPersonalDomain(nextDomain);
      const personalFingerprint = sha256Hex(canonicalizeJson(projection));
      const candidate: WebsiteData = { ...activeAnalysis.data, ...projection };
      const candidateAnalysis = analyzeWebsiteData(candidate, { now: () => new Date(0) });
      if (candidateAnalysis.report.result !== "PASS" || candidateAnalysis.data === null || candidateAnalysis.report.checksum === null) {
        throw new PersonalReadingProgressError("unavailable", "La proyección personal no produce un WebsiteData válido.");
      }
      const { myReadings: _activeReadings, readingChallenge: _activeChallenge, ...activeUnmanaged } = activeAnalysis.data;
      const { myReadings: _candidateReadings, readingChallenge: _candidateChallenge, ...candidateUnmanaged } = candidateAnalysis.data;
      if (canonicalizeJson(activeUnmanaged) !== canonicalizeJson(candidateUnmanaged)) {
        throw new PersonalReadingProgressError("unavailable", "La proyección modifica contenido fuera del contrato personal.");
      }

      const publicationRequestId = deterministicUuid({
        operation: { kind: "progress", publicReadingId, progressRequestId },
        baseId: state.active.id,
        baseVersion: state.active.version,
        baseChecksum: state.active.sourceChecksum,
        personalFingerprint,
        candidateChecksum: candidateAnalysis.report.checksum,
      });
      const { data, error } = await dependencies.invokeRpc({
        p_reading_id: reading.id,
        p_observed_at: normalized.observedAt,
        p_page_value: normalized.pageValue,
        p_percentage_value: normalized.percentageValue,
        p_resulting_state: normalized.state,
        p_note: normalized.note,
        p_final_date: normalized.finalDate,
        p_actor_system: ACTOR_SYSTEM,
        p_progress_request_id: progressRequestId,
        p_expected_base_snapshot_id: state.active.id,
        p_expected_base_version: state.active.version,
        p_expected_base_checksum: state.active.sourceChecksum,
        p_candidate_payload: candidateAnalysis.data,
        p_candidate_checksum: candidateAnalysis.report.checksum,
        p_personal_observation: projection,
        p_personal_fingerprint: personalFingerprint,
        p_managed_paths: [...MANAGED_PATHS],
        p_request_id: publicationRequestId,
        p_validation_report: candidateAnalysis.report,
      });
      if (error) {
        if (error.code === "40001") throw new PersonalReadingProgressError("conflict", "WebsiteData cambió; vuelve a intentarlo con los datos actualizados.");
        throw new PersonalReadingProgressError("unavailable", "No se pudo guardar y publicar el progreso personal.");
      }
      const row = Array.isArray(data) && data.length > 0 && typeof data[0] === "object" && data[0] !== null
        ? data[0] as Record<string, unknown>
        : null;
      return { reference: input.idempotencyKey, idempotent: row?.idempotent === true };
    },
  };
}

async function readAuthoritativeState(client: SupabaseClient): Promise<AuthoritativeState> {
  const [readings, progress, settings, active] = await Promise.all([
    client.from("personal_readings").select("*").order("sort_order").order("public_id"),
    client.from("personal_reading_progress").select("*").order("observed_at").order("request_id"),
    client.from("personal_reading_settings").select("*").single(),
    client.from("website_data_snapshots").select("id,version,source_checksum,payload").eq("status", "active").single(),
  ]);
  if (readings.error || progress.error || settings.error || active.error || !settings.data || !active.data) {
    throw new PersonalReadingProgressError("unavailable", "No se pudo leer el estado personal autoritativo.");
  }
  return {
    domain: {
      readings: (readings.data ?? []).map(parseReading),
      progress: (progress.data ?? []).map(parseProgress),
      settings: parseSettings(settings.data),
    },
    active: {
      id: String(active.data.id),
      version: Number(active.data.version),
      sourceChecksum: String(active.data.source_checksum),
      payload: active.data.payload,
    },
  };
}

export async function recordPersonalReadingProgress(input: ReadingProgressInput) {
  const client = createAdminClient();
  return createPersonalReadingProgressService({
    readState: () => readAuthoritativeState(client),
    async invokeRpc(arguments_) {
      const { data, error } = await client.rpc("record_personal_reading_progress_and_website_data_snapshot", arguments_);
      return { data, error };
    },
  }).record(input);
}
