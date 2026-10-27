"use client";

import { AlertCircle, Clock3, RefreshCw, SearchX } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ProtectedIncidentPhoto } from "./protected-incident-photo";

type IncidentStatus =
  | "REPORTED"
  | "VERIFIED"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "REJECTED"
  | "REOPENED";

type HistoryEvent = {
  previousStatus: IncidentStatus | null;
  status: IncidentStatus;
  observation: string | null;
  changedAt: string;
};

type CitizenReportDetail = {
  code: string;
  category: string;
  description: string;
  status: IncidentStatus;
  createdAt: string;
  updatedAt: string;
  history: HistoryEvent[];
  photo: { available: boolean };
};

const statusLabels: Record<IncidentStatus, string> = {
  REPORTED: "Reportada",
  VERIFIED: "Verificada",
  IN_PROGRESS: "En proceso",
  RESOLVED: "Resuelta",
  REJECTED: "Rechazada",
  REOPENED: "Reabierta",
};

const dateFormatter = new Intl.DateTimeFormat("es-PE", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Lima",
});

type DetailState =
  | { kind: "loading" }
  | { kind: "ready"; report: CitizenReportDetail }
  | { kind: "not-found" }
  | { kind: "error"; message: string };

export function CitizenReportDetail({ code }: { code: string }) {
  const [state, setState] = useState<DetailState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadReport() {
      setState({ kind: "loading" });
      try {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
        const response = await fetch(`${apiUrl}/citizen/incidents/${encodeURIComponent(code)}`, {
          credentials: "include",
          signal: controller.signal,
        });
        const body = await response.json().catch(() => ({})) as {
          report?: CitizenReportDetail;
          message?: string;
        };
        if (response.status === 404) {
          setState({ kind: "not-found" });
          return;
        }
        if (!response.ok) {
          throw new Error(body.message ?? "No fue posible consultar el detalle del reporte.");
        }
        if (!body.report) throw new Error("La API devolvió una respuesta incompleta.");
        setState({ kind: "ready", report: body.report });
      } catch (cause) {
        if (!controller.signal.aborted) {
          setState({
            kind: "error",
            message: cause instanceof Error ? cause.message : "No fue posible consultar el detalle del reporte.",
          });
        }
      }
    }

    void loadReport();
    return () => controller.abort();
  }, [attempt, code]);

  if (state.kind === "loading") {
    return (
      <div className="citizen-reports-loading" role="status" aria-live="polite">
        <span className="skeleton-line" />
        <span className="skeleton-line skeleton-line-wide" />
        <span className="skeleton-block" />
        <span className="sr-only">Cargando el detalle del reporte…</span>
      </div>
    );
  }

  if (state.kind === "not-found") {
    return (
      <div className="citizen-reports-state" role="status">
        <SearchX size={30} aria-hidden="true" />
        <h2>Reporte no disponible</h2>
        <p>No encontramos un reporte accesible con este código en tu cuenta.</p>
        <Link className="button secondary compact-button" href="/ciudadano/reportes">Volver a mis reportes</Link>
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className="citizen-reports-state reports-error" role="alert">
        <AlertCircle size={28} aria-hidden="true" />
        <h2>No pudimos cargar el detalle</h2>
        <p>{state.message}</p>
        <button className="button secondary compact-button" type="button" onClick={() => setAttempt((value) => value + 1)}>
          <RefreshCw size={17} aria-hidden="true" /> Reintentar
        </button>
      </div>
    );
  }

  const { report } = state;
  return (
    <>
      <section className="citizen-report-summary" aria-labelledby="report-summary-title">
        <div className="citizen-report-detail-heading">
          <div><span>Código de seguimiento</span><h2 id="report-summary-title">{report.code}</h2></div>
          <span className={`status-badge status-${report.status.toLowerCase()}`}>{statusLabels[report.status]}</span>
        </div>
        <dl className="citizen-report-detail-grid">
          <div><dt>Categoría</dt><dd>{report.category}</dd></div>
          <div><dt>Registrado</dt><dd>{dateFormatter.format(new Date(report.createdAt))}</dd></div>
          <div><dt>Última actualización</dt><dd>{dateFormatter.format(new Date(report.updatedAt))}</dd></div>
        </dl>
        <div className="citizen-report-description">
          <h3>Descripción del reporte</h3>
          <p>{report.description}</p>
        </div>
        {report.photo.available ? (
          <div className="incident-photo-panel">
            <h3>Fotografía adjunta</h3>
            <ProtectedIncidentPhoto endpoint={`${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api"}/citizen/incidents/${encodeURIComponent(report.code)}/photo`} alt={`Fotografía adjunta al reporte ${report.code}`} />
          </div>
        ) : null}
      </section>

      <section className="citizen-report-history" aria-labelledby="report-history-title">
        <div className="section-heading-row">
          <div><p className="kicker">Seguimiento</p><h2 id="report-history-title">Cronología pública</h2></div>
        </div>
        {report.history.length > 0 ? (
          <ol>
            {report.history.map((event, index) => (
              <li key={`${event.changedAt}-${index}`}>
                <Clock3 size={19} aria-hidden="true" />
                <div>
                  <strong>
                    {event.previousStatus
                      ? `${statusLabels[event.previousStatus]} → ${statusLabels[event.status]}`
                      : statusLabels[event.status]}
                  </strong>
                  <time dateTime={event.changedAt}>{dateFormatter.format(new Date(event.changedAt))}</time>
                  {event.observation ? <p>{event.observation}</p> : null}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="dashboard-empty-copy">Todavía no hay actualizaciones públicas registradas para este reporte.</p>
        )}
      </section>
    </>
  );
}
