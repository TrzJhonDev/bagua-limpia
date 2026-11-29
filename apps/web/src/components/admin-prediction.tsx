"use client";

import { CheckCircle2, FlaskConical, Info, RefreshCw, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LayerGroup, Map as LeafletMap } from "leaflet";
import {
  explainSector,
  fitLabels,
  groupByPlace,
  incidentStatusLabels,
  formatMetric,
  formatProbability,
  generalizationLines,
  headlineSentence,
  isFitState,
  heatLevel,
  isRiskLevel,
  modelStatus,
  rankSectors,
  riskColors,
  riskCounts,
  reliabilityLines,
  riskLabels,
  shortWeekLabel,
  targetLabel,
  type PredictionSector,
  type RiskLevel,
} from "./admin-prediction-state";
import { AdminPredictionLearning, PredictionHowItWorks, type ModelDetail, type LearningMetrics } from "./admin-prediction-learning";
import { restrictMapToServiceArea, toLatLngBounds } from "./map-service-area";

type FeatureStatus = { available: boolean; effectiveMode: "disabled" | "descriptive" | "predictive"; message: string };
type ModelInfo = {
  id: string;
  version: string;
  algorithm: string;
  trainedFrom: string;
  trainedTo: string;
  createdAt: string;
  active: boolean;
  approvedAt: string | null;
  approvedBy: string | null;
  synthetic: boolean;
  chosenModel: string | null;
  threshold: number | null;
  baselinePrAuc: number | null;
  precision: number | null;
  recall: number | null;
  f1: number | null;
  prAuc: number | null;
  rocAuc: number | null;
};
type VersionInfo = Pick<ModelInfo, "id" | "version" | "algorithm" | "createdAt" | "active" | "approvedAt" | "f1" | "prAuc" | "synthetic">;
type Overview = {
  feature: FeatureStatus;
  serviceArea: { bounds: { south: number; west: number; north: number; east: number } };
  map: { tileUrl: string; attribution: string; maxZoom: number };
  weekKeys: string[];
  target: { start: string; end: string } | null;
  targetClosed: boolean;
  model: ModelInfo | null;
  versions: VersionInfo[];
  importance: { factor: string; importancia: number }[];
  metrics: {
    objective: string | null;
    warning: string | null;
    usedIncidents: number | null;
    partition: { entrenamiento: { filas: number; semanas: number }; validacion: { filas: number; semanas: number }; prueba: { filas: number; semanas: number; positivos: number } } | null;
    models: Record<string, ModelDetail> | null;
    randomForestSearch: LearningMetrics["randomForestSearch"];
    chosenName: string | null;
  } | null;
  sectors: PredictionSector[];
};
type Leaflet = typeof import("leaflet");

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const dateFormatter = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Lima" });
const dayFormatter = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short", timeZone: "America/Lima" });
const HEAT_ROWS = 15; // con 92 zonas la tabla completa se despliega a pedido

async function readError(response: Response) {
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  return Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible consultar el módulo de predicción.";
}

