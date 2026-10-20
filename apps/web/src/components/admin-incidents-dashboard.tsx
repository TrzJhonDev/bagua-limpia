"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  ListFilter,
  Search,
  X
} from "lucide-react";
import { useMemo, useState } from "react";

type IncidentStatus = "reported" | "in_progress" | "resolved";

type Incident = {
  id: string;
  code: string;
  reportedAt: string;
  dateLabel: string;
  category: string;
  location: string;
  status: IncidentStatus;
};

const syntheticIncidents: Incident[] = [
  {
    id: "demo-1",
    code: "BL-2026-000128",
    reportedAt: "2026-10-14",
    dateLabel: "14 oct, 09:42",
    category: "Acumulación de residuos",
    location: "Sector Centro · referencia sintética",
    status: "reported"
  },
  {
    id: "demo-2",
    code: "BL-2026-000127",
    reportedAt: "2026-10-14",
    dateLabel: "14 oct, 08:16",
    category: "Contenedor lleno",
    location: "Zona Mercado · referencia sintética",
    status: "in_progress"
  },
  {
    id: "demo-3",
    code: "BL-2026-000126",
    reportedAt: "2026-10-13",
    dateLabel: "13 oct, 16:30",
    category: "Residuos en la vía pública",
    location: "Sector Norte · referencia sintética",
    status: "resolved"
  },
  {
    id: "demo-4",
    code: "BL-2026-000125",
    reportedAt: "2026-10-13",
    dateLabel: "13 oct, 11:05",
    category: "Acumulación de residuos",
    location: "Sector Sur · referencia sintética",
    status: "in_progress"
  },
  {
    id: "demo-5",
    code: "BL-2026-000124",
    reportedAt: "2026-10-12",
    dateLabel: "12 oct, 15:21",
    category: "Contenedor lleno",
    location: "Sector Este · referencia sintética",
    status: "reported"
  },
  {
    id: "demo-6",
    code: "BL-2026-000123",
    reportedAt: "2026-10-11",
    dateLabel: "11 oct, 10:48",
    category: "Residuos en la vía pública",
    location: "Sector Oeste · referencia sintética",
    status: "resolved"
  }
];

const statusLabels: Record<IncidentStatus, string> = {
  reported: "Reportada",
  in_progress: "En proceso",
  resolved: "Resuelta"
};

const categories = Array.from(new Set(syntheticIncidents.map((incident) => incident.category)));

function StatusBadge({ status }: { status: IncidentStatus }) {
  return <span className={`status-badge status-${status}`}>{statusLabels[status]}</span>;
}

export function AdminIncidentsDashboard() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<IncidentStatus | "all">("all");
  const [category, setCategory] = useState("all");
  const [dateFrom, setDateFrom] = useState("");

  const filteredIncidents = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase("es");

    return syntheticIncidents.filter((incident) => {
      const matchesSearch =
        !normalizedSearch ||
        [incident.code, incident.category, incident.location]
          .join(" ")
          .toLocaleLowerCase("es")
          .includes(normalizedSearch);
      const matchesStatus = status === "all" || incident.status === status;
      const matchesCategory = category === "all" || incident.category === category;
      const matchesDate = !dateFrom || incident.reportedAt >= dateFrom;

      return matchesSearch && matchesStatus && matchesCategory && matchesDate;
    });
  }, [category, dateFrom, search, status]);

  const metrics = [
    { label: "Incidencias", value: syntheticIncidents.length, icon: ListFilter, tone: "neutral" },
    {
      label: "Reportadas",
      value: syntheticIncidents.filter((incident) => incident.status === "reported").length,
      icon: AlertTriangle,
      tone: "amber"
    },
    {
      label: "En proceso",
      value: syntheticIncidents.filter((incident) => incident.status === "in_progress").length,
      icon: Clock3,
      tone: "violet"
    },
    {
      label: "Resueltas",
      value: syntheticIncidents.filter((incident) => incident.status === "resolved").length,
      icon: CheckCircle2,
      tone: "green"
    }
  ] as const;

  const hasActiveFilters = Boolean(search || dateFrom || status !== "all" || category !== "all");

  function clearFilters() {
    setSearch("");
    setStatus("all");
    setCategory("all");
    setDateFrom("");
  }

  return (
    <div className="admin-dashboard-content">
      <section aria-labelledby="metrics-heading">
        <div className="section-heading-row">
          <div>
            <p className="kicker">Resumen operativo</p>
            <h2 id="metrics-heading">Estado de incidencias</h2>
          </div>
          <span className="demo-badge">Datos sintéticos</span>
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

        <form className="filters-panel" role="search" onSubmit={(event) => event.preventDefault()}>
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
              <option value="reported">Reportada</option>
              <option value="in_progress">En proceso</option>
              <option value="resolved">Resuelta</option>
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
                <caption className="sr-only">Listado demostrativo de incidencias municipales</caption>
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
                        <small>{incident.location}</small>
                      </td>
                      <td>{incident.dateLabel}</td>
                      <td><StatusBadge status={incident.status} /></td>
                      <td>
                        <button className="table-action" type="button" disabled title="Disponible en una fase posterior">
                          Detalle pendiente
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="incident-mobile-list" aria-label="Listado demostrativo de incidencias">
              {filteredIncidents.map((incident) => (
                <li className="mobile-incident" key={incident.id}>
                  <div className="mobile-incident-head">
                    <strong>{incident.code}</strong>
                    <StatusBadge status={incident.status} />
                  </div>
                  <p>{incident.category}</p>
                  <span>{incident.location}</span>
                  <small>{incident.dateLabel}</small>
                  <button className="table-action" type="button" disabled title="Disponible en una fase posterior">
                    Detalle pendiente
                  </button>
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
      </section>
    </div>
  );
}
