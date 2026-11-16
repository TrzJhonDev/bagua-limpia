import assert from "node:assert/strict";
import test from "node:test";
import {
  canRecordIntervention,
  isClosedStatus,
  limaLocalInputToIso,
  statusChangeBlocker,
} from "./incident-operations-state.ts";

const ready = { hasActiveAssignment: true, hasCompletedIntervention: true };

test("explica qué falta para pasar a En proceso o resolver", () => {
  assert.match(statusChangeBlocker("IN_PROGRESS", { ...ready, hasActiveAssignment: false }), /responsable/);
  assert.match(statusChangeBlocker("RESOLVED", { ...ready, hasCompletedIntervention: false }), /atención/);
  assert.equal(statusChangeBlocker("IN_PROGRESS", ready), null);
  assert.equal(statusChangeBlocker("VERIFIED", { hasActiveAssignment: false, hasCompletedIntervention: false }), null);
});

test("solo el asignado o supervisión registran atenciones, y solo en proceso", () => {
  const base = { status: "IN_PROGRESS", assignedWorkerId: "w1", currentWorkerId: "w1", canManage: false };
  assert.equal(canRecordIntervention(base), true);
  assert.equal(canRecordIntervention({ ...base, currentWorkerId: "w2" }), false);
  assert.equal(canRecordIntervention({ ...base, currentWorkerId: "w2", canManage: true }), true);
  assert.equal(canRecordIntervention({ ...base, status: "VERIFIED", canManage: true }), false);
});

test("reconoce los estados cerrados", () => {
  assert.equal(isClosedStatus("RESOLVED"), true);
  assert.equal(isClosedStatus("REJECTED"), true);
  assert.equal(isClosedStatus("REOPENED"), false);
});

test("agrupa la bandeja personal por urgencia y antigüedad de la asignación", async () => {
  const { groupMyIncidents } = await import("./incident-operations-state.ts");
  const groups = groupMyIncidents([
    { code: "A", status: "VERIFIED", assignedAt: "2026-11-03T00:00:00.000Z" },
    { code: "B", status: "IN_PROGRESS", assignedAt: "2026-11-05T00:00:00.000Z" },
    { code: "C", status: "REOPENED", assignedAt: "2026-11-06T00:00:00.000Z" },
    { code: "D", status: "VERIFIED", assignedAt: "2026-11-01T00:00:00.000Z" },
    { code: "E", status: "RESOLVED", assignedAt: "2026-11-02T00:00:00.000Z" },
  ]);
  assert.deepEqual(groups.map((group) => [group.key, group.items.map((item) => item.code)]), [
    ["in_progress", ["B"]],
    ["to_start", ["C", "D", "A"]],
    ["closed", ["E"]],
  ]);
});

test("indica el siguiente paso según el estado y el rol", async () => {
  const { nextStepFor } = await import("./incident-operations-state.ts");
  const base = { assignedWorkerName: "Ana", isAssignee: false, canManage: false, pendingConfirmation: false, returnedNote: null };

  assert.equal(nextStepFor({ ...base, status: "REPORTED", canManage: true }).action, "verify");
  assert.equal(nextStepFor({ ...base, status: "VERIFIED", assignedWorkerName: null, canManage: true }).action, "assign");
  assert.equal(nextStepFor({ ...base, status: "VERIFIED", isAssignee: true }).action, "start");
  assert.equal(nextStepFor({ ...base, status: "IN_PROGRESS", isAssignee: true }).action, "record");
  assert.equal(nextStepFor({ ...base, status: "IN_PROGRESS", pendingConfirmation: true, canManage: true }).action, "confirm");
  assert.equal(nextStepFor({ ...base, status: "IN_PROGRESS", pendingConfirmation: true, isAssignee: true }).tone, "waiting");
  assert.match(nextStepFor({ ...base, status: "IN_PROGRESS", isAssignee: true, returnedNote: "Falta barrer" }).detail, /Falta barrer/);
  assert.equal(nextStepFor({ ...base, status: "RESOLVED" }).tone, "done");
});

test("interpreta la fecha local del formulario como hora de Lima", () => {
  assert.equal(limaLocalInputToIso("2026-11-14T10:30"), "2026-11-14T15:30:00.000Z");
  assert.equal(limaLocalInputToIso(""), undefined);
  assert.equal(limaLocalInputToIso("14/11/2026"), undefined);
});