function RiskBadge({ level }: { level: RiskLevel | null }) {
  if (!level) return <span className="pred-badge pred-badge-none">Sin predicción</span>;
  return <span className={`pred-badge pred-badge-${level.toLowerCase()}`}>{riskLabels[level]}</span>;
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

function RiskMap({ overview, selectedId, onSelect }: { overview: Overview; selectedId: string | null; onSelect: (id: string) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const leafletRef = useRef<Leaflet | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let release: (() => void) | undefined;
    import("leaflet").then((L) => {
      if (cancelled || !container.current || mapRef.current) return;
      leafletRef.current = L;
      const bounds = toLatLngBounds(L, overview.serviceArea.bounds);
      const map = L.map(container.current, { zoomControl: true, attributionControl: true, maxZoom: overview.map.maxZoom, zoomSnap: 0.25, zoomDelta: 0.5 });
      L.tileLayer(overview.map.tileUrl, { attribution: overview.map.attribution, maxZoom: overview.map.maxZoom }).addTo(map);
      release = restrictMapToServiceArea(map, bounds);
      layerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      setReady(true);
    });
    return () => {
      cancelled = true;
      release?.();
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
      setReady(false);
    };
    // El mapa se crea una vez; las capas se redibujan en el efecto siguiente.
  }, []);

  useEffect(() => {
    const L = leafletRef.current;
    const layer = layerRef.current;
    if (!ready || !L || !layer) return;
    layer.clearLayers();
    // La zona elegida se dibuja al final para que su contorno y sus cuadras queden encima.
    const ordered = [...overview.sectors].sort((a, b) => Number(a.id === selectedId) - Number(b.id === selectedId));
    for (const sector of ordered) {
      if (sector.ring.length < 3) continue;
      const color = sector.riskLevel ? riskColors[sector.riskLevel] : "#8a9a90";
      const selected = sector.id === selectedId;
      const polygon = L.polygon(sector.ring, { color: selected ? "#173022" : "#33473a", weight: selected ? 3.5 : 1.2, fillColor: color, fillOpacity: selected ? 0.3 : sector.riskLevel ? 0.42 : 0.15 });
      const tip = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = sector.name;
      const detail = document.createElement("small");
      detail.textContent = sector.riskLevel ? ` · ${riskLabels[sector.riskLevel]} (${formatProbability(sector.probability)})` : " · sin predicción";
      tip.append(name, detail);
      polygon.bindTooltip(tip, { sticky: true });
      polygon.on("click", () => onSelect(sector.id));
      polygon.addTo(layer);
      for (const block of sector.blocks ?? []) {
        L.polygon(block.ring, { interactive: false, fill: false, color: selected ? "#173022" : "#ffffff", weight: selected ? 1.4 : 0.8, opacity: selected ? 0.9 : 0.75, dashArray: selected ? "4 3" : undefined }).addTo(layer);
      }
      if (sector.code) {
        L.marker(L.latLngBounds(sector.ring).getCenter(), {
          interactive: false,
          icon: L.divIcon({ className: "pred-map-code", html: `<span>${Number(sector.code)}</span>`, iconSize: [22, 16] }),
        }).addTo(layer);
      }
    }
    // Incidencias de las últimas 4 semanas: un punto por cada una, con su cuadra.
    for (const sector of ordered) {
      const selected = sector.id === selectedId;
      for (const incident of sector.recent ?? []) {
        const tip = document.createElement("div");
        const code = document.createElement("strong");
        code.textContent = incident.code;
        const detail = document.createElement("small");
        detail.textContent = ` · ${incidentStatusLabels[incident.status] ?? incident.status} · ${dayFormatter.format(new Date(incident.createdAt))}`;
        const place = document.createElement("div");
        place.textContent = incident.place;
        tip.append(code, detail, place);
        L.circleMarker([incident.latitude, incident.longitude], { radius: selected ? 6 : 3, color: "#ffffff", weight: selected ? 1.5 : 0.8, fillColor: "#4a120c", fillOpacity: 1 })
          .bindTooltip(tip)
          .on("click", () => onSelect(sector.id))
          .addTo(layer);
      }
    }
  }, [overview.sectors, selectedId, onSelect, ready]);

  // El mapa se acerca a la zona elegida y vuelve a mostrar toda la ciudad al soltarla.
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    const chosen = overview.sectors.find((sector) => sector.id === selectedId);
    const rings = chosen ? chosen.ring : overview.sectors.flatMap((sector) => sector.ring);
    if (rings.length > 0) map.fitBounds(L.latLngBounds(rings), { maxZoom: 17, padding: chosen ? [60, 60] : [8, 8] });
  }, [overview.sectors, selectedId, ready]);

  return <div ref={container} className="pred-map" role="application" aria-label="Mapa de riesgo por zona, con sus cuadras e incidencias" />;
}

