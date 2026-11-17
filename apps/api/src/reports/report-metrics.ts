import { IncidentStatus } from "../generated/prisma/client";

// Cálculo puro de las métricas del periodo: no toca la base de datos, así se puede probar con datos inventados.
// Convenciones:
// - Se analizan las incidencias REGISTRADAS dentro del periodo (cohorte por fecha de registro).
// - Los hitos salen del historial PÚBLICO (un cambio de estado se guarda dos veces: una interna y una pública).
// - Un hito solo cuenta si ocurrió después del registro: los datos sintéticos de carga marcan todo en el mismo
//   instante y darían tiempos de 0 horas, que no son reales.

export type ReportIncident = {
  id: string;
  createdAt: Date;
  status: IncidentStatus;
  categoryId: string;
  categoryName: string;
  sectorName: string | null;
  source: string;
  isSynthetic: boolean;
};
export type ReportEvent = { incidentId: string; newStatus: IncidentStatus; changedAt: Date };
export type ReportIntervention = { workerId: string; workerName: string; result: string };
export type ReportOpenLoad = { workerId: string; workerName: string; open: number };

export type ReportInput = {
  incidents: readonly ReportIncident[];
  events: readonly ReportEvent[];
  interventions: readonly ReportIntervention[];
  openLoad: readonly ReportOpenLoad[];
  now: Date;
  fromDay: string; // AAAA-MM-DD (hora de Lima), inclusive
  toDay: string; // AAAA-MM-DD (hora de Lima), inclusive
};

export type HoursSummary = { count: number; average: number; median: number; p90: number };

// Perú no aplica horario de verano: Lima es siempre UTC-5.
const LIMA_OFFSET_MS = 5 * 3_600_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const WEEKLY_THRESHOLD_DAYS = 92;
const OPEN_STATUSES: readonly IncidentStatus[] = [IncidentStatus.REPORTED, IncidentStatus.VERIFIED, IncidentStatus.IN_PROGRESS, IncidentStatus.REOPENED];
const FIRST_RESPONSE_STATUSES: readonly IncidentStatus[] = [IncidentStatus.VERIFIED, IncidentStatus.IN_PROGRESS, IncidentStatus.REJECTED];

export function limaDayKey(date: Date) {
  return new Date(date.getTime() - LIMA_OFFSET_MS).toISOString().slice(0, 10);
}

function dayNumber(key: string) {
  return Math.floor(new Date(`${key}T00:00:00.000Z`).getTime() / DAY_MS);
}

function dayFromNumber(value: number) {
  return new Date(value * DAY_MS).toISOString().slice(0, 10);
}

// Lunes de la semana a la que pertenece el día.
function weekStart(key: string) {
  const value = dayNumber(key);
  const weekday = (new Date(value * DAY_MS).getUTCDay() + 6) % 7;
  return dayFromNumber(value - weekday);
}

function round(value: number, digits = 1) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function summarizeHours(values: readonly number[]): HoursSummary | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const nearestRank = (fraction: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1))]!;
  return {
    count: sorted.length,
    average: round(sorted.reduce((total, value) => total + value, 0) / sorted.length),
    median: round(nearestRank(0.5)),
    p90: round(nearestRank(0.9)),
  };
}

function hoursBetween(from: Date, to: Date) {
  return (to.getTime() - from.getTime()) / HOUR_MS;
}

export type IncidentTimes = { firstResponseAt: Date | null; resolvedAt: Date | null };

// Hitos de cada incidencia: primera respuesta del municipio y último cierre (solo si hoy sigue resuelta).
export function incidentTimes(incidents: readonly ReportIncident[], events: readonly ReportEvent[]) {
  const byIncident = new Map<string, ReportEvent[]>();
  for (const event of events) {
    const list = byIncident.get(event.incidentId);
    if (list) list.push(event);
    else byIncident.set(event.incidentId, [event]);
  }
  const times = new Map<string, IncidentTimes>();
  for (const incident of incidents) {
    let firstResponseAt: Date | null = null;
    let resolvedAt: Date | null = null;
    for (const event of byIncident.get(incident.id) ?? []) {
      if (event.changedAt <= incident.createdAt) continue;
      if (FIRST_RESPONSE_STATUSES.includes(event.newStatus) && (!firstResponseAt || event.changedAt < firstResponseAt)) firstResponseAt = event.changedAt;
      if (incident.status === IncidentStatus.RESOLVED && event.newStatus === IncidentStatus.RESOLVED && (!resolvedAt || event.changedAt > resolvedAt)) resolvedAt = event.changedAt;
    }
    times.set(incident.id, { firstResponseAt, resolvedAt });
  }
  return times;
}

