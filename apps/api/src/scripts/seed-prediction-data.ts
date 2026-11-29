import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { config as loadEnvironment } from "dotenv";
import { createDatabaseAdapter } from "../prisma/database-adapter";
import { IncidentStatus, PrismaClient } from "../generated/prisma/client";
import { assertDevelopmentDatabase, developmentDatabaseOptionsFromEnvironment } from "../config/development-database";
import { SECTOR_NAME_PREFIX, buildSectorCells, sectorBoundary } from "./prediction-context";
import { generateIncidentPoints, statusForAge } from "./prediction-seed";
import { DAY_MS, buildHistory, seededRandom } from "./synthetic-common";

// Genera incidencias SINTÉTICAS con historial de 24 meses y crea las zonas de análisis (grupos de cuadras de la ciudad de
// Bagua + puntos de interés de OpenStreetMap) para el módulo de predicción. Solo funciona contra la base de desarrollo
// verificada y todo queda marcado como sintético (is_synthetic = true). No usa tu sesión ni la API: escribe directo en la base,
// igual que db:seed:synthetic.
//
// Uso: pnpm --filter @bagua-limpia/api db:seed:prediccion -- --cantidad 5000
//      pnpm --filter @bagua-limpia/api db:seed:prediccion -- --cantidad 5000 --semilla 2026 --dias 730
//      pnpm --filter @bagua-limpia/api db:seed:prediccion -- --agregar --cantidad 100   (suma más sin borrar lo existente)
//      pnpm --filter @bagua-limpia/api db:seed:prediccion -- --agregar --cantidad 40 --dias 10 --resueltas   (recientes y resueltas)
//      pnpm --filter @bagua-limpia/api db:seed:prediccion -- --limpiar

loadEnvironment({ path: resolve(process.cwd(), "../../.env") });

const CODE_PREFIX = "BL-PRED-";
// Incluye el nombre de la versión anterior (cuadrícula) para que --limpiar también la borre.
const LEGACY_SECTOR_PREFIX = "Cuadrante ";
const SECTOR_PREFIXES = [SECTOR_NAME_PREFIX, LEGACY_SECTOR_PREFIX];
const BATCH_SIZE = 300;
const MAX_COUNT = 20000;
const DEFAULT_COUNT = 5000;
const DEFAULT_DAYS = 730;
const DEFAULT_SEED = 2026;

