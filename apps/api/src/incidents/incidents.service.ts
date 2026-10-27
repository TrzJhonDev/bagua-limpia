import { createHash, randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AuthCryptoService } from "../auth/auth-crypto.service";
import { IncidentStatus } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import type { CreateIncidentDto } from "./dto/create-incident.dto";
import type { CreateCategoryDto, UpdateCategoryDto } from "./dto/manage-category.dto";
import type { ListAdminIncidentsQueryDto, UpdateIncidentStatusDto } from "./dto/manage-incident.dto";
import { prepareIncidentPhoto, type UploadedIncidentPhoto } from "./incident-photo";
import { IncidentPhotoStorage } from "./incident-photo.storage";
import { isSyntheticTestLocation, isWithinBaguaUrbanServiceArea } from "./location-policy";

const INCIDENT_TRANSITIONS: Record<IncidentStatus, readonly IncidentStatus[]> = {
  [IncidentStatus.REPORTED]: [IncidentStatus.VERIFIED, IncidentStatus.REJECTED],
  [IncidentStatus.VERIFIED]: [IncidentStatus.IN_PROGRESS, IncidentStatus.REJECTED],
  [IncidentStatus.IN_PROGRESS]: [IncidentStatus.RESOLVED],
  [IncidentStatus.RESOLVED]: [IncidentStatus.REOPENED],
  [IncidentStatus.REJECTED]: [IncidentStatus.REOPENED],
  [IncidentStatus.REOPENED]: [IncidentStatus.IN_PROGRESS, IncidentStatus.REJECTED],
};

