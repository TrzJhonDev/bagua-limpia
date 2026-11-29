import { IncidentStatus } from "../generated/prisma/client";
import { BAGUA_CITY_BOUNDARY, countPois, type Block, type PoiKind, type PointOfInterest, type SectorCell } from "./prediction-context";
import { pointInPolygon, type LonLat } from "./prediction-geometry";
import { DAY_MS, between, gaussian, pickWeighted, type Random } from "./synthetic-common";

// Generador de incidencias SINTÉTICAS con estructura temporal y territorial, para entrenar y probar el módulo de predicción.
// Las reglas son declaradas y simples (el modelo solo podrá aprender estas reglas, no el comportamiento real de Bagua):
//  - las zonas con mercado, hospital, terminal o colegios acumulan más residuos, sobre todo en las cuadras cercanas;
//  - una zona con más cuadras acumula más, y el terreno sin calles trazadas casi no recibe reportes;
//  - cada punto cae junto a una calle, dentro de una cuadra;
//  - el lunes concentra más reportes (acumulación del fin de semana) y el domingo menos;
//  - la temporada de lluvias (diciembre a abril) y las semanas con feriado aumentan los reportes;
//  - parte de las incidencias son reincidencias: aparecen días después, casi siempre en la misma cuadra que una anterior.

export type GeneratedPoint = { sectorCode: string; blockCode: string; latitude: number; longitude: number; createdAt: Date; recurrence: boolean };

const LIMA_OFFSET_MS = 5 * 3_600_000;
const POI_WEIGHT: Record<PoiKind, number> = { mercado: 2.6, hospital: 1.1, terminal: 1.2, colegio: 0.3 };
const WEEKDAY_FACTOR = [0.7, 1.35, 1.1, 1.0, 1.0, 1.1, 0.9]; // domingo … sábado
const RECURRENCE_SHARE = 0.22;
const SAME_BLOCK_SHARE = 0.7; // proporción de reincidencias que vuelven a la misma cuadra
const TYPICAL_BLOCKS = 4; // cuadras de una zona corriente
const METERS_PER_DEGREE = 110_700; // suficiente a la latitud de Bagua
const STREET_OFFSET_M = 6; // distancia desde el borde de la cuadra hacia dentro

// Feriados nacionales de fecha fija del Perú (mes 1-12, día).
const FIXED_HOLIDAYS: [number, number][] = [[1, 1], [5, 1], [6, 29], [7, 28], [7, 29], [8, 30], [10, 8], [11, 1], [12, 8], [12, 9], [12, 25]];

export function isHolidayWeek(mondayLima: Date) {
  for (let offset = 0; offset < 7; offset += 1) {
    const day = new Date(mondayLima.getTime() + offset * DAY_MS);
    if (FIXED_HOLIDAYS.some(([month, date]) => day.getUTCMonth() + 1 === month && day.getUTCDate() === date)) return true;
  }
  return false;
}

function limaDay(instant: number) {
  return new Date(instant - LIMA_OFFSET_MS);
}

function startOfLimaWeek(instant: number) {
  const day = limaDay(instant);
  const midnight = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
  const sinceMonday = (day.getUTCDay() + 6) % 7;
  return new Date(midnight - sinceMonday * DAY_MS);
}

export function dateIntensity(instant: number, now: number, spanMs: number) {
  const day = limaDay(instant);
  const month = day.getUTCMonth() + 1;
  const rainy = month === 12 || month <= 4 ? 1.35 : 1;
  const holiday = isHolidayWeek(startOfLimaWeek(instant)) ? 1.45 : 1;
  const trend = 0.85 + 0.3 * (1 - (now - instant) / spanMs); // leve aumento hacia el presente
  return WEEKDAY_FACTOR[day.getUTCDay()]! * rainy * holiday * trend;
}

export function sectorWeight(cell: SectorCell) {
  const counts = countPois(cell.pois);
  // Base según la cantidad de cuadras (una zona más grande acumula más) más lo que aportan los puntos de interés.
  const blocks = cell.blocks.filter((block) => !block.open).length;
  const base = 0.5 * Math.min(Math.max(blocks / TYPICAL_BLOCKS, 0.3), 1.8);
  return base + (Object.keys(counts) as PoiKind[]).reduce((sum, kind) => sum + counts[kind] * POI_WEIGHT[kind], 0);
}

// Las cuadras cercanas a un punto de interés reciben más reportes.
function blockWeights(cell: SectorCell, poi: PointOfInterest | null): [Block, number][] {
  const urban = cell.blocks.filter((block) => !block.open);
  return (urban.length > 0 ? urban : cell.blocks).map((block) => {
    if (!poi) return [block, 1];
    const meters = Math.hypot(block.interior[0] - poi.longitude, block.interior[1] - poi.latitude) * METERS_PER_DEGREE;
    return [block, 1 / (1 + (meters / 60) ** 2)];
  });
}

