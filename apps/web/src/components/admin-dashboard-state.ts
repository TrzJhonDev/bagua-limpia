// Lógica pura del panel de gestión: reparto por estado, cosas que requieren atención y barras por categoría.

export type StatusKey = "REPORTED" | "VERIFIED" | "IN_PROGRESS" | "RESOLVED" | "REJECTED" | "REOPENED";

export const statusOrder: readonly StatusKey[] = ["REPORTED", "VERIFIED", "IN_PROGRESS", "RESOLVED", "REJECTED", "REOPENED"];

export const dashboardStatusLabels: Record<StatusKey, string> = {
  REPORTED: "Reportadas",
  VERIFIED: "Verificadas",
  IN_PROGRESS: "En proceso",
  RESOLVED: "Resueltas",
  REJECTED: "Rechazadas",
  REOPENED: "Reabiertas",
};

export type StatusShare = { status: StatusKey; label: string; count: number; percent: number };

export function statusShares(byStatus: readonly { status: StatusKey; count: number }[], total: number): StatusShare[] {
  const counts = new Map(byStatus.map((item) => [item.status, item.count]));
  return statusOrder.map((status) => {
    const count = counts.get(status) ?? 0;
    return { status, label: dashboardStatusLabels[status], count, percent: total > 0 ? Math.round((count / total) * 100) : 0 };
  });
}

// Texto para lectores de pantalla de la barra de estados (la barra por sí sola no se lee).
export function statusSummaryText(shares: readonly StatusShare[], total: number) {
  if (total === 0) return "Todavía no hay incidencias registradas.";
  const parts = shares.filter((share) => share.count > 0).map((share) => `${share.label}: ${share.count}`);
  return `${total} incidencias. ${parts.join(", ")}.`;
}

export type AttentionItem = { key: "pending" | "reported" | "reopened"; count: number; label: string; hint: string; href: string; action: string };

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

// Lo que está esperando una acción de la persona que mira el panel, en orden de urgencia.
export function attentionItems(input: {
  byStatus: readonly { status: StatusKey; count: number }[];
  pendingConfirmation?: number;
  canManage: boolean;
}): AttentionItem[] {
  const counts = new Map(input.byStatus.map((item) => [item.status, item.count]));
  const items: AttentionItem[] = [];

  const pending = input.pendingConfirmation ?? 0;
  if (input.canManage && pending > 0) {
    items.push({
      key: "pending",
      count: pending,
      label: plural(pending, "Trabajo por confirmar", "Trabajos por confirmar"),
      hint: "El responsable lo reportó como terminado: ciérralo o devuélvelo.",
      href: "/admin/por-confirmar",
      action: "Revisar",
    });
  }
  const reported = counts.get("REPORTED") ?? 0;
  if (reported > 0) {
    items.push({
      key: "reported",
      count: reported,
      label: plural(reported, "Reporte nuevo sin revisar", "Reportes nuevos sin revisar"),
      hint: input.canManage ? "Verifícalos o recházalos indicando el motivo." : "Supervisión debe verificarlos antes de asignarlos.",
      href: "/admin/incidencias",
      action: input.canManage ? "Revisar" : "Ver",
    });
  }
  const reopened = counts.get("REOPENED") ?? 0;
  if (reopened > 0) {
    items.push({
      key: "reopened",
      count: reopened,
      label: plural(reopened, "Incidencia reabierta", "Incidencias reabiertas"),
      hint: "Vuelve a atenderse: asigna un responsable o inicia la atención.",
      href: "/admin/incidencias",
      action: "Ver",
    });
  }
  return items;
}

export type CategoryBar = { id: string; name: string; count: number; share: number };

// Categorías de mayor a menor; «share» es el ancho de la barra respecto de la mayor (0 a 100).
export function categoryBars(categories: readonly { id: string; name: string; count: number }[]): CategoryBar[] {
  const sorted = [...categories].filter((item) => item.count > 0).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "es"));
  const max = sorted[0]?.count ?? 0;
  return sorted.map((item) => ({ ...item, share: max > 0 ? Math.max(2, Math.round((item.count / max) * 100)) : 0 }));
}

// «martes 17 de noviembre» en hora de Lima.
export function formatToday(now: Date = new Date()) {
  const parts = new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Lima" }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const text = `${get("weekday")} ${get("day")} de ${get("month")}`;
  return text.charAt(0).toLocaleUpperCase("es-PE") + text.slice(1);
}
