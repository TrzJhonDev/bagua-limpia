import type { ConfigService } from "@nestjs/config";
import type { AuthCryptoService } from "../auth/auth-crypto.service";
import { IncidentStatus, UserRole } from "../generated/prisma/client";
import type { PrismaService } from "../prisma/prisma.service";
import { IncidentsService } from "./incidents.service";

type AsyncMock<T> = ((...args: unknown[]) => Promise<T>) & { calls: unknown[][] };

function resolvedMock<T>(value: T): AsyncMock<T> {
  const calls: unknown[][] = [];
  const mock = (async (...args: unknown[]) => { calls.push(args); return value; }) as AsyncMock<T>;
  mock.calls = calls;
  return mock;
}

const code = "BL-L-2026-TEST";
const workerId = "a3c1a7f8-5b7e-4f0e-9a51-3b0a9e2f6c11";
const otherWorkerId = "b7d2c8e9-6c8f-4a1f-8b62-4c1b0f3a7d22";
const createdAt = new Date("2026-11-01T00:00:00.000Z");
const updatedAt = new Date("2026-11-02T15:00:00.000Z");

function detailRecord(status: IncidentStatus, extra: Record<string, unknown> = {}) {
  return {
    publicCode: code,
    description: "PRUEBA LOCAL: residuos en una vía pública.",
    status,
    latitude: -5.64,
    longitude: -78.53,
    addressReference: "Referencia sintética",
    isSynthetic: true,
    createdAt,
    updatedAt,
    category: { id: "c7afc370-3ea4-4909-b2f6-d0d52ab2f61a", name: "Residuos sólidos" },
    sector: null,
    history: [],
    ...extra,
  };
}

function service(db: Record<string, unknown>) {
  return new IncidentsService(
    { enabled: true, db } as unknown as PrismaService,
    {} as AuthCryptoService,
    {} as ConfigService,
  );
}

// Servicio cuyo $transaction ejecuta el callback con el cliente simulado y cuyo detalle devuelve el estado indicado.
function transactionService(transaction: Record<string, unknown>, detailStatus: IncidentStatus = IncidentStatus.VERIFIED) {
  return service({
    incident: { findUnique: resolvedMock(detailRecord(detailStatus)) },
    $transaction: async (callback: (client: typeof transaction) => Promise<unknown>) => callback(transaction),
  });
}

describe("IncidentsService cambios de estado con reglas de cierre", () => {
  function statusTransaction(status: IncidentStatus) {
    const update = resolvedMock({});
    return {
      update,
      transaction: {
        incident: { findUnique: resolvedMock({ id: "incident-id", status }), update },
        incidentHistory: { create: resolvedMock({}), findFirst: resolvedMock<unknown>(null) },
        incidentAssignment: { findFirst: resolvedMock(null) },
        intervention: { findFirst: resolvedMock<unknown>(null) },
      },
    };
  }

  it("exige un responsable para pasar a En proceso", async () => {
    const { transaction, update } = statusTransaction(IncidentStatus.VERIFIED);
    await expect(transactionService(transaction).updateAdminIncidentStatus("worker-id", code, {
      status: IncidentStatus.IN_PROGRESS,
      publicObservation: "Iniciamos la atención.",
    })).rejects.toThrow(/Asigna un responsable/);
    expect(update.calls).toHaveLength(0);
  });

  it("exige una atención completada para resolver", async () => {
    const { transaction, update } = statusTransaction(IncidentStatus.IN_PROGRESS);
    await expect(transactionService(transaction).updateAdminIncidentStatus("worker-id", code, {
      status: IncidentStatus.RESOLVED,
      publicObservation: "Atendida.",
    })).rejects.toThrow(/atención completada/);
    expect(update.calls).toHaveLength(0);
  });

  it("solo cuenta atenciones registradas después de la última reapertura", async () => {
    const reopenedAt = new Date("2026-11-10T10:00:00.000Z");
    const { transaction, update } = statusTransaction(IncidentStatus.IN_PROGRESS);
    transaction.incidentHistory.findFirst = resolvedMock<unknown>({ changedAt: reopenedAt });
    const findIntervention = resolvedMock<unknown>({ id: "intervention-id" });
    transaction.intervention.findFirst = findIntervention;

    await transactionService(transaction, IncidentStatus.RESOLVED).updateAdminIncidentStatus("worker-id", code, {
      status: IncidentStatus.RESOLVED,
      publicObservation: "Atendida.",
    });

    expect(findIntervention.calls[0]?.[0]).toEqual(expect.objectContaining({
      where: { incidentId: "incident-id", result: "COMPLETED", createdAt: { gt: reopenedAt } },
    }));
    expect(update.calls).toHaveLength(1);
  });

  it("exige un motivo interno para rechazar", async () => {
    const { transaction, update } = statusTransaction(IncidentStatus.REPORTED);
    await expect(transactionService(transaction).updateAdminIncidentStatus("worker-id", code, {
      status: IncidentStatus.REJECTED,
      publicObservation: "No procede.",
      internalObservation: "corto",
    })).rejects.toThrow(/motivo del rechazo/);
    expect(update.calls).toHaveLength(0);
  });
});

