import { createHash, randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AuthCryptoService } from "../auth/auth-crypto.service";
import { IncidentStatus, UserRole } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import type { CreateIncidentDto, CreateStaffIncidentDto, StaffIncidentSource } from "./dto/create-incident.dto";
import type { CreateCategoryDto, UpdateCategoryDto } from "./dto/manage-category.dto";
import type { AdminIncidentMapQueryDto, AssignIncidentDto, ListAdminIncidentsQueryDto, RecordInterventionDto, ReturnToOperatorDto, UpdateIncidentStatusDto } from "./dto/manage-incident.dto";
import { prepareIncidentPhoto, type UploadedIncidentPhoto } from "./incident-photo";
import { IncidentPhotoStorage } from "./incident-photo.storage";
import { isSyntheticTestLocation, isWithinBaguaUrbanServiceArea } from "./location-policy";
import { completionState } from "./incident-completion";
import { DEVELOPMENT_DATABASE_NAME, developmentDatabaseOptionsFromEnvironment, isDevelopmentDatabaseUrl } from "../config/development-database";
import { citizenLegalDocuments } from "../legal/legal-documents";
import { isRealCalendarDay } from "../common/calendar";

export const ADMIN_MAP_POINT_LIMIT = 5000;
export const ADMIN_HEATMAP_INCIDENT_LIMIT = 50000;
// 0,001° de latitud equivale a unos 110 m; en Bagua (cerca del ecuador) la longitud es similar.
const HEATMAP_CELL_DEGREES = 0.001;
const HEATMAP_CELL_METERS = 110;
// Perú no aplica horario de verano: Lima es siempre UTC-5.
const LIMA_UTC_OFFSET = "-05:00";

// Proveedores de identidad que acreditan a la persona (no son de desarrollo).
const REAL_IDENTITY_PROVIDERS: readonly string[] = ["reniec-pide"];

const STAFF_SOURCE_LABELS: Record<StaffIncidentSource, string> = {
  STAFF_PHONE: "llamada telefónica",
  STAFF_FIELD: "detectada en campo",
  STAFF_COUNTER: "atención en ventanilla",
};

const CLOSED_STATUSES: readonly IncidentStatus[] =[IncidentStatus.RESOLVED, IncidentStatus.REJECTED];
const MIN_REJECTION_REASON_LENGTH = 10;
// Margen para relojes de dispositivos ligeramente adelantados.
const FUTURE_TOLERANCE_MS = 5 * 60_000;

const STARTABLE_STATUSES: readonly IncidentStatus[] = [IncidentStatus.VERIFIED, IncidentStatus.REOPENED];

// Datos mínimos para calcular el estado de finalización (ver incident-completion.ts).
const completionSelect = {
  history: { select: { previousStatus: true, newStatus: true, changedAt: true, isPublic: true, observation: true } },
  interventions: { select: { result: true, createdAt: true } },
} as const;

