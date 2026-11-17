import type { ConfigService } from "@nestjs/config";
import type { AuthCryptoService } from "../auth/auth-crypto.service";
import { validateEnvironment } from "../config/environment";
import type { PrismaService } from "../prisma/prisma.service";
import { IncidentsService } from "../incidents/incidents.service";
import { DisabledIdentityProvider, SimulatedIdentityProvider, type IdentityVerificationProvider } from "./identity-provider";
import { IdentityVerificationService } from "./identity-verification.service";

type AsyncMock<T> = ((...args: unknown[]) => Promise<T>) & { calls: unknown[][] };

function resolvedMock<T>(value: T): AsyncMock<T> {
  const calls: unknown[][] = [];
  const mock = (async (...args: unknown[]) => { calls.push(args); return value; }) as AsyncMock<T>;
  mock.calls = calls;
  return mock;
}

const crypto = { protectIdentifier: (value: string) => `hmac:${value}` } as unknown as AuthCryptoService;
const citizenId = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";

function subject(options: { verifiedAt?: Date | null; failures?: number; provider?: IdentityVerificationProvider } = {}) {
  const updateCitizen = resolvedMock({});
  const createAudit = resolvedMock({});
  let verifiedAt = options.verifiedAt ?? null;
  let provider: string | null = null;
  const db = {
    citizen: {
      findUnique: async () => ({ dniHash: "hmac:12345678", identityVerifiedAt: verifiedAt, identityVerificationProvider: provider }),
      update: async (args: { data: { identityVerifiedAt: Date; identityVerificationProvider: string } }) => {
        updateCitizen.calls.push([args]);
        verifiedAt = args.data.identityVerifiedAt;
        provider = args.data.identityVerificationProvider;
        return {};
      },
    },
    auditEvent: { create: createAudit, count: resolvedMock(options.failures ?? 0) },
    $transaction: async (operations: Promise<unknown>[]) => Promise.all(operations),
  };
  const service = new IdentityVerificationService(
    { enabled: true, db } as unknown as PrismaService,
    crypto,
    options.provider ?? new SimulatedIdentityProvider(),
  );
  return { service, updateCitizen, createAudit };
}

describe("SimulatedIdentityProvider", () => {
  it("verifica cuando el dígito coincide con el último dígito y simula una caída con 99999999", async () => {
    const provider = new SimulatedIdentityProvider();
    await expect(provider.verify({ dni: "12345678", checkDigit: "8" })).resolves.toBe("VERIFIED");
    await expect(provider.verify({ dni: "12345678", checkDigit: "3" })).resolves.toBe("MISMATCH");
    await expect(provider.verify({ dni: "99999999", checkDigit: "9" })).resolves.toBe("UNAVAILABLE");
  });
});

describe("IdentityVerificationService", () => {
  it("marca la cuenta como verificada sin guardar el DNI en la auditoría", async () => {
    const { service, updateCitizen, createAudit } = subject();

    const result = await service.verifyCitizen(citizenId, { dni: "12345678", checkDigit: "8" });

    expect(result.verified).toBe(true);
    expect(result.verifiedWith).toBe("simulated");
    expect(updateCitizen.calls).toHaveLength(1);
    expect(JSON.stringify(createAudit.calls)).not.toContain("12345678");
  });

  it("no permite verificar un DNI distinto al de la sesión", async () => {
    const { service, updateCitizen } = subject();
    await expect(service.verifyCitizen(citizenId, { dni: "87654321", checkDigit: "1" })).rejects.toThrow(/no corresponde/);
    expect(updateCitizen.calls).toHaveLength(0);
  });

  it("registra los intentos fallidos y bloquea tras demasiados", async () => {
    const failing = subject();
    await expect(failing.service.verifyCitizen(citizenId, { dni: "12345678", checkDigit: "0" })).rejects.toThrow(/no coinciden/);
    expect(failing.createAudit.calls[0]?.[0]).toEqual({ data: expect.objectContaining({ eventType: "CITIZEN_IDENTITY_CHECK_FAILED" }) });

    const blocked = subject({ failures: 5 });
    await expect(blocked.service.verifyCitizen(citizenId, { dni: "12345678", checkDigit: "8" })).rejects.toThrow(/Demasiados intentos/);
  });

  it("informa que la verificación no está disponible con el proveedor desactivado", async () => {
    const { service } = subject({ provider: new DisabledIdentityProvider() });
    await expect(service.getStatus(citizenId)).resolves.toMatchObject({ verified: false, provider: { available: false } });
    await expect(service.verifyCitizen(citizenId, { dni: "12345678", checkDigit: "8" })).rejects.toThrow(/todavía no está disponible/);
  });
});

describe("Configuración de la verificación", () => {
  const base = { AUTH_HMAC_SECRET: "x".repeat(40) };

  it("rechaza el proveedor simulado en producción", () => {
    expect(() => validateEnvironment({ ...base, NODE_ENV: "production", IDENTITY_VERIFICATION_PROVIDER: "simulated" })).toThrow(/simulated/);
    expect(validateEnvironment({ ...base, NODE_ENV: "development", IDENTITY_VERIFICATION_PROVIDER: "simulated" }).IDENTITY_VERIFICATION_PROVIDER).toBe("simulated");
    expect(validateEnvironment({ ...base }).IDENTITY_VERIFICATION_PROVIDER).toBe("disabled");
  });
});

