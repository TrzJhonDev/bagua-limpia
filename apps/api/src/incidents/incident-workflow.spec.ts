import type { ConfigService } from "@nestjs/config";
import type { AuthCryptoService } from "../auth/auth-crypto.service";
import { IncidentStatus, UserRole } from "../generated/prisma/client";
import type { PrismaService } from "../prisma/prisma.service";
import { completionState } from "./incident-completion";
import { IncidentsService } from "./incidents.service";

type AsyncMock<T> = ((...args: unknown[]) => Promise<T>) & { calls: unknown[][] };

function resolvedMock<T>(value: T): AsyncMock<T> {
  const calls: unknown[][] = [];
  const mock = (async (...args: unknown[]) => { calls.push(args); return value; }) as AsyncMock<T>;
  mock.calls = calls;
  return mock;
}

const code = "BL-P-2026-FLUJO";
const operatorId = "a3c1a7f8-5b7e-4f0e-9a51-3b0a9e2f6c11";
const at = (iso: string) => new Date(iso);

function event(previousStatus: IncidentStatus | null, newStatus: IncidentStatus, changedAt: string, isPublic = false, observation: string | null = null) {
  return { previousStatus, newStatus, changedAt: at(changedAt), isPublic, observation };
}

describe("completionState", () => {
  const completed = (createdAt: string) => ({ result: "COMPLETED", createdAt: at(createdAt) });

  it("detecta una atención completada pendiente de confirmar", () => {
    const state = completionState([event(null, IncidentStatus.REPORTED, "2026-11-01T00:00:00Z")], [completed("2026-11-02T00:00:00Z")]);
    expect(state.hasCompletedSinceReset).toBe(true);
    expect(state.pendingReturn).toBeNull();
  });

  it("una devolución anula la atención anterior y deja la nota vigente hasta que haya una nueva", () => {
    const history = [event(IncidentStatus.IN_PROGRESS, IncidentStatus.IN_PROGRESS, "2026-11-03T00:00:00Z", false, "Falta barrer la vereda.")];
    const returned = completionState(history, [completed("2026-11-02T00:00:00Z")]);
    expect(returned.hasCompletedSinceReset).toBe(false);
    expect(returned.pendingReturn?.note).toBe("Falta barrer la vereda.");

    const fixed = completionState(history, [completed("2026-11-02T00:00:00Z"), completed("2026-11-04T00:00:00Z")]);
    expect(fixed.hasCompletedSinceReset).toBe(true);
    expect(fixed.pendingReturn).toBeNull();
  });

  it("no confunde un cambio público de estado con una devolución", () => {
    const state = completionState([event(IncidentStatus.IN_PROGRESS, IncidentStatus.IN_PROGRESS, "2026-11-03T00:00:00Z", true)], [completed("2026-11-02T00:00:00Z")]);
    expect(state.hasCompletedSinceReset).toBe(true);
  });
});

function serviceWithTransaction(transaction: Record<string, unknown>, extraDb: Record<string, unknown> = {}) {
  return new IncidentsService(
    {
      enabled: true,
      db: {
        incident: { findUnique: resolvedMock({ publicCode: code, status: IncidentStatus.IN_PROGRESS, latitude: -5.64, longitude: -78.53, history: [], createdAt: at("2026-11-01T00:00:00Z"), updatedAt: at("2026-11-01T00:00:00Z"), category: { id: "c", name: "Residuos" } }) },
        $transaction: async (callback: (client: typeof transaction) => Promise<unknown>) => callback(transaction),
        ...extraDb,
      },
    } as unknown as PrismaService,
    {} as AuthCryptoService,
    {} as ConfigService,
  );
}

