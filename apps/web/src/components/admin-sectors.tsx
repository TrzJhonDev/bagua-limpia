"use client";

import { FlaskConical, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { describePois, formatProbability, incidentStatusLabels, isRiskLevel, matchesZone, rankSectors, riskLabels, type RiskLevel } from "./admin-prediction-state";

type Place = { blockCode: string | null; label: string; total: number; open: number; incidents: { code: string; status: string; createdAt: string; open: boolean }[] };
type SectorRow = {
  id: string;
  name: string;
  code: string | null;
  isSynthetic: boolean;
  note: string | null;
  poiCounts: { mercado: number; hospital: number; terminal: number; colegio: number };
  pois: { name: string; kind: string }[];
  blockCount: number;
  total: number;
  last90Days: number;
  open: number;
  places: Place[];
  riskLevel: RiskLevel | null;
  probability: number | null;
};
type SortKey = "open" | "risk" | "total" | "name";

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const sortLabels: Record<SortKey, string> = { open: "Más abiertas", risk: "Mayor riesgo", total: "Más incidencias", name: "Número de zona" };
const dayFormatter = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Lima" });
const PAGE = 12;
const CODES_PER_PLACE = 6;

async function readError(response: Response) {
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  return Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible consultar las zonas.";
}

function PlaceList({ places }: { places: Place[] }) {
  return (
    <ul className="pred-places">
      {places.map((place) => (
        <li key={place.blockCode ?? place.label}>
          <strong>{place.label}</strong>
          <small className="report-note">{place.total} {place.total === 1 ? "incidencia" : "incidencias"}{place.open > 0 ? ` · ${place.open} sin resolver` : ""}</small>
          <span className="pred-place-codes">
            {place.incidents.slice(0, CODES_PER_PLACE).map((incident) => (
              <Link key={incident.code} href={`/admin/incidencias/${encodeURIComponent(incident.code)}`}>
                {incident.code} <small>{incidentStatusLabels[incident.status] ?? incident.status} · {dayFormatter.format(new Date(incident.createdAt))}</small>
              </Link>
            ))}
            {place.incidents.length > CODES_PER_PLACE ? <small className="report-note">y {place.incidents.length - CODES_PER_PLACE} más</small> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function AdminSectors() {
  const [sectors, setSectors] = useState<SectorRow[] | null>(null);
  const [error, setError] = useState("");
  const [sort, setSort] = useState<SortKey>("open");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setError("");
    try {
      const response = await fetch(`${apiUrl}/admin/predictions/sectors`, { credentials: "include", cache: "no-store", signal });
      if (!response.ok) throw new Error(await readError(response));
      const body = await response.json() as { sectors: SectorRow[] };
      setSectors(body.sectors.map((sector) => ({ ...sector, riskLevel: isRiskLevel(sector.riskLevel) ? sector.riskLevel : null })));
    } catch (cause) {
      if (signal?.aborted) return;
      setError(cause instanceof Error ? cause.message : "No fue posible consultar las zonas.");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const sorted = useMemo(() => {
    const rows = (sectors ?? []).filter((sector) => matchesZone(sector, query));
    if (sort === "risk") return rankSectors(rows.map((row) => ({ ...row, history: [row.last90Days] })));
    if (sort === "name") return [...rows].sort((a, b) => a.name.localeCompare(b.name, "es"));
    return [...rows].sort((a, b) => (sort === "total" ? b.total - a.total : b.open - a.open) || a.name.localeCompare(b.name, "es"));
  }, [sectors, sort, query]);

  if (error) {
    return (
      <div className="report-card" role="alert">
        <h2>No se pudo cargar</h2>
        <p className="report-note">{error}</p>
        <button className="button secondary compact-button" type="button" onClick={() => void load()}><RefreshCw aria-hidden="true" size={16} /> Reintentar</button>
      </div>
    );
  }
  if (!sectors) return <p className="report-empty" role="status">Cargando zonas…</p>;
  if (sectors.length === 0) {
    return <div className="report-card"><h2>Aún no hay zonas</h2><p className="report-note">Las zonas de análisis se crean con el script de datos de predicción (<code>db:seed:prediccion</code>).</p></div>;
  }

  const synthetic = sectors.some((sector) => sector.isSynthetic);
  const totalOpen = sectors.reduce((sum, sector) => sum + sector.open, 0);
  const totalBlocks = sectors.reduce((sum, sector) => sum + sector.blockCount, 0);

  return (
    <div className="report-body">
      {synthetic ? <p className="pred-synthetic"><FlaskConical aria-hidden="true" size={18} /><span><strong>Datos de demostración.</strong> Las zonas agrupan cuadras vecinas de la ciudad de Bagua, trazadas con las calles de OpenStreetMap; no son límites administrativos.</span></p> : null}
      <div className="report-tiles">
        <div className="report-tile"><span>Zonas</span><strong>{sectors.length}</strong><small>{totalBlocks} cuadras</small></div>
        <div className="report-tile"><span>Incidencias sin resolver</span><strong>{totalOpen}</strong><small>En todas las zonas</small></div>
        <div className="report-tile"><span>Zonas con pendientes</span><strong>{sectors.filter((sector) => sector.open > 0).length}</strong><small>Tienen al menos una sin resolver</small></div>
      </div>
      <label className="pred-zone-search">
        Buscar por calle o número de zona
        <input type="search" value={query} placeholder="Ej.: Amazonas o 38" onChange={(event) => { setQuery(event.target.value); setShown(PAGE); }} />
      </label>
      <div className="admin-map-chips" role="group" aria-label="Ordenar zonas">
        {(Object.keys(sortLabels) as SortKey[]).map((key) => <button key={key} type="button" className={`admin-map-chip${sort === key ? " is-active" : ""}`} aria-pressed={sort === key} onClick={() => { setSort(key); setShown(PAGE); }}>{sortLabels[key]}</button>)}
      </div>
      {sorted.length === 0 ? <p className="report-empty" role="status">Ninguna zona coincide con «{query}».</p> : null}
      <ul className="pred-sector-list">
        {sorted.slice(0, shown).map((sector) => {
          const expanded = openId === sector.id;
          return (
            <li key={sector.id} className="report-card pred-sector">
              <div className="pred-sector-head">
                <div>
                  <h2>{sector.name}</h2>
                  <p className="report-note">{sector.blockCount} {sector.blockCount === 1 ? "cuadra" : "cuadras"} · {describePois(sector.poiCounts)}</p>
                </div>
                {sector.riskLevel ? <span className={`pred-badge pred-badge-${sector.riskLevel.toLowerCase()}`}>{riskLabels[sector.riskLevel]} · {formatProbability(sector.probability)}</span> : null}
              </div>
              <dl className="pred-sector-stats">
                <div><dt>Total</dt><dd>{sector.total}</dd></div>
                <div><dt>Últimos 90 días</dt><dd>{sector.last90Days}</dd></div>
                <div><dt>Sin resolver</dt><dd>{sector.open}</dd></div>
              </dl>
              {sector.places.length > 0 ? (
                <>
                  <button className="button secondary compact-button" type="button" aria-expanded={expanded} onClick={() => setOpenId(expanded ? null : sector.id)}>{expanded ? "Ocultar cuadras" : `Ver en qué cuadras (${sector.places.length})`}</button>
                  {expanded ? <PlaceList places={sector.places} /> : null}
                </>
              ) : <p className="report-note">Sin incidencias recientes ni pendientes.</p>}
              {expanded && sector.pois.length > 0 ? <p className="report-note">Puntos de interés: {sector.pois.map((poi) => poi.name).join(", ")}.</p> : null}
            </li>
          );
        })}
      </ul>
      {sorted.length > shown ? <button className="button secondary compact-button" type="button" onClick={() => setShown(shown + PAGE)}>Mostrar más zonas ({sorted.length - shown} restantes)</button> : null}
      <p className="report-note">Las listas por cuadra muestran las incidencias sin resolver y las de los últimos 90 días. Calles y puntos de interés: © colaboradores de OpenStreetMap (ODbL).</p>
    </div>
  );
}
