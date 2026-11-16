"use client";

import { CheckCircle2, ClipboardCheck, LockKeyhole, UserRound, UserRoundX } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import {
  INTERVENTION_RESULTS,
  canRecordIntervention,
  interventionResultLabels,
  isClosedStatus,
  limaLocalInputToIso,
  type InterventionResult,
  type OperationsStatus,
} from "./incident-operations-state";

export type IncidentAssignment = {
  worker: { id: string; fullName: string; role: string };
  assignedBy: string;
  assignedAt: string;
};
export type AssignmentHistoryEntry = {
  id: string;
  worker: string;
  assignedBy: string;
  assignedAt: string;
  unassignedAt: string | null;
  active: boolean;
};
export type IncidentIntervention = {
  id: string;
  action: string;
  result: InterventionResult;
  performedAt: string;
  worker: { fullName: string; role: string } | null;
};

type OperationsIncident = {
  code: string;
  status: OperationsStatus;
  assignment: IncidentAssignment | null;
  assignmentHistory: AssignmentHistoryEntry[];
  interventions: IncidentIntervention[];
};

type Assignee = { id: string; fullName: string; role: string };

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const dateFormatter = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Lima" });
const roleLabels: Record<string, string> = { OPERATOR: "Operario", SUPERVISOR: "Supervisor", ADMIN: "Administrador" };

async function responseMessage(response: Response) {
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  return Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible completar la operación.";
}

