"use client";

import { AlertCircle, ArrowRight, ClipboardList, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

type IncidentStatus =
  | "REPORTED"
  | "VERIFIED"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "REJECTED"
  | "REOPENED";

type CitizenReport = {
  code: string;
  category: string;
  status: IncidentStatus;
  createdAt: string;
  updatedAt: string;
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

function formatDate(value: string) {
  return dateFormatter.format(new Date(value));
}

export function CitizenReportsList() {
  const [reports, setReports] = useState<CitizenReport[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadReports() {
      setReports(null);
      setError("");
      try {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
        const response = await fetch(`${apiUrl}/citizen/incidents`, {
          credentials: "include",
          signal: controller.signal,
        });
        const body = await response.json().catch(() => ({})) as {
          reports?: CitizenReport[];
          message?: string;
        };
        if (!response.ok) {
          throw new Error(body.message ?? "No fue posible consultar tus reportes.");
        }
        setReports(body.reports ?? []);
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "No fue posible consultar tus reportes.");
        }
      }
    }

    void loadReports();
    return () => controller.abort();
  }, [attempt]);

  if (error) {
    return (
      <div className="citizen-reports-state reports-error" role="alert">
        <AlertCircle size={28} aria-hidden="true" />
        <h2>No pudimos cargar tus reportes</h2>
        <p>{error}</p>
        <button className="button secondary compact-button" type="button" onClick={() => setAttempt((value) => value + 1)}>
          <RefreshCw size={17} aria-hidden="true" /> Reintentar
        </button>
      </div>
    );
  }

  if (reports === null) {
    return (
      <div className="citizen-reports-loading" role="status" aria-live="polite">
        <span className="skeleton-line" />
        <span className="skeleton-line skeleton-line-wide" />
        <span className="skeleton-block" />
        <span className="sr-only">Cargando tus reportes…</span>
      </div>
    );
  }

  if (reports.length === 0) {
    return (
      <div className="citizen-reports-state" role="status">
        <ClipboardList size={30} aria-hidden="true" />
        <h2>Todavía no tienes reportes</h2>
        <p>Cuando existan incidencias asociadas a tu cuenta aparecerán aquí automáticamente.</p>
        <Link className="button secondary compact-button" href="/ciudadano">
          Ver formulario de reporte
        </Link>
        <small>El registro real de nuevas incidencias todavía no está disponible.</small>
      </div>
    );
  }

  return (
    <>
      <p className="citizen-reports-count" aria-live="polite">
        {reports.length} reporte{reports.length === 1 ? "" : "s"}
      </p>
      <ul className="citizen-reports-list" aria-label="Tus reportes registrados">
        {reports.map((report) => (
          <li className="citizen-report-card" key={report.code}>
            <div className="citizen-report-heading">
              <div>
                <span>Código de seguimiento</span>
                <strong>{report.code}</strong>
              </div>
              <span className={`status-badge status-${report.status.toLowerCase()}`}>
                {statusLabels[report.status]}
              </span>
            </div>
            <p>{report.category}</p>
            <dl className="citizen-report-dates">
              <div><dt>Registrado</dt><dd>{formatDate(report.createdAt)}</dd></div>
              <div><dt>Última actualización</dt><dd>{formatDate(report.updatedAt)}</dd></div>
            </dl>
            <Link className="citizen-report-detail-link" href={`/ciudadano/reportes/${encodeURIComponent(report.code)}`}>
              Ver detalle y seguimiento <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      <div className="citizen-reports-note">
        <p>¿Necesitas registrar otra incidencia?</p>
        <Link className="text-link" href="/ciudadano">Revisar el formulario</Link>
        <small>El envío de nuevos reportes permanece deshabilitado por ahora.</small>
      </div>
    </>
  );
}
