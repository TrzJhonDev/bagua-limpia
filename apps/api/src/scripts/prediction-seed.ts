import { IncidentStatus } from "../generated/prisma/client";
import { countPois, type PoiKind, type SectorCell } from "./prediction-context";
import { pointInPolygon } from "./prediction-geometry";
import { DAY_MS, between, gaussian, pickWeighted, type Random } from "./synthetic-common";

// Generador de incidencias SINTÉTICAS con estructura temporal y territorial, para entrenar y probar el módulo de predicción.
// Las reglas son declaradas y simples (el modelo solo podrá aprender estas reglas, no el comportamiento real de Bagua):
//  - los sectores con mercado, hospital, terminal o colegios acumulan más residuos;
//  - el lunes concentra más reportes (acumulación del fin de semana) y el domingo menos;
//  - la temporada de lluvias (diciembre a abril) y las semanas con feriado aumentan los reportes;
//  - parte de las incidencias son reincidencias: aparecen días después, cerca de una anterior del mismo sector.

export type GeneratedPoint = { sectorCode: string; latitude: number; longitude: number; createdAt: Date; recurrence: boolean };

const LIMA_OFFSET_MS = 5 * 3_600_000;
const POI_WEIGHT: Record<PoiKind, number> = { mercado: 2.6, hospital: 1.1, terminal: 1.2, colegio: 0.3 };
const WEEKDAY_FACTOR = [0.7, 1.35, 1.1, 1.0, 1.0, 1.1, 0.9]; // domingo … sábado
const RECURRENCE_SHARE = 0.22;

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
  // Base proporcional a la superficie (un sector más grande acumula más) más lo que aportan los puntos de interés.
  return 0.5 * Math.max(cell.areaRatio, 0.3) + (Object.keys(counts) as PoiKind[]).reduce((sum, kind) => sum + counts[kind] * POI_WEIGHT[kind], 0);
}

// El punto siempre cae dentro del contorno del sector (recortado al límite de la ciudad), no solo en su rectángulo.
function pointInCell(cell: SectorCell, random: Random, near?: { latitude: number; longitude: number }) {
  const { south, west, north, east } = cell.bounds;
  for (let attempt = 0; attempt < 200; attempt += 1) {
    let latitude: number;
    let longitude: number;
    if (near) {
      latitude = near.latitude + gaussian(random) * 0.0006;
      longitude = near.longitude + gaussian(random) * 0.0006;
    } else if (cell.pois.length > 0 && random() < 0.65) {
      const poi = cell.pois[Math.floor(random() * cell.pois.length)]!;
      latitude = poi.latitude + gaussian(random) * 0.0012;
      longitude = poi.longitude + gaussian(random) * 0.0012;
    } else {
      latitude = between(south, north, random);
      longitude = between(west, east, random);
    }
    if (latitude > south && latitude < north && longitude > west && longitude < east && pointInPolygon(longitude, latitude, cell.ring)) {
      return { latitude: Number(latitude.toFixed(6)), longitude: Number(longitude.toFixed(6)) };
    }
  }
  return { latitude: Number(cell.interior[1].toFixed(6)), longitude: Number(cell.interior[0].toFixed(6)) };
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
    base.push({ sectorCode: cell.code, ...pointInCell(cell, random), createdAt: new Date(instant), recurrence: false });
  }

  const byCode = new Map(cells.map((cell) => [cell.code, cell]));
  const points = [...base];
  while (points.length < count) {
    const parent = base[Math.floor(random() * base.length)]!;
    const instant = parent.createdAt.getTime() + between(1, 14, random) * DAY_MS;
    if (instant > now) continue;
    points.push({
      sectorCode: parent.sectorCode,
      ...pointInCell(byCode.get(parent.sectorCode)!, random, parent),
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
