import { IncidentStatus } from "../generated/prisma/client";

type HistoryLike = {
  previousStatus: IncidentStatus | null;
  newStatus: IncidentStatus;
  changedAt: Date;
  isPublic: boolean;
  observation: string | null;
};
type InterventionLike = { result: string; createdAt: Date };

// Una devolución al operario se registra como evento interno En proceso → En proceso:
// es la única transición que no cambia de estado.
export function isReturnEvent(event: HistoryLike) {
  return event.previousStatus === IncidentStatus.IN_PROGRESS && event.newStatus === IncidentStatus.IN_PROGRESS && !event.isPublic;
}

/**
 * Calcula si el operario ya reportó el trabajo como terminado y está pendiente de confirmar.
 * Reabrir la incidencia o devolverla al operario "reinicia" el conteo: solo cuentan las atenciones
 * completadas registradas después del último reinicio (se usa la fecha de registro, no la declarada).
 */
export function completionState(history: readonly HistoryLike[], interventions: readonly InterventionLike[]) {
  let resetAt: Date | null = null;
  let lastReturn: { at: Date; note: string | null } | null = null;
  for (const event of history) {
    const resets = event.newStatus === IncidentStatus.REOPENED || isReturnEvent(event);
    if (resets && (!resetAt || event.changedAt > resetAt)) resetAt = event.changedAt;
    if (isReturnEvent(event) && (!lastReturn || event.changedAt > lastReturn.at)) {
      lastReturn = { at: event.changedAt, note: event.observation };
    }
  }

  let lastCompletedAt: Date | null = null;
  for (const intervention of interventions) {
    if (intervention.result !== "COMPLETED" || (resetAt && intervention.createdAt <= resetAt)) continue;
    if (!lastCompletedAt || intervention.createdAt > lastCompletedAt) lastCompletedAt = intervention.createdAt;
  }

  const hasCompletedSinceReset = lastCompletedAt !== null;
  // La nota de devolución solo sigue vigente si fue el último reinicio y aún no hay una atención nueva.
  const pendingReturn = lastReturn && resetAt && lastReturn.at.getTime() === resetAt.getTime() && !hasCompletedSinceReset ? lastReturn : null;
  return { resetAt, hasCompletedSinceReset, lastCompletedAt, pendingReturn };
}
