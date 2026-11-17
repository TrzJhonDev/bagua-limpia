import { createHash } from "node:crypto";
import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import type { AuthCryptoService } from "../auth/auth-crypto.service";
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

type AsyncMock<T> = ((...args: unknown[]) => Promise<T>) & {
  calls: unknown[][];
};

function resolvedMock<T>(value: T): AsyncMock<T> {
  const calls: unknown[][] = [];
  const mock = (async (...args: unknown[]) => {
    calls.push(args);
    return value;
  }) as AsyncMock<T>;
  mock.calls = calls;
  return mock;
}

function createConfig(overrides: Record<string, string> = {}) {
  const values: Record<string, string> = {
    NODE_ENV: "development",
    INCIDENT_CREATION_MODE: "disabled",
    INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS: "",
    INCIDENT_IDEMPOTENCY_TTL_HOURS: "24",
    DATABASE_URL: "postgresql://synthetic:synthetic@localhost:5432/bagua_limpia_dev",
    ...overrides,
  };
  return {
    get: (key: string, fallback?: string) => values[key] ?? fallback,
  } as unknown as ConfigService;
}

const crypto = {
  protectIdempotencyKey: (value: string) => `hash:${value}`,
} as unknown as AuthCryptoService;

function createService(db: unknown, configOverrides: Record<string, string> = {}) {
  return new IncidentsService({ enabled: true, db } as unknown as PrismaService, crypto, createConfig(configOverrides));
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
  const prisma = {
    enabled: options?.enabled ?? true,
    db,
  } as unknown as PrismaService;

  return {
    service: new IncidentsService(prisma, crypto, createConfig()),
    categoryFindMany,
    incidentFindMany,
    transactionCalls,
  };
}

