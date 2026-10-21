import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { IncidentStatus } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import type { CreateIncidentDto } from "./dto/create-incident.dto";
import type { CreateCategoryDto, UpdateCategoryDto } from "./dto/manage-category.dto";

@Injectable()
export class IncidentsService {
  constructor(private readonly prisma: PrismaService) {}

  async listCitizenIncidents(citizenId: string) {
    this.requirePersistence();
    try {
      const reports = await this.prisma.db.incident.findMany({
        where: { citizenId },
        select: {
          publicCode: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          category: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
      });

      return {
        reports: reports.map((report) => ({
          code: report.publicCode,
          category: report.category.name,
          status: report.status,
          createdAt: report.createdAt.toISOString(),
          updatedAt: report.updatedAt.toISOString(),
        })),
      };
    } catch (error) {
      this.rethrowCitizenReportsUnavailable(error);
    }
  }

  async getCitizenIncident(citizenId: string, publicCode: string) {
    this.requirePersistence();
    try {
      const report = await this.prisma.db.incident.findFirst({
        where: { citizenId, publicCode },
        select: {
          publicCode: true,
          description: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          category: { select: { name: true } },
          history: {
            where: { isPublic: true },
            select: {
              previousStatus: true,
              newStatus: true,
              observation: true,
              changedAt: true,
            },
            orderBy: { changedAt: "asc" },
          },
        },
      });

      if (!report) {
        throw new NotFoundException("El reporte no existe o no está disponible para esta cuenta.");
      }

      return {
        report: {
          code: report.publicCode,
          category: report.category.name,
          description: report.description,
          status: report.status,
          createdAt: report.createdAt.toISOString(),
          updatedAt: report.updatedAt.toISOString(),
          history: report.history.map((event) => ({
            previousStatus: event.previousStatus,
            status: event.newStatus,
            observation: event.observation,
            changedAt: event.changedAt.toISOString(),
          })),
        },
      };
    } catch (error) {
      this.rethrowCitizenReportsUnavailable(error);
    }
  }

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

  async listAdminCategories() {
    this.requirePersistence();
    try {
      const categories = await this.prisma.db.category.findMany({
        select: {
          id: true,
          name: true,
          description: true,
          active: true,
          _count: { select: { incidents: true } },
        },
        orderBy: { name: "asc" },
      });
      return {
        categories: categories.map((category) => ({
          id: category.id,
          code: category.id,
          name: category.name,
          description: category.description,
          active: category.active,
          incidentCount: category._count.incidents,
        })),
      };
    } catch (error) {
      this.rethrowCategoryError(error);
    }
  }

  async createCategory(input: CreateCategoryDto) {
    this.requirePersistence();
    try {
      const category = await this.prisma.db.category.create({
        data: {
          name: input.name,
          description: input.description ?? null,
        },
        select: { id: true, name: true, description: true, active: true },
      });
      return {
        category: {
          ...category,
          code: category.id,
          incidentCount: 0,
        },
      };
    } catch (error) {
      this.rethrowCategoryError(error);
    }
  }

  async updateCategory(id: string, input: UpdateCategoryDto) {
    this.requirePersistence();
    if (input.name === undefined && input.description === undefined && input.active === undefined) {
      throw new BadRequestException("Debes indicar al menos un cambio para la categoría.");
    }

    try {
      const category = await this.prisma.db.category.update({
        where: { id },
        data: {
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.description === undefined ? {} : { description: input.description }),
          ...(input.active === undefined ? {} : { active: input.active }),
        },
        select: {
          id: true,
          name: true,
          description: true,
          active: true,
          _count: { select: { incidents: true } },
        },
      });
      return {
        category: {
          id: category.id,
          code: category.id,
          name: category.name,
          description: category.description,
          active: category.active,
          incidentCount: category._count.incidents,
        },
      };
    } catch (error) {
      this.rethrowCategoryError(error);
    }
  }

  async deleteCategory(id: string) {
    this.requirePersistence();
    try {
      const category = await this.prisma.db.category.findUnique({
        where: { id },
        select: { id: true, _count: { select: { incidents: true } } },
      });
      if (!category) throw new NotFoundException("La categoría no existe.");
      if (category._count.incidents > 0) {
        throw new ConflictException(
          "La categoría está vinculada a incidencias y no puede eliminarse. Puedes desactivarla.",
        );
      }

      await this.prisma.db.category.delete({ where: { id } });
      return { deleted: true };
    } catch (error) {
      this.rethrowCategoryError(error);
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

  private rethrowCitizenReportsUnavailable(error: unknown): never {
    if (error instanceof HttpException) throw error;
    throw new ServiceUnavailableException("No fue posible consultar tus reportes temporalmente.");
  }

  private rethrowCategoryError(error: unknown): never {
    if (error instanceof HttpException) throw error;
    const code = this.readPersistenceErrorCode(error);
    if (code === "P2002") throw new ConflictException("Ya existe una categoría con esa etiqueta.");
    if (code === "P2025") throw new NotFoundException("La categoría no existe.");
    if (code === "P2003") {
      throw new ConflictException(
        "La categoría está vinculada a incidencias y no puede eliminarse. Puedes desactivarla.",
      );
    }
    throw new ServiceUnavailableException("No fue posible actualizar el catálogo de categorías.");
  }

  private readPersistenceErrorCode(error: unknown) {
    if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
    return typeof error.code === "string" ? error.code : undefined;
  }
}
