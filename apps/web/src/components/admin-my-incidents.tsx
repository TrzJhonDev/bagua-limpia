"use client";

import { AlertCircle, ArrowRight, ClipboardCheck, Inbox, MapPin, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { describeIncidentAge } from "./incident-map-state";
import { groupMyIncidents, type OperationsStatus } from "./incident-operations-state";

type MyIncident = {
  code: string;
  status: OperationsStatus;
  category: string;
  sector: string | null;
  addressReference: string | null;
  isSynthetic: boolean;
  createdAt: string;
  assignedAt: string;
  lastInterventionAt: string | null;
  pendingConfirmation: boolean;
  returnedNote: string | null;
};

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const statusLabels: Record<OperationsStatus, string> = {
  REPORTED: "Reportada",
  VERIFIED: "Verificada",
  IN_PROGRESS: "En proceso",
  RESOLVED: "Resuelta",
  REJECTED: "Rechazada",
  REOPENED: "Reabierta",
};

export function AdminMyIncidents() {
  const [incidents, setIncidents] = useState<MyIncident[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`${apiUrl}/admin/incidents/mine`, { credentials: "include", cache: "no-store" });
      const body = await response.json().catch(() => ({})) as { incidents?: MyIncident[]; message?: string };
      if (!response.ok) throw new Error(body.message ?? "No fue posible cargar tus incidencias.");
      setIncidents(body.incidents ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible cargar tus incidencias.");
      setIncidents([]);
    }
  }, [attempt]);

  useEffect(() => { void load(); }, [load]);

  const groups = useMemo(() => groupMyIncidents(incidents ?? []), [incidents]);
  const openCount = groups.filter((group) => group.key !== "closed").reduce((total, group) => total + group.items.length, 0);

  if (incidents === null) return <p className="dashboard-empty-copy" role="status">Cargando tus incidencias…</p>;
  if (error) {
    return (
      <div className="empty-results dashboard-error" role="alert">
        <AlertCircle size={24} aria-hidden="true" /><h2>No se pudo cargar tu bandeja</h2><p>{error}</p>
        <button className="button secondary compact-button" type="button" onClick={() => setAttempt((value) => value + 1)}><RefreshCw size={17} aria-hidden="true" /> Reintentar</button>
      </div>
    );
  }
  if (incidents.length === 0) {
    return (
      <div className="empty-results" role="status">
        <Inbox size={24} aria-hidden="true" />
        <h2>No tienes incidencias asignadas</h2>
        <p>Cuando un supervisor te asigne una incidencia, o te asignes una al registrarla, aparecerá aquí.</p>
      </div>
    );
  }

  return (
    <div className="my-incidents">
      <p className="result-count" aria-live="polite">{openCount} pendiente{openCount === 1 ? "" : "s"} de atender</p>
      {groups.filter((group) => group.items.length > 0).map((group) => (
        <section key={group.key} className={`my-incidents-group my-incidents-${group.key}`} aria-labelledby={`my-group-${group.key}`}>
          <h2 id={`my-group-${group.key}`}>{group.title} <span>{group.items.length}</span></h2>
          <ul>
            {group.items.map((incident) => (
              <li key={incident.code}>
                <Link href={`/admin/incidencias/${encodeURIComponent(incident.code)}`}>
                  <span className="my-incident-top">
                    <strong>{incident.category}</strong>
                    <span className={`status-badge status-${incident.status.toLowerCase()}`}>{statusLabels[incident.status]}</span>
                  </span>
                  {incident.returnedNote ? <span className="my-incident-flag my-incident-returned">Devuelta: {incident.returnedNote}</span> : null}
                  {incident.pendingConfirmation ? <span className="my-incident-flag my-incident-waiting">Esperando confirmación de supervisión</span> : null}
                  <span className="my-incident-meta"><MapPin size={14} aria-hidden="true" /> {incident.addressReference ?? incident.sector ?? "Sin referencia de dirección"}</span>
                  <span className="my-incident-meta">
                    Asignada {describeIncidentAge(incident.assignedAt)}
                    {incident.lastInterventionAt ? <> · <ClipboardCheck size={14} aria-hidden="true" /> última atención {describeIncidentAge(incident.lastInterventionAt)}</> : null}
                  </span>
                  <span className="my-incident-footer">
                    <small>{incident.code}{incident.isSynthetic ? " · Prueba local" : ""}</small>
                    <span className="my-incident-open">Abrir <ArrowRight size={15} aria-hidden="true" /></span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