describe("IncidentsService iniciar atención", () => {
  function startTransaction(status: IncidentStatus, assignedTo: string | null) {
    const update = resolvedMock({});
    const createHistory = resolvedMock({});
    return {
      update,
      createHistory,
      transaction: {
        incident: { findUnique: resolvedMock({ id: "incident-id", status }), update },
        incidentAssignment: { findFirst: resolvedMock(assignedTo ? { workerId: assignedTo } : null) },
        incidentHistory: { create: createHistory },
      },
    };
  }

  it("el operario asignado la pasa a En proceso con historial público e interno", async () => {
    const { transaction, update, createHistory } = startTransaction(IncidentStatus.VERIFIED, operatorId);
    await serviceWithTransaction(transaction).startIncident({ id: operatorId, role: UserRole.OPERATOR }, code);

    // El estado leído viaja en el filtro: si otra persona lo cambió a la vez, la actualización no encuentra la fila.
    expect(update.calls[0]?.[0]).toEqual({ where: { id: "incident-id", status: IncidentStatus.VERIFIED }, data: expect.objectContaining({ status: IncidentStatus.IN_PROGRESS }) });
    expect(createHistory.calls.map((call) => (call[0] as { data: { isPublic: boolean } }).data.isPublic)).toEqual([false, true]);
  });

  it("si otra persona cambió el estado a la vez, responde un conflicto claro en lugar de un error genérico", async () => {
    const { transaction } = startTransaction(IncidentStatus.VERIFIED, operatorId);
    (transaction.incident as { update: unknown }).update = async () => { throw Object.assign(new Error("record not found"), { code: "P2025" }); };

    await expect(serviceWithTransaction(transaction).startIncident({ id: operatorId, role: UserRole.OPERATOR }, code))
      .rejects.toThrow(/cambió mientras la actualizabas/);
  });

  it("rechaza a un operario que no es el responsable, la falta de responsable y estados no iniciables", async () => {
    await expect(serviceWithTransaction(startTransaction(IncidentStatus.VERIFIED, "otra-persona").transaction)
      .startIncident({ id: operatorId, role: UserRole.OPERATOR }, code)).rejects.toThrow(/persona asignada/);
    await expect(serviceWithTransaction(startTransaction(IncidentStatus.VERIFIED, null).transaction)
      .startIncident({ id: operatorId, role: UserRole.SUPERVISOR }, code)).rejects.toThrow(/Asigna un responsable/);
    await expect(serviceWithTransaction(startTransaction(IncidentStatus.REPORTED, operatorId).transaction)
      .startIncident({ id: operatorId, role: UserRole.SUPERVISOR }, code)).rejects.toThrow(/verificadas o reabiertas/);
  });
});

describe("IncidentsService devolver al operario", () => {
  function returnTransaction(status: IncidentStatus, interventions: { result: string; createdAt: Date }[]) {
    const createHistory = resolvedMock({});
    return {
      createHistory,
      transaction: {
        incident: { findUnique: resolvedMock({ id: "incident-id", status, history: [], interventions }), update: resolvedMock({}) },
        incidentHistory: { create: createHistory },
        auditEvent: { create: resolvedMock({}) },
      },
    };
  }

  it("registra la devolución como evento interno sin cambiar el estado", async () => {
    const { transaction, createHistory } = returnTransaction(IncidentStatus.IN_PROGRESS, [{ result: "COMPLETED", createdAt: at("2026-11-02T00:00:00Z") }]);
    await serviceWithTransaction(transaction).returnToOperator("supervisor-id", code, { observation: "Falta retirar los escombros." });

    expect(createHistory.calls[0]?.[0]).toEqual({
      data: expect.objectContaining({
        previousStatus: IncidentStatus.IN_PROGRESS,
        newStatus: IncidentStatus.IN_PROGRESS,
        isPublic: false,
        observation: "Falta retirar los escombros.",
      }),
    });
  });

  it("solo devuelve si hay una atención completada pendiente", async () => {
    const { transaction } = returnTransaction(IncidentStatus.IN_PROGRESS, [{ result: "PARTIAL", createdAt: at("2026-11-02T00:00:00Z") }]);
    await expect(serviceWithTransaction(transaction).returnToOperator("supervisor-id", code, { observation: "Revisar." })).rejects.toThrow(/pendiente de confirmar/);
  });
});

describe("IncidentsService bandeja por confirmar", () => {
  it("lista las atenciones completadas pendientes, la más antigua primero, y excluye las devueltas", async () => {
    const record = (publicCode: string, completedAt: string, history: unknown[] = []) => ({
      publicCode,
      isSynthetic: true,
      addressReference: null,
      category: { name: "Residuos" },
      sector: null,
      assignments: [{ worker: { fullName: "Operario sintético" } }],
      history,
      interventions: [{ result: "COMPLETED", createdAt: at(completedAt), action: "Limpieza realizada.", worker: { fullName: "Operario sintético" } }],
    });
    const findMany = resolvedMock([
      record("B", "2026-11-05T00:00:00Z"),
      record("A", "2026-11-02T00:00:00Z"),
      record("DEVUELTA", "2026-11-01T00:00:00Z", [event(IncidentStatus.IN_PROGRESS, IncidentStatus.IN_PROGRESS, "2026-11-03T00:00:00Z")]),
    ]);
    const service = new IncidentsService({ enabled: true, db: { incident: { findMany } } } as unknown as PrismaService, {} as AuthCryptoService, {} as ConfigService);

    const result = await service.listPendingConfirmation();

    expect(result.incidents.map((item) => item.code)).toEqual(["A", "B"]);
    expect(result.incidents[0]).toEqual(expect.objectContaining({ responsible: "Operario sintético", action: "Limpieza realizada." }));
  });
});
