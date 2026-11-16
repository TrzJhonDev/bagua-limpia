"use client";

import {
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  ListFilter,
  RotateCcw,
  Search,
  X,
  XCircle
} from "lucide-react";
import { useMemo, useState } from "react";
import Link from "next/link";

type IncidentStatus =
  | "REPORTED"
  | "VERIFIED"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "REJECTED"
  | "REOPENED";

type Incident = {
  id: string;
  code: string;
  createdAt: string;
  category: string;
  sector: string | null;
  status: IncidentStatus;
};

export type AdminDashboardSummary = {
  total: number;
  byStatus: { status: IncidentStatus; count: number }[];
  recent: Incident[];
  categories: { id: string; name: string; count: number }[];
  pendingConfirmation?: number;
};

const statusLabels: Record<IncidentStatus, string> = {
  REPORTED: "Reportada",
  VERIFIED: "Verificada",
  IN_PROGRESS: "En proceso",
  RESOLVED: "Resuelta",
  REJECTED: "Rechazada",
  REOPENED: "Reabierta"
};

const statusMetrics = [
  { status: "REPORTED", icon: AlertTriangle, tone: "amber" },
  { status: "VERIFIED", icon: BadgeCheck, tone: "blue" },
  { status: "IN_PROGRESS", icon: Clock3, tone: "violet" },
  { status: "RESOLVED", icon: CheckCircle2, tone: "green" },
  { status: "REJECTED", icon: XCircle, tone: "red" },
  { status: "REOPENED", icon: RotateCcw, tone: "amber" }
] as const;

const dateFormatter = new Intl.DateTimeFormat("es-PE", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Lima"
});

function StatusBadge({ status }: { status: IncidentStatus }) {
  return <span className={`status-badge status-${status.toLowerCase()}`}>{statusLabels[status]}</span>;
}

