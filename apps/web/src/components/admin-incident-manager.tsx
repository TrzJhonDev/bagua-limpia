"use client";

import { AlertCircle, ClipboardList, RefreshCw, Search, X } from "lucide-react";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";

type IncidentStatus = "REPORTED" | "VERIFIED" | "IN_PROGRESS" | "RESOLVED" | "REJECTED" | "REOPENED";
type IncidentRow = {
  code: string;
  status: IncidentStatus;
  category: { id: string; name: string };
  sector: string | null;
  isSynthetic: boolean;
  locationLabel: string;
  createdAt: string;
  updatedAt: string;
};
type Category = { id: string; name: string };

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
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

async function readError(response: Response) {
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  return Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible consultar las incidencias.";
}

export function AdminIncidentManager() {
  const [incidents, setIncidents] = useState<IncidentRow[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState("");
  const [draftSearch, setDraftSearch] = useState("");
  const [draftStatus, setDraftStatus] = useState("");
  const [draftCategory, setDraftCategory] = useState("");
  const [filters, setFilters] = useState({ search: "", status: "", categoryId: "" });
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async () => {
    setIncidents(null);
    setError("");
    const query = new URLSearchParams();
    if (filters.search) query.set("search", filters.search);
    if (filters.status) query.set("status", filters.status);
    if (filters.categoryId) query.set("categoryId", filters.categoryId);
    try {
      const response = await fetch(`${apiUrl}/admin/incidents${query.size ? `?${query}` : ""}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) throw new Error(await readError(response));
      const body = await response.json() as { incidents: IncidentRow[]; categories: Category[] };
      setIncidents(body.incidents);
      setCategories(body.categories);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible consultar las incidencias.");
      setIncidents([]);
    }
  }, [attempt, filters]);

  useEffect(() => { void load(); }, [load]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFilters({ search: draftSearch.trim(), status: draftStatus, categoryId: draftCategory });
  }

  function clearFilters() {
    setDraftSearch("");
    setDraftStatus("");
    setDraftCategory("");
    setFilters({ search: "", status: "", categoryId: "" });
  }

  return (
    <div className="admin-incident-manager">
      <form className="filters-panel admin-incident-filters" role="search" onSubmit={applyFilters}>
        <div className="filter-field filter-search">
          <label htmlFor="admin-incident-search">Código público</label>
          <div className="input-with-icon">
            <Search size={18} aria-hidden="true" />
            <input id="admin-incident-search" value={draftSearch} onChange={(event) => setDraftSearch(event.target.value)} maxLength={30} placeholder="BL-L-2026-…" />
          </div>
        </div>
        <div className="filter-field">
          <label htmlFor="admin-incident-status">Estado</label>
          <select id="admin-incident-status" value={draftStatus} onChange={(event) => setDraftStatus(event.target.value)}>
            <option value="">Todos</option>
            {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="filter-field">
          <label htmlFor="admin-incident-category">Categoría</label>
          <select id="admin-incident-category" value={draftCategory} onChange={(event) => setDraftCategory(event.target.value)}>
            <option value="">Todas</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </div>
        <button className="button primary compact-button" type="submit">Aplicar filtros</button>
        {filters.search || filters.status || filters.categoryId ? (
          <button className="button secondary compact-button" type="button" onClick={clearFilters}><X size={17} aria-hidden="true" /> Limpiar</button>
        ) : null}
      </form>

      {incidents === null ? <p className="dashboard-empty-copy" role="status">Cargando incidencias municipales…</p> : null}
      {error ? (
        <div className="empty-results dashboard-error" role="alert">
          <AlertCircle size={24} aria-hidden="true" />
          <h2>No se pudo cargar la bandeja</h2><p>{error}</p>
          <button className="button secondary compact-button" type="button" onClick={() => setAttempt((value) => value + 1)}><RefreshCw size={17} aria-hidden="true" /> Reintentar</button>
        </div>
      ) : null}
      {!error && incidents?.length === 0 ? (
        <div className="empty-results" role="status">
          <ClipboardList size={24} aria-hidden="true" />
          <h2>No hay incidencias para estos filtros</h2><p>No se inventaron datos para completar esta bandeja.</p>
        </div>
      ) : null}
      {!error && incidents && incidents.length > 0 ? (
        <>
          <p className="result-count" aria-live="polite">{incidents.length} resultado{incidents.length === 1 ? "" : "s"}</p>
          <div className="incident-table-wrap">
            <table className="incident-table">
              <caption className="sr-only">Incidencias municipales filtradas</caption>
              <thead><tr><th>Código</th><th>Categoría</th><th>Registro</th><th>Estado</th><th>Acción</th></tr></thead>
              <tbody>{incidents.map((incident) => (
                <tr key={incident.code}>
                  <td><strong>{incident.code}</strong>{incident.isSynthetic ? <small>Prueba local</small> : null}</td>
                  <td><span className="incident-category">{incident.category.name}</span><small>{incident.locationLabel}</small></td>
                  <td>{dateFormatter.format(new Date(incident.createdAt))}</td>
                  <td><span className={`status-badge status-${incident.status.toLowerCase()}`}>{statusLabels[incident.status]}</span></td>
                  <td><Link className="table-action" href={`/admin/incidencias/${encodeURIComponent(incident.code)}`}>Gestionar</Link></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <ul className="incident-mobile-list" aria-label="Incidencias municipales filtradas">
            {incidents.map((incident) => (
              <li className="mobile-incident" key={incident.code}>
                <div className="mobile-incident-head"><strong>{incident.code}</strong><span className={`status-badge status-${incident.status.toLowerCase()}`}>{statusLabels[incident.status]}</span></div>
                <p>{incident.category.name}</p><span>{incident.locationLabel}</span>
                <small>{dateFormatter.format(new Date(incident.createdAt))}</small>
                <Link className="table-action" href={`/admin/incidencias/${encodeURIComponent(incident.code)}`}>Gestionar</Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
