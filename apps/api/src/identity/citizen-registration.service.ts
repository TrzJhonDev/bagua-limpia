import { BadRequestException, ConflictException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AuthCryptoService } from "../auth/auth-crypto.service";
import { AuthRateLimitService } from "../auth/auth-rate-limit.service";
import { pinProblem } from "../auth/pin-policy";
import { SessionService } from "../auth/session.service";
import type { AuthPrincipal } from "../auth/types/auth.types";
import { AuthScope } from "../generated/prisma/client";
import { LegalService, type AcceptedDocument } from "../legal/legal.service";
import { PrismaService } from "../prisma/prisma.service";
import { IdentityVerificationService } from "./identity-verification.service";

export type RegisterCitizenInput = {
  dni: string;
  checkDigit: string;
  pin: string;
  acceptedDocuments: readonly AcceptedDocument[];
};

const ACCOUNT_EXISTS_MESSAGE = "Ya existe una cuenta con ese DNI. Ingresa con tu PIN.";

function isUniqueViolation(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "P2002";
}

/**
 * Crea la cuenta ciudadana. Una cuenta solo existe después de: (1) validar el DNI con el proveedor de
 * identidad, (2) elegir un PIN y (3) aceptar los términos y el aviso de privacidad vigentes.
 *
 * Límite que conviene recordar: con proveedores que solo validan el DNI (apisperu, simulador), quien conozca
 * el DNI y su dígito verificador y llegue primero puede crear la cuenta. Acreditar al titular requiere RENIEC.
 */
@Injectable()
export class CitizenRegistrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: AuthCryptoService,
    private readonly rateLimit: AuthRateLimitService,
    private readonly sessions: SessionService,
    private readonly identity: IdentityVerificationService,
    private readonly legal: LegalService,
    private readonly config: ConfigService,
  ) {}

  async register(input: RegisterCitizenInput, remoteAddress: string) {
    if (!this.prisma.enabled) throw new ServiceUnavailableException("El registro requiere la base de datos.");
    const provider = this.identity.providerSummary;
    const productionWithoutOfficialProvider = this.config.get<string>("NODE_ENV") === "production" && provider.name !== "reniec-pide";
    if (provider.name === "disabled" || productionWithoutOfficialProvider) {
      throw new ServiceUnavailableException("El registro ciudadano todavía no está disponible.");
    }

    // Se comprueba todo lo que no cuesta una consulta antes de llamar al proveedor.
    const problem = pinProblem(input.pin, input.dni);
    if (problem) throw new BadRequestException(problem);
    const requirements = this.legal.assertCitizenAcceptance(input.acceptedDocuments);

    const identifierHash = this.crypto.protectIdentifier(input.dni);
    const ipHash = this.crypto.protectIdentifier(remoteAddress);
    await this.rateLimit.check(AuthScope.CITIZEN, identifierHash, ipHash);

    const result = await this.identity.checkWithProvider({ dni: input.dni, checkDigit: input.checkDigit });
    if (result === "UNAVAILABLE") {
      throw new ServiceUnavailableException("El servicio de validación no responde. Intenta más tarde.");
    }
    if (result === "MISMATCH") {
      await this.rateLimit.record(AuthScope.CITIZEN, identifierHash, ipHash, false);
      throw new BadRequestException("Los datos no coinciden con el registro de identidad.");
    }

    const pinHash = await this.crypto.hashPin(input.dni, input.pin);
    const now = new Date();
    const citizenId = await this.prisma.db.$transaction(async (transaction) => {
      const existing = await transaction.citizen.findUnique({ where: { dniHash: identifierHash }, select: { id: true, pinHash: true } });
      if (existing?.pinHash) throw new ConflictException(ACCOUNT_EXISTS_MESSAGE);

      const accountData = {
        pinHash,
        pinSetAt: now,
        identityVerifiedAt: now,
        identityVerificationProvider: provider.name,
        lastActivityAt: now,
      };
      let id: string;
      if (existing) {
        // Cuenta anterior sin PIN (creada cuando bastaba el DNI): se reclama solo si sigue sin PIN.
        const claimed = await transaction.citizen.updateMany({ where: { id: existing.id, pinHash: null }, data: accountData });
        if (claimed.count !== 1) throw new ConflictException(ACCOUNT_EXISTS_MESSAGE);
        // Las sesiones abiertas antes de existir el PIN ya no son de confianza.
        await transaction.authSession.updateMany({ where: { citizenId: existing.id, revokedAt: null }, data: { revokedAt: now } });
        id = existing.id;
      } else {
        try {
          id = (await transaction.citizen.create({ data: { dniHash: identifierHash, ...accountData }, select: { id: true } })).id;
        } catch (error) {
          if (isUniqueViolation(error)) throw new ConflictException(ACCOUNT_EXISTS_MESSAGE);
          throw error;
        }
      }

      await transaction.legalAcceptance.createMany({
        data: requirements.map(({ key, version, sha256 }) => ({ citizenId: id, documentKey: key, version, contentSha256: sha256 })),
        skipDuplicates: true,
      });
      await transaction.auditEvent.create({
        data: {
          eventType: "CITIZEN_REGISTERED",
          objectType: "citizen",
          objectId: id,
          metadata: { provider: provider.name, simulated: provider.simulated, assurance: provider.assurance, claimedExistingAccount: Boolean(existing) },
        },
      });
      return id;
    });
    await this.rateLimit.record(AuthScope.CITIZEN, identifierHash, ipHash, true);

    const principal: AuthPrincipal = { kind: "citizen", id: citizenId, identityVerified: true };
    return { principal, ...(await this.sessions.create(principal)) };
  }
}
