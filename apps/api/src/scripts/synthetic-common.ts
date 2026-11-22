import { IncidentStatus } from "../generated/prisma/client";

// Utilidades compartidas por los sembradores de datos SINTÉTICOS (db:seed:synthetic y db:seed:prediccion).

export type Random = () => number;

export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;

// Generador pseudoaleatorio con semilla (mulberry32): la misma semilla produce siempre los mismos datos.
export function seededRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

// Distribución normal (Box-Muller).
export function gaussian(random: Random = Math.random) {
  const u = 1 - random();
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export const between = (min: number, max: number, random: Random = Math.random) => min + random() * (max - min);

// Recorrido creíble de estados con horas de espera distintas, para que los reportes de tiempos tengan datos que mostrar.
// Los instantes nunca pasan de «ahora». Todo es sintético y queda marcado como tal en la observación.
export function buildHistory(incidentId: string, status: IncidentStatus, createdAt: Date, now: number, random: Random = Math.random) {
  const steps: IncidentStatus[] = [IncidentStatus.REPORTED];
  if (status === IncidentStatus.REJECTED) steps.push(IncidentStatus.REJECTED);
  else if (status !== IncidentStatus.REPORTED) steps.push(IncidentStatus.VERIFIED);
  if (([IncidentStatus.IN_PROGRESS, IncidentStatus.RESOLVED, IncidentStatus.REOPENED] as IncidentStatus[]).includes(status)) steps.push(IncidentStatus.IN_PROGRESS);
  if (([IncidentStatus.RESOLVED, IncidentStatus.REOPENED] as IncidentStatus[]).includes(status)) steps.push(IncidentStatus.RESOLVED);
  if (status === IncidentStatus.REOPENED) steps.push(IncidentStatus.REOPENED);

  let previous: IncidentStatus | null = null;
  let at = createdAt.getTime();
  return steps.map((step) => {
    if (previous !== null) {
      const wait = step === IncidentStatus.VERIFIED || step === IncidentStatus.REJECTED ? between(0.5, 24, random)
        : step === IncidentStatus.IN_PROGRESS ? between(1, 36, random)
        : step === IncidentStatus.RESOLVED ? between(2, 96, random)
        : between(12, 72, random);
      at = Math.min(now, at + wait * HOUR_MS);
    }
    const row = {
      incidentId,
      previousStatus: previous,
      newStatus: step,
      observation: "Registro sintético de carga; no corresponde a un reporte real.",
      isPublic: true,
      changedAt: new Date(at),
    };
    previous = step;
    return row;
  });
}

export function pickWeighted<T>(weights: [T, number][], random: Random = Math.random): T {
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = random() * total;
  for (const [value, weight] of weights) {
    roll -= weight;
    if (roll <= 0) return value;
  }
  return weights[weights.length - 1]![0];
}