function createCreationSubject(
  options: {
    config?: Record<string, string>;
    connectedDatabase?: string;
    category?: { id: string; active: boolean } | null;
    priorRequest?: {
      requestFingerprint: string;
      incident: { publicCode: string; status: IncidentStatus; createdAt: Date };
    } | null;
  } = {},
) {
  const queryTarget = resolvedMock([
    {
      databaseName: options.connectedDatabase ?? "bagua_limpia_dev",
    },
  ]);
  const findCategory = resolvedMock(options.category === undefined ? { id: categoryId, active: true } : options.category);
  const createIncident = resolvedMock({
    id: "incident-id",
    publicCode: "BL-L-2026-ABCDEF123456",
    status: IncidentStatus.REPORTED,
    createdAt: new Date("2026-10-22T10:00:00.000Z"),
  });
  const createSubmission = resolvedMock({ id: "submission-id" });
  const transactionCalls: unknown[][] = [];
  const transaction = {
    incidentSubmissionRequest: {
      findUnique: resolvedMock(options.priorRequest ?? null),
      create: createSubmission,
    },
    category: { findUnique: findCategory },
    incident: { create: createIncident },
  };
  const db = {
    $queryRawUnsafe: queryTarget,
    $transaction: async (callback: (client: typeof transaction) => Promise<unknown>) => {
      transactionCalls.push([callback]);
      return callback(transaction);
    },
  };
  return {
    service: createService(db, {
      INCIDENT_CREATION_MODE: "local-sandbox",
      INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS: citizenId,
      ...options.config,
    }),
    queryTarget,
    createIncident,
    createSubmission,
    transactionCalls,
  };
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
    const service = createService(db);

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
    expect(incidentFindMany.calls).toEqual([
      [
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
      ],
    ]);
  });

  it("devuelve una lista vacía válida cuando el ciudadano no tiene reportes", async () => {
    const { service } = createSubject();

    await expect(service.listCitizenIncidents(citizenId)).resolves.toEqual({
      reports: [],
    });
  });

  it("no presenta un error de persistencia como una lista vacía", async () => {
    const db = {
      incident: {
        findMany: async () => {
          throw new Error("connection refused");
        },
      },
    };
    const service = createService(db);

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
      history: [
        {
          previousStatus: IncidentStatus.VERIFIED,
          newStatus: IncidentStatus.IN_PROGRESS,
          observation: "La atención municipal está en curso.",
          changedAt,
        },
      ],
    });
    const service = createService({
      incident: { findFirst: incidentFindFirst },
    });

    await expect(service.getCitizenIncident(citizenId, "BL-2026-000001")).resolves.toEqual({
      report: {
        code: "BL-2026-000001",
        category: "Contenedor lleno",
        description: "Residuos acumulados junto al contenedor municipal.",
        status: IncidentStatus.IN_PROGRESS,
        createdAt: "2026-10-20T15:30:00.000Z",
        updatedAt: "2026-10-21T10:15:00.000Z",
        photo: { available: false },
        history: [
          {
            previousStatus: IncidentStatus.VERIFIED,
            status: IncidentStatus.IN_PROGRESS,
            observation: "La atención municipal está en curso.",
            changedAt: "2026-10-21T09:00:00.000Z",
          },
        ],
      },
    });
    expect(incidentFindFirst.calls).toEqual([
      [
        {
          where: { citizenId, publicCode: "BL-2026-000001" },
          select: {
            publicCode: true,
            description: true,
            status: true,
            createdAt: true,
            updatedAt: true,
            category: { select: { name: true } },
            evidence: { select: { id: true }, take: 1 },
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
      ],
    ]);
  });

  it("responde igual para un reporte inexistente o ajeno sin filtrar su existencia", async () => {
    const incidentFindFirst = resolvedMock(null);
    const service = createService({
      incident: { findFirst: incidentFindFirst },
    });

    await expect(service.getCitizenIncident(citizenId, "BL-2026-AJENO")).rejects.toBeInstanceOf(NotFoundException);
    expect(incidentFindFirst.calls[0]).toEqual([
      expect.objectContaining({
        where: { citizenId, publicCode: "BL-2026-AJENO" },
      }),
    ]);
  });

  it("distingue un fallo de conexión de un reporte no encontrado", async () => {
    const service = createService({
      incident: {
        findFirst: async () => {
          throw new Error("connection refused");
        },
      },
    });

    await expect(service.getCitizenIncident(citizenId, "BL-2026-000001")).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("devuelve solamente las categorías activas", async () => {
    const { service, categoryFindMany } = createSubject();

    await expect(service.listActiveCategories()).resolves.toEqual({
      categories: [{ id: categoryId, name: "Contenedor lleno" }],
    });
    expect(categoryFindMany.calls).toEqual([
      [
        {
          where: { active: true },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        },
      ],
    ]);
  });

  it("si dos envíos simultáneos usan la misma clave, devuelve la incidencia que ganó en lugar de un error", async () => {
    const requestFingerprint = createHash("sha256")
      .update(JSON.stringify({
        categoryId: input.categoryId,
        description: input.description,
        addressReference: input.addressReference ?? null,
        latitude: input.location.latitude,
        longitude: input.location.longitude,
      }))
      .digest("hex");
    const winner = { requestFingerprint, incident: { publicCode: "BL-L-2026-GANADOR", status: IncidentStatus.REPORTED, createdAt: new Date(0) } };
    const db = {
      $queryRawUnsafe: resolvedMock([{ databaseName: "bagua_limpia_dev" }]),
      incidentSubmissionRequest: { findUnique: resolvedMock(winner) },
      $transaction: async () => { throw Object.assign(new Error("unique"), { code: "P2002" }); },
    };
    const service = createService(db, { INCIDENT_CREATION_MODE: "local-sandbox", INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS: citizenId });

    await expect(service.create(citizenId, idempotencyKey, input)).resolves.toMatchObject({ incident: { code: "BL-L-2026-GANADOR" } });
  });

  it("devuelve 503 cuando la creación está deshabilitada", async () => {
    const { service } = createSubject();

    await expect(service.create(citizenId, idempotencyKey, input)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("expone el sandbox solamente cuando todas las condiciones locales están verificadas", async () => {
    const subject = createCreationSubject();

    await expect(subject.service.getLocalSandboxAvailability(citizenId)).resolves.toEqual({
      localSandboxAvailable: true,
      creationAvailable: true,
      synthetic: true,
      requiresIdentityVerification: false,
      requiresTermsAcceptance: false,
    });
    expect(subject.queryTarget.calls).toHaveLength(1);
  });

  it("una base remota de desarrollo (Neon) solo se admite con la autorización expresa", async () => {
    const neon = "postgresql://synthetic:synthetic@ep-x-pooler.sa-east-1.aws.neon.tech/bagua_limpia_dev?sslmode=require";
    const unauthorized = createCreationSubject({ config: { DATABASE_URL: neon } });
    const authorized = createCreationSubject({ config: { DATABASE_URL: neon, DEVELOPMENT_DATABASE_ALLOW_REMOTE: "true" } });
    const otherDatabase = createCreationSubject({
      config: { DATABASE_URL: neon.replace("bagua_limpia_dev", "neondb"), DEVELOPMENT_DATABASE_ALLOW_REMOTE: "true" },
    });

    await expect(unauthorized.service.getLocalSandboxAvailability(citizenId)).resolves.toMatchObject({ localSandboxAvailable: false });
    expect(unauthorized.queryTarget.calls).toHaveLength(0);
    await expect(authorized.service.getLocalSandboxAvailability(citizenId)).resolves.toMatchObject({ localSandboxAvailable: true });
    expect(authorized.queryTarget.calls).toHaveLength(1);
    await expect(otherDatabase.service.getLocalSandboxAvailability(citizenId)).resolves.toMatchObject({ localSandboxAvailable: false });
  });

  it("oculta el sandbox en producción y para ciudadanos no autorizados", async () => {
    const production = createCreationSubject({
      config: { NODE_ENV: "production" },
    });
    const unauthorized = createCreationSubject({
      config: {
        INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS: "8db0302e-574a-44c3-9108-c454b1807102",
      },
    });

    await expect(production.service.getLocalSandboxAvailability(citizenId)).resolves.toMatchObject({
      localSandboxAvailable: false,
      creationAvailable: false,
    });
    await expect(unauthorized.service.getLocalSandboxAvailability(citizenId)).resolves.toMatchObject({
      localSandboxAvailable: false,
      creationAvailable: false,
    });
    expect(production.queryTarget.calls).toHaveLength(0);
    expect(unauthorized.queryTarget.calls).toHaveLength(0);
  });

  it("producción siempre devuelve 503 aunque el modo local esté configurado", async () => {
    const subject = createCreationSubject({
      config: { NODE_ENV: "production" },
    });

    await expect(subject.service.create(citizenId, idempotencyKey, input)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(subject.queryTarget.calls).toHaveLength(0);
    expect(subject.transactionCalls).toHaveLength(0);
  });

  it("desarrollo sin la bandera local devuelve 503", async () => {
    const subject = createCreationSubject({
      config: { INCIDENT_CREATION_MODE: "disabled" },
    });

    await expect(subject.service.create(citizenId, idempotencyKey, input)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(subject.queryTarget.calls).toHaveLength(0);
  });

  it("rechaza una URL remota o una base conectada distinta", async () => {
    const remote = createCreationSubject({
      config: {
        DATABASE_URL: "postgresql://synthetic:synthetic@db.example.test:5432/bagua_limpia_dev",
      },
    });
    const otherDatabase = createCreationSubject({
      connectedDatabase: "otra_base",
    });

    await expect(remote.service.create(citizenId, idempotencyKey, input)).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(otherDatabase.service.create(citizenId, idempotencyKey, input)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(remote.transactionCalls).toHaveLength(0);
    expect(otherDatabase.transactionCalls).toHaveLength(0);
  });

  it("rechaza ciudadanos fuera de la lista sintética permitida", async () => {
    const subject = createCreationSubject({
      config: {
        INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS: "8db0302e-574a-44c3-9108-c454b1807102",
      },
    });

    await expect(subject.service.create(citizenId, idempotencyKey, input)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(subject.queryTarget.calls).toHaveLength(0);
    expect(subject.transactionCalls).toHaveLength(0);
  });

  it.each([null, { id: categoryId, active: false }])("rechaza una categoría inexistente o inactiva", async (category) => {
    const subject = createCreationSubject({ category });

    await expect(subject.service.create(citizenId, idempotencyKey, input)).rejects.toBeInstanceOf(BadRequestException);
    expect(subject.createIncident.calls).toHaveLength(0);
  });

  it("rechaza coordenadas reales fuera de la zona urbana antes de escribir", async () => {
    const subject = createCreationSubject();
    const outside = {
      ...input,
      location: { latitude: -6.2, longitude: -78.531 },
    };

    await expect(subject.service.create(citizenId, idempotencyKey, outside)).rejects.toBeInstanceOf(BadRequestException);
    expect(subject.transactionCalls).toHaveLength(0);
  });

  it("mantiene 0,0 exclusivamente como ubicación sintética del sandbox autorizado", async () => {
    const subject = createCreationSubject();
    await expect(
      subject.service.create(citizenId, idempotencyKey, {
        ...input,
        location: { latitude: 0, longitude: 0 },
      }),
    ).resolves.toMatchObject({ incident: { localSandbox: true } });
  });

  it("crea la incidencia sintética y el historial público en una transacción", async () => {
    const subject = createCreationSubject();

    await expect(subject.service.create(citizenId, idempotencyKey, input)).resolves.toEqual({
      incident: {
        code: "BL-L-2026-ABCDEF123456",
        status: IncidentStatus.REPORTED,
        createdAt: "2026-10-22T10:00:00.000Z",
        localSandbox: true,
        synthetic: true,
      },
    });
    expect(subject.transactionCalls).toHaveLength(1);
    expect(subject.createIncident.calls[0]?.[0]).toEqual(
      expect.objectContaining({
        data: expect.objectContaining({
          citizenId,
          categoryId,
          status: IncidentStatus.REPORTED,
          isSynthetic: true,
          history: {
            create: expect.objectContaining({
              newStatus: IncidentStatus.REPORTED,
              isPublic: true,
            }),
          },
        }),
      }),
    );
    expect(subject.createSubmission.calls).toHaveLength(1);
  });

  it("reutiliza de forma idempotente la incidencia de la misma solicitud", async () => {
    const requestFingerprint = createHash("sha256")
      .update(
        JSON.stringify({
          categoryId: input.categoryId,
          description: input.description,
          addressReference: input.addressReference,
          latitude: input.location.latitude,
          longitude: input.location.longitude,
        }),
      )
      .digest("hex");
    const subject = createCreationSubject({
      priorRequest: {
        requestFingerprint,
        incident: {
          publicCode: "BL-L-2026-EXISTENTE001",
          status: IncidentStatus.REPORTED,
          createdAt: new Date("2026-10-22T09:00:00.000Z"),
        },
      },
    });

    await expect(subject.service.create(citizenId, idempotencyKey, input)).resolves.toEqual({
      incident: {
        code: "BL-L-2026-EXISTENTE001",
        status: IncidentStatus.REPORTED,
        createdAt: "2026-10-22T09:00:00.000Z",
        localSandbox: true,
        synthetic: true,
      },
    });
    expect(subject.createIncident.calls).toHaveLength(0);
    expect(subject.createSubmission.calls).toHaveLength(0);
  });

  it("rechaza reutilizar la clave idempotente con datos diferentes", async () => {
    const subject = createCreationSubject({
      priorRequest: {
        requestFingerprint: "otro-fingerprint",
        incident: {
          publicCode: "BL-L-2026-EXISTENTE001",
          status: IncidentStatus.REPORTED,
          createdAt: new Date("2026-10-22T09:00:00.000Z"),
        },
      },
    });

    await expect(subject.service.create(citizenId, idempotencyKey, input)).rejects.toBeInstanceOf(ConflictException);
    expect(subject.createIncident.calls).toHaveLength(0);
    expect(subject.createSubmission.calls).toHaveLength(0);
  });

  it("no convierte la sesión sintética en identidad verificada", async () => {
    const result = await createCreationSubject().service.create(citizenId, idempotencyKey, input);

    expect(result.incident).not.toHaveProperty("identityVerified");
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
          {
            id: categoryId,
            name: "Contenedor lleno",
            _count: { incidents: 2 },
          },
          {
            id: "empty-category",
            name: "Sin incidencias",
            _count: { incidents: 0 },
          },
        ]),
      },
    };
    const service = createService(db);

    await expect(service.getAdminDashboardSummary()).resolves.toEqual({
      total: 2,
      pendingConfirmation: 0,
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
    const service = createService(db);

    const result = await service.getAdminDashboardSummary();
    expect(result).toMatchObject({ total: 0, recent: [], categories: [] });
    expect(result.byStatus).toHaveLength(6);
    expect(result.byStatus.every(({ count }) => count === 0)).toBe(true);
  });
});