function readOption(args: string[], name: string, fallback: number) {
  const index = args.indexOf(name);
  if (index === -1) return fallback;
  const value = Number(args[index + 1]);
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} debe ser un entero positivo.`);
  return value;
}

async function main() {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("Falta DATABASE_URL en el .env local.");
  assertDevelopmentDatabase(process.env.NODE_ENV, connectionString, developmentDatabaseOptionsFromEnvironment());

  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  const prisma = new PrismaClient({ adapter: createDatabaseAdapter(connectionString) });

  try {
    if (args.includes("--limpiar")) {
      const ids = (await prisma.incident.findMany({ where: { publicCode: { startsWith: CODE_PREFIX }, isSynthetic: true }, select: { id: true } })).map((row) => row.id);
      await prisma.incidentHistory.deleteMany({ where: { incidentId: { in: ids } } });
      await prisma.intervention.deleteMany({ where: { incidentId: { in: ids } } });
      await prisma.incidentAssignment.deleteMany({ where: { incidentId: { in: ids } } });
      const incidents = await prisma.incident.deleteMany({ where: { id: { in: ids } } });

      const sectors = await prisma.sector.findMany({ where: { isSynthetic: true, OR: SECTOR_PREFIXES.map((prefix) => ({ name: { startsWith: prefix } })) }, select: { id: true } });
      const sectorIds = sectors.map((sector) => sector.id);
      const predictions = await prisma.prediction.deleteMany({ where: { sectorId: { in: sectorIds } } });
      const versions = await prisma.modelVersion.deleteMany({ where: { metrics: { path: ["synthetic"], equals: true }, predictions: { none: {} } } });
      // Un sector con incidencias de otro origen no se borra: se conserva para no dejar datos huérfanos.
      const free: string[] = [];
      for (const id of sectorIds) if ((await prisma.incident.count({ where: { sectorId: id } })) === 0) free.push(id);
      const removed = await prisma.sector.deleteMany({ where: { id: { in: free } } });
      console.log(`Se eliminaron ${incidents.count} incidencias, ${predictions.count} predicciones, ${versions.count} versiones de modelo y ${removed.count} sectores sintéticos.`);
      return;
    }

    const count = readOption(args, "--cantidad", DEFAULT_COUNT);
    const days = readOption(args, "--dias", DEFAULT_DAYS);
    const seed = readOption(args, "--semilla", DEFAULT_SEED);
    if (count > MAX_COUNT) throw new Error(`La cantidad máxima es ${MAX_COUNT}.`);

    const categories = await prisma.category.findMany({ where: { active: true }, select: { id: true, name: true } });
    if (categories.length === 0) throw new Error("No hay categorías activas para asignar a las incidencias.");
    const existing = await prisma.incident.count({ where: { publicCode: { startsWith: CODE_PREFIX } } });
    const append = args.includes("--agregar");
    const resolvedOnly = args.includes("--resueltas"); // todas las incidencias nuevas quedan en estado Resuelta
    if (existing > 0 && !append) throw new Error(`Ya hay ${existing} incidencias de predicción. Ejecuta primero con --limpiar para empezar de cero, o con --agregar para sumar más sin borrar.`);
    // Con --agregar los códigos continúan desde la última incidencia y la semilla cambia, para no repetir los mismos puntos.
    const last = existing > 0 ? await prisma.incident.findFirst({ where: { publicCode: { startsWith: CODE_PREFIX } }, orderBy: { publicCode: "desc" }, select: { publicCode: true } }) : null;
    const codeOffset = last ? Number(last.publicCode.slice(CODE_PREFIX.length)) : 0;
    if (!Number.isInteger(codeOffset)) throw new Error("No se pudo leer el último código de las incidencias de predicción.");

    const legacy = await prisma.sector.count({ where: { isSynthetic: true, active: true, name: { startsWith: LEGACY_SECTOR_PREFIX } } });
    if (legacy > 0) throw new Error("Quedan sectores de la cuadrícula anterior. Ejecuta primero con --limpiar.");

    const random = seededRandom(append ? seed + codeOffset : seed);
    const cells = buildSectorCells();
    const blockLabels = new Map(cells.flatMap((cell) => cell.blocks.map((block) => [block.code, block.label] as const)));
    const sectorIds = new Map<string, string>();
    for (const cell of cells) {
      const boundary = sectorBoundary(cell);
      const sector = await prisma.sector.upsert({
        where: { name: cell.name },
        create: { name: cell.name, boundary, active: true, isSynthetic: true },
        update: { boundary, active: true, isSynthetic: true },
      });
      sectorIds.set(cell.code, sector.id);
    }
    console.log(`Zonas de análisis listas: ${cells.length} (${blockLabels.size} cuadras y áreas abiertas dentro de Bagua, con datos de OpenStreetMap).`);

    const now = Date.now();
    const points = generateIncidentPoints(cells, count, now, days, random);

    for (let offset = 0; offset < points.length; offset += BATCH_SIZE) {
      const incidents = [];
      const history = [];
      for (let index = offset; index < Math.min(offset + BATCH_SIZE, points.length); index += 1) {
        const point = points[index]!;
        const id = randomUUID();
        const category = categories[Math.floor(random() * categories.length)]!;
        const ageDays = (now - point.createdAt.getTime()) / DAY_MS;
        const status = resolvedOnly ? IncidentStatus.RESOLVED : statusForAge(ageDays, random);
        incidents.push({
          id,
          publicCode: `${CODE_PREFIX}${String(codeOffset + index + 1).padStart(6, "0")}`,
          categoryId: category.id,
          sectorId: sectorIds.get(point.sectorCode)!,
          description: `DATO SINTÉTICO DE PREDICCIÓN: ${category.name.toLocaleLowerCase("es-PE")} generado para entrenar y probar el módulo analítico.`,
          status,
          latitude: point.latitude,
          longitude: point.longitude,
          addressReference: `${blockLabels.get(point.blockCode)!} (ubicación sintética)`.slice(0, 300),
          isSynthetic: true,
          createdAt: point.createdAt,
          updatedAt: point.createdAt,
        });
        history.push(...buildHistory(id, status, point.createdAt, now, random));
      }
      await prisma.incident.createMany({ data: incidents });
      await prisma.incidentHistory.createMany({ data: history });
      console.log(`Creadas ${Math.min(offset + BATCH_SIZE, points.length)} de ${points.length} incidencias sintéticas…`);
    }
    console.log(`Listo (semilla ${seed}, ${days} días). Para borrarlo todo: pnpm --filter @bagua-limpia/api db:seed:prediccion -- --limpiar`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
