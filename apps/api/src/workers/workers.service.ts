import { randomBytes } from "node:crypto";
import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { AuthCryptoService } from "../auth/auth-crypto.service";
import { IncidentStatus, type UserRole } from "../generated/prisma/client";
import type { PersonLookup } from "../identity/identity-provider";
import { IdentityVerificationService } from "../identity/identity-verification.service";
import { PrismaService } from "../prisma/prisma.service";
import { ACTIVATION_CODE_TTL_HOURS, formatActivationCode, generateActivationCode } from "./activation-code";
import type { InviteWorkerDto, UpdateWorkerDto } from "./dto/manage-worker.dto";

export type WorkerStatus = "active" | "invited" | "invitation-expired" | "deactivated";

const PREVIEW_TTL_MS = 10 * 60_000;
const CLOSED_INCIDENT_STATUSES: IncidentStatus[] = [IncidentStatus.RESOLVED, IncidentStatus.REJECTED];

const workerSelect = {
  id: true,
  fullName: true,
  active: true,
  createdAt: true,
  role: { select: { code: true } },
  // Solo cuentan las incidencias abiertas: una resuelta o rechazada ya no se puede reasignar, así que no debe
  // impedir desactivar la cuenta ni inflar la carga de trabajo.
  _count: { select: { assignments: { where: { active: true, incident: { is: { status: { notIn: CLOSED_INCIDENT_STATUSES } } } } } } },
  invitations: {
    where: { usedAt: null, revokedAt: null },
    orderBy: { createdAt: "desc" },
    take: 1,
    select: { expiresAt: true },
  },
} as const;

type WorkerRecord = {
  id: string;
  fullName: string;
  active: boolean;
  createdAt: Date;
  role: { code: UserRole };
  _count: { assignments: number };
  invitations: { expiresAt: Date }[];
};

// Estado visible en el panel. Una cuenta inactiva con una invitación vigente aún no fue activada.
export function workerStatusOf(worker: Pick<WorkerRecord, "active" | "invitations">, now: Date = new Date()): WorkerStatus {
  if (worker.active) return "active";
  const pending = worker.invitations[0];
  if (!pending) return "deactivated";
  return pending.expiresAt > now ? "invited" : "invitation-expired";
}

function toWorkerSummary(worker: WorkerRecord, now: Date = new Date()) {
  return {
    id: worker.id,
    fullName: worker.fullName,
    role: worker.role.code,
    active: worker.active,
    status: workerStatusOf(worker, now),
    invitationExpiresAt: worker.invitations[0]?.expiresAt.toISOString() ?? null,
    activeAssignments: worker._count.assignments,
    createdAt: worker.createdAt.toISOString(),
  };
}

function isUniqueViolation(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "P2002";
}

/**
 * Altas del personal por invitación: el administrador no conoce nunca la contraseña de nadie.
 * Invita (DNI + rol) → el sistema genera un código de activación de un solo uso → la persona lo usa para crear
 * su propia contraseña (ver WorkerActivationService). El DNI solo se guarda protegido: el listado nunca puede mostrarlo.
 */
@Injectable()
export class WorkersService {
  // Nombre confirmado por el servicio de validación en la vista previa, para no gastar otra consulta al invitar
  // ni confiar en el nombre que envíe el navegador. Vive en memoria unos minutos.
  private readonly previews = new Map<string, { fullName: string; expiresAt: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: AuthCryptoService,
    private readonly identity: IdentityVerificationService,
  ) {}

  async list() {
    this.requirePersistence();
    try {
      const workers = await this.prisma.db.worker.findMany({
        select: workerSelect,
        orderBy: [{ active: "desc" }, { fullName: "asc" }],
      });
      const now = new Date();
      return { workers: workers.map((worker) => toWorkerSummary(worker, now)) };
    } catch (error) {
      this.rethrow(error);
    }
  }

  // Vista previa para que el administrador confirme que el DNI corresponde a la persona correcta.
  async lookup(actorId: string, dni: string) {
    this.requirePersistence();
    try {
      const dniHash = this.crypto.protectIdentifier(dni);
      const existing = await this.prisma.db.worker.findUnique({ where: { dniHash }, select: { id: true, fullName: true } });
      const provider = this.identity.providerSummary.name;
      // Si ya hay una cuenta con ese DNI no se gasta una consulta: se usa «Nuevo código» desde la lista.
      if (existing) return { existingWorker: existing, person: { status: "SKIPPED" as const }, provider };

      const person = await this.safeLookup(dni);
      if (person.status === "FOUND") this.rememberPreview(actorId, dniHash, person.fullName);
      return { existingWorker: null, person: person.status === "FOUND" ? person : { status: person.status }, provider };
    } catch (error) {
      this.rethrow(error);
    }
  }

