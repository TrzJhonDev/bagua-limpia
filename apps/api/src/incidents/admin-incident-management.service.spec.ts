import { ConflictException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import type { AuthCryptoService } from "../auth/auth-crypto.service";
import { IncidentStatus } from "../generated/prisma/client";
import type { PrismaService } from "../prisma/prisma.service";
import { IncidentsService } from "./incidents.service";

type AsyncMock<T> = ((...args: unknown[]) => Promise<T>) & { calls: unknown[][] };

function resolvedMock<T>(value: T): AsyncMock<T> {
  const calls: unknown[][] = [];
  const mock = (async (...args: unknown[]) => { calls.push(args); return value; }) as AsyncMock<T>;
  mock.calls = calls;
  return mock;
}

function serviceWith(db: unknown) {
  return new IncidentsService(
    { enabled: true, db } as unknown as PrismaService,
    {} as AuthCryptoService,
    {} as ConfigService,
  );
}

const categoryId = "c7afc370-3ea4-4909-b2f6-d0d52ab2f61a";
const code = "BL-L-2026-TEST";
const createdAt = new Date("2026-10-25T14:00:00.000Z");
const updatedAt = new Date("2026-10-25T15:00:00.000Z");

function detailRecord(status: IncidentStatus = IncidentStatus.REPORTED) {
  return {
    publicCode: code,
    description: "PRUEBA LOCAL E2E: residuos en una vía pública.",
    status,
    latitude: -5.64,
    longitude: -78.53,
    addressReference: "Referencia sintética",
    isSynthetic: true,
    createdAt,
    updatedAt,
    category: { id: categoryId, name: "Residuos sólidos" },
    sector: null,
    history: [
      {
        id: "history-public",
        previousStatus: null,
        newStatus: IncidentStatus.REPORTED,
        observation: "Reporte registrado localmente.",
        isPublic: true,
        changedAt: createdAt,
        worker: null,
      },
      {
        id: "history-internal",
        previousStatus: IncidentStatus.REPORTED,
        newStatus: IncidentStatus.VERIFIED,
        observation: "Revisión interna.",
        isPublic: false,
        changedAt: updatedAt,
        worker: { fullName: "Supervisor sintético", role: { code: "SUPERVISOR" } },
      },
    ],
  };
}

describe("IncidentsService municipal management", () => {
  it("lista con filtros de estado, categoría y código sin seleccionar datos personales", async () => {
    const findMany = resolvedMock([
      {
        publicCode: code,
        status: IncidentStatus.REPORTED,
        createdAt,
        updatedAt,
        isSynthetic: true,
        addressReference: "Jirón Comercio, Bagua",
        latitude: -5.64,
        longitude: -78.53,
        category: { id: categoryId, name: "Residuos sólidos" },
        sector: null,
      },
    ]);
    const service = serviceWith({
      incident: { findMany },
      category: { findMany: resolvedMock([{ id: categoryId, name: "Residuos sólidos" }]) },
    });

    const result = await service.listAdminIncidents({
      status: IncidentStatus.REPORTED,
      categoryId,
      search: "BL-L-2026",
    });

    expect(result.incidents).toEqual([
      {
        code,
        status: IncidentStatus.REPORTED,
        category: { id: categoryId, name: "Residuos sólidos" },
        sector: null,
        isSynthetic: true,
        locationLabel: "Jirón Comercio, Bagua",
        createdAt: createdAt.toISOString(),
        updatedAt: updatedAt.toISOString(),
      },
    ]);
    const call = findMany.calls[0]![0] as { where: unknown; select: Record<string, unknown> };
    expect(call.where).toEqual({
      status: IncidentStatus.REPORTED,
      categoryId,
      publicCode: { contains: "BL-L-2026" },
    });
    expect(call.select).not.toHaveProperty("citizen");
    expect(call.select).not.toHaveProperty("citizenId");
  });

  it("distingue entre una dirección ausente y las coordenadas sintéticas 0,0", async () => {
    const service = serviceWith({
      incident: { findMany: resolvedMock([
        {
          publicCode: "BL-L-VALID",
          status: IncidentStatus.REPORTED,
          createdAt,
          updatedAt,
          isSynthetic: true,
          addressReference: null,
          latitude: -5.64,
          longitude: -78.53,
          category: { id: categoryId, name: "Residuos sólidos" },
          sector: null,
        },
        {
          publicCode: "BL-L-ZERO",
          status: IncidentStatus.REPORTED,
          createdAt,
          updatedAt,
          isSynthetic: true,
          addressReference: null,
          latitude: 0,
          longitude: 0,
          category: { id: categoryId, name: "Residuos sólidos" },
          sector: null,
        },
      ]) },
      category: { findMany: resolvedMock([]) },
    });

    const result = await service.listAdminIncidents({});
    expect(result.incidents.map((incident) => incident.locationLabel)).toEqual([
      "Dirección no disponible",
      "Registro sintético sin ubicación real",
    ]);
  });

  it("devuelve detalle operativo e identifica por separado eventos públicos e internos", async () => {
    const service = serviceWith({ incident: { findUnique: resolvedMock(detailRecord()) } });
    const result = await service.getAdminIncident(code);

    expect(result.incident).toMatchObject({
      code,
      status: IncidentStatus.REPORTED,
      allowedTransitions: [IncidentStatus.VERIFIED, IncidentStatus.REJECTED],
      location: { latitude: -5.64, longitude: -78.53, reference: "Referencia sintética", synthetic: true, mappable: true },
    });
    expect(result.incident.history).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "history-public", audience: "PUBLIC", worker: null }),
      expect.objectContaining({
        id: "history-internal",
        audience: "INTERNAL",
        worker: { fullName: "Supervisor sintético", role: "SUPERVISOR" },
      }),
    ]));
    expect(result.incident).not.toHaveProperty("citizenId");
  });

  it("aplica una transición válida y registra historiales público e interno", async () => {
    const update = resolvedMock({});
    const createHistory = resolvedMock({});
    const transaction = {
      incident: {
        findUnique: resolvedMock({ id: "incident-id", status: IncidentStatus.REPORTED }),
        update,
      },
      incidentHistory: { create: createHistory },
    };
    const db = {
      incident: { findUnique: resolvedMock(detailRecord(IncidentStatus.VERIFIED)) },
      $transaction: async (callback: (client: typeof transaction) => Promise<unknown>) => callback(transaction),
    };
    const service = serviceWith(db);

    const result = await service.updateAdminIncidentStatus("worker-id", code, {
      status: IncidentStatus.VERIFIED,
      publicObservation: "El reporte fue verificado por el equipo municipal.",
      internalObservation: "Validación interna completada.",
    });

    expect(result.incident.status).toBe(IncidentStatus.VERIFIED);
    expect(update.calls).toHaveLength(1);
    expect(createHistory.calls).toHaveLength(2);
    expect(createHistory.calls[0]![0]).toEqual(expect.objectContaining({
      data: expect.objectContaining({ workerId: "worker-id", isPublic: false }),
    }));
    expect(createHistory.calls[1]![0]).toEqual(expect.objectContaining({
      data: expect.objectContaining({ isPublic: true }),
    }));
    expect((createHistory.calls[1]![0] as { data: Record<string, unknown> }).data).not.toHaveProperty("workerId");
  });

  it("rechaza una transición inválida sin escribir estado ni historial", async () => {
    const update = resolvedMock({});
    const createHistory = resolvedMock({});
    const transaction = {
      incident: {
        findUnique: resolvedMock({ id: "incident-id", status: IncidentStatus.REPORTED }),
        update,
      },
      incidentHistory: { create: createHistory },
    };
    const service = serviceWith({
      $transaction: async (callback: (client: typeof transaction) => Promise<unknown>) => callback(transaction),
    });

    await expect(service.updateAdminIncidentStatus("worker-id", code, {
      status: IncidentStatus.RESOLVED,
      publicObservation: "Intento inválido.",
    })).rejects.toBeInstanceOf(ConflictException);
    expect(update.calls).toHaveLength(0);
    expect(createHistory.calls).toHaveLength(0);
  });
});
