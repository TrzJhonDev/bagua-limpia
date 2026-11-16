import { createHmac } from "node:crypto";
import { resolve } from "node:path";
import { createDatabaseAdapter } from "../prisma/database-adapter";
import { argon2id, hash } from "argon2";
import { config as loadEnvironment } from "dotenv";
import { PrismaClient, UserRole } from "../generated/prisma/client";
import { assertDevelopmentDatabase, developmentDatabaseOptionsFromEnvironment } from "../config/development-database";

loadEnvironment({ path: resolve(process.cwd(), "../../.env") });

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Falta la variable temporal ${name}.`);
  return value;
}

const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.ADMIN]: "Administrador",
  [UserRole.SUPERVISOR]: "Supervisor",
  [UserRole.OPERATOR]: "Operario",
};

function parseRole(value: string | undefined) {
  const normalized = (value ?? "ADMIN").trim().toUpperCase();
  if (!Object.values(UserRole).includes(normalized as UserRole)) {
    throw new Error("El rol debe ser ADMIN, SUPERVISOR u OPERATOR.");
  }
  return normalized as UserRole;
}

async function main() {
  const dni = required("BOOTSTRAP_ADMIN_DNI");
  const fullName = required("BOOTSTRAP_ADMIN_NAME");
  const password = required("BOOTSTRAP_ADMIN_PASSWORD");
  const hmacSecret = required("AUTH_HMAC_SECRET");
  const connectionString = required("DATABASE_URL");
  const roleCode = parseRole(process.env.BOOTSTRAP_ADMIN_ROLE);

  assertDevelopmentDatabase(process.env.NODE_ENV, connectionString, developmentDatabaseOptionsFromEnvironment());

  if (!/^\d{8}$/.test(dni)) throw new Error("El DNI debe tener exactamente 8 dígitos.");
  if (fullName.length < 3 || fullName.length > 160) throw new Error("El nombre no es válido.");
  if (password.length < 12 || password.length > 128) {
    throw new Error("La contraseña debe tener entre 12 y 128 caracteres.");
  }

  const adapter = createDatabaseAdapter(connectionString);
  const prisma = new PrismaClient({ adapter });
  try {
    const dniHash = createHmac("sha256", hmacSecret).update(dni).digest("hex");
    const existing = await prisma.worker.findUnique({
      where: { dniHash },
      select: { id: true },
    });
    if (existing) {
      const syntheticMarker = await prisma.auditEvent.findFirst({
        where: {
          actorId: existing.id,
          objectId: existing.id,
          eventType: "AUTH_LOCAL_ADMIN_BOOTSTRAPPED",
        },
        select: { id: true },
      });
      if (!syntheticMarker) {
        throw new Error("La cuenta existente no fue creada por el bootstrap sintético local.");
      }
    }

    const role = await prisma.role.findUnique({ where: { code: roleCode }, select: { id: true } });
    if (!role) throw new Error(`No existe el rol ${roleCode}. Ejecuta primero las migraciones.`);

    const passwordHash = await hash(password, {
      type: argon2id,
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
    });
    const now = new Date();
    const worker = await prisma.worker.upsert({
      where: { dniHash },
      create: { dniHash, fullName, passwordHash, roleId: role.id },
      update: { fullName, passwordHash, roleId: role.id, active: true, updatedAt: now },
    });
    await prisma.$transaction([
      prisma.authSession.updateMany({
        where: { workerId: worker.id, revokedAt: null },
        data: { revokedAt: now },
      }),
      prisma.auditEvent.create({
        data: {
          actorId: worker.id,
          eventType: "AUTH_LOCAL_ADMIN_BOOTSTRAPPED",
          objectType: "worker",
          objectId: worker.id,
          metadata: { source: "local_cli", synthetic: true, role: roleCode },
        },
      }),
    ]);
    console.log(`Cuenta sintética local (${ROLE_LABELS[roleCode]}) preparada correctamente. No se mostraron credenciales.`);
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "No fue posible crear el administrador.");
  process.exitCode = 1;
});
