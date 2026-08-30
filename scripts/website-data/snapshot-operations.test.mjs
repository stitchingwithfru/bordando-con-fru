import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  argumentValue,
  assertRollbackIdentity,
  assertRollbackCandidate,
  inspectSnapshotRows,
} from "./operational-guards.mjs";
import { createWebsiteDataPublisher, SupabaseSnapshotRepository } from "./publisher.mjs";
import { analyzeWebsiteData } from "./website-data.mjs";

const backupUrl = new URL("../../website-data-backup.json", import.meta.url);
const backup = JSON.parse(await readFile(backupUrl, "utf8"));
const fixedNow = () => new Date("2026-08-21T12:00:00.000Z");
const analysis = analyzeWebsiteData(backup, { now: fixedNow });
const actorUserId = "00000000-0000-4000-8000-000000000090";
const requestId = "00000000-0000-4000-8000-000000000091";

function snapshot(overrides = {}) {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    version: 1,
    payload: structuredClone(backup),
    source: "apps_script:website-data",
    source_checksum: analysis.report.checksum,
    status: "active",
    captured_at: "2026-08-21T11:00:00.000Z",
    created_at: "2026-08-21T11:00:01.000Z",
    validated_at: "2026-08-21T11:00:02.000Z",
    activated_at: "2026-08-21T11:00:03.000Z",
    validation_report: structuredClone(analysis.report),
    ...overrides,
  };
}

test("estado operativo válido: exige exactamente un active y contrato/checksum coherentes", () => {
  const active = snapshot();
  const historical = snapshot({
    id: "00000000-0000-4000-8000-000000000002",
    version: 2,
    status: "superseded",
  });
  const result = inspectSnapshotRows([historical, active], { now: fixedNow });
  assert.equal(result.counts.active, 1);
  assert.equal(result.active.id, active.id);
  assert.equal(result.analysis.report.checksum, active.source_checksum);
});

test("estado operativo inválido: rechaza múltiples snapshots active", () => {
  assert.throws(
    () => inspectSnapshotRows([
      snapshot(),
      snapshot({ id: "00000000-0000-4000-8000-000000000002", version: 2 }),
    ], { now: fixedNow }),
    /exactamente un snapshot active/,
  );
});

test("rollback local: valida same-producer, checksum e informe sin errores", () => {
  const active = snapshot();
  const target = snapshot({
    id: "00000000-0000-4000-8000-000000000002",
    version: 2,
    status: "superseded",
  });
  assert.doesNotThrow(() => assertRollbackCandidate({
    active,
    target,
    expectedActiveSnapshotId: active.id,
    expectedChecksum: target.source_checksum,
  }));
});

test("rollback local: admite Apps Script ↔ calendar y editorial ↔ calendar", () => {
  for (const [activeSource, targetSource] of [
    ["apps_script:website-data", "calendar_rollover"],
    ["calendar_rollover", "apps_script:website-data"],
    ["editorial_readings", "calendar_rollover"],
    ["calendar_rollover", "editorial_readings"],
  ]) {
    const active = snapshot({ source: activeSource });
    const target = snapshot({
      id: "00000000-0000-4000-8000-000000000002",
      status: "superseded",
      source: targetSource,
    });
    assert.doesNotThrow(() => assertRollbackCandidate({
      active,
      target,
      expectedActiveSnapshotId: active.id,
      expectedChecksum: target.source_checksum,
    }));
  }
});

test("rollback local: conserva guards de active, status, checksum e informe", () => {
  const active = snapshot();
  const target = snapshot({
    id: "00000000-0000-4000-8000-000000000002",
    status: "superseded",
  });
  assert.throws(() => assertRollbackCandidate({
    active,
    target,
    expectedActiveSnapshotId: "00000000-0000-4000-8000-000000000099",
    expectedChecksum: target.source_checksum,
  }), /activo esperado/);
  assert.throws(() => assertRollbackCandidate({
    active,
    target: { ...target, status: "validated" },
    expectedActiveSnapshotId: active.id,
    expectedChecksum: target.source_checksum,
  }), /superseded/);
  assert.throws(() => assertRollbackCandidate({
    active,
    target,
    expectedActiveSnapshotId: active.id,
    expectedChecksum: "f".repeat(64),
  }), /checksum/);

  const invalidReport = snapshot({
    id: "00000000-0000-4000-8000-000000000003",
    status: "superseded",
    validation_report: {
      ...structuredClone(analysis.report),
      errors: [{ code: "TEST_ERROR" }],
    },
  });
  assert.throws(
    () => assertRollbackCandidate({
      active,
      target: invalidReport,
      expectedActiveSnapshotId: active.id,
      expectedChecksum: invalidReport.source_checksum,
    }),
    /errores/,
  );
});

test("identidad rollback: exige actor y request UUID sin generar valores", () => {
  const identity = assertRollbackIdentity({
    actorKind: "human",
    actorUserId,
    actorSystem: null,
    requestId,
  });
  assert.deepEqual(identity, {
    actorKind: "human",
    actorUserId,
    actorSystem: null,
    requestId,
  });
  assert.throws(() => assertRollbackIdentity({
    actorKind: "human",
    actorUserId: null,
    actorSystem: null,
    requestId,
  }), /actorUserId/);
  assert.throws(() => assertRollbackIdentity({
    actorKind: "human",
    actorUserId: "malformed",
    actorSystem: null,
    requestId,
  }), /actorUserId/);
  assert.throws(() => assertRollbackIdentity({
    actorKind: "human",
    actorUserId,
    actorSystem: null,
    requestId: null,
  }), /requestId/);
  assert.throws(() => assertRollbackIdentity({
    actorKind: "human",
    actorUserId,
    actorSystem: null,
    requestId: "malformed",
  }), /requestId/);
});

