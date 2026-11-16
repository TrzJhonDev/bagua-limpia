export type IncidentStatus = "REPORTED" | "VERIFIED" | "IN_PROGRESS" | "RESOLVED" | "REJECTED" | "REOPENED";

export type IncidentMapPoint = {
  code: string;
  status: IncidentStatus;
  category: { id: string; name: string };
  sector: string | null;
  isSynthetic: boolean;
  latitude: number;
  longitude: number;
  createdAt: string;
};

export type HeatmapCell = { latitude: number; longitude: number; count: number };

export type IncidentMapFilters = {
  statuses: readonly IncidentStatus[];
  categoryId: string;
  from: string;
  to: string;
};

export type IncidentMapUnmapped = { withoutLocation: number; outsideServiceArea: number };

export type DateRangePreset = "7d" | "30d" | "90d" | "365d" | "all" | "custom";

export const INCIDENT_STATUSES: readonly IncidentStatus[] = [
  "REPORTED",
  "VERIFIED",
  "IN_PROGRESS",
  "RESOLVED",
  "REJECTED",
  "REOPENED",
];

export const incidentStatusLabels: Record<IncidentStatus, string> = {
  REPORTED: "Reportada",
  VERIFIED: "Verificada",
  IN_PROGRESS: "En proceso",
  RESOLVED: "Resuelta",
  REJECTED: "Rechazada",
  REOPENED: "Reabierta",
};

// Colores de relleno de los marcadores; se acompañan siempre de la etiqueta del estado.
export const incidentStatusColors: Record<IncidentStatus, string> = {
  REPORTED: "#d99a00",
  VERIFIED: "#0166cd",
  IN_PROGRESS: "#7057d9",
  RESOLVED: "#10992e",
  REJECTED: "#c82727",
  REOPENED: "#e06a00",
};

// Estados que todavía requieren acción municipal.
export const PENDING_STATUSES: readonly IncidentStatus[] = ["REPORTED", "VERIFIED", "IN_PROGRESS", "REOPENED"];

// De más a menos urgente: un grupo de pines toma el color de su incidencia más urgente.
const STATUS_URGENCY: readonly IncidentStatus[] = ["REPORTED", "REOPENED", "VERIFIED", "IN_PROGRESS", "RESOLVED", "REJECTED"];

export const dateRangeLabels: Record<DateRangePreset, string> = {
  "7d": "Últimos 7 días",
  "30d": "Últimos 30 días",
  "90d": "Últimos 90 días",
  "365d": "Último año",
  all: "Todo el historial",
  custom: "Rango personalizado",
};

const PRESET_DAYS: Partial<Record<DateRangePreset, number>> = { "7d": 7, "30d": 30, "90d": 90, "365d": 365 };
const limaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" });

export function toLimaCalendarDate(date: Date) {
  return limaDate.format(date);
}

// Fechas AAAA-MM-DD en hora de Lima; el día actual cuenta dentro del rango.
export function resolveDateRange(preset: DateRangePreset, now: Date = new Date(), custom = { from: "", to: "" }) {
  if (preset === "custom") return { from: custom.from, to: custom.to };
  const days = PRESET_DAYS[preset];
  if (!days) return { from: "", to: "" };
  const start = new Date(now.getTime() - (days - 1) * 86_400_000);
  return { from: toLimaCalendarDate(start), to: toLimaCalendarDate(now) };
}

export function mostUrgentStatus(statuses: readonly IncidentStatus[]) {
  return STATUS_URGENCY.find((status) => statuses.includes(status)) ?? "RESOLVED";
}

export function toggleStatus(selected: readonly IncidentStatus[], status: IncidentStatus) {
  return selected.includes(status) ? selected.filter((item) => item !== status) : [...selected, status];
}

export function sameStatuses(a: readonly IncidentStatus[], b: readonly IncidentStatus[]) {
  return a.length === b.length && a.every((status) => b.includes(status));
}

const relativeFormatter = new Intl.RelativeTimeFormat("es-PE", { numeric: "auto" });

// Antigüedad legible para el personal: "hace 3 horas", "ayer", "hace 2 semanas".
export function describeIncidentAge(createdAt: string, now: Date = new Date()) {
  const minutes = Math.round((new Date(createdAt).getTime() - now.getTime()) / 60000);
  if (Math.abs(minutes) < 60) return relativeFormatter.format(Math.min(minutes, 0), "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relativeFormatter.format(hours, "hour");
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 14) return relativeFormatter.format(days, "day");
  const weeks = Math.round(days / 7);
  if (Math.abs(weeks) < 9) return relativeFormatter.format(weeks, "week");
  return relativeFormatter.format(Math.round(days / 30), "month");
}

export function buildIncidentMapQuery(filters: IncidentMapFilters) {
  const query = new URLSearchParams();
  if (filters.statuses.length > 0) query.set("statuses", filters.statuses.join(","));
  if (filters.categoryId) query.set("categoryId", filters.categoryId);
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  const serialized = query.toString();
  return serialized ? `?${serialized}` : "";
}

export function describeMapCoverage(input: {
  unmapped: IncidentMapUnmapped;
  truncated: boolean;
  limit: number;
}) {
  const notes: string[] = [];
  const { withoutLocation, outsideServiceArea } = input.unmapped;
  if (input.truncated) {
    notes.push(`Se muestran las ${input.limit.toLocaleString("es-PE")} incidencias más recientes. Acota las fechas o los filtros para ver el resto.`);
  }
  if (withoutLocation > 0) {
    notes.push(`${withoutLocation} ${withoutLocation === 1 ? "incidencia no tiene" : "incidencias no tienen"} ubicación registrada.`);
  }
  if (outsideServiceArea > 0) {
    notes.push(`${outsideServiceArea} ${outsideServiceArea === 1 ? "incidencia está" : "incidencias están"} fuera del área urbana de Bagua.`);
  }
  return notes;
}

// Con pocos reportes, el mapa de calor exagera concentraciones: se advierte antes de interpretarlo.
export const HEATMAP_MIN_RELIABLE_TOTAL = 30;

export function isHeatmapReliable(total: number) {
  return total >= HEATMAP_MIN_RELIABLE_TOTAL;
}
