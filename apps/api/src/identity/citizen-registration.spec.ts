import type { ConfigService } from "@nestjs/config";
import type { AuthCryptoService } from "../auth/auth-crypto.service";
import type { AuthRateLimitService } from "../auth/auth-rate-limit.service";
import type { SessionService } from "../auth/session.service";
import type { IdentityCheckResult } from "./identity-provider";
import { CitizenRegistrationService } from "./citizen-registration.service";
import type { IdentityVerificationService } from "./identity-verification.service";
import { citizenLegalDocuments } from "../legal/legal-documents";
import { LegalService } from "../legal/legal.service";
import type { PrismaService } from "../prisma/prisma.service";

type AsyncMock<T> = ((...args: unknown[]) => Promise<T>) & { calls: unknown[][] };

function resolvedMock<T>(value: T): AsyncMock<T> {
  const calls: unknown[][] = [];
  const mock = (async (...args: unknown[]) => { calls.push(args); return value; }) as AsyncMock<T>;
  mock.calls = calls;
  return mock;
}

const DNI = "12345678";
const PIN = "408517";
const accepted = citizenLegalDocuments().map(({ key, version }) => ({ key, version }));
const validInput = { dni: DNI, checkDigit: "8", pin: PIN, acceptedDocuments: accepted };

type Options = {
  providerName?: string;
  environment?: string;
  providerResult?: IdentityCheckResult;
  existing?: { id: string; pinHash: string | null } | null;
  claimedCount?: number;
  createError?: unknown;
  rateLimitError?: Error;
};

function subject(options: Options = {}) {
  const log: string[] = [];
  const records: boolean[] = [];
  const create = async (args: unknown) => {
    log.push("citizen.create");
    createCalls.push(args);
    if (options.createError) throw options.createError;
    return { id: "new-citizen-id" };
  };
  const createCalls: unknown[] = [];
  const updateMany = resolvedMock({ count: options.claimedCount ?? 1 });
  const revokeSessions = resolvedMock({ count: 1 });
  const createAcceptances = resolvedMock({ count: 2 });
  const audit = resolvedMock({});
  const transaction = {
    citizen: { findUnique: resolvedMock(options.existing ?? null), create, updateMany },
    authSession: { updateMany: revokeSessions },
    legalAcceptance: { createMany: createAcceptances },
    auditEvent: { create: audit },
  };
  const prisma = {
    enabled: true,
    db: { $transaction: async (callback: (client: typeof transaction) => Promise<unknown>) => callback(transaction) },
  } as unknown as PrismaService;
  const hashPin = resolvedMock("argon2id-hash-del-pin");
  // Simula un HMAC: el resultado no contiene el DNI en texto legible.
  const fakeHmac = (value: string) => "h-" + Buffer.from(value).toString("hex");
  const crypto = { protectIdentifier: fakeHmac, hashPin } as unknown as AuthCryptoService;
  const rateLimit = {
    check: async () => { log.push("rateLimit.check"); if (options.rateLimitError) throw options.rateLimitError; },
    record: async (_scope: unknown, _id: unknown, _ip: unknown, successful: boolean) => { records.push(successful); },
  } as unknown as AuthRateLimitService;
  const sessions = { create: async () => ({ token: "token", expiresAt: new Date(0) }) } as unknown as SessionService;
  const checkWithProvider = resolvedMock<IdentityCheckResult>(options.providerResult ?? "VERIFIED");
  const identity = {
    providerSummary: { name: options.providerName ?? "apisperu", simulated: false, assurance: "dni-validated" },
    checkWithProvider,
  } as unknown as IdentityVerificationService;
  const config = { get: (key: string) => key === "NODE_ENV" ? options.environment ?? "development" : undefined } as unknown as ConfigService;
  const legal = new LegalService(prisma, config);

  return {
    log,
    records,
    createCalls,
    updateMany,
    revokeSessions,
    createAcceptances,
    audit,
    hashPin,
    checkWithProvider,
    service: new CitizenRegistrationService(prisma, crypto, rateLimit, sessions, identity, legal, config),
  };
}

