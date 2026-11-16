import { BadRequestException, HttpException, HttpStatus, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { AuthCryptoService } from "../auth/auth-crypto.service";
import { PrismaService } from "../prisma/prisma.service";
import { assuranceOf, IDENTITY_PROVIDER, type IdentityCheckInput, type IdentityVerificationProvider, type PersonLookup } from "./identity-provider";

const MAX_FAILED_CHECKS = 5;
const FAILED_CHECK_WINDOW_MS = 15 * 60_000;
const FAILED_EVENT = "CITIZEN_IDENTITY_CHECK_FAILED";
// Una entrada por cada consulta enviada a un proveedor externo con cuota. No contiene datos personales.
const PROVIDER_QUERY_EVENT = "IDENTITY_PROVIDER_QUERY";
const QUOTA_WARNING_RATIO = 0.8;
const LIMA_UTC_OFFSET_HOURS = 5;

// Inicio del mes calendario en hora de Lima (Perú no usa horario de verano: siempre UTC-5).
export function startOfLimaMonth(now: Date = new Date()) {
  const lima = new Date(now.getTime() - LIMA_UTC_OFFSET_HOURS * 3_600_000);
  return new Date(Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), 1, LIMA_UTC_OFFSET_HOURS));
}

@Injectable()
export class IdentityVerificationService {
  private readonly logger = new Logger(IdentityVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: AuthCryptoService,
    @Inject(IDENTITY_PROVIDER) private readonly provider: IdentityVerificationProvider,
  ) {}

  async getStatus(citizenId: string) {
    this.requirePersistence();
    const citizen = await this.prisma.db.citizen.findUnique({
      where: { id: citizenId },
      select: { identityVerifiedAt: true, identityVerificationProvider: true },
    });
    if (!citizen) throw new NotFoundException("La cuenta ciudadana no existe.");
    return {
      verified: citizen.identityVerifiedAt !== null,
      verifiedAt: citizen.identityVerifiedAt?.toISOString() ?? null,
      verifiedWith: citizen.identityVerificationProvider,
      // Con qué nivel se comprobó: «DNI validado» no prueba que la persona sea el titular.
      assurance: citizen.identityVerifiedAt ? assuranceOf(citizen.identityVerificationProvider) : null,
      provider: {
        name: this.provider.name,
        available: this.provider.name !== "disabled",
        simulated: this.provider.simulated,
        assurance: this.provider.assurance,
      },
    };
  }

  async verifyCitizen(citizenId: string, input: IdentityCheckInput) {
    this.requirePersistence();
    const citizen = await this.prisma.db.citizen.findUnique({
      where: { id: citizenId },
      select: { dniHash: true, identityVerifiedAt: true },
    });
    if (!citizen) throw new NotFoundException("La cuenta ciudadana no existe.");
    // Solo se puede verificar el DNI con el que se inició la sesión, nunca el de otra persona.
    if (this.crypto.protectIdentifier(input.dni) !== citizen.dniHash) {
      throw new BadRequestException("El DNI no corresponde al de tu sesión.");
    }
    if (citizen.identityVerifiedAt) return this.getStatus(citizenId);

    await this.assertAttemptsAvailable(citizenId);
    const result = await this.checkWithProvider(input);
    if (result === "UNAVAILABLE") {
      throw new ServiceUnavailableException("El servicio de verificación no responde. Intenta más tarde.");
    }
    if (result === "MISMATCH") {
      await this.prisma.db.auditEvent.create({
        data: { eventType: FAILED_EVENT, objectType: "citizen", objectId: citizenId, metadata: { provider: this.provider.name } },
      });
      throw new BadRequestException("Los datos no coinciden con el registro de identidad.");
    }

    const now = new Date();
    await this.prisma.db.$transaction([
      this.prisma.db.citizen.update({
        where: { id: citizenId },
        data: { identityVerifiedAt: now, identityVerificationProvider: this.provider.name },
      }),
      this.prisma.db.auditEvent.create({
        data: {
          eventType: "CITIZEN_IDENTITY_VERIFIED",
          objectType: "citizen",
          objectId: citizenId,
          metadata: { provider: this.provider.name, simulated: this.provider.simulated, assurance: this.provider.assurance },
        },
      }),
    ]);
    return this.getStatus(citizenId);
  }

  // Datos del proveedor activo, sin exponer el proveedor en sí.
  get providerSummary() {
    return { name: this.provider.name, simulated: this.provider.simulated, assurance: this.provider.assurance };
  }

  // Consulta al proveedor respetando la cuota mensual. La usan la validación de una cuenta existente y el registro.
  async checkWithProvider(input: IdentityCheckInput) {
    await this.reserveProviderQuota();
    return this.provider.verify(input);
  }

  // Consulta a quién pertenece un DNI (gasta una consulta de la cuota). Sirve para confirmar a quién se invita al
  // personal; si el proveedor no devuelve nombres, responde UNAVAILABLE y no gasta cuota.
  async lookupPerson(dni: string): Promise<PersonLookup> {
    if (!this.provider.lookupPerson) return { status: "UNAVAILABLE" };
    await this.reserveProviderQuota();
    return this.provider.lookupPerson(dni);
  }

  // Limita los intentos fallidos por cuenta para que no se pueda adivinar el dígito verificador.
  private async assertAttemptsAvailable(citizenId: string) {
    const failures = await this.prisma.db.auditEvent.count({
      where: { eventType: FAILED_EVENT, objectId: citizenId, occurredAt: { gte: new Date(Date.now() - FAILED_CHECK_WINDOW_MS) } },
    });
    if (failures >= MAX_FAILED_CHECKS) {
      throw new HttpException(
        { statusCode: 429, message: "Demasiados intentos de verificación. Intenta nuevamente en 15 minutos." },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  // Cuenta cada consulta enviada al proveedor y se detiene antes de pasar el límite de su plan.
  // La consulta se registra antes de enviarla: si el proveedor falla, igual se cuenta (criterio conservador).
  private async reserveProviderQuota() {
    const quota = this.provider.monthlyQuota;
    if (!quota) return;
    const used = await this.prisma.db.auditEvent.count({
      where: { eventType: PROVIDER_QUERY_EVENT, occurredAt: { gte: startOfLimaMonth() } },
    });
    if (used >= quota) {
      this.logger.error(`Se agotó la cuota mensual de ${this.provider.name} (${quota} consultas).`);
      throw new ServiceUnavailableException("Se agotó la cuota mensual del servicio de validación. Intenta el próximo mes.");
    }
    await this.prisma.db.auditEvent.create({
      data: { eventType: PROVIDER_QUERY_EVENT, objectType: "identity_provider", metadata: { provider: this.provider.name } },
    });
    if (used + 1 >= Math.ceil(quota * QUOTA_WARNING_RATIO)) {
      this.logger.warn(`Consultas a ${this.provider.name} este mes: ${used + 1} de ${quota}.`);
    }
  }

  private requirePersistence() {
    if (!this.prisma.enabled) throw new ServiceUnavailableException("La verificación de identidad requiere la base de datos.");
  }
}
