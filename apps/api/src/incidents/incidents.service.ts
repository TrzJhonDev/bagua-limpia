import { HttpException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { IncidentStatus } from "../generated/prisma/client";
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

  async getAdminDashboardSummary() {
    this.requirePersistence();
    try {
      const [total, groupedByStatus, recent, categoryCounts] = await Promise.all([
        this.prisma.db.incident.count(),
        this.prisma.db.incident.groupBy({
          by: ["status"],
          _count: { _all: true },
        }),
        this.prisma.db.incident.findMany({
          take: 10,
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            publicCode: true,
            status: true,
            createdAt: true,
            category: { select: { name: true } },
            sector: { select: { name: true } },
          },
        }),
        this.prisma.db.category.findMany({
          select: {
            id: true,
            name: true,
            _count: { select: { incidents: true } },
          },
          orderBy: { name: "asc" },
        }),
      ]);
      const statusCounts = new Map(groupedByStatus.map((item) => [item.status, item._count._all]));

      return {
        total,
        byStatus: Object.values(IncidentStatus).map((status) => ({
          status,
          count: statusCounts.get(status) ?? 0,
        })),
        recent: recent.map((incident) => ({
          id: incident.id,
          code: incident.publicCode,
          createdAt: incident.createdAt.toISOString(),
          status: incident.status,
          category: incident.category.name,
          sector: incident.sector?.name ?? null,
        })),
        categories: categoryCounts
          .map((category) => ({
            id: category.id,
            name: category.name,
            count: category._count.incidents,
          }))
          .filter((category) => category.count > 0),
      };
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
