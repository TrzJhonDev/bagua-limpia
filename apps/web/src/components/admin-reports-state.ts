// Lógica pura de la pantalla de reportes (fechas en hora de Lima, textos y consulta a la API).

export type ReportPreset = "7d" | "30d" | "90d" | "month" | "year";

export const reportPresets: { key: ReportPreset; label: string }[] = [
  { key: "7d", label: "Últimos 7 días" },
  { key: "30d", label: "Últimos 30 días" },
  { key: "90d", label: "Últimos 90 días" },
  { key: "month", label: "Este mes" },
  { key: "year", label: "Este año" },
];

const DAY_MS = 86_400_000;
const LIMA_OFFSET_MS = 5 * 3_600_000;

// Día calendario de Lima (Perú no usa horario de verano: siempre UTC-5).
export function limaToday(now: Date = new Date()) {
  return new Date(now.getTime() - LIMA_OFFSET_MS).toISOString().slice(0, 10);
}

function shiftDay(day: string, amount: number) {
  return new Date(new Date(`${day}T00:00:00.000Z`).getTime() + amount * DAY_MS).toISOString().slice(0, 10);
}

export function presetRange(preset: ReportPreset, now: Date = new Date()) {
  const to = limaToday(now);
  switch (preset) {
    case "7d": return { from: shiftDay(to, -6), to };
    case "30d": return { from: shiftDay(to, -29), to };
    case "90d": return { from: shiftDay(to, -89), to };
    case "month": return { from: `${to.slice(0, 7)}-01`, to };
    case "year": return { from: `${to.slice(0, 4)}-01-01`, to };
  }
}

export type ReportFilters = { from: string; to: string; categoryId: string; includeTestData: boolean };

export function reportQuery(filters: ReportFilters) {
  const params = new URLSearchParams();
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.categoryId) params.set("categoryId", filters.categoryId);
  params.set("includeTestData", String(filters.includeTestData));
  return params.toString();
}

// Problema del filtro antes de consultar, o null. El servidor vuelve a validar todo.
export function filterProblem(filters: Pick<ReportFilters, "from" | "to">) {
  if (!filters.from || !filters.to) return "Elige la fecha inicial y la final.";
  if (filters.from > filters.to) return "La fecha inicial no puede ser posterior a la final.";
  const days = Math.round((new Date(`${filters.to}T00:00:00Z`).getTime() - new Date(`${filters.from}T00:00:00Z`).getTime()) / DAY_MS) + 1;
  if (days > 366) return "El periodo no puede superar un año.";
  return null;
}

// 0,4 → «0,4 h»; 26 → «1 d 2 h»; 72 → «3 d».
export function formatHours(hours: number | null | undefined) {
  if (hours === null || hours === undefined) return "—";
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  if (hours < 24) return `${Number.isInteger(hours) ? hours : hours.toFixed(1).replace(".", ",")} h`;
  const days = Math.floor(hours / 24);
  const rest = Math.round(hours - days * 24);
  return rest > 0 ? `${days} d ${rest} h` : `${days} d`;
}

export function formatPercent(rate: number | null | undefined) {
  return rate === null || rate === undefined ? "—" : `${Math.round(rate * 100)} %`;
}

// Ancho de una barra respecto del mayor valor (mínimo visible para valores pequeños pero mayores que cero).
export function barPercent(value: number, max: number) {
  if (max <= 0 || value <= 0) return 0;
  return Math.max(2, Math.round((value / max) * 100));
}

export const statusLabels: Record<string, string> = {
  REPORTED: "Reportada",
  VERIFIED: "Verificada",
  IN_PROGRESS: "En proceso",
  RESOLVED: "Resuelta",
  REJECTED: "Rechazada",
  REOPENED: "Reabierta",
};

export const sourceLabels: Record<string, string> = {
  CITIZEN: "Portal ciudadano",
  STAFF_PHONE: "Llamada telefónica",
  STAFF_FIELD: "Detectada en campo",
  STAFF_COUNTER: "Ventanilla",
};

const monthNames = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

// «2026-11-05» → «5 nov».
export function shortDate(day: string) {
  const [, month, date] = day.split("-");
  return `${Number(date)} ${monthNames[Number(month) - 1] ?? ""}`;
}
