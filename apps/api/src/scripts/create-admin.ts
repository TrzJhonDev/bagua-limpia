import { createHmac } from "node:crypto";
import { resolve } from "node:path";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { argon2id, hash } from "argon2";
import { config as loadEnvironment } from "dotenv";
import { PrismaClient, UserRole } from "../generated/prisma/client";

loadEnvironment({ path: resolve(process.cwd(), "../../.env") });

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Falta la variable temporal ${name}.`);
  return value;
}

async function main() {
  const dni = required("BOOTSTRAP_ADMIN_DNI");
  const fullName = required("BOOTSTRAP_ADMIN_NAME");
  const password = required("BOOTSTRAP_ADMIN_PASSWORD");
  const hmacSecret = required("AUTH_HMAC_SECRET");
  const connectionString = required("DATABASE_URL");

  if (!/^\d{8}$/.test(dni)) throw new Error("El DNI debe tener exactamente 8 dígitos.");
  if (fullName.length < 3 || fullName.length > 160) throw new Error("El nombre no es válido.");
  if (password.length < 12 || password.length > 128) {
    throw new Error("La contraseña debe tener entre 12 y 128 caracteres.");
  }

  const adapter = new PrismaMariaDb(connectionString);
  const prisma = new PrismaClient({ adapter });
  try {
    const dniHash = createHmac("sha256", hmacSecret).update(dni).digest("hex");
    const existing = await prisma.worker.findUnique({ where: { dniHash }, select: { id: true } });
    if (existing) throw new Error("Ya existe personal registrado con ese DNI.");

    const role = await prisma.role.findUnique({ where: { code: UserRole.ADMIN }, select: { id: true } });
    if (!role) throw new Error("No existe el rol ADMIN. Ejecuta primero las migraciones.");

    const passwordHash = await hash(password, {
      type: argon2id,
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
    });
    await prisma.worker.create({
      data: { dniHash, fullName, passwordHash, roleId: role.id },
    });
    console.log("Administrador inicial creado correctamente. No se mostraron credenciales.");
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "No fue posible crear el administrador.");
  process.exitCode = 1;
});
