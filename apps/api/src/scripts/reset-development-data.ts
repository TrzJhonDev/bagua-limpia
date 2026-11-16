import { readdir, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { createDatabaseAdapter } from "../prisma/database-adapter";
import { config as loadEnvironment } from "dotenv";
import { PrismaClient } from "../generated/prisma/client";
import { assertDevelopmentDatabase, describeDatabaseTarget, developmentDatabaseOptionsFromEnvironment } from "../config/development-database";
import { isIncidentPhotoFile, resetSteps } from "./reset-development-plan";

// Limpia los datos de DESARROLLO para empezar de cero (por ejemplo, con tu administrador real).
// Es seguro por defecto: sin --confirmar solo MUESTRA lo que borraría.
//
//   pnpm --filter @bagua-limpia/api db:reset:dev                          (simulación)
//   pnpm --filter @bagua-limpia/api db:reset:dev -- --confirmar           (borra de verdad)
//   pnpm --filter @bagua-limpia/api db:reset:dev -- --confirmar --mantener-ciudadanos
//
// Solo funciona con NODE_ENV=development contra la base bagua_limpia_dev (local, o remota si se autoriza con
// DEVELOPMENT_DATABASE_ALLOW_REMOTE=true). No toca roles, categorías,
// sectores ni la configuración del sistema.

loadEnvironment({ path: resolve(process.cwd(), "../../.env") });

type Delegate = {
  count: (args?: { where?: Record<string, unknown> }) => Promise<number>;
  deleteMany: (args?: { where?: Record<string, unknown> }) => Promise<{ count: number }>;
};

async function listPhotoFiles(directory: string | undefined) {
  if (!directory) return [];
  try {
    return (await readdir(resolve(directory))).filter(isIncidentPhotoFile);
  } catch {
    return [];
  }
}

async function main() {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("Falta DATABASE_URL en el .env local.");
  assertDevelopmentDatabase(process.env.NODE_ENV, connectionString, developmentDatabaseOptionsFromEnvironment());

  const args = process.argv.slice(2);
  const confirm = args.includes("--confirmar");
  const steps = resetSteps({ keepCitizens: args.includes("--mantener-ciudadanos") });
  const prisma = new PrismaClient({ adapter: createDatabaseAdapter(connectionString) });
  const delegates = prisma as unknown as Record<string, Delegate>;
  const photoDirectory = process.env.INCIDENT_PHOTO_LOCAL_DIR;

  try {
    console.log(confirm ? "BORRANDO datos de desarrollo…" : "SIMULACIÓN: esto es lo que se borraría (no se borra nada).");
    console.log(`Base de datos: ${describeDatabaseTarget(connectionString)}\n`);
    const counts: number[] = [];
    for (const step of steps) {
      const count = await delegates[step.model]!.count(step.where ? { where: step.where } : undefined);
      counts.push(count);
      console.log(`  ${step.label.padEnd(38)} ${String(count).padStart(6)}`);
    }
    const photos = await listPhotoFiles(photoDirectory);
    console.log(`  ${"Archivos de fotografías en disco".padEnd(38)} ${String(photos.length).padStart(6)}`);

    if (!confirm) {
      console.log("\nNo se borró nada. Para borrar de verdad, agrega --confirmar.");
      return;
    }

    // Todo o nada: si falla un paso, no se borra nada.
    await prisma.$transaction(steps.map((step) => delegates[step.model]!.deleteMany(step.where ? { where: step.where } : undefined)) as never);
    let removedPhotos = 0;
    for (const file of photos) {
      await unlink(resolve(photoDirectory as string, file)).then(() => { removedPhotos += 1; }, () => undefined);
    }
    console.log(`\nListo. Se borraron ${counts.reduce((total, count) => total + count, 0)} registros y ${removedPhotos} fotografías.`);
    console.log("Se conservaron roles, categorías, sectores y la configuración del sistema.");
    console.log("Siguiente paso: crea tu administrador con .\\infrastructure\\scripts\\create-admin.ps1");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "No fue posible completar la limpieza.");
  process.exitCode = 1;
});
