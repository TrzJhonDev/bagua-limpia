import { ServiceUnavailableException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import type { PrismaService } from "../prisma/prisma.service";
import type { AuthCryptoService } from "./auth-crypto.service";
import type { AuthRateLimitService } from "./auth-rate-limit.service";
import { AuthService } from "./auth.service";
import type { SessionService } from "./session.service";

function createService(environment: "development" | "production") {
  const calls: string[] = [];
  const prisma = {
    db: {
      citizen: {
        upsert: async () => {
          calls.push("citizen.upsert");
          return { id: "synthetic-citizen-id" };
        },
      },
    },
  } as unknown as PrismaService;
  const crypto = {
    protectIdentifier: (value: string) => `protected:${value}`,
  } as unknown as AuthCryptoService;
  const rateLimit = {
    check: async () => calls.push("rateLimit.check"),
    record: async () => calls.push("rateLimit.record"),
  } as unknown as AuthRateLimitService;
  const sessions = {
    create: async () => ({ token: "synthetic-session-token", expiresAt: new Date(0) }),
  } as unknown as SessionService;
  const config = {
    get: (key: string) => key === "NODE_ENV" ? environment : undefined,
  } as unknown as ConfigService;

  return {
    calls,
    service: new AuthService(prisma, crypto, rateLimit, sessions, config),
  };
}

describe("AuthService citizenLogin", () => {
  it("rechaza el acceso por DNI simple en producción sin consultar ni escribir datos", async () => {
    const { calls, service } = createService("production");

    await expect(service.citizenLogin("00000000", "127.0.0.1")).rejects.toThrow(ServiceUnavailableException);
    expect(calls).toHaveLength(0);
  });

  it("mantiene el acceso local con identidad explícitamente no verificada", async () => {
    const { service } = createService("development");

    await expect(service.citizenLogin("00000000", "127.0.0.1")).resolves.toMatchObject({
      principal: {
        kind: "citizen",
        id: "synthetic-citizen-id",
        identityVerified: false,
      },
    });
  });
});
