import { timingSafeEqual } from "node:crypto";
import { BadRequestException, Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { AuthCryptoService } from "../auth/auth-crypto.service";
import { AuthRateLimitService } from "../auth/auth-rate-limit.service";
import { SessionService } from "../auth/session.service";
import type { AuthPrincipal } from "../auth/types/auth.types";
import { AuthScope } from "../generated/prisma/client";
import { LegalService, type AcceptedDocument } from "../legal/legal.service";
import { PrismaService } from "../prisma/prisma.service";
import { isValidActivationCodeFormat, normalizeActivationCode } from "./activation-code";
import { workerPasswordProblem } from "./worker-password-policy";

export type ActivateWorkerInput = {
  dni: string;
  code: string;
  password: string;
  acceptedDocuments: readonly AcceptedDocument[];
};

// El mismo mensaje para DNI inexistente, código equivocado, vencido, usado o anulado: no revela nada.
const INVALID_ACTIVATION_MESSAGE = "Los datos de activación no son válidos o ya vencieron. Pide un código nuevo al administrador.";

function sameHex(a: string, b: string) {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * La persona del personal activa su cuenta con su DNI + el código que recibió en persona, crea su propia
 * contraseña y acepta los compromisos del personal. El código es de un solo uso, vence a las 72 horas y
 * es la prueba de que quien activa es quien la municipalidad invitó: el DNI por sí solo no sirve.
 */
@Injectable()
export class WorkerActivationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: AuthCryptoService,
    private readonly rateLimit: AuthRateLimitService,
    private readonly sessions: SessionService,
    private readonly legal: LegalService,
  ) {}

  async activate(input: ActivateWorkerInput, remoteAddress: string) {
    if (!this.prisma.enabled) throw new ServiceUnavailableException("La activación requiere la base de datos.");

    // Lo que no depende del código se comprueba antes, sin contar intentos ni tocar la base.
    const problem = workerPasswordProblem(input.password, input.dni);
    if (problem) throw new BadRequestException(problem);
    const requirements = this.legal.assertStaffAcceptance(input.acceptedDocuments);

    const identifierHash = this.crypto.protectIdentifier(input.dni);
    const ipHash = this.crypto.protectIdentifier(remoteAddress);
    await this.rateLimit.check(AuthScope.WORKER, identifierHash, ipHash);

    const code = normalizeActivationCode(input.code);
    const now = new Date();
    const worker = await this.prisma.db.worker.findUnique({
      where: { dniHash: identifierHash },
      select: {
        id: true,
        fullName: true,
        role: { select: { code: true } },
        invitations: {
          where: { usedAt: null, revokedAt: null, expiresAt: { gt: now } },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true, codeHash: true },
        },
      },
    });
    const invitation = worker?.invitations[0];
    // Se compara siempre (con una huella falsa si no hay invitación) para que el tiempo no revele si existe.
    const matches = sameHex(invitation?.codeHash ?? "0".repeat(64), this.crypto.protectActivationCode(code));
    if (!worker || !invitation || !isValidActivationCodeFormat(code) || !matches) {
      await this.rateLimit.record(AuthScope.WORKER, identifierHash, ipHash, false);
      throw new UnauthorizedException(INVALID_ACTIVATION_MESSAGE);
    }

    const passwordHash = await this.crypto.hashPassword(input.password);
    await this.prisma.db.$transaction(async (transaction) => {
      // Un solo uso: si otra solicitud lo gastó primero, esta falla.
      const consumed = await transaction.workerInvitation.updateMany({
        where: { id: invitation.id, usedAt: null, revokedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) throw new UnauthorizedException(INVALID_ACTIVATION_MESSAGE);

      await transaction.worker.update({ where: { id: worker.id }, data: { passwordHash, active: true, updatedAt: now } });
      // Las sesiones anteriores (si la cuenta ya existía) dejan de valer con la contraseña nueva.
      await transaction.authSession.updateMany({ where: { workerId: worker.id, revokedAt: null }, data: { revokedAt: now } });
      await transaction.legalAcceptance.createMany({
        data: requirements.map(({ key, version, sha256 }) => ({ workerId: worker.id, documentKey: key, version, contentSha256: sha256 })),
        skipDuplicates: true,
      });
      await transaction.auditEvent.create({
        data: { actorId: worker.id, eventType: "WORKER_ACTIVATED", objectType: "worker", objectId: worker.id, metadata: { role: worker.role.code } },
      });
    });
    await this.rateLimit.record(AuthScope.WORKER, identifierHash, ipHash, true);

    const principal: AuthPrincipal = { kind: "worker", id: worker.id, fullName: worker.fullName, role: worker.role.code };
    return { principal, ...(await this.sessions.create(principal)) };
  }
}