// El borde de la ciudad no es una calle: ahí no se colocan puntos.
function onCityLimit([longitude, latitude]: LonLat) {
  return BAGUA_CITY_BOUNDARY.some((from, index) => {
    const to = BAGUA_CITY_BOUNDARY[(index + 1) % BAGUA_CITY_BOUNDARY.length]!;
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const length = dx * dx + dy * dy;
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((longitude - from[0]) * dx + (latitude - from[1]) * dy) / length));
    return Math.hypot(longitude - from[0] - t * dx, latitude - from[1] - t * dy) * METERS_PER_DEGREE < 8;
  });
}

/** Un punto junto a una calle: sobre el borde de la cuadra, unos metros hacia dentro. */
export function pointBesideStreet(block: Block, random: Random) {
  const edges = block.ring.map((from, index) => {
    const to = block.ring[(index + 1) % block.ring.length]!;
    return [[from, to], Math.hypot(to[0] - from[0], to[1] - from[1])] as [[LonLat, LonLat], number];
  });
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const [from, to] = pickWeighted(edges, random);
    const t = between(0.1, 0.9, random);
    const edge: LonLat = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    if (onCityLimit(edge)) continue;
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    if (length === 0) continue;
    const offset = (STREET_OFFSET_M + Math.abs(gaussian(random)) * 2) / METERS_PER_DEGREE;
    const normal: LonLat = [-(to[1] - from[1]) / length, (to[0] - from[0]) / length];
    for (const side of [1, -1]) {
      const longitude = Number((edge[0] + normal[0] * offset * side).toFixed(6));
      const latitude = Number((edge[1] + normal[1] * offset * side).toFixed(6));
      if (pointInPolygon(longitude, latitude, block.ring)) return { latitude, longitude };
    }
  }
  return { latitude: Number(block.interior[1].toFixed(6)), longitude: Number(block.interior[0].toFixed(6)) };
}

function pointInZone(cell: SectorCell, random: Random, previousBlock?: string) {
  let block = previousBlock && random() < SAME_BLOCK_SHARE ? cell.blocks.find((item) => item.code === previousBlock) : undefined;
  if (!block) {
    const poi = cell.pois.length > 0 && random() < 0.65 ? cell.pois[Math.floor(random() * cell.pois.length)]! : null;
    block = pickWeighted(blockWeights(cell, poi), random);
  }
  return { blockCode: block.code, ...pointBesideStreet(block, random) };
}

export function generateIncidentPoints(cells: SectorCell[], count: number, now: number, days: number, random: Random): GeneratedPoint[] {
  const spanMs = days * DAY_MS;
  const sectorWeights = cells.map((cell) => [cell, sectorWeight(cell)] as [SectorCell, number]);
  const recurrences = Math.floor(count * RECURRENCE_SHARE);
  const baseCount = count - recurrences;
  const maxIntensity = 1.35 * 1.35 * 1.45 * 1.15;

  const base: GeneratedPoint[] = [];
  while (base.length < baseCount) {
    const instant = now - random() * spanMs;
    if (random() * maxIntensity > dateIntensity(instant, now, spanMs)) continue;
    const cell = pickWeighted(sectorWeights, random);
    base.push({ sectorCode: cell.code, ...pointInZone(cell, random), createdAt: new Date(instant), recurrence: false });
  }

  const byCode = new Map(cells.map((cell) => [cell.code, cell]));
  const points = [...base];
  while (points.length < count) {
    const parent = base[Math.floor(random() * base.length)]!;
    const instant = parent.createdAt.getTime() + between(1, 14, random) * DAY_MS;
    if (instant > now) continue;
    points.push({
      sectorCode: parent.sectorCode,
      ...pointInZone(byCode.get(parent.sectorCode)!, random, parent.blockCode),
      createdAt: new Date(instant),
      recurrence: true,
    });
  }
  return points.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

// Las incidencias antiguas casi siempre terminaron resueltas; las recientes siguen abiertas con más frecuencia.
export function statusForAge(ageDays: number, random: Random): IncidentStatus {
  if (ageDays > 30) {
    return pickWeighted<IncidentStatus>([[IncidentStatus.RESOLVED, 88], [IncidentStatus.REJECTED, 8], [IncidentStatus.REOPENED, 4]], random);
  }
  if (ageDays > 7) {
    return pickWeighted<IncidentStatus>([[IncidentStatus.RESOLVED, 62], [IncidentStatus.IN_PROGRESS, 14], [IncidentStatus.VERIFIED, 12], [IncidentStatus.REJECTED, 8], [IncidentStatus.REOPENED, 4]], random);
  }
  return pickWeighted<IncidentStatus>([[IncidentStatus.REPORTED, 30], [IncidentStatus.VERIFIED, 25], [IncidentStatus.IN_PROGRESS, 25], [IncidentStatus.RESOLVED, 20]], random);
}