export function AdminIncidentsDashboard({
  summary,
  error,
  showPendingConfirmation = false
}: {
  summary: AdminDashboardSummary | null;
  error?: string;
  showPendingConfirmation?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<IncidentStatus | "all">("all");
  const [category, setCategory] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const incidents = summary?.recent ?? [];
  const categories = Array.from(new Set(incidents.map((incident) => incident.category)));

  const filteredIncidents = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase("es");

    return incidents.filter((incident) => {
      const matchesSearch =
        !normalizedSearch ||
        [incident.code, incident.category, incident.sector ?? "Sector no asignado"]
          .join(" ")
          .toLocaleLowerCase("es")
          .includes(normalizedSearch);
      const matchesStatus = status === "all" || incident.status === status;
      const matchesCategory = category === "all" || incident.category === category;
      const matchesDate = !dateFrom || incident.createdAt.slice(0, 10) >= dateFrom;

      return matchesSearch && matchesStatus && matchesCategory && matchesDate;
    });
  }, [category, dateFrom, incidents, search, status]);

  const counts = new Map(summary?.byStatus.map((item) => [item.status, item.count]) ?? []);
  const metrics = summary ? [
    { label: "Incidencias", value: summary.total, icon: ListFilter, tone: "neutral" },
    ...statusMetrics.map((metric) => ({
      label: statusLabels[metric.status],
      value: counts.get(metric.status) ?? 0,
      icon: metric.icon,
      tone: metric.tone
    }))
  ] : [];

  const hasActiveFilters = Boolean(search || dateFrom || status !== "all" || category !== "all");

  function clearFilters() {
    setSearch("");
    setStatus("all");
    setCategory("all");
    setDateFrom("");
  }

  if (!summary) {
    return (
      <div className="admin-dashboard-content">
        <div className="empty-results dashboard-error" role="alert">
          <AlertCircle size={24} aria-hidden="true" />
          <h2>No se pudo cargar el resumen</h2>
          <p>{error ?? "La API o MySQL no están disponibles temporalmente."}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-dashboard-content">
      {showPendingConfirmation && (summary.pendingConfirmation ?? 0) > 0 ? (
        <Link className="pending-callout" href="/admin/por-confirmar">
          <ClipboardCheck size={22} aria-hidden="true" />
          <span>
            <strong>{summary.pendingConfirmation} trabajo{summary.pendingConfirmation === 1 ? "" : "s"} por confirmar</strong>
            <small>Los responsables los reportaron como terminados. Revísalos para cerrarlos o devolverlos.</small>
          </span>
          <span className="my-incident-open">Revisar</span>
        </Link>
      ) : null}
      <section aria-labelledby="metrics-heading">
        <div className="section-heading-row">
          <div>
            <p className="kicker">Resumen operativo</p>
            <h2 id="metrics-heading">Estado de incidencias</h2>
          </div>
          <span className="demo-badge">Datos de MySQL</span>
        </div>
        <div className="stats-grid">
          {metrics.map((metric) => {
            const Icon = metric.icon;
            return (
              <article className="stat-card" key={metric.label}>
                <div className={`icon-tile ${metric.tone}`} aria-hidden="true">
                  <Icon size={20} />
                </div>
                <div>
                  <span>{metric.label}</span>
                  <strong>{metric.value}</strong>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="category-summary" aria-labelledby="categories-heading">
        <div className="section-heading-row">
          <div>
            <p className="kicker">Distribución actual</p>
            <h2 id="categories-heading">Incidencias por categoría</h2>
          </div>
        </div>
        {summary.categories.length > 0 ? (
          <div className="category-distribution">
            {summary.categories.map((item) => (
              <article key={item.id}>
                <span>{item.name}</span>
                <strong>{item.count}</strong>
              </article>
            ))}
          </div>
        ) : (
          <p className="dashboard-empty-copy">Todavía no hay incidencias para distribuir por categoría.</p>
        )}
      </section>

      <section className="incidents-section" aria-labelledby="incidents-heading">
        <div className="section-heading-row">
          <div>
            <p className="kicker">Bandeja operativa</p>
            <h2 id="incidents-heading">Incidencias recientes</h2>
          </div>
          <span className="result-count" aria-live="polite">
            {filteredIncidents.length} resultado{filteredIncidents.length === 1 ? "" : "s"}
          </span>
        </div>

        <Link className="button secondary compact-button" href="/admin/incidencias">
          Abrir gestión completa
        </Link>

        {summary.total === 0 ? (
          <div className="empty-results" role="status">
            <ListFilter size={24} aria-hidden="true" />
            <h3>Todavía no hay incidencias registradas</h3>
            <p>Los contadores se actualizarán automáticamente cuando existan registros reales en MySQL.</p>
          </div>
        ) : (
          <><form className="filters-panel" role="search" onSubmit={(event) => event.preventDefault()}>
          <div className="filter-field filter-search">
            <label htmlFor="incident-search">Buscar</label>
            <div className="input-with-icon">
              <Search size={18} aria-hidden="true" />
              <input
                id="incident-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Código, categoría o sector"
              />
            </div>
          </div>

          <div className="filter-field">
            <label htmlFor="incident-status">Estado</label>
            <select
              id="incident-status"
              value={status}
              onChange={(event) => setStatus(event.target.value as IncidentStatus | "all")}
            >
              <option value="all">Todos</option>
              {Object.entries(statusLabels).map(([value, label]) => (
                <option value={value} key={value}>{label}</option>
              ))}
            </select>
          </div>

          <div className="filter-field">
            <label htmlFor="incident-category">Categoría</label>
            <select
              id="incident-category"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="all">Todas</option>
              {categories.map((item) => (
                <option value={item} key={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-field">
            <label htmlFor="incident-date">Desde</label>
            <input
              id="incident-date"
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
            />
          </div>

          {hasActiveFilters ? (
            <button className="button secondary compact-button" type="button" onClick={clearFilters}>
              <X size={17} aria-hidden="true" />
              Limpiar filtros
            </button>
          ) : null}
        </form>

        {filteredIncidents.length > 0 ? (
          <>
            <div className="incident-table-wrap">
              <table className="incident-table">
                <caption className="sr-only">Incidencias municipales recientes almacenadas en MySQL</caption>
                <thead>
                  <tr>
                    <th scope="col">Código</th>
                    <th scope="col">Incidencia</th>
                    <th scope="col">Fecha</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredIncidents.map((incident) => (
                    <tr key={incident.id}>
                      <td><strong>{incident.code}</strong></td>
                      <td>
                        <span className="incident-category">{incident.category}</span>
                        <small>{incident.sector ?? "Sector no asignado"}</small>
                      </td>
                      <td>{dateFormatter.format(new Date(incident.createdAt))}</td>
                      <td><StatusBadge status={incident.status} /></td>
                      <td>
                        <Link className="table-action" href={`/admin/incidencias/${encodeURIComponent(incident.code)}`}>Ver detalle</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="incident-mobile-list" aria-label="Incidencias municipales recientes">
              {filteredIncidents.map((incident) => (
                <li className="mobile-incident" key={incident.id}>
                  <div className="mobile-incident-head">
                    <strong>{incident.code}</strong>
                    <StatusBadge status={incident.status} />
                  </div>
                  <p>{incident.category}</p>
                  <span>{incident.sector ?? "Sector no asignado"}</span>
                  <small>{dateFormatter.format(new Date(incident.createdAt))}</small>
                  <Link className="table-action" href={`/admin/incidencias/${encodeURIComponent(incident.code)}`}>Ver detalle</Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="empty-results" role="status">
            <Search size={24} aria-hidden="true" />
            <h3>No hay coincidencias</h3>
            <p>Prueba con otros criterios o limpia los filtros para ver todas las incidencias.</p>
            <button className="button secondary compact-button" type="button" onClick={clearFilters}>
              Limpiar filtros
            </button>
          </div>
        )}
        </>)}
      </section>
    </div>
  );
}
