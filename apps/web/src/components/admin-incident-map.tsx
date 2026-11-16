"use client";

import { AlertCircle, AlertTriangle, CalendarRange, Crosshair, Flame, Info, ListFilter, MapPin, MapPinOff, MapPinned, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Circle, HeatLayer, LatLngBounds, Map as LeafletMap, Marker, MarkerClusterGroup } from "leaflet";
import {
  INCIDENT_STATUSES,
  PENDING_STATUSES,
  buildIncidentMapQuery,
  dateRangeLabels,
  describeIncidentAge,
  describeMapCoverage,
  incidentStatusColors,
  incidentStatusLabels,
  isHeatmapReliable,
  mostUrgentStatus,
  resolveDateRange,
  sameStatuses,
  toLimaCalendarDate,
  toggleStatus,
  type DateRangePreset,
  type HeatmapCell,
  type IncidentMapPoint,
  type IncidentMapUnmapped,
  type IncidentStatus,
} from "./incident-map-state";
import { restrictMapToServiceArea, toLatLngBounds } from "./map-service-area";

type MapMode = "operation" | "heatmap";
type ServiceArea = {
  center: { latitude: number; longitude: number };
  bounds: { south: number; west: number; north: number; east: number };
  defaultZoom: number;
};
type MapConfig = { tileUrl: string; attribution: string; maxZoom: number };
type SharedResponse = {
  unmapped: IncidentMapUnmapped;
  truncated: boolean;
  limit: number;
  statusCounts: Record<IncidentStatus, number>;
  map: MapConfig;
  serviceArea: ServiceArea;
};
type OperationResponse = SharedResponse & { points: IncidentMapPoint[]; categories: { id: string; name: string }[] };
type HeatmapResponse = SharedResponse & { cells: HeatmapCell[]; total: number; cellSizeMeters: number };
type Leaflet = typeof import("leaflet");

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const dateFormatter = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Lima" });
const LIST_LIMIT = 100;
const HEAT_GRADIENT = { 0.2: "#7fd18b", 0.45: "#fccd07", 0.7: "#f08a00", 1: "#c82727" };

