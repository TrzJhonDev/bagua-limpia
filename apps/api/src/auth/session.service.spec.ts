import type { ConfigService } from "@nestjs/config";
import type { PrismaService } from "../prisma/prisma.service";
import type { AuthCryptoService } from "./auth-crypto.service";
import { SessionService } from "./session.service";

function serviceWithSession(session: unknown, environment = "development", extra: Record<string, string> = {}) {
  const prisma = {
    db: {
      authSession: {
        findUnique: async () => session,
        update: async () => undefined,
      },
    },
  } as unknown as PrismaService;
  const crypto = { hashToken: () => "a".repeat(64) } as unknown as AuthCryptoService;
  const config = {
    get: (key: string, fallback?: string) => key === "NODE_ENV" ? environment : extra[key] ?? fallback,
  } as unknown as ConfigService;
  return new SessionService(prisma, crypto, config);
}

describe("SessionService", () => {
  it("rechaza una sesión vencida", async () => {
    const service = serviceWithSession({
      revokedAt: null,
      expiresAt: new Date(Date.now() - 1_000),
      lastSeenAt: new Date(),
    });

    await expect(service.resolve("x".repeat(32))).resolves.toBeNull();
  });

  it("marca la cookie como Secure únicamente en producción", () => {
    expect(serviceWithSession(null, "development").cookieOptions().secure).toBe(false);
    expect(serviceWithSession(null, "production").cookieOptions().secure).toBe(true);
    // Entorno de pruebas publicado por HTTPS: se fuerza con AUTH_COOKIE_SECURE.
    expect(serviceWithSession(null, "development", { AUTH_COOKIE_SECURE: "true" }).cookieOptions().secure).toBe(true);
  });
});