describe("IncidentsService asignación de responsables", () => {
  function assignmentTransaction(options: { status?: IncidentStatus; workerActive?: boolean; current?: { id: string; workerId: string } | null } = {}) {
    const updateAssignment = resolvedMock({});
    const createAssignment = resolvedMock({});
    const createAudit = resolvedMock({});
    return {
      updateAssignment,
      createAssignment,
      createAudit,
      transaction: {
        incident: { findUnique: resolvedMock({ id: "incident-id", status: options.status ?? IncidentStatus.VERIFIED }), update: resolvedMock({}) },
        worker: { findUnique: resolvedMock({ id: workerId, active: options.workerActive ?? true }) },
        incidentAssignment: { findFirst: resolvedMock(options.current ?? null), update: updateAssignment, create: createAssignment },
        auditEvent: { create: createAudit },
      },
    };
  }

  it("asigna y deja constancia en la auditoría", async () => {
    const { transaction, createAssignment, createAudit, updateAssignment } = assignmentTransaction();
    await transactionService(transaction).assignIncident("supervisor-id", code, { workerId, note: "Cuadrilla de la mañana" });

    expect(updateAssignment.calls).toHaveLength(0);
    expect(createAssignment.calls[0]?.[0]).toEqual({
      data: expect.objectContaining({ incidentId: "incident-id", workerId, assignedById: "supervisor-id" }),
    });
    expect(createAudit.calls[0]?.[0]).toEqual({
      data: expect.objectContaining({ eventType: "INCIDENT_ASSIGNED", objectId: code }),
    });
  });

  it("al reasignar cierra la asignación anterior", async () => {
    const { transaction, updateAssignment, createAudit } = assignmentTransaction({ current: { id: "assignment-old", workerId: otherWorkerId } });
    await transactionService(transaction).assignIncident("supervisor-id", code, { workerId });

    expect(updateAssignment.calls[0]?.[0]).toEqual({
      where: { id: "assignment-old" },
      data: { active: false, unassignedAt: expect.any(Date) },
    });
    expect(createAudit.calls[0]?.[0]).toEqual({ data: expect.objectContaining({ eventType: "INCIDENT_REASSIGNED" }) });
  });

  it("rechaza asignar incidencias cerradas, personas inactivas o a la misma persona", async () => {
    await expect(transactionService(assignmentTransaction({ status: IncidentStatus.RESOLVED }).transaction)
      .assignIncident("supervisor-id", code, { workerId })).rejects.toThrow(/resuelta o rechazada/);
    await expect(transactionService(assignmentTransaction({ workerActive: false }).transaction)
      .assignIncident("supervisor-id", code, { workerId })).rejects.toThrow(/no está activa/);
    await expect(transactionService(assignmentTransaction({ current: { id: "assignment", workerId } }).transaction)
      .assignIncident("supervisor-id", code, { workerId })).rejects.toThrow(/ya está asignada/);
  });

  it("no permite dejar sin responsable una incidencia en proceso", async () => {
    const { transaction } = assignmentTransaction({ status: IncidentStatus.IN_PROGRESS, current: { id: "assignment", workerId } });
    await expect(transactionService(transaction).unassignIncident("supervisor-id", code)).rejects.toThrow(/necesita un responsable/);
  });
});