// Envía la operación y devuelve la incidencia actualizada que responde la API.
async function sendOperation<T>(path: string, method: string, body?: unknown): Promise<T> {
  const response = await fetch(`${apiUrl}/admin/incidents/${path}`, {
    method,
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(await responseMessage(response));
  return (await response.json() as { incident: T }).incident;
}

export function AdminAssignmentPanel<T extends OperationsIncident>({
  incident,
  canManage,
  onUpdated,
}: {
  incident: T;
  canManage: boolean;
  onUpdated: (incident: T) => void;
}) {
  const [assignees, setAssignees] = useState<Assignee[]>([]);
  const [workerId, setWorkerId] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const closed = isClosedStatus(incident.status);
  const current = incident.assignment;

  useEffect(() => {
    if (!canManage) return;
    const controller = new AbortController();
    fetch(`${apiUrl}/admin/incidents/assignees`, { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(await responseMessage(response));
        setAssignees((await response.json() as { workers: Assignee[] }).workers);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No fue posible cargar el personal.");
      });
    return () => controller.abort();
  }, [canManage]);

  async function run(action: () => Promise<T>, message: string) {
    setPending(true);
    setError("");
    setSuccess("");
    try {
      onUpdated(await action());
      setWorkerId("");
      setNote("");
      setSuccess(message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible completar la operación.");
    } finally {
      setPending(false);
    }
  }

  function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workerId) return;
    void run(
      () => sendOperation<T>(`${encodeURIComponent(incident.code)}/assignment`, "PUT", { workerId, note: note || undefined }),
      current ? "Responsable reasignado." : "Responsable asignado.",
    );
  }

  function unassign() {
    void run(() => sendOperation<T>(`${encodeURIComponent(incident.code)}/assignment`, "DELETE"), "Se quitó el responsable.");
  }

  const options = assignees.filter((assignee) => assignee.id !== current?.worker.id);

  return (
    <section className="admin-status-panel admin-operations-panel" aria-labelledby="assignment-heading">
      <div><p className="kicker">Gestión operativa</p><h2 id="assignment-heading">Responsable</h2></div>

      {current ? (
        <div className="assignment-current">
          <span className="assignment-avatar" aria-hidden="true"><UserRound size={20} /></span>
          <div>
            <strong>{current.worker.fullName}</strong>
            <small>{roleLabels[current.worker.role] ?? current.worker.role} · asignado por {current.assignedBy} el {dateFormatter.format(new Date(current.assignedAt))}</small>
          </div>
          {canManage && !closed && incident.status !== "IN_PROGRESS" ? (
            <button className="button secondary compact-button" type="button" onClick={unassign} disabled={pending}>
              <UserRoundX size={16} aria-hidden="true" /> Quitar
            </button>
          ) : null}
        </div>
      ) : (
        <p className="assignment-empty">Sin responsable asignado.</p>
      )}

      {!canManage ? (
        <div className="pending-notice"><LockKeyhole aria-hidden="true" /><div><strong>Solo lectura</strong><p>Supervisores y administradores asignan responsables.</p></div></div>
      ) : closed ? (
        <p className="admin-map-hint">La incidencia está cerrada. Reábrela para cambiar el responsable.</p>
      ) : (
        <form className="assignment-form" onSubmit={assign}>
          <label htmlFor="assignment-worker"><span className="field-label">{current ? "Reasignar a" : "Asignar a"}</span>
            <select id="assignment-worker" value={workerId} onChange={(event) => setWorkerId(event.target.value)} required>
              <option value="">Elige una persona</option>
              {options.map((assignee) => (
                <option key={assignee.id} value={assignee.id}>{assignee.fullName} · {roleLabels[assignee.role] ?? assignee.role}</option>
              ))}
            </select>
          </label>
          <label htmlFor="assignment-note"><span className="field-label">Indicación <span className="optional-label">Opcional</span></span>
            <input id="assignment-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} placeholder="Ej.: atender en el turno de la mañana" />
          </label>
          <button className="button primary compact-button" type="submit" disabled={pending || !workerId}>
            {pending ? "Guardando…" : current ? "Reasignar" : "Asignar"}
          </button>
        </form>
      )}

      <div className="category-feedback" aria-live="polite">
        {success ? <p className="category-success"><CheckCircle2 size={18} aria-hidden="true" />{success}</p> : null}
        {error ? <p className="field-error" role="alert">{error}</p> : null}
      </div>

      {incident.assignmentHistory.length > 1 ? (
        <details className="assignment-history">
          <summary>Historial de responsables ({incident.assignmentHistory.length})</summary>
          <ol>
            {incident.assignmentHistory.map((entry) => (
              <li key={entry.id}>
                <strong>{entry.worker}</strong>
                <small>
                  Desde {dateFormatter.format(new Date(entry.assignedAt))}
                  {entry.unassignedAt ? ` hasta ${dateFormatter.format(new Date(entry.unassignedAt))}` : " · actual"} · asignó {entry.assignedBy}
                </small>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </section>
  );
}

export function AdminInterventionsPanel<T extends OperationsIncident>({
  incident,
  canManage,
  currentWorkerId,
  onUpdated,
}: {
  incident: T;
  canManage: boolean;
  currentWorkerId: string;
  onUpdated: (incident: T) => void;
}) {
  const [action, setAction] = useState("");
  const [result, setResult] = useState<InterventionResult>("COMPLETED");
  const [performedAt, setPerformedAt] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const allowed = canRecordIntervention({
    status: incident.status,
    assignedWorkerId: incident.assignment?.worker.id ?? null,
    currentWorkerId,
    canManage,
  });

  async function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setSuccess("");
    try {
      const updated = await sendOperation<T>(`${encodeURIComponent(incident.code)}/interventions`, "POST", {
        action,
        result,
        performedAt: limaLocalInputToIso(performedAt),
      });
      onUpdated(updated);
      setAction("");
      setResult("COMPLETED");
      setPerformedAt("");
      setSuccess(result !== "COMPLETED"
        ? "Atención registrada."
        : canManage
          ? "Atención registrada. Ya puedes confirmarla en «Siguiente paso»."
          : "Atención registrada. Supervisión la revisará y cerrará la incidencia.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible registrar la atención.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="admin-status-panel admin-operations-panel" aria-labelledby="interventions-heading">
      <div><p className="kicker">Trabajo en campo</p><h2 id="interventions-heading">Atenciones realizadas</h2></div>

      {incident.interventions.length > 0 ? (
        <ol className="intervention-list">
          {incident.interventions.map((intervention) => (
            <li key={intervention.id} className={`intervention-${intervention.result.toLowerCase()}`}>
              <ClipboardCheck size={19} aria-hidden="true" />
              <div>
                <div className="admin-history-heading">
                  <strong>{interventionResultLabels[intervention.result] ?? intervention.result}</strong>
                  <time dateTime={intervention.performedAt}>{dateFormatter.format(new Date(intervention.performedAt))}</time>
                </div>
                <p>{intervention.action}</p>
                {intervention.worker ? <small>Registró: {intervention.worker.fullName} · {roleLabels[intervention.worker.role] ?? intervention.worker.role}</small> : null}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="dashboard-empty-copy">Todavía no se registraron atenciones.</p>
      )}

      {allowed ? (
        <form className="intervention-form" onSubmit={record}>
          <label htmlFor="intervention-action" className="intervention-action-field"><span className="field-label">¿Qué se hizo?</span>
            <textarea id="intervention-action" value={action} onChange={(event) => setAction(event.target.value)} minLength={5} maxLength={1000} rows={3} required placeholder="Ej.: se recogieron 6 bolsas de residuos y se barrió la vereda." />
          </label>
          <label htmlFor="intervention-result"><span className="field-label">Resultado</span>
            <select id="intervention-result" value={result} onChange={(event) => setResult(event.target.value as InterventionResult)}>
              {INTERVENTION_RESULTS.map((value) => <option key={value} value={value}>{interventionResultLabels[value]}</option>)}
            </select>
          </label>
          <label htmlFor="intervention-date"><span className="field-label">Fecha y hora <span className="optional-label">Si no fue ahora</span></span>
            <input id="intervention-date" type="datetime-local" value={performedAt} onChange={(event) => setPerformedAt(event.target.value)} />
          </label>
          <button className="button primary compact-button" type="submit" disabled={pending}>{pending ? "Registrando…" : "Registrar atención"}</button>
        </form>
      ) : (
        <p className="admin-map-hint">
          {incident.status !== "IN_PROGRESS"
            ? "Las atenciones se registran cuando la incidencia está En proceso."
            : "Solo la persona asignada o supervisión pueden registrar atenciones."}
        </p>
      )}

      <div className="category-feedback" aria-live="polite">
        {success ? <p className="category-success"><CheckCircle2 size={18} aria-hidden="true" />{success}</p> : null}
        {error ? <p className="field-error" role="alert">{error}</p> : null}
      </div>
    </section>
  );
}
