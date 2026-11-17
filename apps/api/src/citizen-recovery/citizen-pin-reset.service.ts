import { timingSafeEqual } from "node:crypto";
import { BadRequestException, HttpException, Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { AuthCryptoService } from "../auth/auth-crypto.service";
import { AuthRateLimitService } from "../auth/auth-rate-limit.service";
import { pinProblem } from "../auth/pin-policy";
import { SessionService } from "../auth/session.service";
import type { AuthPrincipal } from "../auth/types/auth.types";
import { AuthScope } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { formatActivationCode, generateActivationCode, isValidActivationCodeFormat, normalizeActivationCode } from "../workers/activation-code";

export const PIN_RESET_TTL_HOURS = 24;

// El mismo mensaje para DNI sin cuenta, código equivocado, vencido, usado o anulado: no revela nada.
const INVALID_RESET_MESSAGE = "Los datos no son válidos o el código ya venció. Pide un código nuevo al personal municipal.";

export type RedeemPinResetInput = { dni: string; code: string; pin: string };

function sameHex(a: string, b: string) {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Restablecimiento del PIN ciudadano en ventanilla. Un PIN olvidado no se recupera por internet: el personal
 * (supervisión o administración) comprueba el DNI físico de la persona y emite un código de un solo uso, que
 * vence a las 24 horas. Con ese código y su DNI, la persona elige un PIN nuevo y todas sus sesiones anteriores
 * se cierran. El código nunca se guarda (solo su HMAC) y cada emisión y canje queda en la bitácora de auditoría.
 */
@Injectable()
export class CitizenPinResetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: AuthCryptoService,
    private readonly rateLimit: AuthRateLimitService,
    private readonly sessions: SessionService,
  ) {}

  async issue(actorId: string, dni: string) {
    this.requirePersistence();
    try {
      const dniHash = this.crypto.protectIdentifier(dni);
      const citizen = await this.prisma.db.citizen.findUnique({ where: { dniHash }, select: { id: true, pinHash: true } });
      if (!citizen?.pinHash) {
        throw new NotFoundException("No hay una cuenta ciudadana con ese DNI. Si la persona nunca se registró, puede crear su cuenta en el portal.");
      }

      const code = generateActivationCode();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + PIN_RESET_TTL_HOURS * 3_600_000);
      await this.prisma.db.$transaction(async (transaction) => {
        // Un solo código vigente por persona: el anterior deja de servir.
        await transaction.citizenPinReset.updateMany({
          where: { citizenId: citizen.id, usedAt: null, revokedAt: null },
          data: { revokedAt: now },
        });
        await transaction.citizenPinReset.create({
          data: { citizenId: citizen.id, codeHash: this.crypto.protectPinResetCode(code), expiresAt, createdById: actorId },
        });
        await transaction.auditEvent.create({
          data: { actorId, eventType: "CITIZEN_PIN_RESET_ISSUED", objectType: "citizen", objectId: citizen.id, metadata: { expiresAt: expiresAt.toISOString() } },
        });
      });
      return { code: formatActivationCode(code), expiresAt: expiresAt.toISOString(), ttlHours: PIN_RESET_TTL_HOURS };
    } catch (error) {
      this.rethrow(error);
    }
  }

  async redeem(input: RedeemPinResetInput, remoteAddress: string) {
    this.requirePersistence();

    // Lo que no depende del código se comprueba antes, sin contar intentos ni tocar la base.
    const problem = pinProblem(input.pin, input.dni);
    if (problem) throw new BadRequestException(problem);

    const identifierHash = this.crypto.protectIdentifier(input.dni);
    const ipHash = this.crypto.protectIdentifier(remoteAddress);
    await this.rateLimit.check(AuthScope.CITIZEN, identifierHash, ipHash);

    const code = normalizeActivationCode(input.code);
    const now = new Date();
    const citizen = await this.prisma.db.citizen.findUnique({
      where: { dniHash: identifierHash },
      select: {
        id: true,
        identityVerifiedAt: true,
        pinResets: {
          where: { usedAt: null, revokedAt: null, expiresAt: { gt: now } },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true, codeHash: true },
        },
      },
    });
    const reset = citizen?.pinResets[0];
    // Se compara siempre (con una huella falsa si no hay código vigente) para que el tiempo no revele si existe.
    const matches = sameHex(reset?.codeHash ?? "0".repeat(64), this.crypto.protectPinResetCode(code));
    if (!citizen || !reset || !isValidActivationCodeFormat(code) || !matches) {
      await this.rateLimit.record(AuthScope.CITIZEN, identifierHash, ipHash, false);
      throw new UnauthorizedException(INVALID_RESET_MESSAGE);
    }

    const pinHash = await this.crypto.hashPin(input.dni, input.pin);
    await this.prisma.db.$transaction(async (transaction) => {
      // Un solo uso: si otra solicitud lo gastó primero, esta falla.
      const consumed = await transaction.citizenPinReset.updateMany({
        where: { id: reset.id, usedAt: null, revokedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) throw new UnauthorizedException(INVALID_RESET_MESSAGE);

      await transaction.citizen.update({ where: { id: citizen.id }, data: { pinHash, pinSetAt: now, lastActivityAt: now } });
      // Quien tuviera el PIN anterior (o una sesión abierta) pierde el acceso.
      await transaction.authSession.updateMany({ where: { citizenId: citizen.id, revokedAt: null }, data: { revokedAt: now } });
      await transaction.auditEvent.create({
        data: { eventType: "CITIZEN_PIN_RESET_COMPLETED", objectType: "citizen", objectId: citizen.id, metadata: {} },
      });
    });
    await this.rateLimit.record(AuthScope.CITIZEN, identifierHash, ipHash, true);

    const principal: AuthPrincipal = { kind: "citizen", id: citizen.id, identityVerified: Boolean(citizen.identityVerifiedAt) };
    return { principal, ...(await this.sessions.create(principal)) };
  }

  private requirePersistence() {
    if (!this.prisma.enabled) throw new ServiceUnavailableException("El restablecimiento del PIN requiere la base de datos.");
  }

  private rethrow(error: unknown): never {
    if (error instanceof HttpException) throw error;
    throw new ServiceUnavailableException("No fue posible generar el código de restablecimiento.");
  }
}
