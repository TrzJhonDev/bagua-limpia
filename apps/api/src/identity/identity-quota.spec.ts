import type { AuthCryptoService } from "../auth/auth-crypto.service";
import { validateEnvironment } from "../config/environment";
import type { PrismaService } from "../prisma/prisma.service";
import { type IdentityCheckResult, type IdentityVerificationProvider } from "./identity-provider";
import { IdentityVerificationService, startOfLimaMonth } from "./identity-verification.service";

type AsyncMock<T> = ((...args: unknown[]) => Promise<T>) & { calls: unknown[][] };

function resolvedMock<T>(value: T): AsyncMock<T> {
  const calls: unknown[][] = [];
  const mock = (async (...args: unknown[]) => { calls.push(args); return value; }) as AsyncMock<T>;
  mock.calls = calls;
  return mock;
}

const crypto = { protectIdentifier: (value: string) => `hmac:${value}` } as unknown as AuthCryptoService;
const citizenId = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
const input = { dni: "12345678", checkDigit: "8" };

function subject(options: { used?: number; result?: IdentityCheckResult; quota?: number; storedProvider?: string | null } = {}) {
  const queryEvents: unknown[] = [];
  const verify = resolvedMock<IdentityCheckResult>(options.result ?? "VERIFIED");
  const provider = {
    name: "apisperu",
    simulated: false,
    assurance: "dni-validated",
    monthlyQuota: options.quota ?? 3,
    verify,
  } as unknown as IdentityVerificationProvider;
  const verifiedAt = options.storedProvider ? new Date("2026-11-10T12:00:00.000Z") : null;
  const db = {
    citizen: {
      findUnique: async () => ({ dniHash: "hmac:12345678", identityVerifiedAt: verifiedAt, identityVerificationProvider: options.storedProvider ?? null }),
      update: resolvedMock({}),
    },
    auditEvent: {
      count: async (args: { where: { eventType: string } }) => args.where.eventType === "IDENTITY_PROVIDER_QUERY" ? options.used ?? 0 : 0,
      create: async (args: { data: { eventType: string } }) => {
        if (args.data.eventType === "IDENTITY_PROVIDER_QUERY") queryEvents.push(args);
        return {};
      },
    },
    $transaction: async (operations: Promise<unknown>[]) => Promise.all(operations),
  };
  const service = new IdentityVerificationService({ enabled: true, db } as unknown as PrismaService, crypto, provider);
  return { service, verify, queryEvents };
}

describe("Cuota mensual del proveedor de identidad", () => {
  it("registra cada consulta antes de enviarla, sin datos personales", async () => {
    const { service, queryEvents, verify } = subject({ used: 0 });

    await service.verifyCitizen(citizenId, input);

    expect(queryEvents).toHaveLength(1);
    expect(JSON.stringify(queryEvents)).not.toContain(input.dni);
    expect(JSON.stringify(queryEvents)).not.toContain(citizenId);
    expect(verify.calls).toHaveLength(1);
  });

  it("se detiene sin consultar al proveedor cuando se agotó la cuota del mes", async () => {
    const { service, queryEvents, verify } = subject({ used: 3, quota: 3 });

    await expect(service.verifyCitizen(citizenId, input)).rejects.toThrow(/cuota mensual/);

    expect(verify.calls).toHaveLength(0);
    expect(queryEvents).toHaveLength(0);
  });

  it("cuenta la consulta aunque el proveedor no responda", async () => {
    const { service, queryEvents } = subject({ used: 0, result: "UNAVAILABLE" });

    await expect(service.verifyCitizen(citizenId, input)).rejects.toThrow(/no responde/);

    expect(queryEvents).toHaveLength(1);
  });

  it("calcula el inicio del mes calendario en hora de Lima", () => {
    // 22:00 del 31 de octubre en Lima todavía es octubre.
    expect(startOfLimaMonth(new Date("2026-11-01T03:00:00.000Z")).toISOString()).toBe("2026-10-01T05:00:00.000Z");
    expect(startOfLimaMonth(new Date("2026-11-15T12:00:00.000Z")).toISOString()).toBe("2026-11-01T05:00:00.000Z");
  });
});

describe("Garantía de la verificación", () => {
  it("«DNI validado» para apisperu y simulador; «identidad verificada» solo para RENIEC", async () => {
    await expect(subject({ storedProvider: "apisperu" }).service.getStatus(citizenId)).resolves.toMatchObject({ verified: true, assurance: "dni-validated" });
    await expect(subject({ storedProvider: "simulated" }).service.getStatus(citizenId)).resolves.toMatchObject({ assurance: "dni-validated" });
    await expect(subject({ storedProvider: "reniec-pide" }).service.getStatus(citizenId)).resolves.toMatchObject({ assurance: "identity-verified" });
    await expect(subject().service.getStatus(citizenId)).resolves.toMatchObject({ verified: false, assurance: null });
  });
});

describe("Configuración de apisperu", () => {
  const base = { AUTH_HMAC_SECRET: "x".repeat(40), IDENTITY_VERIFICATION_PROVIDER: "apisperu" };
  const token = "t".repeat(40);

  it("exige un token real y no lo muestra en el mensaje de error", () => {
    expect(() => validateEnvironment({ ...base })).toThrow(/APISPERU_TOKEN/);
    expect(() => validateEnvironment({ ...base, APISPERU_TOKEN: "change_me_change_me_change_me" })).toThrow(/APISPERU_TOKEN/);
    try {
      validateEnvironment({ ...base, APISPERU_TOKEN: "corto" });
    } catch (error) {
      expect((error as Error).message).not.toContain("corto");
    }
  });

  it("no permite usarlo en producción", () => {
    expect(() => validateEnvironment({ ...base, APISPERU_TOKEN: token, NODE_ENV: "production" })).toThrow(/production/);
  });

  it("aplica valores predeterminados y valida la dirección y la cuota", () => {
    const env = validateEnvironment({ ...base, APISPERU_TOKEN: token });
    expect(env.APISPERU_BASE_URL).toBe("https://dniruc.apisperu.com");
    expect(env.APISPERU_MONTHLY_QUOTA).toBe("1000");
    expect(() => validateEnvironment({ ...base, APISPERU_TOKEN: token, APISPERU_BASE_URL: "http://dniruc.apisperu.com" })).toThrow(/APISPERU_BASE_URL/);
    expect(validateEnvironment({ ...base, APISPERU_TOKEN: token, APISPERU_MONTHLY_QUOTA: "0" }).APISPERU_MONTHLY_QUOTA).toBe("0");
  });

  it("el token no es necesario con otros proveedores", () => {
    expect(validateEnvironment({ AUTH_HMAC_SECRET: "x".repeat(40), IDENTITY_VERIFICATION_PROVIDER: "simulated" }).IDENTITY_VERIFICATION_PROVIDER).toBe("simulated");
  });
});
