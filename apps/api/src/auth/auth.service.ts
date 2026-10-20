import { Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AuthScope, type UserRole } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuthCryptoService } from "./auth-crypto.service";
import { AuthRateLimitService } from "./auth-rate-limit.service";
import { SessionService } from "./session.service";
import type { AuthPrincipal } from "./types/auth.types";

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: AuthCryptoService,
    private readonly rateLimit: AuthRateLimitService,
    private readonly sessions: SessionService,
    private readonly config: ConfigService,
  ) {}

  async citizenLogin(dni: string, remoteAddress: string) {
    if (this.config.get<string>("NODE_ENV") === "production") {
      throw new ServiceUnavailableException(
        "El acceso ciudadano por DNI está disponible únicamente en el entorno local de desarrollo.",
      );
    }

    const identifierHash = this.crypto.protectIdentifier(dni);
    const ipHash = this.crypto.protectIdentifier(remoteAddress);
    await this.rateLimit.check(AuthScope.CITIZEN, identifierHash, ipHash);

    const citizen = await this.prisma.db.citizen.upsert({
      where: { dniHash: identifierHash },
      update: { lastActivityAt: new Date() },
      create: { dniHash: identifierHash, lastActivityAt: new Date() },
      select: { id: true },
    });
    await this.rateLimit.record(AuthScope.CITIZEN, identifierHash, ipHash, true);

    const principal: AuthPrincipal = { kind: "citizen", id: citizen.id, identityVerified: false };
    return { principal, ...(await this.sessions.create(principal)) };
  }

  async workerLogin(dni: string, password: string, remoteAddress: string) {
    const identifierHash = this.crypto.protectIdentifier(dni);
    const ipHash = this.crypto.protectIdentifier(remoteAddress);
    await this.rateLimit.check(AuthScope.WORKER, identifierHash, ipHash);

    const worker = await this.prisma.db.worker.findUnique({
      where: { dniHash: identifierHash },
      include: { role: true },
    });
    const passwordIsValid = await this.crypto.verifyPassword(worker?.passwordHash, password);

    if (!worker || !worker.active || !passwordIsValid) {
      await this.rateLimit.record(AuthScope.WORKER, identifierHash, ipHash, false);
      throw new UnauthorizedException("DNI o contraseña incorrectos.");
    }

    await this.prisma.db.$transaction([
      this.prisma.db.authAttempt.create({
        data: { scope: AuthScope.WORKER, identifierHash, ipHash, successful: true },
      }),
      this.prisma.db.auditEvent.create({
        data: {
          actorId: worker.id,
          eventType: "AUTH_LOGIN_SUCCEEDED",
          objectType: "worker_session",
          metadata: { role: worker.role.code },
        },
      }),
    ]);

    const principal: AuthPrincipal = {
      kind: "worker",
      id: worker.id,
      fullName: worker.fullName,
      role: worker.role.code as UserRole,
    };
    return { principal, ...(await this.sessions.create(principal)) };
  }
}
