import { ServiceUnavailableException } from "@nestjs/common";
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
  const db = {
    category: { findMany: categoryFindMany },
    $transaction: async (...args: unknown[]) => {
      transactionCalls.push(args);
      throw new Error("La transacción no debe iniciarse mientras la creación esté bloqueada.");
    },
  };
  const prisma = { enabled: options?.enabled ?? true, db } as unknown as PrismaService;

  return {
    service: new IncidentsService(prisma),
    categoryFindMany,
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
});