describe("IncidentsService registro de atenciones", () => {
  function interventionTransaction(options: { status?: IncidentStatus; assigned?: boolean } = {}) {
    const createIntervention = resolvedMock({});
    return {
      createIntervention,
      transaction: {
        incident: {
          findUnique: resolvedMock({ id: "incident-id", status: options.status ?? IncidentStatus.IN_PROGRESS, createdAt }),
          update: resolvedMock({}),
        },
        incidentAssignment: { findFirst: resolvedMock(options.assigned === false ? null : { id: "assignment" }) },
        intervention: { create: createIntervention },
      },
    };
  }

  it("registra la atención del operario asignado", async () => {
    const { transaction, createIntervention } = interventionTransaction();
    await transactionService(transaction, IncidentStatus.IN_PROGRESS).recordIntervention(
      { id: workerId, role: UserRole.OPERATOR },
      code,
      { action: "Se recogieron los residuos y se limpió la vía.", result: "COMPLETED", performedAt: "2026-11-02T15:00:00.000Z" },
    );
    expect(createIntervention.calls[0]?.[0]).toEqual({
      data: expect.objectContaining({ workerId, result: "COMPLETED", performedAt: new Date("2026-11-02T15:00:00.000Z") }),
    });
  });

  it("impide que un operario no asignado registre atenciones", async () => {
    const { transaction, createIntervention } = interventionTransaction({ assigned: false });
    await expect(transactionService(transaction).recordIntervention(
      { id: workerId, role: UserRole.OPERATOR },
      code,
      { action: "Limpieza realizada.", result: "COMPLETED" },
    )).rejects.toThrow(/persona asignada/);
    expect(createIntervention.calls).toHaveLength(0);
  });

  it("solo admite atenciones en proceso y con fechas coherentes", async () => {
    const supervisor = { id: workerId, role: UserRole.SUPERVISOR };
    await expect(transactionService(interventionTransaction({ status: IncidentStatus.VERIFIED }).transaction)
      .recordIntervention(supervisor, code, { action: "Limpieza realizada.", result: "COMPLETED" })).rejects.toThrow(/en proceso/);
    await expect(transactionService(interventionTransaction().transaction)
      .recordIntervention(supervisor, code, { action: "Limpieza realizada.", result: "COMPLETED", performedAt: "2026-10-01T00:00:00.000Z" }))
      .rejects.toThrow(/anterior al reporte/);
    await expect(transactionService(interventionTransaction().transaction)
      .recordIntervention(supervisor, code, { action: "Limpieza realizada.", result: "COMPLETED", performedAt: "2099-01-01T00:00:00.000Z" }))
      .rejects.toThrow(/futuro/);
  });
});

describe("IncidentsService registro por el personal", () => {
  const categoryId = "c7afc370-3ea4-4909-b2f6-d0d52ab2f61a";
  const input = {
    categoryId,
    description: "Acumulación de residuos reportada por teléfono.",
    addressReference: "Jr. Ejemplo, frente al mercado",
    location: { latitude: -5.64, longitude: -78.53 },
    source: "STAFF_PHONE" as const,
  };

  function staffService(nodeEnvironment: string) {
    const createIncident = resolvedMock({ id: "incident-id", publicCode: "BL-P-2026-ABC" });
    const createAssignment = resolvedMock({});
    const createAudit = resolvedMock({});
    const transaction = {
      category: { findUnique: resolvedMock({ id: categoryId, active: true }) },
      incident: { create: createIncident },
      incidentAssignment: { create: createAssignment },
      auditEvent: { create: createAudit },
    };
    const instance = new IncidentsService(
      {
        enabled: true,
        db: { $transaction: async (callback: (client: typeof transaction) => Promise<unknown>) => callback(transaction) },
      } as unknown as PrismaService,
      {} as AuthCryptoService,
      { get: (key: string) => key === "NODE_ENV" ? nodeEnvironment : undefined } as unknown as ConfigService,
    );
    return { instance, createIncident, createAssignment, createAudit };
  }

  it("registra la incidencia con el canal, el autor y doble historial, marcada sintética fuera de producción", async () => {
    const { instance, createIncident, createAssignment, createAudit } = staffService("development");

    const result = await instance.createByStaff({ id: workerId }, input);

    const data = (createIncident.calls[0]?.[0] as { data: Record<string, unknown> }).data;
    expect(data).toEqual(expect.objectContaining({
      source: "STAFF_PHONE",
      reportedByWorkerId: workerId,
      isSynthetic: true,
      status: IncidentStatus.REPORTED,
    }));
    expect(data).not.toHaveProperty("citizenId");
    const history = (data.history as { create: { isPublic: boolean; workerId?: string }[] }).create;
    expect(history.map((event) => event.isPublic)).toEqual([true, false]);
    expect(history[0]).not.toHaveProperty("workerId");
    expect(createAssignment.calls).toHaveLength(0);
    expect(createAudit.calls[0]?.[0]).toEqual({ data: expect.objectContaining({ eventType: "INCIDENT_REGISTERED_BY_STAFF" }) });
    expect(result.incident).toEqual({ code: "BL-P-2026-ABC", synthetic: true });
  });

  it("en producción guarda datos reales y puede asignarla a quien la registra", async () => {
    const { instance, createIncident, createAssignment } = staffService("production");

    await instance.createByStaff({ id: workerId }, { ...input, source: "STAFF_FIELD", assignToMe: true });

    expect((createIncident.calls[0]?.[0] as { data: Record<string, unknown> }).data).toEqual(expect.objectContaining({ isSynthetic: false }));
    expect(createAssignment.calls[0]?.[0]).toEqual({
      data: expect.objectContaining({ workerId, assignedById: workerId }),
    });
  });

  it("rechaza ubicaciones fuera de Bagua, incluidas las sintéticas 0,0", async () => {
    const { instance, createIncident } = staffService("development");
    await expect(instance.createByStaff({ id: workerId }, { ...input, location: { latitude: 0, longitude: 0 } })).rejects.toThrow(/zona urbana/);
    expect(createIncident.calls).toHaveLength(0);
  });
});