async function readError(response: Response) {
  const body = await response.json().catch(() => ({})) as { message?: string | string[] };
  return Array.isArray(body.message) ? body.message.join(" ") : body.message ?? "No fue posible consultar el mapa de incidencias.";
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// Los complementos de agrupación y calor se registran sobre el objeto global L que publica Leaflet.
async function loadLeaflet(): Promise<Leaflet> {
  await import("leaflet");
  await Promise.all([import("leaflet.markercluster"), import("leaflet.heat")]);
  return (window as unknown as { L: Leaflet }).L;
}

// Pin con el color del estado. Los datos sintéticos llevan el centro hueco para distinguirlos.
function pinHtml(point: IncidentMapPoint) {
  const color = incidentStatusColors[point.status];
  const center = point.isSynthetic
    ? '<circle cx="14" cy="13.5" r="4.5" fill="none" stroke="#fff" stroke-width="2.4"/>'
    : '<circle cx="14" cy="13.5" r="5" fill="#fff"/>';
  return `<span class="incident-pin"><svg viewBox="0 0 28 38" width="28" height="38" aria-hidden="true"><path d="M14 1.5C7.1 1.5 1.8 6.8 1.8 13.5c0 8.8 12.2 22.8 12.2 22.8s12.2-14 12.2-22.8C26.2 6.8 20.9 1.5 14 1.5z" fill="${color}" stroke="#fff" stroke-width="2.2"/>${center}</svg></span>`;
}

// El contenido del popup se construye con nodos DOM para no interpretar texto como HTML.
function popupContent(point: IncidentMapPoint) {
  const root = document.createElement("div");
  root.className = "incident-map-popup";
  const code = document.createElement("strong");
  code.textContent = point.code;
  const status = document.createElement("span");
  status.className = `status-badge status-${point.status.toLowerCase()}`;
  status.textContent = incidentStatusLabels[point.status];
  const category = document.createElement("p");
  category.textContent = point.category.name;
  const details = document.createElement("small");
  details.textContent = `${point.sector ?? "Sector no asignado"} · ${dateFormatter.format(new Date(point.createdAt))}`;
  root.append(code, status, category, details);
  if (point.isSynthetic) {
    const synthetic = document.createElement("small");
    synthetic.className = "incident-map-popup-synthetic";
    synthetic.textContent = "Prueba local (dato sintético)";
    root.append(synthetic);
  }
  const link = document.createElement("a");
  link.className = "table-action";
  link.href = `/admin/incidencias/${encodeURIComponent(point.code)}`;
  link.textContent = "Gestionar incidencia";
  root.append(link);
  return root;
}

function clusterSize(count: number) {
  if (count < 10) return 36;
  if (count < 100) return 44;
  if (count < 1000) return 52;
  return 60;
}

export function AdminIncidentMap() {
  const [mode, setMode] = useState<MapMode>("operation");
  const [preset, setPreset] = useState<DateRangePreset>("30d");
  const [customRange, setCustomRange] = useState({ from: "", to: "" });
  const [statuses, setStatuses] = useState<IncidentStatus[]>([...PENDING_STATUSES]);
  const [categoryId, setCategoryId] = useState("");
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [operation, setOperation] = useState<OperationResponse | null>(null);
  const [heatmap, setHeatmap] = useState<HeatmapResponse | null>(null);
  const [config, setConfig] = useState<{ map: MapConfig; serviceArea: ServiceArea } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [viewBounds, setViewBounds] = useState<LatLngBounds | null>(null);
  const [mapVersion, setMapVersion] = useState(0);

  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const leafletRef = useRef<Leaflet | null>(null);
  const boundsRef = useRef<LatLngBounds | null>(null);
  const clusterRef = useRef<MarkerClusterGroup | null>(null);
  const heatRef = useRef<HeatLayer | null>(null);
  const highlightRef = useRef<Circle | null>(null);
  const markersRef = useRef(new Map<string, Marker>());
  const markerStatus = useRef(new WeakMap<Marker, IncidentStatus>());
  const selectedRef = useRef<string | null>(null);
  const releaseRestrictionRef = useRef<(() => void) | null>(null);

  const range = useMemo(() => resolveDateRange(preset, new Date(), customRange), [preset, customRange]);
  const query = buildIncidentMapQuery({ statuses, categoryId, ...range });
  const active = mode === "operation" ? operation : heatmap;
  const counts = active?.statusCounts ?? null;
  const totalInRange = counts ? INCIDENT_STATUSES.reduce((total, status) => total + counts[status], 0) : 0;
  const pendingInRange = counts ? PENDING_STATUSES.reduce((total, status) => total + counts[status], 0) : 0;
  const coverageNotes = active ? describeMapCoverage(active) : [];
  const today = toLimaCalendarDate(new Date());

  // Carga los datos del modo activo; cancela la petición anterior si cambian los filtros.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const path = mode === "operation" ? "map" : "heatmap";
    fetch(`${apiUrl}/admin/incidents/${path}${query}`, { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(await readError(response));
        const body = await response.json() as OperationResponse | HeatmapResponse;
        setConfig((current) => current ?? { map: body.map, serviceArea: body.serviceArea });
        if (mode === "operation") {
          setOperation(body as OperationResponse);
          setCategories((body as OperationResponse).categories);
        } else {
          setHeatmap(body as HeatmapResponse);
        }
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "No fue posible consultar el mapa de incidencias.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [mode, query, attempt]);

  // Crea el mapa una sola vez y lo limita al área urbana de Bagua: no se puede alejar ni desplazar fuera de ella.
  useEffect(() => {
    if (!config || mapRef.current) return;
    let cancelled = false;
    void loadLeaflet().then((L) => {
      if (cancelled || !container.current || mapRef.current) return;
      const bounds = toLatLngBounds(L, config.serviceArea.bounds);
      const instance = L.map(container.current, { maxBounds: bounds, maxBoundsViscosity: 1, minZoom: 13, zoomControl: true })
        .setView([config.serviceArea.center.latitude, config.serviceArea.center.longitude], config.serviceArea.defaultZoom);
      releaseRestrictionRef.current = restrictMapToServiceArea(instance, bounds);
      instance.on("moveend", () => setViewBounds(instance.getBounds()));
      L.tileLayer(config.map.tileUrl, { attribution: config.map.attribution, maxZoom: config.map.maxZoom, bounds, noWrap: true }).addTo(instance);

      clusterRef.current = L.markerClusterGroup({
        chunkedLoading: true,
        showCoverageOnHover: false,
        spiderfyOnMaxZoom: true,
        maxClusterRadius: 50,
        disableClusteringAtZoom: 18,
        iconCreateFunction: (cluster) => {
          const children = cluster.getAllChildMarkers();
          const status = mostUrgentStatus(children.map((marker) => markerStatus.current.get(marker) ?? "RESOLVED"));
          const count = cluster.getChildCount();
          const size = clusterSize(count);
          return L.divIcon({
            className: "incident-cluster-icon",
            html: `<span class="incident-cluster" style="--cluster-color:${incidentStatusColors[status]};width:${size}px;height:${size}px" aria-label="${count} incidencias; la más urgente: ${incidentStatusLabels[status]}"><strong>${count.toLocaleString("es-PE")}</strong></span>`,
            iconSize: [size, size],
          });
        },
      });

      leafletRef.current = L;
      boundsRef.current = bounds;
      mapRef.current = instance;
      setViewBounds(instance.getBounds());
      setMapVersion((value) => value + 1);
    });
    return () => { cancelled = true; };
  }, [config]);

  useEffect(() => () => {
    releaseRestrictionRef.current?.();
    releaseRestrictionRef.current = null;
    mapRef.current?.remove();
    mapRef.current = null;
    clusterRef.current = null;
    heatRef.current = null;
    markersRef.current.clear();
  }, []);

  function applySelection(code: string, marker: Marker) {
    marker.getElement()?.classList.toggle("is-selected", code === selectedRef.current);
  }

  // Modo operación: pines agrupados por cercanía.
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const cluster = clusterRef.current;
    if (!L || !map || !cluster) return;
    if (mode !== "operation") {
      map.removeLayer(cluster);
      return;
    }
    cluster.clearLayers();
    markersRef.current.clear();
    if (!map.hasLayer(cluster)) map.addLayer(cluster);
    if (!operation) return;
    const markers = operation.points.map((point) => {
      const marker = L.marker([point.latitude, point.longitude], {
        icon: L.divIcon({ className: "incident-pin-icon", html: pinHtml(point), iconSize: [28, 38], iconAnchor: [14, 37], popupAnchor: [0, -34] }),
        title: `${point.code} · ${incidentStatusLabels[point.status]}`,
        alt: `${point.code}, ${incidentStatusLabels[point.status]}, ${point.category.name}`,
        riseOnHover: true,
      })
        .bindTooltip(`${point.category.name} · ${incidentStatusLabels[point.status]}`, { direction: "top", offset: [0, -34] })
        .bindPopup(() => popupContent(point))
        .on("click", () => setSelectedCode(point.code))
        .on("add", () => applySelection(point.code, marker))
        .on("popupclose", () => setSelectedCode((current) => current === point.code ? null : current));
      markerStatus.current.set(marker, point.status);
      markersRef.current.set(point.code, marker);
      return marker;
    });
    cluster.addLayers(markers);
    if (operation.points.length > 0) {
      map.fitBounds(L.latLngBounds(operation.points.map((point) => [point.latitude, point.longitude])), {
        padding: [48, 48],
        maxZoom: 16,
        animate: !prefersReducedMotion(),
      });
    }
  }, [mode, operation, mapVersion]);

  // Modo mapa de calor: intensidad por celdas de ~110 m calculadas en la API.
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;
    heatRef.current?.remove();
    heatRef.current = null;
    highlightRef.current?.remove();
    highlightRef.current = null;
    if (mode !== "heatmap" || !heatmap || heatmap.cells.length === 0) return;
    const max = heatmap.cells[0]?.count ?? 1;
    heatRef.current = L.heatLayer(heatmap.cells.map((cell) => [cell.latitude, cell.longitude, cell.count]), {
      radius: 28,
      blur: 22,
      maxZoom: 17,
      max,
      minOpacity: 0.35,
      gradient: HEAT_GRADIENT,
    }).addTo(map);
  }, [mode, heatmap, mapVersion]);

  // Resalta el pin seleccionado y lo mantiene visible en la lista.
  useEffect(() => {
    selectedRef.current = selectedCode;
    for (const [code, marker] of markersRef.current) applySelection(code, marker);
  }, [selectedCode, operation]);

  const pointsInView = useMemo(() => {
    if (!operation) return [];
    const points = viewBounds
      ? operation.points.filter((point) => viewBounds.contains([point.latitude, point.longitude]))
      : operation.points;
    return points;
  }, [operation, viewBounds]);

  function focusIncident(point: IncidentMapPoint) {
    const marker = markersRef.current.get(point.code);
    const cluster = clusterRef.current;
    setSelectedCode(point.code);
    if (!marker || !cluster) return;
    cluster.zoomToShowLayer(marker, () => marker.openPopup());
  }

  function focusCell(cell: HeatmapCell) {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;
    highlightRef.current?.remove();
    highlightRef.current = L.circle([cell.latitude, cell.longitude], {
      radius: 80,
      color: "#173022",
      weight: 2,
      dashArray: "5 5",
      fill: false,
      interactive: false,
    }).addTo(map);
    if (prefersReducedMotion()) map.setView([cell.latitude, cell.longitude], 17);
    else map.flyTo([cell.latitude, cell.longitude], 17, { duration: 0.6 });
  }

  function recenter() {
    const map = mapRef.current;
    if (!map || !boundsRef.current) return;
    map.closePopup();
    map.fitBounds(boundsRef.current, { animate: !prefersReducedMotion() });
  }

  if (!config && error) {
    return (
      <div className="empty-results dashboard-error" role="alert">
        <AlertCircle size={24} aria-hidden="true" />
        <h2>No se pudo cargar el mapa</h2><p>{error}</p>
        <button className="button secondary compact-button" type="button" onClick={() => setAttempt((value) => value + 1)}><RefreshCw size={17} aria-hidden="true" /> Reintentar</button>
      </div>
    );
  }

  const emptyMessage = mode === "operation"
    ? operation && operation.points.length === 0 ? "No hay incidencias ubicables con estos filtros." : null
    : heatmap && heatmap.total === 0 ? "No hay reportes para calcular el mapa de calor con estos filtros." : null;

  return (
    <div className="admin-map-view">
      <div className="admin-map-toolbar">
        <div className="admin-map-modes" role="group" aria-label="Modo del mapa">
          <button type="button" className={mode === "operation" ? "is-active" : ""} aria-pressed={mode === "operation"} onClick={() => setMode("operation")}>
            <MapPinned size={17} aria-hidden="true" /> Operación
          </button>
          <button type="button" className={mode === "heatmap" ? "is-active" : ""} aria-pressed={mode === "heatmap"} onClick={() => { setMode("heatmap"); setSelectedCode(null); }}>
            <Flame size={17} aria-hidden="true" /> Mapa de calor
          </button>
        </div>
        <div className="filter-field admin-map-select">
          <label htmlFor="admin-map-range"><CalendarRange size={14} aria-hidden="true" /> Periodo</label>
          <select id="admin-map-range" value={preset} onChange={(event) => setPreset(event.target.value as DateRangePreset)}>
            {(Object.keys(dateRangeLabels) as DateRangePreset[]).map((value) => <option key={value} value={value}>{dateRangeLabels[value]}</option>)}
          </select>
        </div>
        {preset === "custom" ? (
          <div className="admin-map-custom-range">
            <div className="filter-field">
              <label htmlFor="admin-map-from">Desde</label>
              <input id="admin-map-from" type="date" value={customRange.from} max={customRange.to || today} onChange={(event) => setCustomRange((current) => ({ ...current, from: event.target.value }))} />
            </div>
            <div className="filter-field">
              <label htmlFor="admin-map-to">Hasta</label>
              <input id="admin-map-to" type="date" value={customRange.to} min={customRange.from || undefined} max={today} onChange={(event) => setCustomRange((current) => ({ ...current, to: event.target.value }))} />
            </div>
          </div>
        ) : null}
        <div className="filter-field admin-map-select">
          <label htmlFor="admin-map-category">Categoría</label>
          <select id="admin-map-category" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            <option value="">Todas las categorías</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </div>
        <Link className="button secondary compact-button" href="/admin/incidencias"><ListFilter size={17} aria-hidden="true" /> Ver como lista</Link>
      </div>

      <div className="admin-map-statusbar">
        <div className="admin-map-quick" role="group" aria-label="Vista rápida por estado">
          <button type="button" className={statuses.length === 0 ? "is-active" : ""} aria-pressed={statuses.length === 0} onClick={() => setStatuses([])}>
            Todas <strong>{totalInRange.toLocaleString("es-PE")}</strong>
          </button>
          <button type="button" className={sameStatuses(statuses, PENDING_STATUSES) ? "is-active" : ""} aria-pressed={sameStatuses(statuses, PENDING_STATUSES)} onClick={() => setStatuses([...PENDING_STATUSES])}>
            Por atender <strong>{pendingInRange.toLocaleString("es-PE")}</strong>
          </button>
        </div>
        <div className="admin-map-chips" role="group" aria-label="Filtrar por estado">
          {INCIDENT_STATUSES.map((status) => {
            const isActive = statuses.includes(status);
            return (
              <button key={status} type="button" className={`admin-map-chip${isActive ? " is-active" : ""}`} aria-pressed={isActive} onClick={() => setStatuses((current) => toggleStatus(current, status))}>
                <span className="admin-map-swatch" style={{ background: incidentStatusColors[status] }} aria-hidden="true" />
                {incidentStatusLabels[status]}
                <strong>{(counts?.[status] ?? 0).toLocaleString("es-PE")}</strong>
              </button>
            );
          })}
        </div>
      </div>

      {error && config ? <p className="admin-map-note admin-map-note-error" role="alert"><AlertCircle size={17} aria-hidden="true" /> {error}</p> : null}

      <div className="admin-map-layout">
        <div className="admin-map-shell" aria-busy={loading}>
          {config ? <div className="admin-general-map" ref={container} role="region" aria-label={mode === "operation" ? "Mapa de incidencias de Bagua capital" : "Mapa de calor de reportes en Bagua capital"} /> : null}
          <button className="admin-map-recenter" type="button" onClick={recenter}><Crosshair size={16} aria-hidden="true" /> Ver toda Bagua</button>
          {loading ? <p className="admin-map-loading" role="status">Cargando…</p> : null}
          {!loading && emptyMessage ? (
            <div className="admin-map-empty" role="status"><MapPinOff size={22} aria-hidden="true" /><p>{emptyMessage}</p></div>
          ) : null}
        </div>

        {mode === "operation" ? (
          <aside className="admin-map-panel" aria-labelledby="admin-map-panel-heading">
            <div className="admin-map-panel-head">
              <h2 id="admin-map-panel-heading">En esta vista</h2>
              <p className="result-count" aria-live="polite">{pointsInView.length.toLocaleString("es-PE")} de {(operation?.points.length ?? 0).toLocaleString("es-PE")}</p>
            </div>
            {pointsInView.length > 0 ? (
              <ul className="admin-map-list">
                {pointsInView.slice(0, LIST_LIMIT).map((point) => (
                  <li key={point.code} className={point.code === selectedCode ? "is-selected" : ""} style={{ borderLeftColor: incidentStatusColors[point.status] }}>
                    <button type="button" onClick={() => focusIncident(point)} aria-current={point.code === selectedCode ? "true" : undefined}>
                      <span className="admin-map-list-top">
                        <strong>{point.category.name}</strong>
                        <span className={`status-badge status-${point.status.toLowerCase()}`}>{incidentStatusLabels[point.status]}</span>
                      </span>
                      <span className="admin-map-list-meta"><MapPin size={13} aria-hidden="true" /> {point.sector ?? "Sector no asignado"} · {describeIncidentAge(point.createdAt)}</span>
                      <small>{point.code}{point.isSynthetic ? " · Prueba local" : ""}</small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="admin-map-hint">No hay incidencias en esta parte del mapa. Aléjate o cambia los filtros.</p>
            )}
            {pointsInView.length > LIST_LIMIT ? (
              <p className="admin-map-hint">Se listan las {LIST_LIMIT} más recientes de esta vista. Acerca el mapa para ver las demás.</p>
            ) : null}
            {coverageNotes.length > 0 ? (
              <div className="admin-map-coverage">{coverageNotes.map((note) => <p key={note}><Info size={15} aria-hidden="true" /> {note}</p>)}</div>
            ) : null}
            <p className="admin-map-hint">Los círculos agrupan incidencias cercanas y toman el color de la más urgente: haz clic para acercarte. El pin con centro hueco es un dato de prueba.</p>
          </aside>
        ) : (
          <aside className="admin-map-panel" aria-labelledby="admin-heat-panel-heading">
            <div className="admin-map-panel-head">
              <h2 id="admin-heat-panel-heading">Concentración de reportes</h2>
              <p className="result-count" aria-live="polite">{(heatmap?.total ?? 0).toLocaleString("es-PE")} reportes</p>
            </div>
            <div className="admin-heat-legend" aria-hidden="true">
              <span className="admin-heat-gradient" />
              <span className="admin-heat-scale"><span>Menos</span><span>Más ({(heatmap?.cells[0]?.count ?? 0).toLocaleString("es-PE")} en una zona)</span></span>
            </div>
            {heatmap && heatmap.total > 0 && !isHeatmapReliable(heatmap.total) ? (
              <p className="admin-map-note admin-map-note-warning" role="note"><AlertTriangle size={16} aria-hidden="true" /> Hay pocos reportes. Unas pocas incidencias juntas pueden parecer un punto crítico.</p>
            ) : null}
            {heatmap && heatmap.cells.length > 0 ? (
              <>
                <h3 className="admin-heat-subtitle">Zonas con más reportes</h3>
                <ol className="admin-heat-zones">
                  {heatmap.cells.slice(0, 5).map((cell, index) => (
                    <li key={`${cell.latitude}:${cell.longitude}`}>
                      <button type="button" onClick={() => focusCell(cell)}>
                        <span className="admin-heat-rank">{index + 1}</span>
                        <span>{cell.count.toLocaleString("es-PE")} reporte{cell.count === 1 ? "" : "s"}</span>
                        <small>Ver zona</small>
                      </button>
                    </li>
                  ))}
                </ol>
              </>
            ) : null}
            {coverageNotes.length > 0 ? (
              <div className="admin-map-coverage">{coverageNotes.map((note) => <p key={note}><Info size={15} aria-hidden="true" /> {note}</p>)}</div>
            ) : null}
            <p className="admin-map-hint">Cada zona es un cuadro de unos {heatmap?.cellSizeMeters ?? 110} m. Muestra dónde se reporta más, no necesariamente dónde hay más residuos. Sirve para planificar, no para gestionar casos.</p>
          </aside>
        )}
      </div>
    </div>
  );
}