const INCIDENT_TRANSITIONS:Record<IncidentStatus, readonly IncidentStatus[]> = {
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
      ...(await this.describeCitizenCreation(citizenId)),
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
      const pendingConfirmation = (await this.pendingConfirmationItems()).length;

      return {
        total,
        pendingConfirmation,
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
            ...(query.search ? { publicCode: { contains: query.search, mode: "insensitive" as const } } : {}),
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

  async getAdminIncidentMap(query: AdminIncidentMapQueryDto) {
    this.requirePersistence();
    const { baseWhere, where } = this.buildMapFilters(query);
    try {
      const [incidents, categories, statusCounts] = await Promise.all([
        this.prisma.db.incident.findMany({
          where,
          take: ADMIN_MAP_POINT_LIMIT + 1,
          orderBy: { createdAt: "desc" },
          select: {
            publicCode: true,
            status: true,
            createdAt: true,
            isSynthetic: true,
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
        this.countByStatus(baseWhere),
      ]);

      const truncated = incidents.length > ADMIN_MAP_POINT_LIMIT;
      const unmapped = { withoutLocation: 0, outsideServiceArea: 0 };
      const points = [];
      for (const incident of incidents.slice(0, ADMIN_MAP_POINT_LIMIT)) {
        const point = { latitude: Number(incident.latitude), longitude: Number(incident.longitude) };
        if (isSyntheticTestLocation(point)) {
          unmapped.withoutLocation += 1;
          continue;
        }
        if (!isWithinBaguaUrbanServiceArea(point)) {
          unmapped.outsideServiceArea += 1;
          continue;
        }
        points.push({
          code: incident.publicCode,
          status: incident.status,
          category: incident.category,
          sector: incident.sector?.name ?? null,
          isSynthetic: incident.isSynthetic,
          ...point,
          createdAt: incident.createdAt.toISOString(),
        });
      }

      return { points, unmapped, truncated, limit: ADMIN_MAP_POINT_LIMIT, categories, statusCounts };
    } catch (error) {
      this.rethrowAdminIncidentError(error);
    }
  }

  // Agrega las incidencias en celdas de ~110 m para el mapa de calor: no expone coordenadas exactas.
  async getAdminIncidentHeatmap(query: AdminIncidentMapQueryDto) {
    this.requirePersistence();
    const { baseWhere, where } = this.buildMapFilters(query);
    try {
      const [incidents, statusCounts] = await Promise.all([
        this.prisma.db.incident.findMany({
          where,
          take: ADMIN_HEATMAP_INCIDENT_LIMIT + 1,
          orderBy: { createdAt: "desc" },
          select: { latitude: true, longitude: true },
        }),
        this.countByStatus(baseWhere),
      ]);

      const truncated = incidents.length > ADMIN_HEATMAP_INCIDENT_LIMIT;
      const unmapped = { withoutLocation: 0, outsideServiceArea: 0 };
      const cells = new Map<string, { latitude: number; longitude: number; count: number }>();
      let total = 0;
      for (const incident of incidents.slice(0, ADMIN_HEATMAP_INCIDENT_LIMIT)) {
        const point = { latitude: Number(incident.latitude), longitude: Number(incident.longitude) };
        if (isSyntheticTestLocation(point)) {
          unmapped.withoutLocation += 1;
          continue;
        }
        if (!isWithinBaguaUrbanServiceArea(point)) {
          unmapped.outsideServiceArea += 1;
          continue;
        }
        const row = Math.round(point.latitude / HEATMAP_CELL_DEGREES);
        const column = Math.round(point.longitude / HEATMAP_CELL_DEGREES);
        const key = `${row}:${column}`;
        const cell = cells.get(key) ?? {
          latitude: Number((row * HEATMAP_CELL_DEGREES).toFixed(6)),
          longitude: Number((column * HEATMAP_CELL_DEGREES).toFixed(6)),
          count: 0,
        };
        cell.count += 1;
        cells.set(key, cell);
        total += 1;
      }

      return {
        cells: [...cells.values()].sort((a, b) => b.count - a.count),
        total,
        cellSizeMeters: HEATMAP_CELL_METERS,
        unmapped,
        truncated,
        limit: ADMIN_HEATMAP_INCIDENT_LIMIT,
        statusCounts,
      };
    } catch (error) {
      this.rethrowAdminIncidentError(error);
    }
  }

  // baseWhere omite el filtro de estados para poder mostrar cuántas hay en cada estado.
  private buildMapFilters(query: AdminIncidentMapQueryDto) {
    if ((query.from && !isRealCalendarDay(query.from)) || (query.to && !isRealCalendarDay(query.to))) {
      throw new BadRequestException("Las fechas del filtro no son válidas.");
    }
    const from = query.from ? new Date(`${query.from}T00:00:00.000${LIMA_UTC_OFFSET}`) : undefined;
    const to = query.to ? new Date(`${query.to}T23:59:59.999${LIMA_UTC_OFFSET}`) : undefined;
    if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
      throw new BadRequestException("Las fechas del filtro no son válidas.");
    }
    if (from && to && from > to) {
      throw new BadRequestException("La fecha inicial no puede ser posterior a la fecha final.");
    }
    const baseWhere = {
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    };
    const where = query.statuses?.length ? { ...baseWhere, status: { in: query.statuses } } : baseWhere;
    return { baseWhere, where };
  }

  private async countByStatus(where: object) {
    const grouped = await this.prisma.db.incident.groupBy({ by: ["status"], where, _count: { _all: true } });
    const counts = new Map(grouped.map((item) => [item.status, item._count._all]));
    return Object.fromEntries(Object.values(IncidentStatus).map((status) => [status, counts.get(status) ?? 0])) as Record<IncidentStatus, number>;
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
          source: true,
          reportedByWorker: { select: { fullName: true } },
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
          assignments: {
            select: {
              id: true,
              active: true,
              assignedAt: true,
              unassignedAt: true,
              worker: { select: { id: true, fullName: true, role: { select: { code: true } } } },
              assignedBy: { select: { fullName: true } },
            },
            orderBy: { assignedAt: "desc" },
          },
          interventions: {
            select: {
              id: true,
              action: true,
              result: true,
              performedAt: true,
              createdAt: true,
              worker: { select: { fullName: true, role: { select: { code: true } } } },
            },
            orderBy: { performedAt: "desc" },
          },
        },
      });
      if (!incident) throw new NotFoundException("La incidencia no existe.");
      const assignments = incident.assignments ?? [];
      const interventions = incident.interventions ?? [];
      const activeAssignment = assignments.find((assignment) => assignment.active) ?? null;
      const completion = completionState(incident.history, interventions);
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
          source: incident.source ?? "CITIZEN",
          reportedBy: incident.reportedByWorker?.fullName ?? null,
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
          assignment: activeAssignment
            ? {
                worker: { id: activeAssignment.worker.id, fullName: activeAssignment.worker.fullName, role: activeAssignment.worker.role.code },
                assignedBy: activeAssignment.assignedBy.fullName,
                assignedAt: activeAssignment.assignedAt.toISOString(),
              }
            : null,
          assignmentHistory: assignments.map((assignment) => ({
            id: assignment.id,
            worker: assignment.worker.fullName,
            assignedBy: assignment.assignedBy.fullName,
            assignedAt: assignment.assignedAt.toISOString(),
            unassignedAt: assignment.unassignedAt?.toISOString() ?? null,
            active: assignment.active,
          })),
          interventions: interventions.map((intervention) => ({
            id: intervention.id,
            action: intervention.action,
            result: intervention.result,
            performedAt: intervention.performedAt.toISOString(),
            worker: intervention.worker
              ? { fullName: intervention.worker.fullName, role: intervention.worker.role.code }
              : null,
          })),
          requirements: {
            hasActiveAssignment: activeAssignment !== null,
            hasCompletedIntervention: completion.hasCompletedSinceReset,
          },
          // El operario ya reportó el trabajo como terminado y falta que supervisión lo confirme.
          pendingConfirmation: incident.status === IncidentStatus.IN_PROGRESS && completion.hasCompletedSinceReset,
          returnedToOperator: completion.pendingReturn
            ? { at: completion.pendingReturn.at.toISOString(), note: completion.pendingReturn.note }
            : null,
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
        // Reglas de calidad de datos: de ellas dependen los tiempos de atención y las métricas.
        if (input.status === IncidentStatus.IN_PROGRESS) {
          const active = await transaction.incidentAssignment.findFirst({
            where: { incidentId: current.id, active: true },
            select: { id: true },
          });
          if (!active) throw new ConflictException("Asigna un responsable antes de pasar la incidencia a En proceso.");
        }
        if (input.status === IncidentStatus.RESOLVED) {
          // Último reinicio: reapertura o devolución al operario (evento interno En proceso → En proceso).
          const reopened = await transaction.incidentHistory.findFirst({
            where: {
              incidentId: current.id,
              OR: [
                { newStatus: IncidentStatus.REOPENED },
                { previousStatus: IncidentStatus.IN_PROGRESS, newStatus: IncidentStatus.IN_PROGRESS, isPublic: false },
              ],
            },
            orderBy: { changedAt: "desc" },
            select: { changedAt: true },
          });
          const completed = await transaction.intervention.findFirst({
            where: {
              incidentId: current.id,
              result: "COMPLETED",
              ...(reopened ? { createdAt: { gt: reopened.changedAt } } : {}),
            },
            select: { id: true },
          });
          if (!completed) {
            throw new ConflictException("Registra una atención completada antes de marcar la incidencia como resuelta.");
          }
        }
        if (input.status === IncidentStatus.REJECTED && (input.internalObservation?.trim().length ?? 0) < MIN_REJECTION_REASON_LENGTH) {
          throw new BadRequestException(`Indica en la nota interna el motivo del rechazo (al menos ${MIN_REJECTION_REASON_LENGTH} caracteres).`);
        }

        const changedAt = new Date();
        await transaction.incident.update({
          where: { id: current.id, status: current.status },
          data: { status: input.status, updatedAt: changedAt },
          // Si otra persona cambió el estado mientras tanto, esta actualización no encuentra la fila (P2025 → 409).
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

  // El responsable (o supervisión) inicia la atención: Verificada o Reabierta → En proceso.
  async startIncident(actor: { id: string; role: UserRole }, publicCode: string) {
    this.requirePersistence();
    try {
      await this.prisma.db.$transaction(async (transaction) => {
        const incident = await transaction.incident.findUnique({ where: { publicCode }, select: { id: true, status: true } });
        if (!incident) throw new NotFoundException("La incidencia no existe.");
        if (!STARTABLE_STATUSES.includes(incident.status)) {
          throw new ConflictException("Solo se inicia la atención de incidencias verificadas o reabiertas.");
        }
        const assignment = await transaction.incidentAssignment.findFirst({
          where: { incidentId: incident.id, active: true },
          select: { workerId: true },
        });
        if (!assignment) throw new ConflictException("Asigna un responsable antes de iniciar la atención.");
        if (actor.role === UserRole.OPERATOR && assignment.workerId !== actor.id) {
          throw new ForbiddenException("Solo la persona asignada puede iniciar la atención de esta incidencia.");
        }
        const now = new Date();
        await transaction.incident.update({ where: { id: incident.id, status: incident.status }, data: { status: IncidentStatus.IN_PROGRESS, updatedAt: now } });
        await transaction.incidentHistory.create({
          data: {
            incidentId: incident.id,
            previousStatus: incident.status,
            newStatus: IncidentStatus.IN_PROGRESS,
            workerId: actor.id,
            observation: "Atención iniciada en campo.",
            isPublic: false,
            changedAt: now,
          },
        });
        await transaction.incidentHistory.create({
          data: {
            incidentId: incident.id,
            previousStatus: incident.status,
            newStatus: IncidentStatus.IN_PROGRESS,
            observation: "El equipo municipal inició la atención de tu reporte.",
            isPublic: true,
            changedAt: now,
          },
        });
      });
      return this.getAdminIncident(publicCode);
    } catch (error) {
      this.rethrowAdminIncidentError(error);
    }
  }

  // Supervisión devuelve el trabajo al operario: la incidencia sigue En proceso y la atención
  // completada deja de contar, así que el operario debe registrar una nueva.
  async returnToOperator(actorId: string, publicCode: string, input: ReturnToOperatorDto) {
    this.requirePersistence();
    try {
      await this.prisma.db.$transaction(async (transaction) => {
        const incident = await transaction.incident.findUnique({
          where: { publicCode },
          select: { id: true, status: true, ...completionSelect },
        });
        if (!incident) throw new NotFoundException("La incidencia no existe.");
        const completion = completionState(incident.history, incident.interventions);
        if (incident.status !== IncidentStatus.IN_PROGRESS || !completion.hasCompletedSinceReset) {
          throw new ConflictException("No hay una atención completada pendiente de confirmar.");
        }
        const now = new Date();
        await transaction.incidentHistory.create({
          data: {
            incidentId: incident.id,
            previousStatus: IncidentStatus.IN_PROGRESS,
            newStatus: IncidentStatus.IN_PROGRESS,
            workerId: actorId,
            observation: input.observation,
            isPublic: false,
            changedAt: now,
          },
        });
        await transaction.incident.update({ where: { id: incident.id }, data: { updatedAt: now } });
        await transaction.auditEvent.create({
          data: { actorId, eventType: "INCIDENT_RETURNED_TO_OPERATOR", objectType: "incident", objectId: publicCode, metadata: {} },
        });
      });
      return this.getAdminIncident(publicCode);
    } catch (error) {
      this.rethrowAdminIncidentError(error);
    }
  }

  // Bandeja de supervisión: atenciones reportadas como terminadas que esperan confirmación, la más antigua primero.
  async listPendingConfirmation() {
    this.requirePersistence();
    try {
      return { incidents: await this.pendingConfirmationItems() };
    } catch (error) {
      this.rethrowAdminIncidentError(error);
    }
  }

  private async pendingConfirmationItems() {
    const candidates = await this.prisma.db.incident.findMany({
      where: { status: IncidentStatus.IN_PROGRESS, interventions: { some: { result: "COMPLETED" } } },
      take: 500,
      select: {
        publicCode: true,
        isSynthetic: true,
        addressReference: true,
        category: { select: { name: true } },
        sector: { select: { name: true } },
        assignments: { where: { active: true }, select: { worker: { select: { fullName: true } } }, take: 1 },
        history: completionSelect.history,
        interventions: {
          select: { result: true, createdAt: true, action: true, worker: { select: { fullName: true } } },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    return candidates
      .map((incident) => ({ incident, completion: completionState(incident.history ?? [], incident.interventions ?? []) }))
      .filter(({ completion }) => completion.hasCompletedSinceReset)
      .sort((a, b) => (a.completion.lastCompletedAt?.getTime() ?? 0) - (b.completion.lastCompletedAt?.getTime() ?? 0))
      .map(({ incident, completion }) => {
        const last = (incident.interventions ?? []).find((item) => item.result === "COMPLETED");
        return {
          code: incident.publicCode,
          category: incident.category.name,
          sector: incident.sector?.name ?? null,
          addressReference: incident.addressReference,
          isSynthetic: incident.isSynthetic,
          responsible: incident.assignments?.[0]?.worker.fullName ?? null,
          completedAt: completion.lastCompletedAt?.toISOString() ?? null,
          completedBy: last?.worker?.fullName ?? null,
          action: last?.action ?? null,
        };
      });
  }

  async listAssignableWorkers() {
    this.requirePersistence();
    try {
      const workers = await this.prisma.db.worker.findMany({
        where: { active: true },
        select: { id: true, fullName: true, role: { select: { code: true } } },
        orderBy: { fullName: "asc" },
      });
      return { workers: workers.map((worker) => ({ id: worker.id, fullName: worker.fullName, role: worker.role.code })) };
    } catch (error) {
      this.rethrowAdminIncidentError(error);
    }
  }

  // Una sola asignación activa por incidencia: reasignar cierra la anterior y deja el historial.
  async assignIncident(actorId: string, publicCode: string, input: AssignIncidentDto) {
    this.requirePersistence();
    try {
      await this.prisma.db.$transaction(async (transaction) => {
        const incident = await transaction.incident.findUnique({ where: { publicCode }, select: { id: true, status: true } });
        if (!incident) throw new NotFoundException("La incidencia no existe.");
        if (CLOSED_STATUSES.includes(incident.status)) {
          throw new ConflictException("No se puede asignar una incidencia resuelta o rechazada. Reábrela primero.");
        }
        const worker = await transaction.worker.findUnique({ where: { id: input.workerId }, select: { id: true, active: true } });
        if (!worker?.active) throw new BadRequestException("La persona elegida no existe o no está activa.");
        const current = await transaction.incidentAssignment.findFirst({
          where: { incidentId: incident.id, active: true },
          select: { id: true, workerId: true },
        });
        if (current?.workerId === worker.id) throw new ConflictException("La incidencia ya está asignada a esa persona.");

        const now = new Date();
        if (current) {
          await transaction.incidentAssignment.update({ where: { id: current.id }, data: { active: false, unassignedAt: now } });
        }
        await transaction.incidentAssignment.create({
          data: { incidentId: incident.id, workerId: worker.id, assignedById: actorId, assignedAt: now },
        });
        await transaction.incident.update({ where: { id: incident.id }, data: { updatedAt: now } });
        await transaction.auditEvent.create({
          data: {
            actorId,
            eventType: current ? "INCIDENT_REASSIGNED" : "INCIDENT_ASSIGNED",
            objectType: "incident",
            objectId: publicCode,
            metadata: { workerId: worker.id, previousWorkerId: current?.workerId ?? null, note: input.note ?? null },
          },
        });
      });
      return this.getAdminIncident(publicCode);
    } catch (error) {
      this.rethrowAdminIncidentError(error);
    }
  }

  async unassignIncident(actorId: string, publicCode: string) {
    this.requirePersistence();
    try {
      await this.prisma.db.$transaction(async (transaction) => {
        const incident = await transaction.incident.findUnique({ where: { publicCode }, select: { id: true, status: true } });
        if (!incident) throw new NotFoundException("La incidencia no existe.");
        if (incident.status === IncidentStatus.IN_PROGRESS) {
          throw new ConflictException("Una incidencia en proceso necesita un responsable. Reasígnala en lugar de quitarlo.");
        }
        const current = await transaction.incidentAssignment.findFirst({
          where: { incidentId: incident.id, active: true },
          select: { id: true, workerId: true },
        });
        if (!current) throw new NotFoundException("La incidencia no tiene un responsable asignado.");
        const now = new Date();
        await transaction.incidentAssignment.update({ where: { id: current.id }, data: { active: false, unassignedAt: now } });
        await transaction.incident.update({ where: { id: incident.id }, data: { updatedAt: now } });
        await transaction.auditEvent.create({
          data: {
            actorId,
            eventType: "INCIDENT_UNASSIGNED",
            objectType: "incident",
            objectId: publicCode,
            metadata: { previousWorkerId: current.workerId },
          },
        });
      });
      return this.getAdminIncident(publicCode);
    } catch (error) {
      this.rethrowAdminIncidentError(error);
    }
  }

  // Los operarios solo registran atenciones de lo que tienen asignado; supervisión puede registrar cualquiera.
  async recordIntervention(actor: { id: string; role: UserRole }, publicCode: string, input: RecordInterventionDto) {
    this.requirePersistence();
    try {
      await this.prisma.db.$transaction(async (transaction) => {
        const incident = await transaction.incident.findUnique({
          where: { publicCode },
          select: { id: true, status: true, createdAt: true },
        });
        if (!incident) throw new NotFoundException("La incidencia no existe.");
        if (incident.status !== IncidentStatus.IN_PROGRESS) {
          throw new ConflictException("Solo se registran atenciones de incidencias en proceso.");
        }
        if (actor.role === UserRole.OPERATOR) {
          const assigned = await transaction.incidentAssignment.findFirst({
            where: { incidentId: incident.id, workerId: actor.id, active: true },
            select: { id: true },
          });
          if (!assigned) throw new ForbiddenException("Solo la persona asignada puede registrar atenciones de esta incidencia.");
        }
        const now = new Date();
        const performedAt = input.performedAt ? new Date(input.performedAt) : now;
        if (performedAt.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) {
          throw new BadRequestException("La fecha de la atención no puede estar en el futuro.");
        }
        if (performedAt < incident.createdAt) {
          throw new BadRequestException("La fecha de la atención no puede ser anterior al reporte.");
        }
        await transaction.intervention.create({
          data: { incidentId: incident.id, workerId: actor.id, action: input.action, result: input.result, performedAt },
        });
        await transaction.incident.update({ where: { id: incident.id }, data: { updatedAt: now } });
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
    const policy = await this.requireCitizenCreation(citizenId);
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
          return this.toCreatedIncidentResponse(priorRequest.incident, policy.synthetic);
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
            isSynthetic: policy.synthetic,
            history: {
              create: {
                previousStatus: null,
                newStatus: IncidentStatus.REPORTED,
                observation: policy.synthetic ? "Incidencia registrada en la base local de pruebas." : "Incidencia registrada por la ciudadanía.",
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
      return this.toCreatedIncidentResponse(result.incident, policy.synthetic);
    } catch (error) {
      if (storedObjectKey && this.photoStorage) {
        await this.photoStorage.remove(storedObjectKey).catch(() => undefined);
      }
      if (error instanceof HttpException) throw error;
      if (this.readPersistenceErrorCode(error) === "P2002") {
        // Dos envíos simultáneos con la misma clave: el otro ganó la carrera. Se devuelve su resultado.
        const winner = await this.prisma.db.incidentSubmissionRequest.findUnique({
          where: { citizenId_idempotencyKeyHash: { citizenId, idempotencyKeyHash } },
          select: { requestFingerprint: true, incident: { select: { publicCode: true, status: true, createdAt: true } } },
        }).catch(() => null);
        if (winner?.requestFingerprint === requestFingerprint) return this.toCreatedIncidentResponse(winner.incident, policy.synthetic);
      }
      throw new ServiceUnavailableException("No fue posible guardar la incidencia en la base local de pruebas.");
    }
  }

  // Registro por el personal (teléfono, campo o ventanilla). No depende de la verificación ciudadana:
  // quien registra es personal autenticado y queda como autor. Fuera de producción se marca como sintético.
  async createByStaff(actor: { id: string }, input: CreateStaffIncidentDto, upload?: UploadedIncidentPhoto) {
    this.requirePersistence();
    if (!isWithinBaguaUrbanServiceArea(input.location)) {
      throw new BadRequestException("La ubicación debe estar dentro de la zona urbana de servicio de Bagua.");
    }
    const photo = prepareIncidentPhoto(upload);
    const isSynthetic = this.config.get<string>("NODE_ENV") !== "production";
    let storedObjectKey: string | null = null;

    try {
      if (photo) {
        if (!this.photoStorage) throw new ServiceUnavailableException("El almacenamiento de fotografías no está configurado.");
        storedObjectKey = (await this.photoStorage.save(photo)).objectKey;
      }

      const created = await this.prisma.db.$transaction(async (transaction) => {
        const category = await transaction.category.findUnique({ where: { id: input.categoryId }, select: { id: true, active: true } });
        if (!category?.active) throw new BadRequestException("La categoría seleccionada no existe o no está activa.");

        const now = new Date();
        const incident = await transaction.incident.create({
          data: {
            publicCode: this.createStaffPublicCode(),
            categoryId: category.id,
            description: input.description,
            latitude: input.location.latitude,
            longitude: input.location.longitude,
            addressReference: input.addressReference ?? null,
            status: IncidentStatus.REPORTED,
            isSynthetic,
            source: input.source,
            reportedByWorkerId: actor.id,
            createdAt: now,
            updatedAt: now,
            history: {
              create: [
                {
                  previousStatus: null,
                  newStatus: IncidentStatus.REPORTED,
                  observation: `Incidencia registrada por el personal municipal (${STAFF_SOURCE_LABELS[input.source]}).`,
                  isPublic: true,
                  changedAt: now,
                },
                {
                  previousStatus: null,
                  newStatus: IncidentStatus.REPORTED,
                  workerId: actor.id,
                  observation: `Registro interno: ${STAFF_SOURCE_LABELS[input.source]}.`,
                  isPublic: false,
                  changedAt: now,
                },
              ],
            },
            ...(photo && storedObjectKey ? {
              evidence: {
                create: { objectKey: storedObjectKey, mediaType: photo.mediaType, byteSize: BigInt(photo.byteSize), sha256: photo.sha256 },
              },
            } : {}),
          },
          select: { id: true, publicCode: true },
        });

        if (input.assignToMe) {
          await transaction.incidentAssignment.create({
            data: { incidentId: incident.id, workerId: actor.id, assignedById: actor.id, assignedAt: now },
          });
        }
        await transaction.auditEvent.create({
          data: {
            actorId: actor.id,
            eventType: "INCIDENT_REGISTERED_BY_STAFF",
            objectType: "incident",
            objectId: incident.publicCode,
            metadata: { source: input.source, assignedToSelf: Boolean(input.assignToMe), synthetic: isSynthetic },
          },
        });
        return incident;
      });

      return { incident: { code: created.publicCode, synthetic: isSynthetic } };
    } catch (error) {
      if (storedObjectKey && this.photoStorage) {
        await this.photoStorage.remove(storedObjectKey).catch(() => undefined);
      }
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException("No fue posible registrar la incidencia.");
    }
  }

  // Bandeja personal: incidencias con asignación activa a quien consulta, lo más urgente primero.
  async listMyIncidents(workerId: string) {
    this.requirePersistence();
    try {
      const assignments = await this.prisma.db.incidentAssignment.findMany({
        where: { workerId, active: true },
        orderBy: { assignedAt: "desc" },
        take: 500,
        select: {
          assignedAt: true,
          incident: {
            select: {
              publicCode: true,
              status: true,
              createdAt: true,
              updatedAt: true,
              isSynthetic: true,
              addressReference: true,
              category: { select: { name: true } },
              sector: { select: { name: true } },
              history: completionSelect.history,
              interventions: { select: { result: true, createdAt: true, performedAt: true }, orderBy: { performedAt: "desc" } },
            },
          },
        },
      });
      return {
        incidents: assignments.map(({ assignedAt, incident }) => {
          const completion = completionState(incident.history, incident.interventions);
          return {
          code: incident.publicCode,
          status: incident.status,
          category: incident.category.name,
          sector: incident.sector?.name ?? null,
          addressReference: incident.addressReference,
          isSynthetic: incident.isSynthetic,
          createdAt: incident.createdAt.toISOString(),
          assignedAt: assignedAt.toISOString(),
          lastInterventionAt: incident.interventions[0]?.performedAt.toISOString() ?? null,
          pendingConfirmation: incident.status === IncidentStatus.IN_PROGRESS && completion.hasCompletedSinceReset,
          returnedNote: completion.pendingReturn?.note ?? null,
          };
        }),
      };
    } catch (error) {
      this.rethrowAdminIncidentError(error);
    }
  }

  private createStaffPublicCode() {
    return `BL-P-${new Date().getUTCFullYear()}-${randomUUID().slice(0, 12).toUpperCase()}`;
  }

  private toCreatedIncidentResponse(incident: { publicCode: string; status: IncidentStatus; createdAt: Date }, synthetic: boolean) {
    return {
      incident: {
        code: incident.publicCode,
        status: incident.status,
        createdAt: incident.createdAt.toISOString(),
        // localSandbox se conserva por compatibilidad: indica que es un dato de prueba.
        localSandbox: synthetic,
        synthetic,
      },
    };
  }

  // Política de registro ciudadano según INCIDENT_CREATION_MODE:
  // - local-sandbox: solo cuentas sintéticas listadas y base local (siempre datos de prueba).
  // - verified-citizens: solo ciudadanos con identidad verificada. Si se verificaron con el
  //   proveedor simulado, únicamente en desarrollo con la base local y como datos de prueba.
  private async resolveCitizenCreation(citizenId: string): Promise<{ allowed: boolean; synthetic: boolean; termsPending?: boolean; identityPending?: boolean }> {
    const mode = this.config.get<string>("INCIDENT_CREATION_MODE", "disabled");
    if (mode === "local-sandbox") return { allowed: await this.isLocalSandboxAvailable(citizenId), synthetic: true };
    if (mode !== "verified-citizens" || !this.prisma.enabled) return { allowed: false, synthetic: true };
    const citizen = await this.prisma.db.citizen.findUnique({
      where: { id: citizenId },
      select: { identityVerifiedAt: true, identityVerificationProvider: true },
    });
    if (!citizen?.identityVerifiedAt) return { allowed: false, synthetic: true, identityPending: true };
    // Sin los términos y el aviso de privacidad vigentes aceptados no se puede registrar (por ejemplo, si cambiaron de versión).
    if (!(await this.hasAcceptedCurrentCitizenTerms(citizenId))) return { allowed: false, synthetic: true, termsPending: true };
    // Solo RENIEC cuenta como validación real. Cualquier otro origen (simulador, apisperu, un valor
    // desconocido) es de desarrollo: únicamente con NODE_ENV=development, base local y datos sintéticos.
    if (!REAL_IDENTITY_PROVIDERS.includes(citizen.identityVerificationProvider ?? "")) {
      const allowed = this.config.get<string>("NODE_ENV") === "development" && (await this.isDevelopmentDatabase());
      return { allowed, synthetic: true };
    }
    return { allowed: true, synthetic: this.config.get<string>("NODE_ENV") !== "production" };
  }

  private async hasAcceptedCurrentCitizenTerms(citizenId: string) {
    const requirements = citizenLegalDocuments();
    const accepted = await this.prisma.db.legalAcceptance.count({
      where: { citizenId, OR: requirements.map(({ key, version }) => ({ documentKey: key, version })) },
    });
    return accepted >= requirements.length;
  }

  private async describeCitizenCreation(citizenId: string) {
    const policy = await this.resolveCitizenCreation(citizenId);
    const mode = this.config.get<string>("INCIDENT_CREATION_MODE", "disabled");
    return {
      localSandboxAvailable: policy.allowed && policy.synthetic,
      creationAvailable: policy.allowed,
      synthetic: policy.synthetic,
      // Solo se pide validar el DNI si de verdad falta: una cuenta ya validada que no puede registrar por otro
      // motivo (por ejemplo, la base no es de desarrollo) no debe quedar en un bucle de «valida tu DNI».
      requiresIdentityVerification: mode === "verified-citizens" && Boolean(policy.identityPending),
      requiresTermsAcceptance: Boolean(policy.termsPending),
    };
  }

  private async requireCitizenCreation(citizenId: string) {
    const policy = await this.resolveCitizenCreation(citizenId);
    if (policy.allowed) return policy;
    if (this.config.get<string>("INCIDENT_CREATION_MODE") === "verified-citizens") {
      if (policy.termsPending) {
        throw new ForbiddenException("Acepta los términos de uso y el aviso de privacidad vigentes para registrar incidencias.");
      }
      throw new ForbiddenException("Valida tu DNI para registrar incidencias.");
    }
    throw new ServiceUnavailableException("El registro de incidencias permanece deshabilitado.");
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
    return this.isDevelopmentDatabase();
  }

  // Confirma, por la dirección y por la propia conexión, que se trabaja contra la base de desarrollo
  // (ver config/development-database.ts). Un servidor remoto exige DEVELOPMENT_DATABASE_ALLOW_REMOTE=true.
  private async isDevelopmentDatabase() {
    if (!this.prisma.enabled) return false;
    const options = developmentDatabaseOptionsFromEnvironment({
      DEVELOPMENT_DATABASE_ALLOW_REMOTE: this.config.get<string>("DEVELOPMENT_DATABASE_ALLOW_REMOTE", "false"),
    });
    if (!isDevelopmentDatabaseUrl(this.config.get<string>("DATABASE_URL", ""), options)) return false;

    try {
      const rows = await this.prisma.db.$queryRawUnsafe<Array<{ databaseName: string | null }>>('SELECT current_database()::text AS "databaseName"');
      return rows[0]?.databaseName === DEVELOPMENT_DATABASE_NAME;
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
    // Otra persona modificó la incidencia al mismo tiempo (estado distinto o asignación activa duplicada).
    const code = this.readPersistenceErrorCode(error);
    if (code === "P2025" || code === "P2002") {
      throw new ConflictException("La incidencia cambió mientras la actualizabas. Recarga la página e inténtalo de nuevo.");
    }
    throw new ServiceUnavailableException("No fue posible consultar o actualizar las incidencias municipales.");
  }

  private readPersistenceErrorCode(error: unknown) {
    if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
    return typeof error.code === "string" ? error.code : undefined;
  }
}
