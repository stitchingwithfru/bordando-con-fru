import { analyzeWebsiteData, contentIdentity } from "./website-data.mjs";
import { assertRollbackIdentity } from "./operational-guards.mjs";

function requireWritesEnabled({ dryRun, allowRemoteWrites }) {
  if (dryRun || allowRemoteWrites !== true) {
    throw new Error("Las escrituras requieren dryRun=false y allowRemoteWrites=true de forma explícita.");
  }
}

/**
 * Adaptador futuro para @supabase/supabase-js. Recibe un cliente administrativo
 * server-side ya creado; este módulo nunca lee credenciales ni crea clientes.
 */
export class SupabaseSnapshotRepository {
  constructor(client) {
    if (!client) throw new TypeError("Falta el cliente Supabase administrativo.");
    this.client = client;
  }

  async findBySourceAndChecksum(source, checksum) {
    const { data, error } = await this.client
      .from("website_data_snapshots")
      .select("id, version, source, source_checksum, status, captured_at, validated_at, activated_at")
      .eq("source", source)
      .eq("source_checksum", checksum)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  async insertPending(candidate) {
    const { data, error } = await this.client
      .from("website_data_snapshots")
      .insert({
        payload: candidate.payload,
        source: candidate.source,
        source_checksum: candidate.checksum,
        captured_at: candidate.capturedAt,
        status: "pending",
        validation_report: candidate.validationReport,
      })
      .select("id, version, source, source_checksum, status, captured_at, validated_at, activated_at")
      .single();
    if (error) throw error;
    return data;
  }

  async markValidated(snapshotId, validationReport, validatedAt) {
    const { data, error } = await this.client
      .from("website_data_snapshots")
      .update({
        status: "validated",
        validation_report: validationReport,
        validated_at: validatedAt,
      })
      .eq("id", snapshotId)
      .eq("status", "pending")
      .select("id, version, source, source_checksum, status, captured_at, validated_at, activated_at")
      .single();
    if (error) throw error;
    return data;
  }

  async activateValidated(snapshotId) {
    const { data, error } = await this.client.rpc("activate_website_data_snapshot", {
      p_snapshot_id: snapshotId,
    });
    if (error) throw error;
    return data;
  }

  async rollbackToSuperseded({
    snapshotId,
    expectedActiveSnapshotId,
    expectedChecksum,
    actorKind,
    actorUserId,
    actorSystem,
    requestId,
  }) {
    const { data, error } = await this.client.rpc("rollback_website_data_snapshot", {
      p_target_snapshot_id: snapshotId,
      p_expected_active_snapshot_id: expectedActiveSnapshotId,
      p_expected_target_checksum: expectedChecksum,
      p_actor_kind: actorKind,
      p_actor_user_id: actorUserId,
      p_actor_system: actorSystem,
      p_request_id: requestId,
    });
    if (error) throw error;
    return data;
  }
}

export function createWebsiteDataPublisher({ repository = null, now = () => new Date() } = {}) {
  return {
    async prepare(candidate, {
      source,
      capturedAt = now().toISOString(),
      dryRun = true,
      allowRemoteWrites = false,
    } = {}) {
      const analysis = analyzeWebsiteData(candidate, { now });

      if (analysis.report.result === "FAIL") {
        return {
          outcome: "blocked",
          operation: "none-validation-failed",
          identity: null,
          analysis,
          supabaseWrites: 0,
        };
      }

      const identity = contentIdentity(source, analysis.report.checksum);
      if (dryRun) {
        return {
          outcome: "dry-run",
          operation: "would-check-idempotency-then-create-or-reuse-pending-and-mark-validated",
          identity,
          analysis,
          supabaseWrites: 0,
        };
      }

      requireWritesEnabled({ dryRun, allowRemoteWrites });
      if (!repository) throw new Error("Falta un repositorio de snapshots para preparar la publicación.");

      let snapshot = await repository.findBySourceAndChecksum(source, analysis.report.checksum);
      let operation = "reused-existing";

      if (!snapshot) {
        try {
          snapshot = await repository.insertPending({
            payload: JSON.parse(analysis.canonicalJson),
            source,
            checksum: analysis.report.checksum,
            capturedAt,
            validationReport: analysis.report,
          });
          operation = "created-pending";
        } catch (error) {
          if (error?.code !== "23505") throw error;
          snapshot = await repository.findBySourceAndChecksum(source, analysis.report.checksum);
          if (!snapshot) throw error;
          operation = "reused-after-concurrent-insert";
        }
      }

      if (snapshot.status === "superseded") {
        return {
          outcome: "blocked",
          operation: "historical-snapshot-requires-rollback",
          identity,
          analysis,
          snapshot,
          supabaseWrites: 0,
        };
      }

      if (snapshot.status === "pending") {
        snapshot = await repository.markValidated(snapshot.id, analysis.report, analysis.report.validatedAt);
        operation = operation === "created-pending" ? "created-and-validated" : "reused-and-validated";
      }

      if (!["validated", "active"].includes(snapshot.status)) {
        throw new Error(`Estado de snapshot no publicable: ${snapshot.status}.`);
      }

      return {
        outcome: "prepared",
        operation,
        identity,
        analysis,
        snapshot,
      };
    },

    async activate(snapshotId, { dryRun = true, allowRemoteWrites = false } = {}) {
      if (typeof snapshotId !== "string" || snapshotId.trim() === "") {
        throw new TypeError("snapshotId debe ser una cadena no vacía.");
      }

      if (dryRun) {
        return {
          outcome: "dry-run",
          operation: "would-call-activate_website_data_snapshot",
          snapshotId,
          supabaseWrites: 0,
        };
      }

      requireWritesEnabled({ dryRun, allowRemoteWrites });
      if (!repository) throw new Error("Falta un repositorio de snapshots para activar la publicación.");

      return {
        outcome: "activated",
        operation: "called-activate_website_data_snapshot",
        snapshot: await repository.activateValidated(snapshotId),
      };
    },

    async rollback(rollbackInput, { dryRun = true, allowRemoteWrites = false } = {}) {
      if (!rollbackInput || typeof rollbackInput !== "object" || Array.isArray(rollbackInput)) {
        throw new TypeError("rollbackInput debe ser un objeto de identidad auditada.");
      }

      const {
        snapshotId,
        expectedActiveSnapshotId,
        expectedChecksum,
        actorKind,
        actorUserId,
        actorSystem,
        requestId,
      } = rollbackInput;

      for (const [name, value] of [
        ["snapshotId", snapshotId],
        ["expectedActiveSnapshotId", expectedActiveSnapshotId],
        ["expectedChecksum", expectedChecksum],
      ]) {
        if (typeof value !== "string" || value.trim() === "") {
          throw new TypeError(`${name} debe ser una cadena no vacía.`);
        }
      }

      assertRollbackIdentity({ actorKind, actorUserId, actorSystem, requestId });

      if (dryRun) {
        return {
          outcome: "dry-run",
          operation: "would-call-rollback_website_data_snapshot",
          snapshotId,
          expectedActiveSnapshotId,
          expectedChecksum,
          actorKind,
          actorUserId,
          actorSystem,
          requestId,
          supabaseWrites: 0,
        };
      }

      requireWritesEnabled({ dryRun, allowRemoteWrites });
      if (!repository) throw new Error("Falta un repositorio de snapshots para ejecutar rollback.");

      return {
        outcome: "rolled-back",
        operation: "called-rollback_website_data_snapshot",
        snapshot: await repository.rollbackToSuperseded({
          snapshotId,
          expectedActiveSnapshotId,
          expectedChecksum,
          actorKind,
          actorUserId,
          actorSystem,
          requestId,
        }),
      };
    },
  };
}
