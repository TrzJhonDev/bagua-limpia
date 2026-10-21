import { NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { IncidentStatus } from "../generated/prisma/client";
import type { PrismaService } from "../prisma/prisma.service";
import type { CreateIncidentDto } from "./dto/create-incident.dto";
import { IncidentsService } from "./incidents.service";

const citizenId = "34ac39ce-6d95-4d2d-a323-b8ac2a6f3a0e";
const categoryId = "c7afc370-3ea4-4909-b2f6-d0d52ab2f61a";
const idempotencyKey = "ab6c0e30-3a95-4bbb-9421-ea05d1de0cd5";
const input: CreateIncidentDto = {
  categoryId,
  description: "Residuos acumulados junto al contenedor municipal.",
  addressReference: "Frente al mercado",
  location: { latitude: -5.637, longitude: -78.531 },
};

type AsyncMock<T> = ((...args: unknown[]) => Promise<T>) & { calls: unknown[][] };

function resolvedMock<T>(value: T): AsyncMock<T> {
  const calls: unknown[][] = [];
  const mock = (async (...args: unknown[]) => {
    calls.push(args);
    return value;
  }) as AsyncMock<T>;
  mock.calls = calls;
  return mock;
}

function createSubject(options?: { enabled?: boolean }) {
  const transactionCalls: unknown[][] = [];
  const categoryFindMany = resolvedMock([{ id: categoryId, name: "Contenedor lleno" }]);
  const incidentFindMany = resolvedMock([]);
  const db = {
    category: { findMany: categoryFindMany },
    incident: { findMany: incidentFindMany },
    $transaction: async (...args: unknown[]) => {
      transactionCalls.push(args);
      throw new Error("La transacción no debe iniciarse mientras la creación esté bloqueada.");
    },
  };
  const prisma = { enabled: options?.enabled ?? true, db } as unknown as PrismaService;

  return {
    service: new IncidentsService(prisma),
    categoryFindMany,
    incidentFindMany,
    transactionCalls,
  };
}

function expectCreationBlocked(service: IncidentsService) {
  try {
    service.create(citizenId, idempotencyKey, input);
    throw new Error("La creación de incidencias no debe completarse.");
  } catch (error) {
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    if (!(error instanceof ServiceUnavailableException)) throw error;
    expect(error.getStatus()).toBe(503);
  }
}

describe("IncidentsService", () => {
  it("consulta solo los reportes del ciudadano autenticado y omite datos privados", async () => {
    const createdAt = new Date("2026-10-20T15:30:00.000Z");
    const updatedAt = new Date("2026-10-21T10:15:00.000Z");
    const incidentFindMany = resolvedMock([
      {
        publicCode: "BL-2026-000001",
        status: IncidentStatus.IN_PROGRESS,
        createdAt,
        updatedAt,
        category: { name: "Contenedor lleno" },
      },
    ]);
    const db = { incident: { findMany: incidentFindMany } };
    const service = new IncidentsService({ enabled: true, db } as unknown as PrismaService);

    await expect(service.listCitizenIncidents(citizenId)).resolves.toEqual({
      reports: [
        {
          code: "BL-2026-000001",
          category: "Contenedor lleno",
          status: IncidentStatus.IN_PROGRESS,
          createdAt: "2026-10-20T15:30:00.000Z",
          updatedAt: "2026-10-21T10:15:00.000Z",
        },
      ],
    });
    expect(incidentFindMany.calls).toEqual([[
      {
        where: { citizenId },
        select: {
          publicCode: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          category: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
      },
    ]]);
  });

  it("devuelve una lista vacía válida cuando el ciudadano no tiene reportes", async () => {
    const { service } = createSubject();

    await expect(service.listCitizenIncidents(citizenId)).resolves.toEqual({ reports: [] });
  });

  it("no presenta un error de persistencia como una lista vacía", async () => {
    const db = {
      incident: { findMany: async () => { throw new Error("connection refused"); } },
    };
    const service = new IncidentsService({ enabled: true, db } as unknown as PrismaService);

    await expect(service.listCitizenIncidents(citizenId)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("devuelve el detalle propio con descripción e historial público real", async () => {
    const createdAt = new Date("2026-10-20T15:30:00.000Z");
    const updatedAt = new Date("2026-10-21T10:15:00.000Z");
    const changedAt = new Date("2026-10-21T09:00:00.000Z");
    const incidentFindFirst = resolvedMock({
      publicCode: "BL-2026-000001",
      description: "Residuos acumulados junto al contenedor municipal.",
      status: IncidentStatus.IN_PROGRESS,
      createdAt,
      updatedAt,
      category: { name: "Contenedor lleno" },
      history: [{
        previousStatus: IncidentStatus.VERIFIED,
        newStatus: IncidentStatus.IN_PROGRESS,
        observation: "La atención municipal está en curso.",
        changedAt,
      }],
    });
    const service = new IncidentsService({
      enabled: true,
      db: { incident: { findFirst: incidentFindFirst } },
    } as unknown as PrismaService);

    await expect(service.getCitizenIncident(citizenId, "BL-2026-000001")).resolves.toEqual({
      report: {
        code: "BL-2026-000001",
        category: "Contenedor lleno",
        description: "Residuos acumulados junto al contenedor municipal.",
        status: IncidentStatus.IN_PROGRESS,
        createdAt: "2026-10-20T15:30:00.000Z",
        updatedAt: "2026-10-21T10:15:00.000Z",
        history: [{
          previousStatus: IncidentStatus.VERIFIED,
          status: IncidentStatus.IN_PROGRESS,
          observation: "La atención municipal está en curso.",
          changedAt: "2026-10-21T09:00:00.000Z",
        }],
      },
    });
    expect(incidentFindFirst.calls).toEqual([[
      {
        where: { citizenId, publicCode: "BL-2026-000001" },
        select: {
          publicCode: true,
          description: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          category: { select: { name: true } },
          history: {
            where: { isPublic: true },
            select: {
              previousStatus: true,
              newStatus: true,
              observation: true,
              changedAt: true,
            },
            orderBy: { changedAt: "asc" },
          },
        },
      },
    ]]);
  });

  it("responde igual para un reporte inexistente o ajeno sin filtrar su existencia", async () => {
    const incidentFindFirst = resolvedMock(null);
    const service = new IncidentsService({
      enabled: true,
      db: { incident: { findFirst: incidentFindFirst } },
    } as unknown as PrismaService);

    await expect(service.getCitizenIncident(citizenId, "BL-2026-AJENO")).rejects.toBeInstanceOf(NotFoundException);
    expect(incidentFindFirst.calls[0]).toEqual([
      expect.objectContaining({ where: { citizenId, publicCode: "BL-2026-AJENO" } }),
    ]);
  });

  it("distingue un fallo de conexión de un reporte no encontrado", async () => {
    const service = new IncidentsService({
      enabled: true,
      db: { incident: { findFirst: async () => { throw new Error("connection refused"); } } },
    } as unknown as PrismaService);

    await expect(service.getCitizenIncident(citizenId, "BL-2026-000001")).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("devuelve solamente las categorías activas", async () => {
    const { service, categoryFindMany } = createSubject();

    await expect(service.listActiveCategories()).resolves.toEqual({
      categories: [{ id: categoryId, name: "Contenedor lleno" }],
    });
    expect(categoryFindMany.calls).toEqual([[
      {
        where: { active: true },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      },
    ]]);
  });

  it("devuelve 503 cuando la creación está deshabilitada", () => {
    const { service } = createSubject();

    expectCreationBlocked(service);
  });

  it("continúa devolviendo 503 aunque INCIDENT_CREATION_ENABLED sea true", () => {
    const previousValue = process.env.INCIDENT_CREATION_ENABLED;
    process.env.INCIDENT_CREATION_ENABLED = "true";
    try {
      const { service } = createSubject();
      expectCreationBlocked(service);
    } finally {
      if (previousValue === undefined) delete process.env.INCIDENT_CREATION_ENABLED;
      else process.env.INCIDENT_CREATION_ENABLED = previousValue;
    }
  });

  it("no interpreta una sesión ciudadana válida como identidad verificada", () => {
    const { service } = createSubject({ enabled: true });

    expectCreationBlocked(service);
  });

  it("no inicia transacciones ni procesa claves cuando bloquea la solicitud", () => {
    const { service, categoryFindMany, transactionCalls } = createSubject({ enabled: true });

    expectCreationBlocked(service);
    expect(transactionCalls).toHaveLength(0);
    expect(categoryFindMany.calls).toHaveLength(0);
  });

  it("construye el resumen administrativo con datos reales y sin datos personales", async () => {
    const createdAt = new Date("2026-10-20T15:30:00.000Z");
    const db = {
      incident: {
        count: resolvedMock(2),
        groupBy: resolvedMock([
          { status: IncidentStatus.REPORTED, _count: { _all: 1 } },
          { status: IncidentStatus.RESOLVED, _count: { _all: 1 } },
        ]),
        findMany: resolvedMock([
          {
            id: "incident-id",
            publicCode: "BL-2026-000001",
            status: IncidentStatus.REPORTED,
            createdAt,
            category: { name: "Contenedor lleno" },
            sector: { name: "Centro" },
          },
        ]),
      },
      category: {
        findMany: resolvedMock([
          { id: categoryId, name: "Contenedor lleno", _count: { incidents: 2 } },
          { id: "empty-category", name: "Sin incidencias", _count: { incidents: 0 } },
        ]),
      },
    };
    const service = new IncidentsService({ enabled: true, db } as unknown as PrismaService);

    await expect(service.getAdminDashboardSummary()).resolves.toEqual({
      total: 2,
      byStatus: [
        { status: IncidentStatus.REPORTED, count: 1 },
        { status: IncidentStatus.VERIFIED, count: 0 },
        { status: IncidentStatus.IN_PROGRESS, count: 0 },
        { status: IncidentStatus.RESOLVED, count: 1 },
        { status: IncidentStatus.REJECTED, count: 0 },
        { status: IncidentStatus.REOPENED, count: 0 },
      ],
      recent: [
        {
          id: "incident-id",
          code: "BL-2026-000001",
          createdAt: "2026-10-20T15:30:00.000Z",
          status: IncidentStatus.REPORTED,
          category: "Contenedor lleno",
          sector: "Centro",
        },
      ],
      categories: [{ id: categoryId, name: "Contenedor lleno", count: 2 }],
    });
  });

  it("devuelve contadores en cero cuando todavía no existen incidencias", async () => {
    const db = {
      incident: {
        count: resolvedMock(0),
        groupBy: resolvedMock([]),
        findMany: resolvedMock([]),
      },
      category: { findMany: resolvedMock([]) },
    };
    const service = new IncidentsService({ enabled: true, db } as unknown as PrismaService);

    const result = await service.getAdminDashboardSummary();
    expect(result).toMatchObject({ total: 0, recent: [], categories: [] });
    expect(result.byStatus).toHaveLength(6);
    expect(result.byStatus.every(({ count }) => count === 0)).toBe(true);
  });
});
