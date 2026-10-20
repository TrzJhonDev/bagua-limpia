import { HttpException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import type { CreateIncidentDto } from "./dto/create-incident.dto";

@Injectable()
export class IncidentsService {
  constructor(private readonly prisma: PrismaService) {}

  async listActiveCategories() {
    this.requirePersistence();
    try {
      const categories = await this.prisma.db.category.findMany({
        where: { active: true },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      });
      return { categories };
    } catch (error) {
      this.rethrowOrReportUnavailable(error);
    }
  }

  create(_citizenId: string, _idempotencyKey: string, _input: CreateIncidentDto): never {
    // No existe todavía evidencia persistida de identidad emitida por un proveedor autorizado.
    // Una bandera de entorno o una sesión ciudadana no constituyen verificación de identidad.
    throw new ServiceUnavailableException("El registro de incidencias permanece deshabilitado.");
  }

  private requirePersistence() {
    if (!this.prisma.enabled) {
      throw new ServiceUnavailableException("El registro de incidencias no está disponible en este entorno.");
    }
  }

  private rethrowOrReportUnavailable(error: unknown): never {
    if (error instanceof HttpException) throw error;
    throw new ServiceUnavailableException("El registro de incidencias no está disponible temporalmente.");
  }
}