  async invite(actorId: string, input: InviteWorkerDto) {
    this.requirePersistence();
    try {
      const dniHash = this.crypto.protectIdentifier(input.dni);
      const existing = await this.prisma.db.worker.findUnique({ where: { dniHash }, select: { id: true } });
      if (existing) throw new ConflictException("Ya existe una cuenta con ese DNI. Usa «Nuevo código» en la lista.");

      const { fullName, nameValidated } = await this.resolveName(actorId, dniHash, input);
      const code = generateActivationCode();
      const codeHash = this.crypto.protectActivationCode(code);
      // La cuenta nace inactiva con una contraseña aleatoria que nadie conoce: solo el código permite activarla.
      const placeholderHash = await this.crypto.hashPassword(randomBytes(32).toString("hex"));
      const expiresAt = new Date(Date.now() + ACTIVATION_CODE_TTL_HOURS * 3_600_000);

      const worker = await this.prisma.db.$transaction(async (transaction) => {
        const role = await transaction.role.findUnique({ where: { code: input.role }, select: { id: true } });
        if (!role) throw new ServiceUnavailableException("El rol elegido no está configurado en la base de datos.");
        let created: WorkerRecord;
        try {
          created = await transaction.worker.create({
            data: { dniHash, fullName, passwordHash: placeholderHash, roleId: role.id, active: false },
            select: workerSelect,
          });
        } catch (error) {
          if (isUniqueViolation(error)) throw new ConflictException("Ya existe una cuenta con ese DNI. Usa «Nuevo código» en la lista.");
          throw error;
        }
        await transaction.workerInvitation.create({ data: { workerId: created.id, codeHash, expiresAt, createdById: actorId } });
        await transaction.auditEvent.create({
          data: {
            actorId,
            eventType: "WORKER_INVITED",
            objectType: "worker",
            objectId: created.id,
            metadata: { role: input.role, nameValidated, provider: this.identity.providerSummary.name },
          },
        });
        return { ...created, invitations: [{ expiresAt }] };
      });
      return { worker: toWorkerSummary(worker), activationCode: formatActivationCode(code), expiresAt: expiresAt.toISOString() };
    } catch (error) {
      this.rethrow(error);
    }
  }

  // Nuevo código para quien no activó a tiempo o olvidó su contraseña. El código se muestra una sola vez.
  async reissueInvitation(actorId: string, workerId: string) {
    this.requirePersistence();
    if (actorId === workerId) throw new ForbiddenException("No puedes generar un código de activación para tu propia cuenta.");
    try {
      const code = generateActivationCode();
      const codeHash = this.crypto.protectActivationCode(code);
      const expiresAt = new Date(Date.now() + ACTIVATION_CODE_TTL_HOURS * 3_600_000);

      await this.prisma.db.$transaction(async (transaction) => {
        const worker = await transaction.worker.findUnique({ where: { id: workerId }, select: { id: true, active: true } });
        if (!worker) throw new NotFoundException("La cuenta del personal no existe.");
        if (!worker.active) {
          // Una cuenta desactivada a propósito no se reactiva por esta vía: primero se reactiva en la lista.
          const total = await transaction.workerInvitation.count({ where: { workerId } });
          const used = await transaction.workerInvitation.count({ where: { workerId, usedAt: { not: null } } });
          if (total === 0 || used > 0) {
            throw new ConflictException("La cuenta está desactivada. Reactívala primero para poder generar un código.");
          }
        }
        const now = new Date();
        await transaction.workerInvitation.updateMany({ where: { workerId, usedAt: null, revokedAt: null }, data: { revokedAt: now } });
        await transaction.workerInvitation.create({ data: { workerId, codeHash, expiresAt, createdById: actorId } });
        await transaction.auditEvent.create({
          data: { actorId, eventType: "WORKER_INVITATION_REISSUED", objectType: "worker", objectId: workerId, metadata: {} },
        });
      });
      return { activationCode: formatActivationCode(code), expiresAt: expiresAt.toISOString() };
    } catch (error) {
      this.rethrow(error);
    }
  }

