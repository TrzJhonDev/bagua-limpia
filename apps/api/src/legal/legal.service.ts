import { BadRequestException, ConflictException, Injectable, OnModuleInit, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../prisma/prisma.service";
import { assertLegalDocumentsReady, citizenLegalDocuments, staffLegalDocuments, type LegalDocumentKey } from "./legal-documents";

export type AcceptedDocument = { key: string; version: string };
export type CitizenLegalRequirement = { key: LegalDocumentKey; version: string; sha256: string };

@Injectable()
export class LegalService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  // Impide arrancar en producción con textos que siguen en borrador.
  onModuleInit() {
    assertLegalDocumentsReady(this.config.get<string>("NODE_ENV"));
  }

  getCitizenDocuments() {
    return { documents: citizenLegalDocuments() };
  }

  currentCitizenRequirements(): CitizenLegalRequirement[] {
    return citizenLegalDocuments().map(({ key, version, sha256 }) => ({ key, version, sha256 }));
  }

  getStaffDocuments() {
    return { documents: staffLegalDocuments() };
  }

  currentStaffRequirements(): CitizenLegalRequirement[] {
    return staffLegalDocuments().map(({ key, version, sha256 }) => ({ key, version, sha256 }));
  }

  assertStaffAcceptance(accepted: readonly AcceptedDocument[]) {
    return this.assertAcceptance(this.currentStaffRequirements(), accepted, "Debes aceptar los compromisos del personal municipal para continuar.");
  }

  assertCitizenAcceptance(accepted: readonly AcceptedDocument[]) {
    return this.assertAcceptance(this.currentCitizenRequirements(), accepted, "Debes aceptar los términos de uso y el aviso de privacidad para continuar.");
  }

  /**
   * Comprueba que la persona aceptó TODOS los documentos exigidos en su versión vigente y devuelve lo que
   * debe guardarse. Si la versión cambió mientras leía, se rechaza para que vuelva a leer el texto nuevo.
   */
  private assertAcceptance(requirements: CitizenLegalRequirement[], accepted: readonly AcceptedDocument[], missingMessage: string) {
    for (const requirement of requirements) {
      const match = accepted.find((item) => item.key === requirement.key);
      if (!match) {
        throw new BadRequestException(missingMessage);
      }
      if (match.version !== requirement.version) {
        throw new ConflictException("Los documentos legales cambiaron mientras los leías. Vuelve a leerlos y acéptalos de nuevo.");
      }
    }
    return requirements;
  }

  async getCitizenStatus(citizenId: string) {
    this.requirePersistence();
    const requirements = this.currentCitizenRequirements();
    const accepted = await this.prisma.db.legalAcceptance.findMany({
      where: { citizenId, OR: requirements.map(({ key, version }) => ({ documentKey: key, version })) },
      select: { documentKey: true },
    });
    const acceptedKeys = new Set(accepted.map((item) => item.documentKey));
    const missing = requirements.filter((requirement) => !acceptedKeys.has(requirement.key)).map((requirement) => requirement.key);
    return { accepted: missing.length === 0, missing };
  }

  async recordCitizenAcceptance(citizenId: string, accepted: readonly AcceptedDocument[]) {
    this.requirePersistence();
    const requirements = this.assertCitizenAcceptance(accepted);
    await this.prisma.db.legalAcceptance.createMany({
      data: requirements.map(({ key, version, sha256 }) => ({ citizenId, documentKey: key, version, contentSha256: sha256 })),
      skipDuplicates: true,
    });
    return this.getCitizenStatus(citizenId);
  }

  private requirePersistence() {
    if (!this.prisma.enabled) throw new ServiceUnavailableException("Los documentos legales requieren la base de datos.");
  }
}
