import { ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import type { PrismaService } from "../prisma/prisma.service";
import type { AuthCryptoService } from "./auth-crypto.service";
import type { AuthRateLimitService } from "./auth-rate-limit.service";
import { AuthService } from "./auth.service";
import type { SessionService } from "./session.service";

type Citizen = { id: string; pinHash: string | null; identityVerifiedAt: Date | null };

function createService(options: { environment?: string; identityProvider?: string; citizen?: Citizen | null; pinIsValid?: boolean } = {}) {
  const calls: string[] = [];
  const attempts: boolean[] = [];
  const verifyPinCalls: unknown[][] = [];
  const citizen = options.citizen === undefined
    ? { id: "synthetic-citizen-id", pinHash: "pin-hash", identityVerifiedAt: new Date("2026-11-10T00:00:00.000Z") }
    : options.citizen;
  const prisma = {
    db: {
      citizen: {
        findUnique: async () => { calls.push("citizen.findUnique"); return citizen; },
        update: async () => { calls.push("citizen.update"); return {}; },
      },
    },
  } as unknown as PrismaService;
  const crypto = {
    protectIdentifier: (value: string) => "protected:" + value,
    verifyPin: async (...args: unknown[]) => { verifyPinCalls.push(args); return options.pinIsValid ?? true; },
  } as unknown as AuthCryptoService;
  const rateLimit = {
    check: async () => { calls.push("rateLimit.check"); },
    record: async (_scope: unknown, _id: unknown, _ip: unknown, successful: boolean) => { calls.push("rateLimit.record"); attempts.push(successful); },
  } as unknown as AuthRateLimitService;
  const sessions = {
    create: async () => { calls.push("sessions.create"); return { token: "synthetic-session-token", expiresAt: new Date(0) }; },
  } as unknown as SessionService;
  const settings: Record<string, string | undefined> = {
    NODE_ENV: options.environment ?? "development",
    IDENTITY_VERIFICATION_PROVIDER: options.identityProvider,
  };
  const config = { get: (key: string) => settings[key] } as unknown as ConfigService;

  return { calls, attempts, verifyPinCalls, service: new AuthService(prisma, crypto, rateLimit, sessions, config) };
}

describe("AuthService citizenLogin", () => {
  it("rechaza el acceso en producción sin validación oficial, sin consultar ni escribir datos", async () => {
    const { calls, service } = createService({ environment: "production" });
    await expect(service.citizenLogin("00000000", "408517", "127.0.0.1")).rejects.toThrow(ServiceUnavailableException);
    expect(calls).toHaveLength(0);

    const withThirdParty = createService({ environment: "production", identityProvider: "apisperu" });
    await expect(withThirdParty.service.citizenLogin("00000000", "408517", "127.0.0.1")).rejects.toThrow(ServiceUnavailableException);
    expect(withThirdParty.calls).toHaveLength(0);
  });

  it("en producción permite el acceso solo cuando el proveedor oficial está habilitado", async () => {
    const { service } = createService({ environment: "production", identityProvider: "reniec-pide" });
    await expect(service.citizenLogin("12345678", "408517", "127.0.0.1")).resolves.toMatchObject({ principal: { kind: "citizen" } });
  });

  it("ingresa con el DNI y el PIN correctos, comprueba el límite antes y registra el acceso", async () => {
    const { calls, attempts, service } = createService();

    await expect(service.citizenLogin("12345678", "408517", "127.0.0.1")).resolves.toMatchObject({
      principal: { kind: "citizen", id: "synthetic-citizen-id", identityVerified: true },
    });

    expect(calls[0]).toBe("rateLimit.check");
    expect(calls).toContain("citizen.update");
    expect(attempts).toEqual([true]);
  });

  it("con un PIN incorrecto responde un mensaje genérico, cuenta el intento fallido y no abre sesión", async () => {
    const { calls, attempts, service } = createService({ pinIsValid: false });

    await expect(service.citizenLogin("12345678", "000000", "127.0.0.1")).rejects.toThrow(new UnauthorizedException("DNI o PIN incorrectos."));

    expect(attempts).toEqual([false]);
    expect(calls).not.toContain("sessions.create");
  });

  it("sin cuenta o con una cuenta anterior sin PIN responde exactamente lo mismo y verifica igual (sin revelar si existe)", async () => {
    const withoutPin: Citizen = { id: "legacy", pinHash: null, identityVerifiedAt: null };
    for (const citizen of [null, withoutPin]) {
      const { attempts, verifyPinCalls, service } = createService({ citizen, pinIsValid: true });

      await expect(service.citizenLogin("12345678", "408517", "127.0.0.1")).rejects.toThrow(new UnauthorizedException("DNI o PIN incorrectos."));

      expect(attempts).toEqual([false]);
      expect(verifyPinCalls).toHaveLength(1);
    }
  });
});
