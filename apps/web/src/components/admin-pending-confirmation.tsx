"use client";

import { AlertCircle, ArrowRight, ClipboardCheck, MapPin, RefreshCw, UserRound } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { describeIncidentAge } from "./incident-map-state";

type PendingIncident = {
  code: string;
  category: string;
  sector: string | null;
  addressReference: string | null;
  isSynthetic: boolean;
  responsible: string | null;
  completedAt: string | null;
  completedBy: string | null;
  action: string | null;
};

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

export function AdminPendingConfirmation() {
  const [incidents, setIncidents] = useState<PendingIncident[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`${apiUrl}/admin/incidents/pending-confirmation`, { credentials: "include", cache: "no-store" });
      const body = await response.json().catch(() => ({})) as { incidents?: PendingIncident[]; message?: string };
      if (!response.ok) throw new Error(body.message ?? "No fue posible cargar las incidencias por confirmar.");
      setIncidents(body.incidents ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible cargar las incidencias por confirmar.");
      setIncidents([]);
    }
  }, [attempt]);

  useEffect(() => { void load(); }, [load]);

  if (incidents === null) return <p className="dashboard-empty-copy" role="status">Cargando…</p>;
  if (error) {
    return (
      <div className="empty-results dashboard-error" role="alert">
        <AlertCircle size={24} aria-hidden="true" /><h2>No se pudo cargar la bandeja</h2><p>{error}</p>
        <button className="button secondary compact-button" type="button" onClick={() => setAttempt((value) => value + 1)}><RefreshCw size={17} aria-hidden="true" /> Reintentar</button>
      </div>
    );
  }
  if (incidents.length === 0) {
    return (
      <div className="empty-results" role="status">
        <ClipboardCheck size={24} aria-hidden="true" />
        <h2>No hay trabajos por confirmar</h2>
        <p>Cuando un responsable registre una atención «Atendida por completo», aparecerá aquí para que la revises.</p>
      </div>
    );
  }

  return (
    <div className="my-incidents">
      <p className="result-count" aria-live="polite">{incidents.length} trabajo{incidents.length === 1 ? "" : "s"} esperando confirmación · los más antiguos primero</p>
      <section className="my-incidents-group my-incidents-pending" aria-label="Incidencias por confirmar">
        <ul>
          {incidents.map((incident) => (
            <li key={incident.code}>
              <Link href={`/admin/incidencias/${encodeURIComponent(incident.code)}`}>
                <span className="my-incident-top">
                  <strong>{incident.category}</strong>
                  <span className="status-badge status-in_progress">Por confirmar</span>
                </span>
                {incident.action ? <span className="pending-action">“{incident.action}”</span> : null}
                <span className="my-incident-meta"><UserRound size={14} aria-hidden="true" /> {incident.completedBy ?? incident.responsible ?? "Responsable"}{incident.completedAt ? ` · terminó ${describeIncidentAge(incident.completedAt)}` : ""}</span>
                <span className="my-incident-meta"><MapPin size={14} aria-hidden="true" /> {incident.addressReference ?? incident.sector ?? "Sin referencia de dirección"}</span>
                <span className="my-incident-footer">
                  <small>{incident.code}{incident.isSynthetic ? " · Prueba local" : ""}</small>
                  <span className="my-incident-open">Revisar <ArrowRight size={15} aria-hidden="true" /></span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
