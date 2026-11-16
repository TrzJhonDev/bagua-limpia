"use client";

import { ArrowDown, CheckCircle2, CircleCheckBig, Hourglass, Play, Undo2 } from "lucide-react";
import { FormEvent, useState } from "react";
import { nextStepFor, type NextStepAction, type OperationsStatus } from "./incident-operations-state";

type NextStepIncident = {
  code: string;
  status: OperationsStatus;
  assignment: { worker: { id: string; fullName: string } } | null;
  pendingConfirmation: boolean;
  returnedToOperator: { at: string; note: string | null } | null;
};

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const anchors: Partial<Record<NextStepAction, { target: string; label: string }>> = {
  verify: { target: "change-status-heading", label: "Ir a «Cambiar estado»" },
  assign: { target: "assignment-heading", label: "Ir a «Responsable»" },
  record: { target: "interventions-heading", label: "Ir a «Atenciones realizadas»" },
};

async function send<T>(path: string, method: string, body?: unknown): Promise<T> {
  const response = await fetch(`${apiUrl}/admin/incidents/${path}`, {
    method,
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => ({})) as { incident?: T; message?: string | string[] };
  if (!response.ok || !payload.incident) {
    throw new Error(Array.isArray(payload.message) ? payload.message.join(" ") : payload.message ?? "No fue posible completar la operación.");
  }
  return payload.incident;
}

// Tarjeta superior del detalle: dice qué toca hacer ahora y ofrece la acción principal.
export function AdminIncidentNextStep<T extends NextStepIncident>({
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
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [returning, setReturning] = useState(false);
  const [returnNote, setReturnNote] = useState("");
  const [closingMessage, setClosingMessage] = useState("La incidencia fue atendida y resuelta por el equipo municipal. ¡Gracias por reportarla!");

  const step = nextStepFor({
    status: incident.status,
    assignedWorkerName: incident.assignment?.worker.fullName ?? null,
    isAssignee: incident.assignment?.worker.id === currentWorkerId,
    canManage,
    pendingConfirmation: incident.pendingConfirmation,
    returnedNote: incident.returnedToOperator?.note ?? null,
  });
  const code = encodeURIComponent(incident.code);

  async function run(action: () => Promise<T>, message: string) {
    setPending(true);
    setError("");
    setSuccess("");
    try {
      onUpdated(await action());
      setSuccess(message);
      setReturning(false);
      setReturnNote("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible completar la operación.");
    } finally {
      setPending(false);
    }
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(
      () => send<T>(`${code}/status`, "PATCH", {
        status: "RESOLVED",
        publicObservation: closingMessage,
        internalObservation: "Trabajo confirmado por supervisión.",
      }),
      "Incidencia cerrada. El ciudadano ya ve que fue resuelta.",
    );
  }

  function sendBack(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(() => send<T>(`${code}/return`, "POST", { observation: returnNote }), "Trabajo devuelto. El responsable verá tu observación en «Mis incidencias».");
  }

  const Icon = step.tone === "done" ? CircleCheckBig : step.tone === "waiting" ? Hourglass : ArrowDown;
  const anchor = step.action ? anchors[step.action] : undefined;

  return (
    <section className={`next-step next-step-${step.tone}`} aria-labelledby="next-step-heading">
      <Icon size={22} aria-hidden="true" className="next-step-icon" />
      <div className="next-step-body">
        <p className="kicker">Siguiente paso</p>
        <h2 id="next-step-heading">{step.title}</h2>
        <p>{step.detail}</p>

        {step.action === "start" ? (
          <button className="button primary compact-button" type="button" disabled={pending} onClick={() => void run(() => send<T>(`${code}/start`, "POST"), "Atención iniciada. La incidencia está En proceso.")}>
            <Play size={16} aria-hidden="true" /> {pending ? "Iniciando…" : "Iniciar atención"}
          </button>
        ) : null}

        {step.action === "confirm" ? (
          returning ? (
            <form className="next-step-form" onSubmit={sendBack}>
              <label htmlFor="return-note"><span className="field-label">¿Qué falta corregir?</span>
                <textarea id="return-note" value={returnNote} onChange={(event) => setReturnNote(event.target.value)} minLength={5} maxLength={500} rows={3} required placeholder="Ej.: quedaron restos de escombros junto al poste." />
              </label>
              <div className="next-step-actions">
                <button className="button primary compact-button" type="submit" disabled={pending}><Undo2 size={16} aria-hidden="true" /> Devolver al responsable</button>
                <button className="button secondary compact-button" type="button" onClick={() => setReturning(false)}>Cancelar</button>
              </div>
            </form>
          ) : (
            <form className="next-step-form" onSubmit={confirm}>
              <label htmlFor="closing-message"><span className="field-label">Mensaje para el ciudadano</span>
                <textarea id="closing-message" value={closingMessage} onChange={(event) => setClosingMessage(event.target.value)} minLength={3} maxLength={500} rows={2} required />
              </label>
              <div className="next-step-actions">
                <button className="button primary compact-button" type="submit" disabled={pending}><CheckCircle2 size={16} aria-hidden="true" /> Confirmar y cerrar</button>
                <button className="button secondary compact-button" type="button" onClick={() => setReturning(true)}><Undo2 size={16} aria-hidden="true" /> Devolver</button>
              </div>
            </form>
          )
        ) : null}

        {anchor ? (
          <a className="text-link next-step-link" href={`#${anchor.target}`}>{anchor.label}</a>
        ) : null}

        <div className="category-feedback" aria-live="polite">
          {success ? <p className="category-success"><CheckCircle2 size={18} aria-hidden="true" />{success}</p> : null}
          {error ? <p className="field-error" role="alert">{error}</p> : null}
        </div>
      </div>
    </section>
  );
}
