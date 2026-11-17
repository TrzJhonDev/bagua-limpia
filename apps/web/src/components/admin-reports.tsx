"use client";

import { Download, FlaskConical, Printer, RefreshCw } from "lucide-react";
import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  barPercent,
  filterProblem,
  formatHours,
  formatPercent,
  presetRange,
  reportPresets,
  reportQuery,
  shortDate,
  sourceLabels,
  statusLabels,
  type ReportFilters,
  type ReportPreset,
} from "./admin-reports-state";

type HoursSummary = { count: number; average: number; median: number; p90: number };
type Report = {
  generatedAt: string;
  period: { from: string; to: string; days: number };
  filters: { categoryId: string | null; includeTestData: boolean };
  totals: { reported: number; open: number; resolved: number; rejected: number; reopened: number; resolutionRate: number | null; synthetic: number };
  timing: { resolution: HoursSummary | null; firstResponse: HoursSummary | null; resolvedWithoutTiming: number };
  byStatus: { status: string; count: number }[];
  byCategory: { categoryId: string; name: string; total: number; resolved: number; averageResolutionHours: number | null }[];
  bySource: { source: string; count: number }[];
  bySector: { name: string; count: number }[];
  backlog: { label: string; count: number }[];
  timeline: { granularity: "day" | "week"; points: { date: string; reported: number; resolved: number }[] };
  workers: { workerId: string; name: string; completedInterventions: number; openAssigned: number }[];
};
type Category = { id: string; name: string };

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const dateTimeFormatter = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Lima" });

async function readError(response: Response) {
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  return Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible generar el reporte.";
}