describe("Registro ciudadano con identidad verificada", () => {
  function incidents(config: Record<string, string>, citizen: { identityVerifiedAt: Date | null; identityVerificationProvider: string | null }, acceptedDocuments = 2, databaseQuery: (...args: unknown[]) => Promise<unknown> = resolvedMock([{ databaseName: "bagua_limpia_dev" }])) {
    const db = {
      citizen: { findUnique: resolvedMock(citizen) },
      legalAcceptance: { count: resolvedMock(acceptedDocuments) },
      $queryRawUnsafe: databaseQuery,
    };
    return new IncidentsService(
      { enabled: true, db } as unknown as PrismaService,
      crypto,
      { get: (key: string, fallback?: string) => config[key] ?? fallback } as unknown as ConfigService,
    );
  }
  const localDev = {
    NODE_ENV: "development",
    INCIDENT_CREATION_MODE: "verified-citizens",
    DATABASE_URL: "postgresql://user:pass@localhost:5432/bagua_limpia_dev",
  };

  it("exige tener aceptados los términos y la privacidad vigentes", async () => {
    const verified = { identityVerifiedAt: new Date(), identityVerificationProvider: "simulated" };
    await expect(incidents(localDev, verified, 1).getLocalSandboxAvailability(citizenId)).resolves.toMatchObject({
      creationAvailable: false,
      requiresTermsAcceptance: true,
      requiresIdentityVerification: false,
    });
    await expect(incidents(localDev, verified, 0).getLocalSandboxAvailability(citizenId)).resolves.toMatchObject({ creationAvailable: false, requiresTermsAcceptance: true });
    await expect(incidents(localDev, verified, 2).getLocalSandboxAvailability(citizenId)).resolves.toMatchObject({ creationAvailable: true, requiresTermsAcceptance: false });
  });

  it("exige identidad verificada", async () => {
    const service = incidents(localDev, { identityVerifiedAt: null, identityVerificationProvider: null });
    await expect(service.getLocalSandboxAvailability(citizenId)).resolves.toMatchObject({ creationAvailable: false, requiresIdentityVerification: true });
  });

  it("con el simulador solo permite registrar en la base local y como dato de prueba", async () => {
    const verified = { identityVerifiedAt: new Date(), identityVerificationProvider: "simulated" };
    await expect(incidents(localDev, verified).getLocalSandboxAvailability(citizenId)).resolves.toMatchObject({ creationAvailable: true, synthetic: true });
    await expect(incidents({ ...localDev, NODE_ENV: "production" }, verified).getLocalSandboxAvailability(citizenId)).resolves.toMatchObject({ creationAvailable: false });
    await expect(incidents({ ...localDev, DATABASE_URL: "postgresql://user:pass@db.example.com:5432/bagua" }, verified).getLocalSandboxAvailability(citizenId))
      .resolves.toMatchObject({ creationAvailable: false });
  });

  it("una validación hecha con apisperu o de origen desconocido nunca vale como real", async () => {
    const production = { ...localDev, NODE_ENV: "production" };
    for (const provider of ["apisperu", "otro-proveedor", null]) {
      const verified = { identityVerifiedAt: new Date(), identityVerificationProvider: provider };
      await expect(incidents(production, verified).getLocalSandboxAvailability(citizenId)).resolves.toMatchObject({ creationAvailable: false });
      await expect(incidents(localDev, verified).getLocalSandboxAvailability(citizenId)).resolves.toMatchObject({ creationAvailable: true, synthetic: true });
    }
  });

  it("comprueba el nombre de la base con una columna de texto: el tipo «name» de PostgreSQL no se puede leer con el adaptador de Neon", async () => {
    const queries: string[] = [];
    const databaseQuery = async (sql: unknown) => { queries.push(String(sql)); return [{ databaseName: "bagua_limpia_dev" }]; };
    const verified = { identityVerifiedAt: new Date(), identityVerificationProvider: "apisperu" };

    await incidents(localDev, verified, 2, databaseQuery).getLocalSandboxAvailability(citizenId);

    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain("current_database()::text");
  });

  it("una cuenta ya validada que no puede registrar por otro motivo no vuelve a pedir validar el DNI", async () => {
    const verified = { identityVerifiedAt: new Date(), identityVerificationProvider: "apisperu" };
    const failingQuery = async () => { throw new Error("falla la consulta"); };

    await expect(incidents(localDev, verified, 2, failingQuery).getLocalSandboxAvailability(citizenId)).resolves.toMatchObject({
      creationAvailable: false,
      requiresIdentityVerification: false,
      requiresTermsAcceptance: false,
    });
  });

  it("con un proveedor real en producción registra datos reales", async () => {
    const service = incidents({ ...localDev, NODE_ENV: "production" }, { identityVerifiedAt: new Date(), identityVerificationProvider: "reniec-pide" });
    await expect(service.getLocalSandboxAvailability(citizenId)).resolves.toMatchObject({ creationAvailable: true, synthetic: false });
  });
});
