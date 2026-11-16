import { createHmac } from "node:crypto";
import { resolve } from "node:path";
import { createDatabaseAdapter } from "../prisma/database-adapter";
import { argon2id, hash } from "argon2";
import { config as loadEnvironment } from "dotenv";
import { PrismaClient } from "../generated/prisma/client";

loadEnvironment({ path: resolve(process.cwd(), "../../.env") });

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Falta la variable temporal ${name}.`);
  return value;
}

async function main() {
  const dni = required("RESET_WORKER_DNI");
  const password = required("RESET_WORKER_PASSWORD");
  const hmacSecret = required("AUTH_HMAC_SECRET");
  const connectionString = required("DATABASE_URL");

  if (!/^\d{8}$/.test(dni)) throw new Error("El DNI debe tener exactamente 8 dígitos.");
  if (password.length < 12 || password.length > 128) {
    throw new Error("La contraseña debe tener entre 12 y 128 caracteres.");
  }

  const adapter = createDatabaseAdapter(connectionString);
  const prisma = new PrismaClient({ adapter });

  try {
    const dniHash = createHmac("sha256", hmacSecret).update(dni).digest("hex");
    const worker = await prisma.worker.findUnique({
      where: { dniHash },
      select: { id: true, active: true },
    });

    if (!worker) throw new Error("No existe personal registrado con ese DNI.");
    if (!worker.active) throw new Error("La cuenta está desactivada; actívala antes de cambiar su contraseña.");

    const passwordHash = await hash(password, {
      type: argon2id,
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
    });
    const now = new Date();

    await prisma.$transaction([
      prisma.worker.update({
        where: { id: worker.id },
        data: { passwordHash, updatedAt: now },
      }),
      prisma.authSession.updateMany({
        where: { workerId: worker.id, revokedAt: null },
        data: { revokedAt: now },
      }),
      prisma.auditEvent.create({
        data: {
          actorId: worker.id,
          eventType: "AUTH_PASSWORD_RESET",
          objectType: "worker",
          objectId: worker.id,
          metadata: { source: "local_cli" },
        },
      }),
    ]);

    console.log("Contraseña restablecida correctamente. Las sesiones anteriores fueron cerradas.");
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "No fue posible restablecer la contraseña.");
  process.exitCode = 1;
});