describe("IncidentsService bandeja personal", () => {
  it("lista solo las asignaciones activas de quien consulta", async () => {
    const findMany = resolvedMock([{
      assignedAt: updatedAt,
      incident: {
        publicCode: code,
        status: IncidentStatus.IN_PROGRESS,
        createdAt,
        updatedAt,
        isSynthetic: true,
        addressReference: "Referencia",
        category: { name: "Residuos sólidos" },
        sector: null,
        history: [],
        interventions: [],
      },
    }]);
    const result = await service({ incidentAssignment: { findMany } }).listMyIncidents(workerId);

    expect((findMany.calls[0]?.[0] as { where: unknown }).where).toEqual({ workerId, active: true });
    expect(result.incidents).toEqual([expect.objectContaining({ code, status: IncidentStatus.IN_PROGRESS, lastInterventionAt: null })]);
  });
});

describe("IncidentsService detalle operativo", () => {
  const assignment = {
    id: "assignment",
    active: true,
    assignedAt: updatedAt,
    unassignedAt: null,
    worker: { id: workerId, fullName: "Operario sintético", role: { code: "OPERATOR" } },
    assignedBy: { fullName: "Supervisor sintético" },
  };
  const completed = {
    id: "intervention",
    action: "Limpieza realizada.",
    result: "COMPLETED",
    performedAt: updatedAt,
    createdAt: updatedAt,
    worker: { fullName: "Operario sintético", role: { code: "OPERATOR" } },
  };

  it("informa responsable, atenciones y requisitos de cierre", async () => {
    const result = await service({
      incident: { findUnique: resolvedMock(detailRecord(IncidentStatus.IN_PROGRESS, { assignments: [assignment], interventions: [completed] })) },
    }).getAdminIncident(code);

    expect(result.incident.assignment).toEqual({
      worker: { id: workerId, fullName: "Operario sintético", role: "OPERATOR" },
      assignedBy: "Supervisor sintético",
      assignedAt: updatedAt.toISOString(),
    });
    expect(result.incident.interventions).toHaveLength(1);
    expect(result.incident.requirements).toEqual({ hasActiveAssignment: true, hasCompletedIntervention: true });
  });

  it("una atención completada antes de reabrir ya no permite resolver", async () => {
    const history = [{
      id: "reopen",
      previousStatus: IncidentStatus.RESOLVED,
      newStatus: IncidentStatus.REOPENED,
      observation: "Se reabrió.",
      isPublic: true,
      changedAt: new Date("2026-11-05T00:00:00.000Z"),
      worker: null,
    }];
    const result = await service({
      incident: { findUnique: resolvedMock(detailRecord(IncidentStatus.REOPENED, { assignments: [], interventions: [completed], history })) },
    }).getAdminIncident(code);

    expect(result.incident.requirements).toEqual({ hasActiveAssignment: false, hasCompletedIntervention: false });
  });
});