test("publicación normal: crea pending y lo deja validated sin activar", async () => {
  const calls = [];
  const repository = {
    async findBySourceAndChecksum() {
      calls.push("find");
      return null;
    },
    async insertPending(candidate) {
      calls.push("insert");
      return {
        id: "00000000-0000-4000-8000-000000000010",
        status: "pending",
        source_checksum: candidate.checksum,
      };
    },
    async markValidated(id) {
      calls.push("validate");
      return { id, status: "validated", source_checksum: analysis.report.checksum };
    },
  };
  const publisher = createWebsiteDataPublisher({ repository, now: fixedNow });
  const result = await publisher.prepare(backup, {
    source: "apps_script:website-data",
    dryRun: false,
    allowRemoteWrites: true,
  });
  assert.equal(result.operation, "created-and-validated");
  assert.equal(result.snapshot.status, "validated");
  assert.deepEqual(calls, ["find", "insert", "validate"]);
});

test("publicación normal: no revalida silenciosamente un snapshot superseded", async () => {
  const historical = { id: "snapshot-historical", status: "superseded" };
  const repository = {
    async findBySourceAndChecksum() {
      return historical;
    },
    async markValidated() {
      throw new Error("No debe cambiar un superseded a validated.");
    },
  };
  const publisher = createWebsiteDataPublisher({ repository, now: fixedNow });
  const result = await publisher.prepare(backup, {
    source: "apps_script:website-data",
    dryRun: false,
    allowRemoteWrites: true,
  });
  assert.equal(result.outcome, "blocked");
  assert.equal(result.operation, "historical-snapshot-requires-rollback");
  assert.equal(result.snapshot.id, historical.id);
});

test("activación del publicador: delega en la RPC para un snapshot identificado", async () => {
  const calls = [];
  const repository = {
    async activateValidated(snapshotId) {
      calls.push(snapshotId);
      return { id: snapshotId, status: "active" };
    },
  };
  const publisher = createWebsiteDataPublisher({ repository, now: fixedNow });
  const result = await publisher.activate(
    "00000000-0000-4000-8000-000000000001",
    { dryRun: false, allowRemoteWrites: true },
  );
  assert.equal(result.outcome, "activated");
  assert.equal(result.snapshot.status, "active");
  assert.deepEqual(calls, ["00000000-0000-4000-8000-000000000001"]);
});

test("rollback del publicador: propaga el contrato auditado nombrado sin generar request", async () => {
  const calls = [];
  const repository = {
    async rollbackToSuperseded(input) {
      calls.push(input);
      return { id: input.snapshotId, status: "active" };
    },
  };
  const publisher = createWebsiteDataPublisher({ repository, now: fixedNow });
  const input = {
    snapshotId: "00000000-0000-4000-8000-000000000001",
    expectedActiveSnapshotId: "00000000-0000-4000-8000-000000000002",
    expectedChecksum: analysis.report.checksum,
    actorKind: "human",
    actorUserId,
    actorSystem: null,
    requestId,
  };
  const result = await publisher.rollback(input, { dryRun: false, allowRemoteWrites: true });
  assert.equal(result.outcome, "rolled-back");
  assert.equal(result.snapshot.status, "active");
  assert.deepEqual(calls, [input]);
});

test("repositorio rollback: mapea exactamente los siete parámetros RPC", async () => {
  const calls = [];
  const client = {
    async rpc(name, args) {
      calls.push({ name, args });
      return { data: { id: args.p_target_snapshot_id, status: "active" }, error: null };
    },
  };
  const repository = new SupabaseSnapshotRepository(client);
  const input = {
    snapshotId: "00000000-0000-4000-8000-000000000001",
    expectedActiveSnapshotId: "00000000-0000-4000-8000-000000000002",
    expectedChecksum: analysis.report.checksum,
    actorKind: "human",
    actorUserId,
    actorSystem: null,
    requestId,
  };
  const result = await repository.rollbackToSuperseded(input);
  assert.equal(result.status, "active");
  assert.deepEqual(calls, [{
    name: "rollback_website_data_snapshot",
    args: {
      p_target_snapshot_id: input.snapshotId,
      p_expected_active_snapshot_id: input.expectedActiveSnapshotId,
      p_expected_target_checksum: input.expectedChecksum,
      p_actor_kind: input.actorKind,
      p_actor_user_id: input.actorUserId,
      p_actor_system: input.actorSystem,
      p_request_id: input.requestId,
    },
  }]);
});

test("publicador rollback: rechaza identidad ausente o malformada antes del repositorio", async () => {
  let calls = 0;
  const publisher = createWebsiteDataPublisher({
    repository: {
      async rollbackToSuperseded() {
        calls += 1;
      },
    },
  });
  const base = {
    snapshotId: "00000000-0000-4000-8000-000000000001",
    expectedActiveSnapshotId: "00000000-0000-4000-8000-000000000002",
    expectedChecksum: analysis.report.checksum,
    actorKind: "human",
    actorUserId,
    actorSystem: null,
    requestId,
  };
  await assert.rejects(
    publisher.rollback({ ...base, actorUserId: null }, { dryRun: false, allowRemoteWrites: true }),
    /actorUserId/,
  );
  await assert.rejects(
    publisher.rollback({ ...base, requestId: "bad" }, { dryRun: false, allowRemoteWrites: true }),
    /requestId/,
  );
  assert.equal(calls, 0);
});

test("argumentValue exige que el valor siga inmediatamente al argumento", () => {
  assert.equal(argumentValue("--snapshot-id", ["--snapshot-id", "abc", "--flag"]), "abc");
  assert.equal(argumentValue("--missing", ["--snapshot-id", "abc"]), null);
  assert.equal(argumentValue("--snapshot-id", ["--snapshot-id"]), null);
});