function ZoneDetail({ sector, onClose }: { sector: PredictionSector; onClose: () => void }) {
  const places = groupByPlace(sector.recent ?? []);
  return (
    <div className="pred-detail" aria-live="polite">
      <div className="pred-detail-head">
        <h3>{sector.name}</h3>
        <button className="button secondary compact-button" type="button" onClick={onClose}>Ver toda la ciudad</button>
      </div>
      <p className="pred-detail-risk"><RiskBadge level={sector.riskLevel} /> {sector.probability !== null ? formatProbability(sector.probability) : null}</p>
      <ul>{explainSector(sector).map((reason) => <li key={reason}>{reason}</li>)}</ul>
      <h4>Dónde hubo incidencias (últimas 4 semanas)</h4>
      {places.length === 0 ? <p className="report-note">Ninguna en este periodo.</p> : (
        <ul className="pred-places">
          {places.map(({ place, items }) => (
            <li key={place}>
              <strong>{place}</strong>
              <span className="pred-place-codes">
                {items.map((incident) => (
                  <Link key={incident.code} href={`/admin/incidencias/${encodeURIComponent(incident.code)}`}>
                    {incident.code} <small>{incidentStatusLabels[incident.status] ?? incident.status} · {dayFormatter.format(new Date(incident.createdAt))}</small>
                  </Link>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function HeatTable({ sectors, weekKeys, target, selectedId, onSelect }: { sectors: PredictionSector[]; weekKeys: string[]; target: string; selectedId: string | null; onSelect: (id: string) => void }) {
  const max = Math.max(0, ...sectors.flatMap((sector) => sector.history));
  const [all, setAll] = useState(false);
  const rows = all ? sectors : sectors.filter((sector, index) => index < HEAT_ROWS || sector.id === selectedId);
  return (
    <div className="report-table-wrap">
      <table className="pred-heat">
        <caption className="sr-only">Incidencias por zona y semana, y riesgo para la semana siguiente</caption>
        <thead>
          <tr>
            <th scope="col">Zona</th>
            {weekKeys.map((week) => <th key={week} scope="col">{shortWeekLabel(week)}</th>)}
            <th scope="col" className="pred-heat-next">Próxima semana<small>{target}</small></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((sector) => (
            <tr key={sector.id} className={sector.id === selectedId ? "pred-heat-selected" : undefined} onClick={() => onSelect(sector.id)}>
              <th scope="row">{sector.name}</th>
              {sector.history.map((count, index) => <td key={weekKeys[index]} className={`pred-heat-cell pred-heat-${heatLevel(count, max)}`}>{count > 0 ? count : ""}</td>)}
              <td className="pred-heat-next"><RiskBadge level={sector.riskLevel} /><span>{formatProbability(sector.probability)}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="report-legend"><span>Cada celda cuenta incidencias registradas en esa semana (máximo: {max}).</span></p>
      {sectors.length > HEAT_ROWS ? <button className="button secondary compact-button" type="button" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Mostrar menos" : `Ver las ${sectors.length} zonas`}</button> : null}
    </div>
  );
}

export function AdminPrediction({ canApprove }: { canApprove: boolean }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modelId, setModelId] = useState("");
  const [approving, setApproving] = useState(false);
  const [notice, setNotice] = useState("");
  const [techOpen, setTechOpen] = useState(false);

  const load = useCallback(async (requested: string, signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const query = requested ? `?modelId=${encodeURIComponent(requested)}` : "";
      const response = await fetch(`${apiUrl}/admin/predictions/overview${query}`, { credentials: "include", cache: "no-store", signal });
      if (!response.ok) throw new Error(await readError(response));
      const body = await response.json() as Overview;
      body.sectors = body.sectors.map((sector) => ({ ...sector, riskLevel: isRiskLevel(sector.riskLevel) ? sector.riskLevel : null }));
      setOverview(body);
    } catch (cause) {
      if (signal?.aborted) return;
      setOverview(null);
      setError(cause instanceof Error ? cause.message : "No fue posible consultar el módulo de predicción.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(modelId, controller.signal);
    return () => controller.abort();
  }, [load, modelId]);

  async function approve(id: string) {
    if (!window.confirm("¿Activar esta versión del modelo? Las predicciones de esta versión pasarán a ser las vigentes y quedará registrado quién la aprobó.")) return;
    setApproving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${apiUrl}/admin/predictions/models/${id}/approve`, { method: "POST", credentials: "include" });
      if (!response.ok) throw new Error(await readError(response));
      setNotice("La versión quedó activa.");
      await load(modelId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible activar la versión.");
    } finally {
      setApproving(false);
    }
  }

  const ranked = useMemo(() => (overview ? rankSectors(overview.sectors) : []), [overview]);
  const counts = useMemo(() => riskCounts(overview?.sectors ?? []), [overview]);
  const handleSelect = useCallback((id: string) => setSelectedId((current) => (current === id ? null : id)), []);

  if (loading && !overview) return <p className="report-empty" role="status">Cargando análisis…</p>;
  if (error && !overview) {
    return (
      <div className="report-card" role="alert">
        <h2>No se pudo cargar</h2>
        <p className="report-note">{error}</p>
        <button className="button secondary compact-button" type="button" onClick={() => void load(modelId)}><RefreshCw aria-hidden="true" size={16} /> Reintentar</button>
      </div>
    );
  }
  if (!overview) return null;

  if (!overview.feature.available) {
    return (
      <div className="report-card pred-off">
        <ShieldAlert aria-hidden="true" />
        <h2>El análisis predictivo está desactivado</h2>
        <p className="report-note">{overview.feature.message} Mientras tanto, el seguimiento de incidencias y los reportes funcionan con normalidad.</p>
        <p className="report-note">{canApprove ? <>Puedes activarlo en <Link href="/admin/configuracion">Configuración</Link>, registrando la autorización institucional y el motivo.</> : "Solo la administración puede activarlo desde Configuración."}</p>
      </div>
    );
  }

  const { model } = overview;
  const status = modelStatus(model);
  const selected = overview.sectors.find((sector) => sector.id === selectedId) ?? null;
  const metrics = overview.metrics;
  const modelNames = metrics?.models ? Object.keys(metrics.models).filter((name) => !metrics.models?.[name]?.referencia) : [];
  const maxImportance = Math.max(0, ...overview.importance.map((item) => item.importancia));
  const targetText = targetLabel(overview.target);
  const predictive = overview.feature.effectiveMode === "predictive";
  const chosen = metrics?.chosenName ? metrics.models?.[metrics.chosenName] : undefined;
  const flagged = ranked.filter((sector) => sector.probability !== null && sector.riskLevel && sector.riskLevel !== "BAJO");
  const spotlight = (flagged.length > 0 ? flagged : ranked.filter((sector) => sector.probability !== null)).slice(0, 3);
  const trustLines = chosen ? reliabilityLines(chosen.prueba) : [];
  const generalization = generalizationLines(chosen?.validacion_cruzada, model?.baselinePrAuc ?? null);
  const fit = chosen?.diagnostico && isFitState(chosen.diagnostico.estado) ? fitLabels[chosen.diagnostico.estado] : null;

  return (
    <div className="report-body" aria-busy={loading}>
      {model?.synthetic || !model ? (
        <p className="pred-synthetic"><FlaskConical aria-hidden="true" size={18} /><span><strong>Datos de demostración.</strong> {metrics?.warning ?? "Las incidencias y las zonas son de demostración: el modelo solo aprende las reglas con que se generaron, no el comportamiento real de Bagua."}</span></p>
      ) : null}
      {error ? <p className="admin-map-note-warning" role="alert">{error}</p> : null}
      {notice ? <p className="pred-notice" role="status"><CheckCircle2 aria-hidden="true" size={16} /> {notice}</p> : null}

      {!predictive ? (
        <div className="report-card"><h2>Modo descriptivo</h2><p className="report-note">Solo se muestra lo ocurrido en las últimas semanas. Las probabilidades se habilitan con el modo predictivo.</p></div>
      ) : !model ? (
        <div className="report-card">
          <h2>Aún no hay un modelo entrenado</h2>
          <p className="report-note">Entrena una versión con las incidencias registradas; quedará pendiente hasta que la administración la apruebe.</p>
          <pre className="pred-command">services/prediction/.venv/Scripts/python services/prediction/src/train.py</pre>
        </div>
      ) : (
        <>
          <section className="report-card pred-hero" aria-labelledby="pred-hero-title">
            <div className="pred-model-head">
              <div>
                <h2 id="pred-hero-title">¿Qué zona necesita más atención del {targetText}?</h2>
                <p className="pred-hero-lead">{headlineSentence(ranked, targetText)}</p>
              </div>
              <span className={`pred-status pred-status-${status.tone}`}>{status.label}</span>
            </div>
            <ol className="pred-top">
              {spotlight.map((sector, index) => (
                <li key={sector.id} className={`pred-top-card pred-top-${(sector.riskLevel ?? "BAJO").toLowerCase()}`}>
                  <span className="pred-top-rank" aria-hidden="true">{index + 1}</span>
                  <div className="pred-top-body">
                    <p className="pred-top-title"><button type="button" className="pred-top-name" onClick={() => handleSelect(sector.id)}>{sector.name}</button><RiskBadge level={sector.riskLevel} /></p>
                    <p className="pred-top-prob">{formatProbability(sector.probability)} de probabilidad de que haya al menos una incidencia</p>
                    <ul>{explainSector(sector).map((reason) => <li key={reason}>{reason}</li>)}</ul>
                    {sector.actual !== null && sector.actual !== undefined ? <small>{overview.targetClosed ? "Ocurrió" : "Hasta ahora"}: {sector.actual} {sector.actual === 1 ? "incidencia" : "incidencias"} en esta semana.</small> : null}
                  </div>
                </li>
              ))}
            </ol>
            <p className="report-note"><strong>Cómo leerlo:</strong> «probabilidad alta» es más probable que sí a que no (50 % o más); «media» supera el umbral de alerta del modelo; «baja» está por debajo. Es una guía para planificar rutas y recursos: la decisión final es de supervisión.</p>
            {!model.active ? (
              canApprove ? (
                <div className="pred-approve">
                  <p className="report-note">Esta versión del modelo aún no está aprobada. Revisa «¿Qué tan confiable es?» y, si te parece adecuada, actívala.</p>
                  <button className="button" type="button" disabled={approving} onClick={() => void approve(model.id)}>{approving ? "Activando…" : "Aprobar y activar"}</button>
                </div>
              ) : <p className="report-note">Esta versión está pendiente: solo la administración puede aprobarla y activarla.</p>
            ) : <p className="report-note">Versión aprobada por {model.approvedBy ?? "administración"} el {model.approvedAt ? dateFormatter.format(new Date(model.approvedAt)) : "—"}.</p>}
          </section>

          <div className="report-tiles">
            <Tile label="Probabilidad alta" value={String(counts.ALTO)} hint="Zonas donde es más probable que sí" tone={counts.ALTO > 0 ? "warn" : undefined} />
            <Tile label="Probabilidad media" value={String(counts.MEDIO)} hint="Zonas en alerta" />
            <Tile label="Probabilidad baja" value={String(counts.BAJO)} hint="Sin alerta esta semana" tone="good" />
          </div>
        </>
      )}

      <div className="pred-split">
        <section className="report-card" aria-labelledby="pred-map-title">
          <h2 id="pred-map-title">Mapa de Bagua por zonas y cuadras</h2>
          <RiskMap overview={overview} selectedId={selectedId} onSelect={handleSelect} />
          <p className="report-legend">
            {(["ALTO", "MEDIO", "BAJO"] as RiskLevel[]).map((level) => <span key={level}><i className="report-swatch" style={{ background: riskColors[level] }} /> {riskLabels[level]}</span>)}
            <small>Toca una zona para acercarte y ver en qué cuadras hubo incidencias. Los puntos son las de las últimas 4 semanas. Las líneas blancas separan cuadras; las zonas no son límites administrativos.</small>
          </p>
        </section>

        <section className="report-card" aria-labelledby="pred-rank-title">
          {selected ? <ZoneDetail sector={selected} onClose={() => setSelectedId(null)} /> : null}
          <h2 id="pred-rank-title">{predictive ? "Las 8 zonas más probables" : "Zonas con más actividad"}</h2>
          <ol className="pred-rank">
            {ranked.slice(0, 8).map((sector) => (
              <li key={sector.id}>
                <button type="button" className={sector.id === selectedId ? "pred-rank-item pred-rank-selected" : "pred-rank-item"} onClick={() => handleSelect(sector.id)} aria-pressed={sector.id === selectedId}>
                  <span className="pred-rank-head"><strong>{sector.name}</strong><RiskBadge level={sector.riskLevel} /></span>
                  {sector.probability !== null ? (
                    <span className="report-bar-track" role="presentation"><span style={{ width: `${Math.round(sector.probability * 100)}%`, background: sector.riskLevel ? riskColors[sector.riskLevel] : undefined }} /></span>
                  ) : null}
                  <small>{sector.probability !== null ? `${formatProbability(sector.probability)} · ` : ""}{sector.history.reduce((sum, value) => sum + value, 0)} incidencias en 12 semanas</small>
                </button>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className="report-card" aria-labelledby="pred-heat-title">
        <h2 id="pred-heat-title">Historial: incidencias por zona y semana</h2>
        <HeatTable sectors={ranked} weekKeys={overview.weekKeys} target={targetText} selectedId={selectedId} onSelect={handleSelect} />
      </section>

      {predictive && model && chosen ? (
        <section className="report-card pred-trust" aria-labelledby="pred-trust-title">
          <h2 id="pred-trust-title">¿Qué tan confiable es? ¿Aprende o memoriza?</h2>
          <p className="report-note">Se probó con semanas que el modelo no usó para aprender. Estos son los resultados, sin adornos:</p>
          <ul className="pred-checks">
            {trustLines.map((line) => <li key={line} className="pred-check-good">{line}</li>)}
            {fit ? <li className={`pred-check-${fit.tone === "good" ? "good" : "warn"}`}><strong>{fit.label}.</strong> {chosen.diagnostico?.mensaje}</li> : null}
            {generalization.map((line) => <li key={line.text} className={`pred-check-${line.tone}`}>{line.text}</li>)}
          </ul>
          <p className="report-note"><strong>Cómo se evita que memorice:</strong> el modelo es deliberadamente simple (se elige la menor complejidad que rinde igual), se ajusta con un tramo aparte y se mide con semanas posteriores que nunca vio. Si el modelo se limitara a copiar el pasado, rendiría bien con lo conocido y mal con lo nuevo; aquí ambos tramos rinden parecido.</p>
          <p className="report-note"><strong>Límites:</strong> es una estimación, no una certeza; falla en algunos casos y por eso es una guía para supervisión. Mientras los datos sean de demostración, solo prueba que el proceso funciona.</p>
        </section>
      ) : null}

      {predictive && model && metrics ? (
        <details className="report-card pred-tech" onToggle={(event) => setTechOpen(event.currentTarget.open)}>
          <summary>Detalles técnicos para quien quiera profundizar</summary>
          {techOpen ? (
            <div className="pred-tech-body">
              <p className="report-note">{model.algorithm} · versión <code>{model.version}</code> · entrenada el {dateFormatter.format(new Date(model.createdAt))}</p>
              <div className="report-grid">
                <section className="report-card" aria-labelledby="pred-importance-title">
                  <h2 id="pred-importance-title">Qué pesa más en el riesgo</h2>
                  <ul className="report-bars">
                    {overview.importance.map((item) => (
                      <li key={item.factor}>
                        <div className="report-bar-head"><span>{item.factor}</span><strong>{Math.round(item.importancia * 100)} %</strong></div>
                        <div className="report-bar-track" role="presentation"><span style={{ width: `${maxImportance > 0 ? (item.importancia / maxImportance) * 100 : 0}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                  <p className="report-note">Peso relativo de cada factor dentro del modelo elegido. Indica asociación, no causalidad.</p>
                </section>

                <section className="report-card" aria-labelledby="pred-metrics-title">
                  <h2 id="pred-metrics-title">Comparación de modelos</h2>
                  <p className="report-note">{metrics.objective ?? "Probabilidad de al menos una incidencia en la zona durante la semana siguiente."}</p>
                  <div className="report-table-wrap">
                    <table className="report-table">
                      <caption className="sr-only">Comparación de modelos en el periodo de prueba</caption>
                      <thead><tr><th scope="col">Modelo</th><th scope="col">Precisión</th><th scope="col">Recall</th><th scope="col">F1</th><th scope="col">PR-AUC</th></tr></thead>
                      <tbody>
                        {modelNames.map((name) => {
                          const row = metrics.models?.[name]?.prueba;
                          return (
                            <tr key={name}>
                              <th scope="row">{name}{name === model.chosenModel ? " ✓" : ""}</th>
                              <td>{formatMetric(row?.precision)}</td><td>{formatMetric(row?.recall)}</td><td>{formatMetric(row?.f1)}</td><td>{formatMetric(row?.pr_auc)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {metrics.partition ? <p className="report-note">Partición cronológica: {metrics.partition.entrenamiento.semanas} semanas de entrenamiento, {metrics.partition.validacion.semanas} de validación y {metrics.partition.prueba.semanas} de prueba ({metrics.partition.prueba.positivos} con incidencias). El modelo elegido (✓) tiene la mayor PR-AUC en validación.</p> : null}
                </section>
              </div>
              <AdminPredictionLearning metrics={{ models: metrics.models, randomForestSearch: metrics.randomForestSearch ?? [], chosenName: metrics.chosenName ?? null, partition: metrics.partition }} baselinePrAuc={model.baselinePrAuc} />
              <PredictionHowItWorks />
              {overview.versions.length > 0 ? (
                <section className="report-card" aria-labelledby="pred-versions-title">
                  <h2 id="pred-versions-title">Versiones del modelo</h2>
                  <div className="report-table-wrap">
                    <table className="report-table">
                      <thead><tr><th scope="col">Versión</th><th scope="col">Algoritmo</th><th scope="col">Entrenada</th><th scope="col">F1</th><th scope="col">Estado</th><th scope="col"><span className="sr-only">Acción</span></th></tr></thead>
                      <tbody>
                        {overview.versions.map((version) => (
                          <tr key={version.id}>
                            <th scope="row"><code>{version.version}</code></th>
                            <td>{version.algorithm}</td>
                            <td>{dateFormatter.format(new Date(version.createdAt))}</td>
                            <td>{formatMetric(version.f1)}</td>
                            <td><span className={`pred-status pred-status-${version.active ? "active" : "pending"}`}>{version.active ? "Activa" : "Pendiente"}</span></td>
                            <td>{version.id !== model.id ? <button className="button secondary compact-button" type="button" onClick={() => setModelId(version.id)}>Ver</button> : <small>En pantalla</small>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ) : null}
            </div>
          ) : null}
        </details>
      ) : null}

      <p className="report-note"><Info aria-hidden="true" size={14} style={{ verticalAlign: "-2px" }} /> La predicción apoya la decisión de supervisión; no asigna ni ordena trabajo por sí sola. Calles, cuadras y puntos de interés: © colaboradores de OpenStreetMap.</p>
    </div>
  );
}
