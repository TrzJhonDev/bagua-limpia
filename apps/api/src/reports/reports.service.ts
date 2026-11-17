import { BadRequestException, HttpException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { IncidentStatus } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { toCsv } from "./csv";
import type { ReportQueryDto } from "./dto/report-query.dto";
import { computeReport, incidentTimes, limaDayKey, type ReportEvent, type ReportIncident } from "./report-metrics";
import { resolveReportPeriod } from "./report-period";

// Tope de filas por consulta: acota la memoria y el tiempo. Con más, se pide un periodo más corto.
export const MAX_REPORT_INCIDENTS = 50_000;

const OPEN_STATUSES: IncidentStatus[] = [IncidentStatus.REPORTED, IncidentStatus.VERIFIED, IncidentStatus.IN_PROGRESS, IncidentStatus.REOPENED];
const MILESTONE_STATUSES: IncidentStatus[] = [IncidentStatus.VERIFIED, IncidentStatus.IN_PROGRESS, IncidentStatus.REJECTED, IncidentStatus.RESOLVED];

const STATUS_LABELS: Record<IncidentStatus, string> = {
  REPORTED: "Reportada",
  VERIFIED: "Verificada",
  IN_PROGRESS: "En proceso",
  RESOLVED: "Resuelta",
  REJECTED: "Rechazada",
  REOPENED: "Reabierta",
};
const SOURCE_LABELS: Record<string, string> = {
  CITIZEN: "Portal ciudadano",
  STAFF_PHONE: "Llamada telefónica",
  STAFF_FIELD: "Detectada en campo",
  STAFF_COUNTER: "Ventanilla",
};

const limaDateTimeFormatter = new Intl.DateTimeFormat("es-PE", { dateStyle: "short", timeStyle: "short", timeZone: "America/Lima", hourCycle: "h23" });

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async summary(query: ReportQueryDto, now: Date = new Date()) {
    this.requirePersistence();
    const period = resolveReportPeriod(query, now);
    const includeTestData = this.includeTestData(query);
    const where = this.incidentWhere(period, query, includeTestData);
    try {
      const { incidents, events } = await this.load(where);
      const [interventions, openLoad] = await Promise.all([
        this.prisma.db.intervention.findMany({
          where: { result: "COMPLETED", performedAt: { gte: period.from, lte: period.to }, incident: { is: { isSynthetic: includeTestData ? undefined : false } } },
          select: { workerId: true, result: true, worker: { select: { fullName: true } } },
          take: MAX_REPORT_INCIDENTS,
        }),
        this.openLoad(),
      ]);

      return {
        generatedAt: now.toISOString(),
        period: { from: period.fromDay, to: period.toDay, days: period.days },
        filters: { categoryId: query.categoryId ?? null, includeTestData },
        ...computeReport({
          incidents,
          events,
          // Una atención sin persona (cuenta eliminada) no se atribuye a nadie en el desglose del equipo.
          interventions: interventions.flatMap((item) => (item.workerId && item.worker ? [{ workerId: item.workerId, workerName: item.worker.fullName, result: item.result }] : [])),
          openLoad,
          now,
          fromDay: period.fromDay,
          toDay: period.toDay,
        }),
      };
    } catch (error) {
      this.rethrow(error);
    }
  }

  // CSV con una fila por incidencia del periodo, listo para Excel.
  async exportCsv(actorId: string, query: ReportQueryDto, now: Date = new Date()) {
    this.requirePersistence();
    const period = resolveReportPeriod(query, now);
    const includeTestData = this.includeTestData(query);
    const where = this.incidentWhere(period, query, includeTestData);
    try {
      const { incidents, events, extras } = await this.load(where, true);
      const times = incidentTimes(incidents, events);
      const hours = (from: Date, to: Date | null | undefined) => (to ? Math.round(((to.getTime() - from.getTime()) / 3_600_000) * 10) / 10 : "");
      const rows = incidents.map((incident) => {
        const moments = times.get(incident.id);
        const extra = extras.get(incident.id);
        return [
          extra?.publicCode ?? "",
          limaDateTimeFormatter.format(incident.createdAt),
          STATUS_LABELS[incident.status],
          incident.categoryName,
          incident.sectorName ?? "",
          SOURCE_LABELS[incident.source] ?? incident.source,
          extra?.addressReference ?? "",
          hours(incident.createdAt, moments?.firstResponseAt),
          hours(incident.createdAt, moments?.resolvedAt),
          incident.isSynthetic ? "Sí" : "No",
        ];
      });
      await this.prisma.db.auditEvent.create({
        data: { actorId, eventType: "REPORT_EXPORTED", objectType: "report", objectId: null, metadata: { from: period.fromDay, to: period.toDay, rows: rows.length, includeTestData } },
      });
      return {
        filename: `reporte-incidencias-${period.fromDay}_${period.toDay}.csv`,
        content: toCsv(
          ["Código", "Registro (hora de Lima)", "Estado", "Categoría", "Sector", "Canal", "Referencia del lugar", "Horas hasta la primera respuesta", "Horas hasta la resolución", "Dato de prueba"],
          rows,
        ),
      };
    } catch (error) {
      this.rethrow(error);
    }
  }

  private async load(where: Record<string, unknown>, withDetails = false) {
    const rows = await this.prisma.db.incident.findMany({
      where,
      take: MAX_REPORT_INCIDENTS + 1,
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        publicCode: withDetails,
        addressReference: withDetails,
        createdAt: true,
        status: true,
        source: true,
        isSynthetic: true,
        category: { select: { id: true, name: true } },
        sector: { select: { name: true } },
      },
    });
    if (rows.length > MAX_REPORT_INCIDENTS) {
      throw new BadRequestException(`El periodo tiene más de ${MAX_REPORT_INCIDENTS} incidencias. Elige un periodo más corto.`);
    }
    const history = await this.prisma.db.incidentHistory.findMany({
      where: { isPublic: true, newStatus: { in: MILESTONE_STATUSES }, incident: { is: where } },
      select: { incidentId: true, newStatus: true, changedAt: true },
    });
    const incidents: ReportIncident[] = rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt,
      status: row.status,
      categoryId: row.category.id,
      categoryName: row.category.name,
      sectorName: row.sector?.name ?? null,
      source: row.source,
      isSynthetic: row.isSynthetic,
    }));
    const events: ReportEvent[] = history.map((event) => ({ incidentId: event.incidentId, newStatus: event.newStatus, changedAt: event.changedAt }));
    const extras = new Map(rows.map((row) => [row.id, { publicCode: (row as { publicCode?: string }).publicCode, addressReference: (row as { addressReference?: string | null }).addressReference }]));
    return { incidents, events, extras };
  }

  private async openLoad() {
    const grouped = await this.prisma.db.incidentAssignment.groupBy({
      by: ["workerId"],
      where: { active: true, incident: { is: { status: { in: OPEN_STATUSES } } } },
      _count: { _all: true },
    });
    if (grouped.length === 0) return [];
    const workers = await this.prisma.db.worker.findMany({ where: { id: { in: grouped.map((item) => item.workerId) } }, select: { id: true, fullName: true } });
    const names = new Map(workers.map((worker) => [worker.id, worker.fullName]));
    return grouped.map((item) => ({ workerId: item.workerId, workerName: names.get(item.workerId) ?? "Persona desconocida", open: item._count._all }));
  }

  private incidentWhere(period: { from: Date; to: Date }, query: ReportQueryDto, includeTestData: boolean) {
    return {
      createdAt: { gte: period.from, lte: period.to },
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(includeTestData ? {} : { isSynthetic: false }),
    };
  }

  // Sin indicarlo: en producción solo datos reales; en desarrollo se incluyen los de prueba para poder ver el panel.
  private includeTestData(query: ReportQueryDto) {
    return query.includeTestData ?? this.config.get<string>("NODE_ENV") !== "production";
  }

  private requirePersistence() {
    if (!this.prisma.enabled) throw new ServiceUnavailableException("Los reportes requieren la base de datos.");
  }

  private rethrow(error: unknown): never {
    if (error instanceof HttpException) throw error;
    throw new ServiceUnavailableException("No fue posible generar el reporte.");
  }
}

export { limaDayKey };