@Injectable()
export class IncidentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: AuthCryptoService,
    private readonly config: ConfigService,
    private readonly photoStorage?: IncidentPhotoStorage,
  ) {}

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
          evidence: { select: { id: true }, take: 1 },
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
          photo: { available: (report.evidence?.length ?? 0) > 0 },
        },
      };
    } catch (error) {
      this.rethrowCitizenReportsUnavailable(error);
    }
  }

  async getCitizenIncidentPhoto(citizenId: string, publicCode: string) {
    this.requirePersistence();
    try {
      const incident = await this.prisma.db.incident.findFirst({
        where: { citizenId, publicCode },
        select: { evidence: { select: { objectKey: true, mediaType: true }, take: 1 } },
      });
      const evidence = incident?.evidence[0];
      if (!evidence) throw new NotFoundException("La fotografía no existe o no está disponible para esta cuenta.");
      if (!this.photoStorage) throw new ServiceUnavailableException("El almacenamiento de fotografías no está configurado.");
      return { buffer: await this.photoStorage.read(evidence.objectKey), mediaType: evidence.mediaType };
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

  async getLocalSandboxAvailability(citizenId: string) {
    return {
      localSandboxAvailable: await this.isLocalSandboxAvailable(citizenId),
    };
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

  async listAdminIncidents(query: ListAdminIncidentsQueryDto) {
    this.requirePersistence();
    try {
      const [incidents, categories] = await Promise.all([
        this.prisma.db.incident.findMany({
          where: {
            ...(query.status ? { status: query.status } : {}),
            ...(query.categoryId ? { categoryId: query.categoryId } : {}),
            ...(query.search ? { publicCode: { contains: query.search } } : {}),
          },
          take: 100,
          orderBy: { createdAt: "desc" },
          select: {
            publicCode: true,
            status: true,
            createdAt: true,
            updatedAt: true,
            isSynthetic: true,
            addressReference: true,
            latitude: true,
            longitude: true,
            category: { select: { id: true, name: true } },
            sector: { select: { name: true } },
          },
        }),
        this.prisma.db.category.findMany({
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        }),
      ]);

      return {
        incidents: incidents.map((incident) => ({
          code: incident.publicCode,
          category: incident.category,
          sector: incident.sector?.name ?? null,
          status: incident.status,
          isSynthetic: incident.isSynthetic,
          locationLabel: incident.addressReference ?? (isSyntheticTestLocation({
            latitude: Number(incident.latitude),
            longitude: Number(incident.longitude),
          }) ? "Registro sintético sin ubicación real" : "Dirección no disponible"),
          createdAt: incident.createdAt.toISOString(),
          updatedAt: incident.updatedAt.toISOString(),
        })),
        categories,
      };
    } catch (error) {
      this.rethrowAdminIncidentError(error);
    }
  }

  async getAdminIncident(publicCode: string) {
    this.requirePersistence();
    try {
      const incident = await this.prisma.db.incident.findUnique({
        where: { publicCode },
        select: {
          publicCode: true,
          description: true,
          status: true,
          latitude: true,
          longitude: true,
          addressReference: true,
          isSynthetic: true,
          createdAt: true,
          updatedAt: true,
          category: { select: { id: true, name: true } },
          evidence: { select: { id: true }, take: 1 },
          sector: { select: { name: true } },
          history: {
            select: {
              id: true,
              previousStatus: true,
              newStatus: true,
              observation: true,
              isPublic: true,
              changedAt: true,
              worker: { select: { fullName: true, role: { select: { code: true } } } },
            },
            orderBy: { changedAt: "asc" },
          },
        },
      });
      if (!incident) throw new NotFoundException("La incidencia no existe.");
      return {
        incident: {
          code: incident.publicCode,
          category: incident.category,
          sector: incident.sector?.name ?? null,
          description: incident.description,
          status: incident.status,
          location: {
            latitude: Number(incident.latitude),
            longitude: Number(incident.longitude),
            reference: incident.addressReference,
            synthetic: incident.isSynthetic,
            mappable: isWithinBaguaUrbanServiceArea({
              latitude: Number(incident.latitude),
              longitude: Number(incident.longitude),
            }),
          },
          createdAt: incident.createdAt.toISOString(),
          updatedAt: incident.updatedAt.toISOString(),
          allowedTransitions: [...INCIDENT_TRANSITIONS[incident.status]],
          photo: { available: (incident.evidence?.length ?? 0) > 0 },
          history: incident.history.map((event) => ({
            id: event.id,
            previousStatus: event.previousStatus,
            status: event.newStatus,
            observation: event.observation,
            audience: event.isPublic ? "PUBLIC" : "INTERNAL",
            changedAt: event.changedAt.toISOString(),
            worker: event.worker
              ? { fullName: event.worker.fullName, role: event.worker.role.code }
              : null,
          })),
        },
      };
    } catch (error) {
      this.rethrowAdminIncidentError(error);
    }
  }

  async getAdminIncidentPhoto(publicCode: string) {
    this.requirePersistence();
    try {
      const incident = await this.prisma.db.incident.findUnique({
        where: { publicCode },
        select: { evidence: { select: { objectKey: true, mediaType: true }, take: 1 } },
      });
      const evidence = incident?.evidence[0];
      if (!evidence) throw new NotFoundException("La fotografía no está disponible.");
      if (!this.photoStorage) throw new ServiceUnavailableException("El almacenamiento de fotografías no está configurado.");
      return { buffer: await this.photoStorage.read(evidence.objectKey), mediaType: evidence.mediaType };
    } catch (error) {
      this.rethrowAdminIncidentError(error);
    }
  }

  async updateAdminIncidentStatus(workerId: string, publicCode: string, input: UpdateIncidentStatusDto) {
    this.requirePersistence();
    try {
      await this.prisma.db.$transaction(async (transaction) => {
        const current = await transaction.incident.findUnique({
          where: { publicCode },
          select: { id: true, status: true },
        });
        if (!current) throw new NotFoundException("La incidencia no existe.");
        if (!INCIDENT_TRANSITIONS[current.status].includes(input.status)) {
          throw new ConflictException(`No se permite cambiar de ${current.status} a ${input.status}.`);
        }

        const changedAt = new Date();
        await transaction.incident.update({
          where: { id: current.id },
          data: { status: input.status, updatedAt: changedAt },
        });
        await transaction.incidentHistory.create({
          data: {
            incidentId: current.id,
            previousStatus: current.status,
            newStatus: input.status,
            workerId,
            observation: input.internalObservation ?? "Cambio de estado registrado por personal municipal.",
            isPublic: false,
            changedAt,
          },
        });
        await transaction.incidentHistory.create({
          data: {
            incidentId: current.id,
            previousStatus: current.status,
            newStatus: input.status,
            observation: input.publicObservation,
            isPublic: true,
            changedAt,
          },
        });
      });

      return this.getAdminIncident(publicCode);
    } catch (error) {
      this.rethrowAdminIncidentError(error);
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
        throw new ConflictException("La categoría está vinculada a incidencias y no puede eliminarse. Puedes desactivarla.");
      }

      await this.prisma.db.category.delete({ where: { id } });
      return { deleted: true };
    } catch (error) {
      this.rethrowCategoryError(error);
    }
  }

  async create(citizenId: string, idempotencyKey: string, input: CreateIncidentDto, upload?: UploadedIncidentPhoto) {
    this.requirePersistence();
    await this.requireLocalSandbox(citizenId);
    if (!isSyntheticTestLocation(input.location) && !isWithinBaguaUrbanServiceArea(input.location)) {
      throw new BadRequestException("La ubicación debe estar dentro de la zona urbana de servicio de Bagua Chica.");
    }

    const photo = prepareIncidentPhoto(upload);
    const idempotencyKeyHash = this.crypto.protectIdempotencyKey(idempotencyKey);
    const requestFingerprint = createHash("sha256")
      .update(
        JSON.stringify({
          categoryId: input.categoryId,
          description: input.description,
          addressReference: input.addressReference ?? null,
          latitude: input.location.latitude,
          longitude: input.location.longitude,
          ...(photo ? { photoSha256: photo.sha256 } : {}),
        }),
      )
      .digest("hex");
    const ttlHours = Number(this.config.get<string>("INCIDENT_IDEMPOTENCY_TTL_HOURS", "24"));
    let storedObjectKey: string | null = null;

    try {
      if (photo) {
        const priorRequest = await this.prisma.db.incidentSubmissionRequest.findUnique({
          where: { citizenId_idempotencyKeyHash: { citizenId, idempotencyKeyHash } },
          select: {
            requestFingerprint: true,
            incident: { select: { publicCode: true, status: true, createdAt: true } },
          },
        });
        if (priorRequest) {
          if (priorRequest.requestFingerprint !== requestFingerprint) {
            throw new ConflictException("La clave de idempotencia ya fue utilizada con otros datos.");
          }
          return this.toCreatedIncidentResponse(priorRequest.incident);
        }
        if (!this.photoStorage) throw new ServiceUnavailableException("El almacenamiento de fotografías no está configurado.");
        storedObjectKey = (await this.photoStorage.save(photo)).objectKey;
      }

      const result = await this.prisma.db.$transaction(async (transaction) => {
        const priorRequest = await transaction.incidentSubmissionRequest.findUnique({
          where: {
            citizenId_idempotencyKeyHash: { citizenId, idempotencyKeyHash },
          },
          select: {
            requestFingerprint: true,
            incident: {
              select: { publicCode: true, status: true, createdAt: true },
            },
          },
        });
        if (priorRequest) {
          if (priorRequest.requestFingerprint !== requestFingerprint) {
            throw new ConflictException("La clave de idempotencia ya fue utilizada con otros datos.");
          }
          return { incident: priorRequest.incident, created: false };
        }

        const category = await transaction.category.findUnique({
          where: { id: input.categoryId },
          select: { id: true, active: true },
        });
        if (!category?.active) {
          throw new BadRequestException("La categoría seleccionada no existe o no está activa.");
        }

        const created = await transaction.incident.create({
          data: {
            publicCode: this.createLocalPublicCode(),
            citizenId,
            categoryId: category.id,
            description: input.description,
            latitude: input.location.latitude,
            longitude: input.location.longitude,
            addressReference: input.addressReference ?? null,
            status: IncidentStatus.REPORTED,
            isSynthetic: true,
            history: {
              create: {
                previousStatus: null,
                newStatus: IncidentStatus.REPORTED,
                observation: "Incidencia registrada en la base local de pruebas.",
                isPublic: true,
              },
            },
            ...(photo && storedObjectKey ? {
              evidence: {
                create: {
                  objectKey: storedObjectKey,
                  mediaType: photo.mediaType,
                  byteSize: BigInt(photo.byteSize),
                  sha256: photo.sha256,
                },
              },
            } : {}),
          },
          select: {
            id: true,
            publicCode: true,
            status: true,
            createdAt: true,
          },
        });
        await transaction.incidentSubmissionRequest.create({
          data: {
            citizenId,
            incidentId: created.id,
            idempotencyKeyHash,
            requestFingerprint,
            expiresAt: new Date(Date.now() + ttlHours * 60 * 60 * 1000),
          },
        });
        return { incident: created, created: true };
      });

      if (!result.created && storedObjectKey && this.photoStorage) {
        await this.photoStorage.remove(storedObjectKey);
        storedObjectKey = null;
      }
      return this.toCreatedIncidentResponse(result.incident);
    } catch (error) {
      if (storedObjectKey && this.photoStorage) {
        await this.photoStorage.remove(storedObjectKey).catch(() => undefined);
      }
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException("No fue posible guardar la incidencia en la base local de pruebas.");
    }
  }

  private toCreatedIncidentResponse(incident: { publicCode: string; status: IncidentStatus; createdAt: Date }) {
    return {
      incident: {
        code: incident.publicCode,
        status: incident.status,
        createdAt: incident.createdAt.toISOString(),
        localSandbox: true,
      },
    };
  }

  private async requireLocalSandbox(citizenId: string) {
    if (!(await this.isLocalSandboxAvailable(citizenId))) {
      throw new ServiceUnavailableException("El registro de incidencias permanece deshabilitado.");
    }
  }

  private async isLocalSandboxAvailable(citizenId: string) {
    if (!this.prisma.enabled) return false;

    const allowedCitizenIds = new Set(
      this.config
        .get<string>("INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS", "")
        .split(",")
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean),
    );
    if (
      this.config.get<string>("NODE_ENV") !== "development" ||
      this.config.get<string>("INCIDENT_CREATION_MODE", "disabled") !== "local-sandbox" ||
      !allowedCitizenIds.has(citizenId.toLowerCase())
    ) {
      return false;
    }

    let target: URL;
    try {
      target = new URL(this.config.get<string>("DATABASE_URL", ""));
    } catch {
      return false;
    }
    if (
      target.protocol !== "mysql:" ||
      !["localhost", "127.0.0.1"].includes(target.hostname) ||
      (target.port || "3306") !== "3306" ||
      target.pathname.replace(/^\//, "") !== "bagua_limpia_dev"
    ) {
      return false;
    }

    try {
      const rows = await this.prisma.db.$queryRawUnsafe<Array<{ databaseName: string | null; port: number | bigint | string }>>(
        "SELECT DATABASE() AS databaseName, @@port AS port",
      );
      if (!rows[0] || rows[0].databaseName !== "bagua_limpia_dev" || String(rows[0].port) !== "3306") {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  private createLocalPublicCode() {
    return `BL-L-${new Date().getUTCFullYear()}-${randomUUID().slice(0, 12).toUpperCase()}`;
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
      throw new ConflictException("La categoría está vinculada a incidencias y no puede eliminarse. Puedes desactivarla.");
    }
    throw new ServiceUnavailableException("No fue posible actualizar el catálogo de categorías.");
  }

  private rethrowAdminIncidentError(error: unknown): never {
    if (error instanceof HttpException) throw error;
    throw new ServiceUnavailableException("No fue posible consultar o actualizar las incidencias municipales.");
  }

  private readPersistenceErrorCode(error: unknown) {
    if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
    return typeof error.code === "string" ? error.code : undefined;
  }
}