export function computeReport(input: ReportInput) {
  const { incidents, now } = input;
  const times = incidentTimes(incidents, input.events);

  const statusCounts = new Map<IncidentStatus, number>();
  const categories = new Map<string, { name: string; total: number; resolved: number; hours: number[] }>();
  const sources = new Map<string, number>();
  const sectors = new Map<string, number>();
  const resolutionHours: number[] = [];
  const firstResponseHours: number[] = [];
  let synthetic = 0;

  for (const incident of incidents) {
    statusCounts.set(incident.status, (statusCounts.get(incident.status) ?? 0) + 1);
    sources.set(incident.source, (sources.get(incident.source) ?? 0) + 1);
    const sector = incident.sectorName ?? "Sin sector asignado";
    sectors.set(sector, (sectors.get(sector) ?? 0) + 1);
    if (incident.isSynthetic) synthetic += 1;

    const category = categories.get(incident.categoryId) ?? { name: incident.categoryName, total: 0, resolved: 0, hours: [] };
    category.total += 1;
    if (incident.status === IncidentStatus.RESOLVED) category.resolved += 1;
    categories.set(incident.categoryId, category);

    const moments = times.get(incident.id);
    if (moments?.firstResponseAt) firstResponseHours.push(hoursBetween(incident.createdAt, moments.firstResponseAt));
    if (moments?.resolvedAt) {
      const hours = hoursBetween(incident.createdAt, moments.resolvedAt);
      resolutionHours.push(hours);
      category.hours.push(hours);
    }
  }

  const count = (status: IncidentStatus) => statusCounts.get(status) ?? 0;
  const open = OPEN_STATUSES.reduce((total, status) => total + count(status), 0);
  const total = incidents.length;

  // Antigüedad de lo que sigue abierto.
  const buckets = [
    { label: "Menos de 1 día", from: 0, to: 1, count: 0 },
    { label: "1 a 3 días", from: 1, to: 3, count: 0 },
    { label: "3 a 7 días", from: 3, to: 7, count: 0 },
    { label: "Más de 7 días", from: 7, to: Number.POSITIVE_INFINITY, count: 0 },
  ];
  for (const incident of incidents) {
    if (!OPEN_STATUSES.includes(incident.status)) continue;
    const ageDays = Math.max(0, (now.getTime() - incident.createdAt.getTime()) / DAY_MS);
    const bucket = buckets.find((item) => ageDays >= item.from && ageDays < item.to);
    if (bucket) bucket.count += 1;
  }

  // Línea de tiempo: por día, o por semana si el periodo es largo.
  const firstDay = dayNumber(input.fromDay);
  const lastDay = dayNumber(input.toDay);
  const weekly = lastDay - firstDay + 1 > WEEKLY_THRESHOLD_DAYS;
  const bucketKey = (key: string) => (weekly ? weekStart(key) : key);
  const timeline = new Map<string, { reported: number; resolved: number }>();
  for (let day = firstDay; day <= lastDay; day += 1) {
    const key = bucketKey(dayFromNumber(day));
    if (!timeline.has(key)) timeline.set(key, { reported: 0, resolved: 0 });
  }
  for (const incident of incidents) {
    const point = timeline.get(bucketKey(limaDayKey(incident.createdAt)));
    if (point) point.reported += 1;
    const resolvedAt = times.get(incident.id)?.resolvedAt;
    if (resolvedAt) {
      const resolvedPoint = timeline.get(bucketKey(limaDayKey(resolvedAt)));
      if (resolvedPoint) resolvedPoint.resolved += 1;
    }
  }

  // Equipo: atenciones completadas en el periodo y carga abierta de hoy.
  const workers = new Map<string, { name: string; completed: number; open: number }>();
  for (const item of input.openLoad) workers.set(item.workerId, { name: item.workerName, completed: 0, open: item.open });
  for (const intervention of input.interventions) {
    if (intervention.result !== "COMPLETED") continue;
    const entry = workers.get(intervention.workerId) ?? { name: intervention.workerName, completed: 0, open: 0 };
    entry.completed += 1;
    workers.set(intervention.workerId, entry);
  }

  return {
    totals: {
      reported: total,
      open,
      resolved: count(IncidentStatus.RESOLVED),
      rejected: count(IncidentStatus.REJECTED),
      reopened: count(IncidentStatus.REOPENED),
      // Resueltas sobre las que se podían resolver (se excluyen las rechazadas).
      resolutionRate: total - count(IncidentStatus.REJECTED) > 0 ? round(count(IncidentStatus.RESOLVED) / (total - count(IncidentStatus.REJECTED)), 3) : null,
      synthetic,
    },
    timing: {
      resolution: summarizeHours(resolutionHours),
      firstResponse: summarizeHours(firstResponseHours),
      resolvedWithoutTiming: count(IncidentStatus.RESOLVED) - resolutionHours.length,
    },
    byStatus: Object.values(IncidentStatus).map((status) => ({ status, count: count(status) })),
    byCategory: [...categories.entries()]
      .map(([categoryId, item]) => ({
        categoryId,
        name: item.name,
        total: item.total,
        resolved: item.resolved,
        averageResolutionHours: item.hours.length ? round(item.hours.reduce((sum, value) => sum + value, 0) / item.hours.length) : null,
      }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "es")),
    bySource: [...sources.entries()].map(([source, value]) => ({ source, count: value })).sort((a, b) => b.count - a.count),
    bySector: [...sectors.entries()].map(([name, value]) => ({ name, count: value })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "es")),
    backlog: buckets.map(({ label, count: value }) => ({ label, count: value })),
    timeline: {
      granularity: weekly ? ("week" as const) : ("day" as const),
      points: [...timeline.entries()].map(([date, point]) => ({ date, ...point })),
    },
    workers: [...workers.entries()]
      .map(([workerId, item]) => ({ workerId, name: item.name, completedInterventions: item.completed, openAssigned: item.open }))
      .filter((item) => item.completedInterventions > 0 || item.openAssigned > 0)
      .sort((a, b) => b.completedInterventions - a.completedInterventions || b.openAssigned - a.openAssigned || a.name.localeCompare(b.name, "es")),
  };
}

export type ReportSummary = ReturnType<typeof computeReport>;
