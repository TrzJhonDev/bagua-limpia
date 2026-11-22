"use client";

import { FlaskConical, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { describePois, formatProbability, isRiskLevel, rankSectors, riskLabels, type RiskLevel } from "./admin-prediction-state";

type SectorRow = {
  id: string;
  name: string;
  code: string | null;
  isSynthetic: boolean;
  note: string | null;
  poiCounts: { mercado: number; hospital: number; terminal: number; colegio: number };
  pois: { name: string; kind: string }[];
  total: number;
  last90Days: number;
  open: number;
  riskLevel: RiskLevel | null;
  probability: number | null;
};
type SortKey = "risk" | "total" | "open" | "name";

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const sortLabels: Record<SortKey, string> = { risk: "Mayor riesgo", total: "Más incidencias", open: "Más abiertas", name: "Nombre" };

async function readError(response: Response) {
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  return Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible consultar los sectores.";
}

export function AdminSectors() {
  const [sectors, setSectors] = useState<SectorRow[] | null>(null);
  const [error, setError] = useState("");
  const [sort, setSort] = useState<SortKey>("risk");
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
      setError(cause instanceof Error ? cause.message : "No fue posible consultar los sectores.");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const sorted = useMemo(() => {
    const rows = sectors ?? [];
    if (sort === "risk") return rankSectors(rows.map((row) => ({ ...row, history: [row.last90Days] })));
    if (sort === "name") return [...rows].sort((a, b) => a.name.localeCompare(b.name, "es"));
    return [...rows].sort((a, b) => (sort === "total" ? b.total - a.total : b.open - a.open) || a.name.localeCompare(b.name, "es"));
  }, [sectors, sort]);

  if (error) {
    return (
      <div className="report-card" role="alert">
        <h2>No se pudo cargar</h2>
        <p className="report-note">{error}</p>
        <button className="compact-button" type="button" onClick={() => void load()}><RefreshCw aria-hidden="true" size={16} /> Reintentar</button>
      </div>
    );
  }
  if (!sectors) return <p className="report-empty" role="status">Cargando sectores…</p>;
  if (sectors.length === 0) {
    return <div className="report-card"><h2>Aún no hay sectores</h2><p className="report-note">Los sectores de análisis se crean con el script de datos de predicción (<code>db:seed:prediccion</code>).</p></div>;
  }

  const synthetic = sectors.some((sector) => sector.isSynthetic);
  const totalOpen = sectors.reduce((sum, sector) => sum + sector.open, 0);

  return (
    <div className="report-body">
      {synthetic ? <p className="pred-synthetic"><FlaskConical aria-hidden="true" size={18} /><span><strong>Sectores de demostración.</strong> Son sectores de análisis recortados al límite de la ciudad de Bagua, con puntos de interés de OpenStreetMap; no son límites administrativos.</span></p> : null}
      <div className="report-tiles">
        <div className="report-tile"><span>Sectores</span><strong>{sectors.length}</strong></div>
        <div className="report-tile"><span>Incidencias abiertas</span><strong>{totalOpen}</strong><small>En todos los sectores</small></div>
        <div className="report-tile"><span>Con mercado, hospital o terminal</span><strong>{sectors.filter((sector) => sector.poiCounts.mercado + sector.poiCounts.hospital + sector.poiCounts.terminal > 0).length}</strong><small>Suelen acumular más residuos</small></div>
      </div>
      <div className="admin-map-chips" role="group" aria-label="Ordenar sectores">
        {(Object.keys(sortLabels) as SortKey[]).map((key) => <button key={key} type="button" className={`admin-map-chip${sort === key ? " is-active" : ""}`} aria-pressed={sort === key} onClick={() => setSort(key)}>{sortLabels[key]}</button>)}
      </div>
      <ul className="pred-sector-list">
        {sorted.map((sector) => {
          const expanded = openId === sector.id;
          return (
            <li key={sector.id} className="report-card pred-sector">
              <div className="pred-sector-head">
                <div>
                  <h2>{sector.name}{sector.isSynthetic ? <span className="pred-synthetic-tag">sintético</span> : null}</h2>
                  <p className="report-note">{describePois(sector.poiCounts)}</p>
                </div>
                {sector.riskLevel ? <span className={`pred-badge pred-badge-${sector.riskLevel.toLowerCase()}`}>{riskLabels[sector.riskLevel]} · {formatProbability(sector.probability)}</span> : null}
              </div>
              <dl className="pred-sector-stats">
                <div><dt>Total</dt><dd>{sector.total}</dd></div>
                <div><dt>Últimos 90 días</dt><dd>{sector.last90Days}</dd></div>
                <div><dt>Abiertas</dt><dd>{sector.open}</dd></div>
              </dl>
              {sector.pois.length > 0 ? (
                <>
                  <button className="compact-button" type="button" aria-expanded={expanded} onClick={() => setOpenId(expanded ? null : sector.id)}>{expanded ? "Ocultar puntos de interés" : "Ver puntos de interés"}</button>
                  {expanded ? <ul className="pred-poi-list">{sector.pois.map((poi) => <li key={poi.name}>{poi.name} <small>({poi.kind})</small></li>)}</ul> : null}
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="report-note">Puntos de interés: © colaboradores de OpenStreetMap (ODbL).</p>
    </div>
  );
}
