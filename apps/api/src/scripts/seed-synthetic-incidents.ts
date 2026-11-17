import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { createDatabaseAdapter } from "../prisma/database-adapter";
import { config as loadEnvironment } from "dotenv";
import { IncidentStatus, PrismaClient } from "../generated/prisma/client";
import { BAGUA_URBAN_SERVICE_AREA, isWithinBaguaUrbanServiceArea } from "../incidents/location-policy";
import { assertDevelopmentDatabase, developmentDatabaseOptionsFromEnvironment } from "../config/development-database";

// Genera incidencias SINTÉTICAS para probar el mapa con volumen. Solo funciona contra la base local de desarrollo.
// Uso: pnpm --filter @bagua-limpia/api db:seed:synthetic -- 3000
//      pnpm --filter @bagua-limpia/api db:seed:synthetic -- --limpiar

loadEnvironment({ path: resolve(process.cwd(), "../../.env") });

const CODE_PREFIX = "BL-SINT-";
const BATCH_SIZE = 500;
const MAX_COUNT = 20000;

// Pesos aproximados: la mayoría de incidencias antiguas termina resuelta.
const STATUS_WEIGHTS: [IncidentStatus, number][] = [
  [IncidentStatus.REPORTED, 12],
  [IncidentStatus.VERIFIED, 8],
  [IncidentStatus.IN_PROGRESS, 8],
  [IncidentStatus.RESOLVED, 60],
  [IncidentStatus.REJECTED, 8],
  [IncidentStatus.REOPENED, 4],
];

function pickStatus() {
  const total = STATUS_WEIGHTS.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = Math.random() * total;
  for (const [status, weight] of STATUS_WEIGHTS) {
    roll -= weight;
    if (roll <= 0) return status;
  }
  return IncidentStatus.RESOLVED;
}

// Distribución normal (Box-Muller) para simular focos de acumulación.
function gaussian() {
  const u = 1 - Math.random();
  const v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function randomPoint(hotspots: { latitude: number; longitude: number }[]) {
  const { center } = BAGUA_URBAN_SERVICE_AREA;
  for (;;) {
    const point = Math.random() < 0.75
      ? (() => {
          const spot = hotspots[Math.floor(Math.random() * hotspots.length)]!;
          // ~0,0015° ≈ 165 m de dispersión alrededor de cada foco.
          return { latitude: spot.latitude + gaussian() * 0.0015, longitude: spot.longitude + gaussian() * 0.0015 };
        })()
      : { latitude: center.latitude + (Math.random() - 0.5) * 0.03, longitude: center.longitude + (Math.random() - 0.5) * 0.03 };
    if (isWithinBaguaUrbanServiceArea(point)) {
      return { latitude: Number(point.latitude.toFixed(6)), longitude: Number(point.longitude.toFixed(6)) };
    }
  }
}

const HOUR_MS = 3_600_000;
const between = (min: number, max: number) => min + Math.random() * (max - min);

// Recorrido creíble de estados con horas de espera distintas, para que los reportes de tiempos tengan datos que mostrar.
// Los instantes nunca pasan de «ahora». Todo es sintético y queda marcado como tal en la observación.
function buildHistory(incidentId: string, status: IncidentStatus, createdAt: Date, now: number) {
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
      const wait = step === IncidentStatus.VERIFIED || step === IncidentStatus.REJECTED ? between(0.5, 24)
        : step === IncidentStatus.IN_PROGRESS ? between(1, 36)
        : step === IncidentStatus.RESOLVED ? between(2, 96)
        : between(12, 72);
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

async function main() {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("Falta DATABASE_URL en el .env local.");
  assertDevelopmentDatabase(process.env.NODE_ENV, connectionString, developmentDatabaseOptionsFromEnvironment());

  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  const cleanup = args.includes("--limpiar");
  const prisma = new PrismaClient({ adapter: createDatabaseAdapter(connectionString) });

  try {
    if (cleanup) {
      const where = { publicCode: { startsWith: CODE_PREFIX }, isSynthetic: true };
      const ids = (await prisma.incident.findMany({ where, select: { id: true } })).map((incident) => incident.id);
      await prisma.incidentHistory.deleteMany({ where: { incidentId: { in: ids } } });
      await prisma.intervention.deleteMany({ where: { incidentId: { in: ids } } });
      await prisma.incidentAssignment.deleteMany({ where: { incidentId: { in: ids } } });
      const deleted = await prisma.incident.deleteMany({ where: { id: { in: ids } } });
      console.log(`Se eliminaron ${deleted.count} incidencias sintéticas de carga.`);
      return;
    }

    const count = Number(args[0] ?? 3000);
    if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) {
      throw new Error(`La cantidad debe ser un entero entre 1 y ${MAX_COUNT}.`);
    }
    const categories = await prisma.category.findMany({ where: { active: true }, select: { id: true, name: true } });
    if (categories.length === 0) throw new Error("No hay categorías activas para asignar a las incidencias.");

    const { center } = BAGUA_URBAN_SERVICE_AREA;
    const hotspots = Array.from({ length: 12 }, () => ({
      latitude: center.latitude + (Math.random() - 0.5) * 0.024,
      longitude: center.longitude + (Math.random() - 0.5) * 0.024,
    }));
    const existing = await prisma.incident.count({ where: { publicCode: { startsWith: CODE_PREFIX } } });
    const now = Date.now();

    for (let offset = 0; offset < count; offset += BATCH_SIZE) {
      const incidents = [];
      const history = [];
      for (let index = offset; index < Math.min(offset + BATCH_SIZE, count); index += 1) {
        const id = randomUUID();
        const category = categories[Math.floor(Math.random() * categories.length)]!;
        const createdAt = new Date(now - Math.random() * 365 * 86_400_000);
        const status = pickStatus();
        incidents.push({
          id,
          publicCode: `${CODE_PREFIX}${String(existing + index + 1).padStart(6, "0")}`,
          categoryId: category.id,
          description: `DATO SINTÉTICO DE CARGA: ${category.name.toLocaleLowerCase("es-PE")} generado para pruebas del mapa.`,
          status,
          ...randomPoint(hotspots),
          addressReference: "Ubicación sintética de prueba",
          isSynthetic: true,
          createdAt,
          updatedAt: createdAt,
        });
        history.push(...buildHistory(id, status, createdAt, now));
      }
      await prisma.incident.createMany({ data: incidents });
      await prisma.incidentHistory.createMany({ data: history });
      console.log(`Creadas ${Math.min(offset + BATCH_SIZE, count)} de ${count} incidencias sintéticas…`);
    }
    console.log(`Listo. Para eliminarlas: pnpm --filter @bagua-limpia/api db:seed:synthetic -- --limpiar`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