  async update(actorId: string, workerId: string, input: UpdateWorkerDto) {
    this.requirePersistence();
    if (actorId === workerId) {
      throw new ForbiddenException("No puedes cambiar tu propio rol ni desactivar tu propia cuenta.");
    }
    try {
      const worker = await this.prisma.db.$transaction(async (transaction) => {
        const current = await transaction.worker.findUnique({ where: { id: workerId }, select: workerSelect });
        if (!current) throw new NotFoundException("La cuenta del personal no existe.");
        const deactivating = input.active === false && current.active;
        const activating = input.active === true && !current.active;
        if (deactivating && current._count.assignments > 0) {
          throw new ConflictException(
            `Esta persona tiene ${current._count.assignments} incidencia(s) asignada(s). Reasígnalas antes de desactivar la cuenta.`,
          );
        }
        if (activating) {
          // Una cuenta que nunca se activó no tiene contraseña real: debe activarla con su código.
          const total = await transaction.workerInvitation.count({ where: { workerId } });
          const used = await transaction.workerInvitation.count({ where: { workerId, usedAt: { not: null } } });
          if (total > 0 && used === 0) {
            throw new ConflictException("Esta cuenta todavía no fue activada. La persona debe activarla con su código.");
          }
        }
        const roleId = input.role && input.role !== current.role.code
          ? (await transaction.role.findUnique({ where: { code: input.role }, select: { id: true } }))?.id
          : undefined;
        if (input.role && input.role !== current.role.code && !roleId) {
          throw new ServiceUnavailableException("El rol elegido no está configurado en la base de datos.");
        }
        const now = new Date();
        const updated = await transaction.worker.update({
          where: { id: workerId },
          data: {
            ...(roleId ? { roleId } : {}),
            ...(input.active !== undefined ? { active: input.active } : {}),
            updatedAt: now,
          },
          select: workerSelect,
        });
        if (deactivating) {
          // Al desactivar se cierran sus sesiones y se anulan sus códigos de activación pendientes.
          await transaction.authSession.updateMany({ where: { workerId, revokedAt: null }, data: { revokedAt: now } });
          await transaction.workerInvitation.updateMany({ where: { workerId, usedAt: null, revokedAt: null }, data: { revokedAt: now } });
          // Las asignaciones que quedaban sobre incidencias ya cerradas se liberan (las abiertas bloquearon el paso anterior).
          await transaction.incidentAssignment.updateMany({ where: { workerId, active: true }, data: { active: false, unassignedAt: now } });
        }
        await transaction.auditEvent.create({
          data: {
            actorId,
            eventType: "WORKER_UPDATED",
            objectType: "worker",
            objectId: workerId,
            metadata: {
              ...(roleId ? { previousRole: current.role.code, role: input.role } : {}),
              ...(input.active !== undefined && input.active !== current.active ? { active: input.active } : {}),
            },
          },
        });
        return deactivating ? { ...updated, invitations: [] } : updated;
      });
      return { worker: toWorkerSummary(worker) };
    } catch (error) {
      this.rethrow(error);
    }
  }

  // Nombre de la cuenta: el que confirma el servicio de validación; solo si no puede, el que escriba el administrador.
  private async resolveName(actorId: string, dniHash: string, input: InviteWorkerDto) {
    const remembered = this.takePreview(actorId, dniHash);
    if (remembered) return { fullName: remembered, nameValidated: true };

    const person = await this.safeLookup(input.dni);
    if (person.status === "FOUND") return { fullName: person.fullName, nameValidated: true };
    if (person.status === "NOT_FOUND") {
      throw new BadRequestException("No se encontró ese DNI en el servicio de validación. Revisa el número.");
    }
    const typed = input.fullName?.trim() ?? "";
    if (typed.length < 3) {
      throw new BadRequestException("No se pudo validar el DNI. Escribe el nombre completo de la persona para continuar sin validarlo.");
    }
    return { fullName: typed, nameValidated: false };
  }

  // Una cuota agotada o una caída del servicio no debe impedir invitar: se cae al nombre escrito a mano.
  private async safeLookup(dni: string): Promise<PersonLookup> {
    try {
      return await this.identity.lookupPerson(dni);
    } catch (error) {
      if (error instanceof ServiceUnavailableException) return { status: "UNAVAILABLE" };
      throw error;
    }
  }

  private rememberPreview(actorId: string, dniHash: string, fullName: string) {
    const now = Date.now();
    for (const [key, value] of this.previews) if (value.expiresAt <= now) this.previews.delete(key);
    this.previews.set(`${actorId}:${dniHash}`, { fullName, expiresAt: now + PREVIEW_TTL_MS });
  }

  private takePreview(actorId: string, dniHash: string) {
    const key = `${actorId}:${dniHash}`;
    const preview = this.previews.get(key);
    this.previews.delete(key);
    return preview && preview.expiresAt > Date.now() ? preview.fullName : null;
  }

  private requirePersistence() {
    if (!this.prisma.enabled) {
      throw new ServiceUnavailableException("La gestión del personal requiere la base de datos.");
    }
  }

  private rethrow(error: unknown): never {
    if (error instanceof HttpException) throw error;
    throw new ServiceUnavailableException("No fue posible consultar o actualizar el personal.");
  }
}
