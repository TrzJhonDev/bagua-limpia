import { createHash } from "node:crypto";
import { ConflictException, ServiceUnavailableException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import type { AuthCryptoService } from "../auth/auth-crypto.service";
import { IncidentStatus } from "../generated/prisma/client";
import type { PrismaService } from "../prisma/prisma.service";
import type { CreateIncidentDto } from "./dto/create-incident.dto";
import type { IncidentPhotoStorage } from "./incident-photo.storage";
import { IncidentsService } from "./incidents.service";

const citizenId = "34ac39ce-6d95-4d2d-a323-b8ac2a6f3a0e";
const idempotencyKey = "ab6c0e30-3a95-4bbb-9421-ea05d1de0cd5";
const input: CreateIncidentDto = {
  categoryId: "c7afc370-3ea4-4909-b2f6-d0d52ab2f61a",
  description: "Fotografía sintética para una incidencia local segura.",
  addressReference: "Punto sintético de prueba",
  location: { latitude: -5.637, longitude: -78.531 },
};
const buffer = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0x00]);
const upload = { buffer, size: buffer.length, originalname: "foto.jpg", mimetype: "image/jpeg" };
const objectKey = "123e4567-e89b-42d3-a456-426614174000.jpg";

type AsyncMock<T> = ((...args: unknown[]) => Promise<T>) & { calls: unknown[][] };
function asyncMock<T>(result: T, error?: Error): AsyncMock<T> {
  const calls: unknown[][] = [];
  const fn = (async (...args: unknown[]) => {
    calls.push(args);
    if (error) throw error;
    return result;
  }) as AsyncMock<T>;
  fn.calls = calls;
  return fn;
}

function subject(options: { prior?: { requestFingerprint: string; incident: { publicCode: string; status: IncidentStatus; createdAt: Date } } | null; transactionFails?: boolean; storageFails?: boolean; nodeEnv?: string } = {}) {
  const save = asyncMock({ objectKey }, options.storageFails ? new Error("storage failed") : undefined);
  const remove = asyncMock(undefined);
  const read = asyncMock(buffer);
  const findOwnPhoto = asyncMock({ evidence: [{ objectKey, mediaType: "image/jpeg" }] });
  const createIncident = asyncMock({ id: "incident-id", publicCode: "BL-L-2026-PHOTO0000001", status: IncidentStatus.REPORTED, createdAt: new Date("2026-10-26T10:00:00.000Z") });
  const createSubmission = asyncMock({ id: "request-id" });
  const prior = options.prior ?? null;
  const transactionCalls: unknown[][] = [];
  const transaction = {
    incidentSubmissionRequest: { findUnique: asyncMock(prior), create: createSubmission },
    category: { findUnique: asyncMock({ id: input.categoryId, active: true }) },
    incident: { create: createIncident },
  };
  const db = {
    $queryRawUnsafe: asyncMock([{ databaseName: "bagua_limpia_dev", port: 3306 }]),
    incidentSubmissionRequest: { findUnique: asyncMock(prior) },
    incident: { findFirst: findOwnPhoto },
    $transaction: async (callback: (client: typeof transaction) => Promise<unknown>) => {
      transactionCalls.push([callback]);
      if (options.transactionFails) throw new Error("transaction failed");
      return callback(transaction);
    },
  };
  const values: Record<string, string> = {
    NODE_ENV: options.nodeEnv ?? "development",
    INCIDENT_CREATION_MODE: "local-sandbox",
    INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS: citizenId,
    INCIDENT_IDEMPOTENCY_TTL_HOURS: "24",
    DATABASE_URL: "mysql://synthetic:synthetic@localhost:3306/bagua_limpia_dev",
  };
  const config = { get: (key: string, fallback?: string) => values[key] ?? fallback } as unknown as ConfigService;
  const crypto = { protectIdempotencyKey: (value: string) => `hash:${value}` } as unknown as AuthCryptoService;
  const storage = { save, remove, read } as unknown as IncidentPhotoStorage;
  return {
    service: new IncidentsService({ enabled: true, db } as unknown as PrismaService, crypto, config, storage),
    createIncident,
    transactionCalls,
    save,
    remove,
    findOwnPhoto,
  };
}

function photoFingerprint(photoBuffer = buffer) {
  return createHash("sha256").update(JSON.stringify({
    categoryId: input.categoryId,
    description: input.description,
    addressReference: input.addressReference,
    latitude: input.location.latitude,
    longitude: input.location.longitude,
    photoSha256: createHash("sha256").update(photoBuffer).digest("hex"),
  })).digest("hex");
}

describe("flujo seguro de fotografía de incidencias", () => {
  it("guarda metadatos en MySQL sin incluir los bytes", async () => {
    const current = subject();
    await expect(current.service.create(citizenId, idempotencyKey, input, upload)).resolves.toMatchObject({ incident: { localSandbox: true } });
    const data = (current.createIncident.calls[0]?.[0] as { data: Record<string, unknown> }).data;
    expect(data.evidence).toEqual({ create: expect.objectContaining({ objectKey, mediaType: "image/jpeg", byteSize: BigInt(buffer.length), sha256: createHash("sha256").update(buffer).digest("hex") }) });
    expect(JSON.stringify(data, (_key, value) => typeof value === "bigint" ? value.toString() : value)).not.toContain(buffer.toString("base64"));
  });

  it("reutiliza la incidencia sin duplicar archivo con la misma clave y contenido", async () => {
    const current = subject({ prior: { requestFingerprint: photoFingerprint(), incident: { publicCode: "BL-L-2026-EXISTENTE", status: IncidentStatus.REPORTED, createdAt: new Date("2026-10-26T09:00:00.000Z") } } });
    await current.service.create(citizenId, idempotencyKey, input, upload);
    expect(current.save.calls).toHaveLength(0);
    expect(current.transactionCalls).toHaveLength(0);
  });

  it("rechaza la misma clave con otra fotografía", async () => {
    const current = subject({ prior: { requestFingerprint: photoFingerprint(Buffer.from([0xff, 0xd8, 0xff, 0xee])), incident: { publicCode: "BL-L-2026-EXISTENTE", status: IncidentStatus.REPORTED, createdAt: new Date() } } });
    await expect(current.service.create(citizenId, idempotencyKey, input, upload)).rejects.toBeInstanceOf(ConflictException);
    expect(current.save.calls).toHaveLength(0);
  });

  it("elimina el archivo si falla la transacción", async () => {
    const current = subject({ transactionFails: true });
    await expect(current.service.create(citizenId, idempotencyKey, input, upload)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(current.remove.calls).toEqual([[objectKey]]);
  });

  it("no escribe en MySQL cuando falla el almacenamiento", async () => {
    const current = subject({ storageFails: true });
    await expect(current.service.create(citizenId, idempotencyKey, input, upload)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(current.transactionCalls).toHaveLength(0);
  });

  it("mantiene bloqueada la creación fuera del desarrollo", async () => {
    const current = subject({ nodeEnv: "production" });
    await expect(current.service.create(citizenId, idempotencyKey, input, upload)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(current.save.calls).toHaveLength(0);
    expect(current.transactionCalls).toHaveLength(0);
  });

  it("consulta la fotografía usando conjuntamente el código y el propietario autenticado", async () => {
    const current = subject();
    await expect(current.service.getCitizenIncidentPhoto(citizenId, "BL-L-2026-PHOTO")).resolves.toMatchObject({ mediaType: "image/jpeg" });
    expect(current.findOwnPhoto.calls[0]?.[0]).toEqual(expect.objectContaining({ where: { citizenId, publicCode: "BL-L-2026-PHOTO" } }));
  });
});