function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "good" | "warn" }) {
  return (
    <div className={`report-tile${tone ? ` report-tile-${tone}` : ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      {hint ? <small>{hint}</small> : null}
    </div>
  );
}

// Barras horizontales con el valor escrito: no dependen solo del color para leerse.
function BarList({ rows, emptyText }: { rows: { label: string; value: number; detail?: string }[]; emptyText: string }) {
  const max = Math.max(0, ...rows.map((row) => row.value));
  if (rows.length === 0 || max === 0) return <p className="report-empty">{emptyText}</p>;
  return (
    <ul className="report-bars">
      {rows.map((row) => (
        <li key={row.label}>
          <div className="report-bar-head"><span>{row.label}</span><strong>{row.value}</strong></div>
          <div className="report-bar-track" role="presentation"><span style={{ width: `${barPercent(row.value, max)}%` }} /></div>
          {row.detail ? <small>{row.detail}</small> : null}
        </li>
      ))}
    </ul>
  );
}

// Columnas por día (o por semana): registradas y resueltas, con la tabla de apoyo para lectores de pantalla.
function Timeline({ points, granularity }: { points: Report["timeline"]["points"]; granularity: "day" | "week" }) {
  const max = Math.max(0, ...points.flatMap((point) => [point.reported, point.resolved]));
  if (max === 0) return <p className="report-empty">No hay incidencias registradas en este periodo.</p>;
  const width = Math.max(points.length * 22, 320);
  const height = 170;
  const step = width / points.length;
  const barWidth = Math.max(4, Math.min(8, step / 2 - 2));
  const y = (value: number) => height - 26 - (value / max) * (height - 40);
  const labelEvery = Math.ceil(points.length / 8);
  return (
    <div className="report-chart-scroll">
      <svg className="report-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Incidencias ${granularity === "day" ? "por día" : "por semana"}: registradas y resueltas`}>
        <line x1="0" y1={height - 26} x2={width} y2={height - 26} className="report-axis" />
        {points.map((point, index) => {
          const x = index * step + step / 2;
          return (
            <g key={point.date}>
              <title>{`${granularity === "week" ? "Semana del " : ""}${shortDate(point.date)}: ${point.reported} registradas, ${point.resolved} resueltas`}</title>
              <rect x={x - barWidth - 1} y={y(point.reported)} width={barWidth} height={height - 26 - y(point.reported)} className="report-bar-reported" rx="1.5" />
              <rect x={x + 1} y={y(point.resolved)} width={barWidth} height={height - 26 - y(point.resolved)} className="report-bar-resolved" rx="1.5" />
              {index % labelEvery === 0 ? <text x={x} y={height - 8} textAnchor="middle" className="report-axis-label">{shortDate(point.date)}</text> : null}
            </g>
          );
        })}
      </svg>
      <p className="report-legend"><span><i className="report-swatch report-bar-reported" /> Registradas</span><span><i className="report-swatch report-bar-resolved" /> Resueltas</span><small>Máximo por {granularity === "day" ? "día" : "semana"}: {max}</small></p>
      <table className="sr-only">
        <caption>Incidencias {granularity === "day" ? "por día" : "por semana"}</caption>
        <thead><tr><th>Fecha</th><th>Registradas</th><th>Resueltas</th></tr></thead>
        <tbody>{points.map((point) => <tr key={point.date}><td>{point.date}</td><td>{point.reported}</td><td>{point.resolved}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

export function AdminReports() {
  const initial = presetRange("30d");
  const [filters, setFilters] = useState<ReportFilters>({ ...initial, categoryId: "", includeTestData: true });
  const [applied, setApplied] = useState<ReportFilters>({ ...initial, categoryId: "", includeTestData: true });
  const [categories, setCategories] = useState<Category[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${apiUrl}/admin/incidents/categories`, { credentials: "include", signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { categories?: Category[] } | null) => { if (body?.categories) setCategories(body.categories); })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const load = useCallback(async (next: ReportFilters, signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${apiUrl}/admin/reports/summary?${reportQuery(next)}`, { credentials: "include", cache: "no-store", signal });
      if (!response.ok) throw new Error(await readError(response));
      setReport(await response.json() as Report);
    } catch (cause) {
      if (signal?.aborted) return;
      setReport(null);
      setError(cause instanceof Error ? cause.message : "No fue posible generar el reporte.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(applied, controller.signal);
    return () => controller.abort();
  }, [applied, load]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = filterProblem(filters);
    if (problem) {
      setError(problem);
      return;
    }
    setApplied({ ...filters });
  }

  function choosePreset(preset: ReportPreset) {
    const next = { ...filters, ...presetRange(preset) };
    setFilters(next);
    setApplied(next);
  }

  async function exportCsv() {
    setExporting(true);
    setError("");
    try {
      const response = await fetch(`${apiUrl}/admin/reports/export.csv?${reportQuery(applied)}`, { credentials: "include" });
      if (!response.ok) throw new Error(await readError(response));
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `reporte-incidencias-${applied.from}_${applied.to}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible exportar el reporte.");
    } finally {
      setExporting(false);
    }
  }

  const categoryName = categories.find((category) => category.id === applied.categoryId)?.name;

  return (
    <div className="reports">
      <form className="report-filters admin-status-panel" onSubmit={submit} aria-label="Filtros del reporte">
        <div className="report-presets" role="group" aria-label="Periodos rápidos">
          {reportPresets.map((preset) => <button key={preset.key} className="small-button" type="button" onClick={() => choosePreset(preset.key)}>{preset.label}</button>)}
        </div>
        <label htmlFor="report-from"><span className="field-label">Desde</span>
          <input id="report-from" type="date" value={filters.from} max={filters.to || undefined} onChange={(event) => setFilters({ ...filters, from: event.target.value })} required />
        </label>
        <label htmlFor="report-to"><span className="field-label">Hasta</span>
          <input id="report-to" type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => setFilters({ ...filters, to: event.target.value })} required />
        </label>
        <label htmlFor="report-category"><span className="field-label">Categoría</span>
          <select id="report-category" value={filters.categoryId} onChange={(event) => setFilters({ ...filters, categoryId: event.target.value })}>
            <option value="">Todas</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <label className="report-check" htmlFor="report-test-data">
          <input id="report-test-data" type="checkbox" checked={filters.includeTestData} onChange={(event) => setFilters({ ...filters, includeTestData: event.target.checked })} />
          <span>Incluir datos de prueba</span>
        </label>
        <div className="report-actions">
          <button className="button primary compact-button" type="submit" disabled={loading}><RefreshCw size={16} aria-hidden="true" /> {loading ? "Calculando…" : "Actualizar"}</button>
          <button className="button secondary compact-button" type="button" onClick={() => void exportCsv()} disabled={exporting || loading || !report}><Download size={16} aria-hidden="true" /> {exporting ? "Exportando…" : "Exportar a Excel (CSV)"}</button>
          <button className="button secondary compact-button" type="button" onClick={() => window.print()} disabled={!report}><Printer size={16} aria-hidden="true" /> Imprimir o guardar PDF</button>
        </div>
      </form>

      {error ? <p className="field-error" role="alert">{error}</p> : null}
      {loading && !report ? <p className="dashboard-empty-copy" role="status">Calculando el reporte…</p> : null}

      {report ? (
        <div className="report-body" aria-busy={loading}>
          <header className="report-print-header">
            <h2>Reporte de incidencias — Bagua Limpia</h2>
            <p>Del {shortDate(report.period.from)} al {shortDate(report.period.to)} ({report.period.days} día{report.period.days === 1 ? "" : "s"}){categoryName ? ` · ${categoryName}` : ""} · Generado el {dateTimeFormatter.format(new Date(report.generatedAt))}</p>
          </header>

          {report.filters.includeTestData && report.totals.synthetic > 0 ? (
            <p className="identity-simulated" role="note"><FlaskConical size={16} aria-hidden="true" /><span>Este reporte incluye <strong>{report.totals.synthetic}</strong> dato{report.totals.synthetic === 1 ? "" : "s"} de prueba. Desmarca «Incluir datos de prueba» para ver solo lo real.</span></p>
          ) : null}

          <section className="report-tiles" aria-label="Indicadores del periodo">
            <Tile label="Registradas" value={String(report.totals.reported)} hint="en el periodo" />
            <Tile label="Abiertas hoy" value={String(report.totals.open)} hint="sin resolver ni rechazar" tone={report.totals.open > 0 ? "warn" : undefined} />
            <Tile label="Resueltas" value={String(report.totals.resolved)} hint={`${formatPercent(report.totals.resolutionRate)} de las atendibles`} tone="good" />
            <Tile label="Rechazadas" value={String(report.totals.rejected)} />
            <Tile label="Reabiertas" value={String(report.totals.reopened)} hint="vuelven a atenderse" />
            <Tile label="Primera respuesta" value={formatHours(report.timing.firstResponse?.median)} hint={report.timing.firstResponse ? `mediana de ${report.timing.firstResponse.count}` : "sin datos"} />
            <Tile label="Tiempo de resolución" value={formatHours(report.timing.resolution?.median)} hint={report.timing.resolution ? `mediana · 9 de cada 10 en ${formatHours(report.timing.resolution.p90)}` : "sin datos"} />
          </section>
          {report.timing.resolvedWithoutTiming > 0 ? (
            <p className="report-note">{report.timing.resolvedWithoutTiming} incidencia{report.timing.resolvedWithoutTiming === 1 ? "" : "s"} resuelta{report.timing.resolvedWithoutTiming === 1 ? "" : "s"} no tiene{report.timing.resolvedWithoutTiming === 1 ? "" : "n"} fecha de cierre posterior al registro (datos de prueba), por eso no entra{report.timing.resolvedWithoutTiming === 1 ? "" : "n"} en los tiempos.</p>
          ) : null}

          <section className="report-card" aria-labelledby="report-timeline-heading">
            <h2 id="report-timeline-heading">Incidencias {report.timeline.granularity === "day" ? "por día" : "por semana"}</h2>
            <Timeline points={report.timeline.points} granularity={report.timeline.granularity} />
          </section>

          <div className="report-grid">
            <section className="report-card" aria-labelledby="report-status-heading">
              <h2 id="report-status-heading">Por estado</h2>
              <BarList rows={report.byStatus.map((item) => ({ label: statusLabels[item.status] ?? item.status, value: item.count }))} emptyText="Sin incidencias." />
            </section>
            <section className="report-card" aria-labelledby="report-backlog-heading">
              <h2 id="report-backlog-heading">Antigüedad de lo abierto</h2>
              <BarList rows={report.backlog.map((item) => ({ label: item.label, value: item.count }))} emptyText="No hay incidencias abiertas." />
            </section>
            <section className="report-card" aria-labelledby="report-category-heading">
              <h2 id="report-category-heading">Por categoría</h2>
              <BarList
                rows={report.byCategory.map((item) => ({
                  label: item.name,
                  value: item.total,
                  detail: `${item.resolved} resuelta${item.resolved === 1 ? "" : "s"} · resolución promedio ${formatHours(item.averageResolutionHours)}`,
                }))}
                emptyText="Sin incidencias."
              />
            </section>
            <section className="report-card" aria-labelledby="report-source-heading">
              <h2 id="report-source-heading">Por canal de entrada</h2>
              <BarList rows={report.bySource.map((item) => ({ label: sourceLabels[item.source] ?? item.source, value: item.count }))} emptyText="Sin incidencias." />
            </section>
            <section className="report-card" aria-labelledby="report-sector-heading">
              <h2 id="report-sector-heading">Por sector</h2>
              <BarList rows={report.bySector.map((item) => ({ label: item.name, value: item.count }))} emptyText="Sin incidencias." />
            </section>
          </div>

          <section className="report-card" aria-labelledby="report-team-heading">
            <h2 id="report-team-heading">Equipo</h2>
            {report.workers.length === 0 ? (
              <p className="report-empty">Todavía no hay atenciones completadas ni incidencias asignadas.</p>
            ) : (
              <div className="report-table-wrap">
                <table className="report-table">
                  <thead><tr><th scope="col">Persona</th><th scope="col">Atenciones completadas en el periodo</th><th scope="col">Abiertas asignadas hoy</th></tr></thead>
                  <tbody>{report.workers.map((worker) => <tr key={worker.workerId}><th scope="row">{worker.name}</th><td>{worker.completedInterventions}</td><td>{worker.openAssigned}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </section>
          <p className="report-note">Se analizan las incidencias registradas dentro del periodo. «Abiertas hoy» y la carga del equipo reflejan el estado actual. Los tiempos usan el historial público de cambios de estado, en hora de Lima.</p>
        </div>
      ) : null}
    </div>
  );
}
