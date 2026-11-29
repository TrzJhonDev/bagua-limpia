// Lógica pura del módulo de predicción: semanas de Lima, historial por zona, ubicación por cuadra y lectura segura de los JSON
// guardados.

import { pointInPolygon, type LonLat } from "../scripts/prediction-geometry";

const LIMA_OFFSET_MS = 5 * 3_600_000;
const DAY_MS = 86_400_000;

export type PoiCounts = { mercado: number; hospital: number; terminal: number; colegio: number };
export type SectorBlock = { code: string; label: string; open: boolean; ring: [number, number][] }; // [latitud, longitud]
export type SectorGeometry = {
  code: string | null;
  note: string | null;
  poiCounts: PoiCounts;
  pois: { name: string; kind: string; latitude: number; longitude: number }[];
  ring: [number, number][]; // [latitud, longitud]
  blocks: SectorBlock[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

// GeoJSON guarda [longitud, latitud]; el mapa usa [latitud, longitud].
function toLatLngRing(value: unknown) {
  const pairs: unknown[] = Array.isArray(value) ? value : [];
  return pairs
    .filter((pair): pair is [number, number] => Array.isArray(pair) && typeof pair[0] === "number" && typeof pair[1] === "number")
    .map(([longitude, latitude]) => [latitude, longitude] as [number, number]);
}

/** Lee el GeoJSON (Feature) que guarda el sembrador, sin confiar en su forma. */
export function parseSectorBoundary(boundary: unknown): SectorGeometry {
  const feature = isRecord(boundary) ? boundary : {};
  const properties = isRecord(feature.properties) ? feature.properties : {};
  const counts = isRecord(properties.poiCounts) ? properties.poiCounts : {};
  const geometry = isRecord(feature.geometry) ? feature.geometry : {};
  const rings = Array.isArray(geometry.coordinates) ? geometry.coordinates : [];
  const ring = toLatLngRing(rings[0]);
  const blocks = (Array.isArray(properties.blocks) ? properties.blocks : [])
    .filter(isRecord)
    .map((block) => ({
      code: typeof block.code === "string" ? block.code : "",
      label: typeof block.label === "string" ? block.label : "Cuadra sin nombre",
      open: block.open === true,
      ring: toLatLngRing(block.ring),
    }))
    .filter((block) => block.code !== "" && block.ring.length >= 3);
  const pois = Array.isArray(properties.pois)
    ? properties.pois.filter(isRecord).map((poi) => ({
        name: typeof poi.name === "string" ? poi.name : "Punto de interés",
        kind: typeof poi.kind === "string" ? poi.kind : "otro",
        latitude: toNumber(poi.latitude),
        longitude: toNumber(poi.longitude),
      }))
    : [];
  return {
    code: typeof properties.code === "string" ? properties.code : null,
    note: typeof properties.note === "string" ? properties.note : null,
    poiCounts: { mercado: toNumber(counts.mercado), hospital: toNumber(counts.hospital), terminal: toNumber(counts.terminal), colegio: toNumber(counts.colegio) },
    pois,
    ring,
    blocks,
  };
}

function contains(ring: [number, number][], latitude: number, longitude: number) {
  return pointInPolygon(longitude, latitude, ring.map(([lat, lon]) => [lon, lat] as LonLat));
}

/** Cuadra de la zona en la que cae el punto; null si no cae en ninguna. */
export function locateBlock(blocks: SectorBlock[], latitude: number, longitude: number) {
  return blocks.find((block) => contains(block.ring, latitude, longitude)) ?? null;
}

/** Zona que contiene el punto (para incidencias que no se guardaron con zona). */
export function locateSector<T extends { blocks: SectorBlock[] }>(sectors: T[], latitude: number, longitude: number) {
  return sectors.find((sector) => locateBlock(sector.blocks, latitude, longitude) !== null) ?? null;
}

export type LocatedIncident = { code: string; status: string; latitude: number; longitude: number; createdAt: Date };

/** Incidencias de una zona agrupadas por cuadra: primero las que tienen más pendientes y luego las que acumulan más. */
export function groupByBlock(blocks: SectorBlock[], incidents: LocatedIncident[], openStatuses: readonly string[]) {
  const groups = new Map<string, { blockCode: string | null; label: string; total: number; open: number; incidents: { code: string; status: string; createdAt: string; open: boolean }[] }>();
  const ordered = [...incidents].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  for (const incident of ordered) {
    const block = locateBlock(blocks, incident.latitude, incident.longitude);
    const key = block?.code ?? "";
    const group = groups.get(key) ?? { blockCode: block?.code ?? null, label: block?.label ?? "Fuera de las cuadras trazadas", total: 0, open: 0, incidents: [] };
    const open = openStatuses.includes(incident.status);
    group.total += 1;
    if (open) group.open += 1;
    group.incidents.push({ code: incident.code, status: incident.status, createdAt: incident.createdAt.toISOString(), open });
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.open - a.open || b.total - a.total || a.label.localeCompare(b.label, "es"));
}

/** Lunes (en hora de Lima) de la semana que contiene el instante, como «AAAA-MM-DD». */
export function limaWeekKey(instant: Date) {
  const local = new Date(instant.getTime() - LIMA_OFFSET_MS);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const monday = new Date(midnight - ((local.getUTCDay() + 6) % 7) * DAY_MS);
  return monday.toISOString().slice(0, 10);
}

/** Las últimas «weeks» semanas (incluida la actual), del lunes más antiguo al más reciente. */
export function recentWeekKeys(now: Date, weeks: number) {
  const current = new Date(`${limaWeekKey(now)}T00:00:00Z`).getTime();
  return Array.from({ length: weeks }, (_, index) => new Date(current - (weeks - 1 - index) * 7 * DAY_MS).toISOString().slice(0, 10));
}

/** Conteo semanal por sector, alineado con «weekKeys». Las incidencias fuera de esas semanas se ignoran. */
export function weeklyHistory(incidents: { sectorId: string | null; createdAt: Date }[], weekKeys: string[]) {
  const index = new Map(weekKeys.map((key, position) => [key, position]));
  const history = new Map<string, number[]>();
  for (const incident of incidents) {
    if (!incident.sectorId) continue;
    const position = index.get(limaWeekKey(incident.createdAt));
    if (position === undefined) continue;
    const row = history.get(incident.sectorId) ?? new Array<number>(weekKeys.length).fill(0);
    row[position] = (row[position] ?? 0) + 1;
    history.set(incident.sectorId, row);
  }
  return history;
}

/** Resumen de una versión de modelo para la lista de versiones y las tarjetas (sin exponer el JSON completo). */
export function summarizeMetrics(metrics: unknown) {
  const data = isRecord(metrics) ? metrics : {};
  const models = isRecord(data.modelos) ? data.modelos : {};
  const chosenName = typeof data.modelo_elegido === "string" ? data.modelo_elegido : null;
  const chosenModel = chosenName ? models[chosenName] : undefined;
  const chosen = isRecord(chosenModel) ? chosenModel : {};
  const test = isRecord(chosen.prueba) ? chosen.prueba : {};
  const metric = (value: unknown) => (typeof value === "number" ? value : null);
  return {
    synthetic: data.synthetic === true,
    chosenModel: chosenName,
    threshold: metric(data.umbral),
    baselinePrAuc: metric(data.linea_base_pr_auc),
    precision: metric(test.precision),
    recall: metric(test.recall),
    f1: metric(test.f1),
    prAuc: metric(test.pr_auc),
    rocAuc: metric(test.roc_auc),
  };
}