describe("CitizenRegistrationService", () => {
  it("crea la cuenta: valida el DNI, guarda el PIN protegido y las aceptaciones con su huella, y abre sesión", async () => {
    const s = subject();

    const result = await s.service.register(validInput, "127.0.0.1");

    expect(result.principal).toEqual({ kind: "citizen", id: "new-citizen-id", identityVerified: true });
    expect(s.checkWithProvider.calls).toEqual([[{ dni: DNI, checkDigit: "8" }]]);
    expect(s.hashPin.calls).toEqual([[DNI, PIN]]);

    const data = (s.createCalls[0] as { data: Record<string, unknown> }).data;
    expect(data).toEqual(expect.objectContaining({
      dniHash: "h-" + Buffer.from(DNI).toString("hex"),
      pinHash: "argon2id-hash-del-pin",
      identityVerificationProvider: "apisperu",
    }));
    expect(data.identityVerifiedAt).toBeInstanceOf(Date);
    expect(JSON.stringify(data)).not.toContain(PIN);
    expect(JSON.stringify(data)).not.toContain(DNI);

    const acceptances = (s.createAcceptances.calls[0]?.[0] as { data: { documentKey: string; contentSha256: string }[] }).data;
    expect(acceptances.map((item) => item.documentKey)).toEqual(["citizen-terms", "citizen-privacy"]);
    expect(acceptances.every((item) => /^[0-9a-f]{64}$/.test(item.contentSha256))).toBe(true);

    expect(JSON.stringify(s.audit.calls)).not.toContain(DNI);
    expect(JSON.stringify(s.audit.calls)).toContain("CITIZEN_REGISTERED");
    expect(s.records).toEqual([true]);
  });

  it("rechaza sin consultar al proveedor: PIN débil, PIN dentro del DNI, términos sin aceptar o desactualizados", async () => {
    const cases: { input: typeof validInput; message: RegExp }[] = [
      { input: { ...validInput, pin: "123456" }, message: /menos obvio/ },
      { input: { ...validInput, pin: "234567" }, message: /menos obvio/ },
      { input: { ...validInput, pin: "345678" }, message: /menos obvio/ },
      { input: { ...validInput, acceptedDocuments: [] }, message: /Debes aceptar/ },
      { input: { ...validInput, acceptedDocuments: accepted.slice(0, 1) }, message: /Debes aceptar/ },
      { input: { ...validInput, acceptedDocuments: accepted.map((item) => ({ ...item, version: "1999-01-01" })) }, message: /cambiaron/ },
    ];
    for (const { input, message } of cases) {
      const s = subject();
      await expect(s.service.register(input, "127.0.0.1")).rejects.toThrow(message);
      expect(s.checkWithProvider.calls).toHaveLength(0);
      expect(s.createCalls).toHaveLength(0);
    }
  });

  it("no valida ni crea nada si el límite de intentos ya se alcanzó", async () => {
    const s = subject({ rateLimitError: new Error("Demasiados intentos") });
    await expect(s.service.register(validInput, "127.0.0.1")).rejects.toThrow(/Demasiados/);
    expect(s.checkWithProvider.calls).toHaveLength(0);
  });

  it("si los datos no coinciden cuenta el intento fallido y no crea la cuenta", async () => {
    const s = subject({ providerResult: "MISMATCH" });

    await expect(s.service.register(validInput, "127.0.0.1")).rejects.toThrow(/no coinciden/);

    expect(s.records).toEqual([false]);
    expect(s.createCalls).toHaveLength(0);
    expect(s.hashPin.calls).toHaveLength(0);
  });

  it("si el servicio de validación falla no cuenta intento fallido ni crea la cuenta", async () => {
    const s = subject({ providerResult: "UNAVAILABLE" });

    await expect(s.service.register(validInput, "127.0.0.1")).rejects.toThrow(/no responde/);

    expect(s.records).toEqual([]);
    expect(s.createCalls).toHaveLength(0);
  });

  it("no permite crear una cuenta sobre un DNI que ya tiene PIN", async () => {
    const s = subject({ existing: { id: "existing", pinHash: "hash" } });

    await expect(s.service.register(validInput, "127.0.0.1")).rejects.toThrow(/Ya existe una cuenta/);

    expect(s.createCalls).toHaveLength(0);
    expect(s.updateMany.calls).toHaveLength(0);
  });

  it("reclama una cuenta anterior sin PIN, solo si sigue sin PIN, y cierra sus sesiones previas", async () => {
    const s = subject({ existing: { id: "legacy-id", pinHash: null } });

    const result = await s.service.register(validInput, "127.0.0.1");

    expect(result.principal.id).toBe("legacy-id");
    expect(s.createCalls).toHaveLength(0);
    expect(s.updateMany.calls[0]?.[0]).toEqual({ where: { id: "legacy-id", pinHash: null }, data: expect.objectContaining({ pinHash: "argon2id-hash-del-pin" }) });
    expect(s.revokeSessions.calls[0]?.[0]).toEqual({ where: { citizenId: "legacy-id", revokedAt: null }, data: { revokedAt: expect.any(Date) } });
    expect(JSON.stringify(s.audit.calls)).toContain('"claimedExistingAccount":true');
  });

  it("si otra solicitud se adelantó (carrera) responde que la cuenta ya existe", async () => {
    await expect(subject({ existing: { id: "legacy-id", pinHash: null }, claimedCount: 0 }).service.register(validInput, "127.0.0.1")).rejects.toThrow(/Ya existe una cuenta/);
    await expect(subject({ createError: { code: "P2002" } }).service.register(validInput, "127.0.0.1")).rejects.toThrow(/Ya existe una cuenta/);
  });

  it("no está disponible sin proveedor de identidad, ni en producción salvo con RENIEC", async () => {
    for (const options of [{ providerName: "disabled" }, { providerName: "apisperu", environment: "production" }, { providerName: "simulated", environment: "production" }]) {
      const s = subject(options);
      await expect(s.service.register(validInput, "127.0.0.1")).rejects.toThrow(/todavía no está disponible/);
      expect(s.checkWithProvider.calls).toHaveLength(0);
    }
    const official = subject({ providerName: "reniec-pide", environment: "production" });
    await expect(official.service.register(validInput, "127.0.0.1")).resolves.toMatchObject({ principal: { identityVerified: true } });
  });
});
