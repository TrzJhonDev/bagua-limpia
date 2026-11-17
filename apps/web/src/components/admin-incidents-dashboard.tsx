"use client";

import { AlertCircle, ListFilter, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import Link from "next/link";
import { attentionItems, categoryBars, statusShares, statusSummaryText } from "./admin-dashboard-state";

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
          <p>{error ?? "El servicio no está disponible temporalmente."}</p>
        </div>
      </div>
    );
  }

  const shares = statusShares(summary.byStatus, summary.total);
  const attention = attentionItems({ byStatus: summary.byStatus, pendingConfirmation: summary.pendingConfirmation, canManage: showPendingConfirmation });
  const bars = categoryBars(summary.categories);

  return (
    <div className="admin-dashboard-content">
      <div className="ops-top">
        <section className="ops-panel" aria-labelledby="status-heading">
          <h2 id="status-heading">Estado de las incidencias</h2>
          <p className="ops-total">
            <strong>{summary.total}</strong>
            <span>{summary.total === 1 ? "incidencia registrada" : "incidencias registradas"}</span>
          </p>
          {summary.total > 0 ? (
            <>
              <div className="ops-bar" role="img" aria-label={statusSummaryText(shares, summary.total)}>
                {shares.filter((share) => share.count > 0).map((share) => (
                  <span key={share.status} className={`seg seg-${share.status.toLowerCase()}`} style={{ flexGrow: share.count }} title={`${share.label}: ${share.count}`} />
                ))}
              </div>
              <ul className="ops-legend">
                {shares.map((share) => (
                  <li key={share.status}>
                    <i className={`seg seg-${share.status.toLowerCase()}`} aria-hidden="true" />
                    <span>{share.label}</span>
                    <strong>{share.count}</strong>
                    <small>{share.percent} %</small>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="dashboard-empty-copy">Los contadores aparecerán cuando se registre la primera incidencia.</p>
          )}
        </section>

        <section className="ops-panel ops-attention" aria-labelledby="attention-heading">
          <h2 id="attention-heading">Requiere atención</h2>
          {attention.length > 0 ? (
            <ul>
              {attention.map((item) => (
                <li key={item.key}>
                  <strong className="ops-count">{item.count}</strong>
                  <span><b>{item.label}</b><small>{item.hint}</small></span>
                  <Link className="ops-link" href={item.href}><span>{item.action}</span><span className="cta-arrow" aria-hidden="true" /></Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ops-clear">
              <span className="ops-clear-mark" aria-hidden="true" />
              <span><b>Todo al día.</b> No hay incidencias esperando una acción.</span>
            </p>
          )}
        </section>
      </div>

      <section className="ops-panel" aria-labelledby="categories-heading">
        <h2 id="categories-heading">Por categoría</h2>
        {bars.length > 0 ? (
          <ul className="report-bars">
            {bars.map((bar) => (
              <li key={bar.id}>
                <div className="report-bar-head"><span>{bar.name}</span><strong>{bar.count}</strong></div>
                <div className="report-bar-track" role="presentation"><span style={{ width: `${bar.share}%` }} /></div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="dashboard-empty-copy">Todavía no hay incidencias para distribuir por categoría.</p>
        )}
      </section>

      <section className="incidents-section" aria-labelledby="incidents-heading">
        <div className="section-heading-row">
          <div>
            <h2 id="incidents-heading">Incidencias recientes</h2>
          </div>
          <div className="ops-heading-actions">
            <span className="result-count" aria-live="polite">
              {filteredIncidents.length} resultado{filteredIncidents.length === 1 ? "" : "s"}
            </span>
            <Link className="button secondary compact-button" href="/admin/incidencias">
              Abrir gestión completa
            </Link>
          </div>
        </div>

        {summary.total === 0 ? (
          <div className="empty-results" role="status">
            <ListFilter size={24} aria-hidden="true" />
            <h3>Todavía no hay incidencias registradas</h3>
            <p>Los contadores se actualizarán cuando se registre la primera incidencia.</p>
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
                <caption className="sr-only">Incidencias municipales recientes</caption>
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
