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

  // El ciudadano ingresa con DNI + PIN. La cuenta solo existe si antes se validó el DNI y se aceptaron los términos.
  async citizenLogin(dni: string, pin: string, remoteAddress: string) {
    // Mientras no exista la validación oficial (RENIEC), el acceso ciudadano es solo de desarrollo.
    if (
      this.config.get<string>("NODE_ENV") === "production" &&
      this.config.get<string>("IDENTITY_VERIFICATION_PROVIDER") !== "reniec-pide"
    ) {
      throw new ServiceUnavailableException(
        "El acceso ciudadano está disponible únicamente en el entorno local de desarrollo hasta que se habilite la validación oficial de identidad.",
      );
    }

    const identifierHash = this.crypto.protectIdentifier(dni);
    const ipHash = this.crypto.protectIdentifier(remoteAddress);
    await this.rateLimit.check(AuthScope.CITIZEN, identifierHash, ipHash);

    const citizen = await this.prisma.db.citizen.findUnique({
      where: { dniHash: identifierHash },
      select: { id: true, pinHash: true, identityVerifiedAt: true },
    });
    // Se verifica siempre (con un hash falso si no hay cuenta) para que el tiempo de respuesta no revele si existe.
    const pinIsValid = await this.crypto.verifyPin(citizen?.pinHash, dni, pin);
    if (!citizen || !citizen.pinHash || !pinIsValid) {
      await this.rateLimit.record(AuthScope.CITIZEN, identifierHash, ipHash, false);
      throw new UnauthorizedException("DNI o PIN incorrectos.");
    }

    await this.prisma.db.citizen.update({ where: { id: citizen.id }, data: { lastActivityAt: new Date() } });
    await this.rateLimit.record(AuthScope.CITIZEN, identifierHash, ipHash, true);

    const principal: AuthPrincipal = { kind: "citizen", id: citizen.id, identityVerified: Boolean(citizen.identityVerifiedAt) };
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
