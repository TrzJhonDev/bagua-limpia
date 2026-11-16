export type OperationsStatus = "REPORTED" | "VERIFIED" | "IN_PROGRESS" | "RESOLVED" | "REJECTED" | "REOPENED";
export type InterventionResult = "COMPLETED" | "PARTIAL" | "NOT_POSSIBLE";
export type ClosureRequirements = { hasActiveAssignment: boolean; hasCompletedIntervention: boolean };

export const INTERVENTION_RESULTS: readonly InterventionResult[] = ["COMPLETED", "PARTIAL", "NOT_POSSIBLE"];

export const interventionResultLabels: Record<InterventionResult, string> = {
  COMPLETED: "Atendida por completo",
  PARTIAL: "Atención parcial",
  NOT_POSSIBLE: "No se pudo atender",
};

export const MIN_REJECTION_REASON_LENGTH = 10;

const CLOSED: readonly OperationsStatus[] = ["RESOLVED", "REJECTED"];

export function isClosedStatus(status: OperationsStatus) {
  return CLOSED.includes(status);
}

// Explica por qué un cambio de estado todavía no se puede registrar; null si no hay impedimento.
export function statusChangeBlocker(nextStatus: string, requirements: ClosureRequirements) {
  if (nextStatus === "IN_PROGRESS" && !requirements.hasActiveAssignment) {
    return "Asigna un responsable antes de pasar la incidencia a En proceso.";
  }
  if (nextStatus === "RESOLVED" && !requirements.hasCompletedIntervention) {
    return "Registra una atención «Atendida por completo» antes de marcarla como resuelta.";
  }
  return null;
}

export function canRecordIntervention(input: {
  status: OperationsStatus;
  assignedWorkerId: string | null;
  currentWorkerId: string;
  canManage: boolean;
}) {
  if (input.status !== "IN_PROGRESS") return false;
  return input.canManage || input.assignedWorkerId === input.currentWorkerId;
}

export type NextStepAction = "verify" | "assign" | "start" | "record" | "confirm";
export type NextStep = {
  tone: "action" | "waiting" | "done";
  title: string;
  detail: string;
  action?: NextStepAction;
};

// Explica, según el estado y el rol, qué toca hacer ahora con la incidencia y quién debe hacerlo.
export function nextStepFor(input: {
  status: OperationsStatus;
  assignedWorkerName: string | null;
  isAssignee: boolean;
  canManage: boolean;
  pendingConfirmation: boolean;
  returnedNote: string | null;
}): NextStep {
  const who = input.assignedWorkerName ?? "el responsable";
  switch (input.status) {
    case "REPORTED":
      return input.canManage
        ? { tone: "action", action: "verify", title: "Revisa el reporte", detail: "Confirma que la incidencia es real (pasa a Verificada) o recházala indicando el motivo." }
        : { tone: "waiting", title: "Esperando revisión", detail: "Supervisión debe verificar el reporte antes de asignarlo." };
    case "RESOLVED":
      return { tone: "done", title: "Incidencia resuelta", detail: "El ciudadano ya ve el cierre en su seguimiento. Si el problema vuelve, supervisión puede reabrirla." };
    case "REJECTED":
      return { tone: "done", title: "Incidencia rechazada", detail: "Si corresponde atenderla, supervisión puede reabrirla." };
    case "VERIFIED":
    case "REOPENED":
      if (!input.assignedWorkerName) {
        return input.canManage
          ? { tone: "action", action: "assign", title: "Asigna un responsable", detail: "Elige quién atenderá la incidencia en el panel «Responsable»." }
          : { tone: "waiting", title: "Esperando asignación", detail: "Supervisión todavía no asignó un responsable." };
      }
      if (input.isAssignee) {
        return { tone: "action", action: "start", title: "Inicia la atención", detail: "Cuando llegues al lugar y empieces el trabajo, pulsa «Iniciar atención»." };
      }
      return input.canManage
        ? { tone: "waiting", action: "start", title: `Esperando que ${who} inicie la atención`, detail: "También puedes iniciarla tú si el trabajo ya comenzó." }
        : { tone: "waiting", title: `Asignada a ${who}`, detail: "La atención todavía no se ha iniciado." };
    case "IN_PROGRESS":
      if (input.pendingConfirmation) {
        if (input.canManage) {
          return { tone: "action", action: "confirm", title: "Confirma el trabajo realizado", detail: `${who} reportó la atención como terminada. Confírmala para cerrar la incidencia o devuélvela si falta algo.` };
        }
        return { tone: "waiting", title: "Esperando confirmación", detail: "Reportaste el trabajo como terminado. Supervisión lo revisará y cerrará la incidencia." };
      }
      if (input.isAssignee) {
        return input.returnedNote
          ? { tone: "action", action: "record", title: "Supervisión devolvió el trabajo", detail: `Motivo: ${input.returnedNote}. Corrígelo y registra una nueva atención.` }
          : { tone: "action", action: "record", title: "Registra la atención al terminar", detail: "En «Atenciones realizadas», describe lo que hiciste y elige «Atendida por completo»." };
      }
      return {
        tone: "waiting",
        title: `${who} está atendiendo la incidencia`,
        detail: input.returnedNote ? `Devuelta con la observación: ${input.returnedNote}` : "Cuando reporte el trabajo como terminado, aparecerá en «Por confirmar».",
      };
  }
}

export type MyIncidentSectionKey = "in_progress" | "to_start" | "closed";

// Bandeja personal: primero lo que está en curso, luego lo que falta empezar y al final lo ya cerrado.
export const MY_INCIDENT_SECTIONS: readonly { key: MyIncidentSectionKey; title: string; statuses: readonly OperationsStatus[] }[] = [
  { key: "in_progress", title: "En curso", statuses: ["IN_PROGRESS"] },
  { key: "to_start", title: "Por empezar", statuses: ["REOPENED", "VERIFIED", "REPORTED"] },
  { key: "closed", title: "Cerradas", statuses: ["RESOLVED", "REJECTED"] },
];

export function groupMyIncidents<T extends { status: OperationsStatus; assignedAt: string }>(items: readonly T[]) {
  return MY_INCIDENT_SECTIONS.map((section) => ({
    ...section,
    items: items
      .filter((item) => section.statuses.includes(item.status))
      // Dentro de cada grupo: reabiertas primero y luego las asignadas hace más tiempo.
      .sort((a, b) => section.statuses.indexOf(a.status) - section.statuses.indexOf(b.status) || a.assignedAt.localeCompare(b.assignedAt)),
  }));
}

// <input type="datetime-local"> no lleva zona horaria: se interpreta siempre como hora de Lima (UTC-5).
export function limaLocalInputToIso(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return undefined;
  return new Date(`${value}:00-05:00`).toISOString();
}
