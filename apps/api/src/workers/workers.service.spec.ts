import { ServiceUnavailableException } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import type { AuthCryptoService } from "../auth/auth-crypto.service";
import { ROLES_KEY } from "../auth/decorators/roles.decorator";
import { RolesGuard } from "../auth/guards/roles.guard";
import { WorkerSessionGuard } from "../auth/guards/worker-session.guard";
import { UserRole } from "../generated/prisma/client";
import type { PersonLookup } from "../identity/identity-provider";
import type { IdentityVerificationService } from "../identity/identity-verification.service";
import type { PrismaService } from "../prisma/prisma.service";
import { AdminWorkersController } from "./admin-workers.controller";
import { WorkersService, workerStatusOf } from "./workers.service";

type AsyncMock<T> = ((...args: unknown[]) => Promise<T>) & { calls: unknown[][] };

function resolvedMock<T>(value: T): AsyncMock<T> {
  const calls: unknown[][] = [];
  const mock = (async (...args: unknown[]) => { calls.push(args); return value; }) as AsyncMock<T>;
  mock.calls = calls;
  return mock;
}

const DNI = "12345678";
const ACTOR = "admin-1";
const fakeHash = (value: string) => "h-" + Buffer.from(value).toString("hex");
const CODE_FORMAT = /^[A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5}$/;

function workerRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "worker-2",
    fullName: "OPERARIO PRUEBA",
    active: true,
    createdAt: new Date("2026-11-01T00:00:00.000Z"),
    role: { code: UserRole.OPERATOR },
    _count: { assignments: 0 },
    invitations: [] as { expiresAt: Date }[],
    ...overrides,
  };
}

type Options = {
  existing?: { id: string; fullName: string } | null;
  workerById?: ReturnType<typeof workerRecord> | null;
  lookup?: PersonLookup | Error;
  totalInvitations?: number;
  usedInvitations?: number;
  createError?: unknown;
};

function subject(options: Options = {}) {
  const createdWorkers: unknown[] = [];
  const createdInvitations = resolvedMock({});
  const revokedInvitations = resolvedMock({ count: 1 });
  const revokedSessions = resolvedMock({ count: 1 });
  const releasedAssignments = resolvedMock({ count: 0 });
  const audit = resolvedMock({});
  const updateWorker = resolvedMock(workerRecord({ active: false }));
  const lookupPerson = resolvedMock<PersonLookup>({ status: "UNAVAILABLE" });
  const listQueries = resolvedMock([workerRecord()]);
  const db = {
    worker: {
      findUnique: async (args: { where: { dniHash?: string; id?: string } }) => args.where.dniHash ? options.existing ?? null : options.workerById ?? null,
      findMany: listQueries,
      create: async (args: unknown) => {
        createdWorkers.push(args);
        if (options.createError) throw options.createError;
        return workerRecord({ id: "new-worker", fullName: "NOMBRE", active: false });
      },
      update: updateWorker,
    },
    role: { findUnique: resolvedMock({ id: "role-id" }) },
    workerInvitation: {
      create: createdInvitations,
      updateMany: revokedInvitations,
      count: async (args: { where: { usedAt?: unknown } }) => args.where.usedAt ? options.usedInvitations ?? 0 : options.totalInvitations ?? 0,
    },
    authSession: { updateMany: revokedSessions },
    incidentAssignment: { updateMany: releasedAssignments },
    auditEvent: { create: audit },
    $transaction: async (callback: (client: unknown) => Promise<unknown>) => callback(db),
  };
  const identity = {
    providerSummary: { name: "apisperu", simulated: false, assurance: "dni-validated" },
    lookupPerson: async (dni: string) => {
      lookupPerson.calls.push([dni]);
      if (options.lookup instanceof Error) throw options.lookup;
      return options.lookup ?? { status: "UNAVAILABLE" };
    },
  } as unknown as IdentityVerificationService;
  const crypto = {
    protectIdentifier: fakeHash,
    protectActivationCode: (code: string) => "ch-" + Buffer.from(code).toString("hex"),
    hashPassword: async () => "placeholder-hash",
  } as unknown as AuthCryptoService;
  return {
    createdWorkers,
    createdInvitations,
    revokedInvitations,
    revokedSessions,
    releasedAssignments,
    listQueries,
    audit,
    updateWorker,
    lookupPerson,
    service: new WorkersService({ enabled: true, db } as unknown as PrismaService, crypto, identity),
  };
}

describe("AdminWorkersController", () => {
  it("solo permite el acceso a administradores con sesión municipal", () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AdminWorkersController)).toEqual([WorkerSessionGuard, RolesGuard]);
    expect(Reflect.getMetadata(ROLES_KEY, AdminWorkersController)).toEqual([UserRole.ADMIN]);
  });
});

describe("workerStatusOf", () => {
  const now = new Date("2026-11-16T12:00:00.000Z");
  const future = new Date("2026-11-18T12:00:00.000Z");
  const past = new Date("2026-11-10T12:00:00.000Z");

  it("distingue activa, invitada, invitación vencida y desactivada", () => {
    expect(workerStatusOf({ active: true, invitations: [] }, now)).toBe("active");
    expect(workerStatusOf({ active: true, invitations: [{ expiresAt: future }] }, now)).toBe("active");
    expect(workerStatusOf({ active: false, invitations: [{ expiresAt: future }] }, now)).toBe("invited");
    expect(workerStatusOf({ active: false, invitations: [{ expiresAt: past }] }, now)).toBe("invitation-expired");
    expect(workerStatusOf({ active: false, invitations: [] }, now)).toBe("deactivated");
  });
});

describe("WorkersService.lookup", () => {
  it("si ya existe una cuenta con ese DNI no gasta una consulta", async () => {
    const s = subject({ existing: { id: "worker-9", fullName: "YA EXISTE" } });

    const result = await s.service.lookup(ACTOR, DNI);

    expect(result.existingWorker).toEqual({ id: "worker-9", fullName: "YA EXISTE" });
    expect(result.person).toEqual({ status: "SKIPPED" });
    expect(s.lookupPerson.calls).toHaveLength(0);
  });

  it("devuelve el nombre que confirma el servicio y lo recuerda para la invitación", async () => {
    const s = subject({ lookup: { status: "FOUND", fullName: "JUAN CARLOS PEREZ GARCIA" } });

    const preview = await s.service.lookup(ACTOR, DNI);
    expect(preview.person).toEqual({ status: "FOUND", fullName: "JUAN CARLOS PEREZ GARCIA" });

    // Al invitar se usa el nombre confirmado: no se vuelve a consultar ni se confía en el que envíe el navegador.
    const invited = await s.service.invite(ACTOR, { dni: DNI, role: UserRole.OPERATOR, fullName: "OTRO NOMBRE" });
    expect(s.lookupPerson.calls).toHaveLength(1);
    expect((s.createdWorkers[0] as { data: { fullName: string } }).data.fullName).toBe("JUAN CARLOS PEREZ GARCIA");
    expect(invited.worker.status).toBe("invited");
  });

  it("una cuota agotada o una caída del servicio se informan como «no disponible»", async () => {
    await expect(subject({ lookup: { status: "UNAVAILABLE" } }).service.lookup(ACTOR, DNI)).resolves.toMatchObject({ person: { status: "UNAVAILABLE" } });
    await expect(subject({ lookup: new ServiceUnavailableException("cuota") }).service.lookup(ACTOR, DNI)).resolves.toMatchObject({ person: { status: "UNAVAILABLE" } });
    await expect(subject({ lookup: { status: "NOT_FOUND" } }).service.lookup(ACTOR, DNI)).resolves.toMatchObject({ person: { status: "NOT_FOUND" } });
  });
});

describe("WorkersService.invite", () => {
  it("crea la cuenta inactiva con una contraseña que nadie conoce y guarda solo la huella del código", async () => {
    const s = subject({ lookup: { status: "FOUND", fullName: "ANA TORRES RIOS" } });

    const result = await s.service.invite(ACTOR, { dni: DNI, role: UserRole.SUPERVISOR });

    const workerData = (s.createdWorkers[0] as { data: Record<string, unknown> }).data;
    expect(workerData).toEqual({ dniHash: fakeHash(DNI), fullName: "ANA TORRES RIOS", passwordHash: "placeholder-hash", roleId: "role-id", active: false });

    expect(result.activationCode).toMatch(CODE_FORMAT);
    const plainCode = result.activationCode.replace("-", "");
    const invitation = (s.createdInvitations.calls[0]?.[0] as { data: { codeHash: string; expiresAt: Date; createdById: string } }).data;
    expect(invitation.codeHash).toBe("ch-" + Buffer.from(plainCode).toString("hex"));
    expect(invitation.createdById).toBe(ACTOR);
    const hours = (invitation.expiresAt.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(71.9);
    expect(hours).toBeLessThanOrEqual(72);

    // El código y el DNI no aparecen en lo que se guarda ni en la auditoría.
    for (const stored of [JSON.stringify(workerData), JSON.stringify(s.audit.calls)]) {
      expect(stored).not.toContain(plainCode);
      expect(stored).not.toContain(DNI);
    }
    expect(JSON.stringify(s.audit.calls)).toContain('"nameValidated":true');
    expect(result.expiresAt).toBe(invitation.expiresAt.toISOString());
  });

  it("rechaza un DNI que el servicio no encuentra", async () => {
    await expect(subject({ lookup: { status: "NOT_FOUND" } }).service.invite(ACTOR, { dni: DNI, role: UserRole.OPERATOR })).rejects.toThrow(/No se encontró ese DNI/);
  });

  it("si el servicio no puede validar, exige el nombre escrito y deja constancia de que no se validó", async () => {
    await expect(subject({ lookup: { status: "UNAVAILABLE" } }).service.invite(ACTOR, { dni: DNI, role: UserRole.OPERATOR })).rejects.toThrow(/Escribe el nombre completo/);

    const s = subject({ lookup: { status: "UNAVAILABLE" } });
    await s.service.invite(ACTOR, { dni: DNI, role: UserRole.OPERATOR, fullName: "María Quispe" });
    expect((s.createdWorkers[0] as { data: { fullName: string } }).data.fullName).toBe("María Quispe");
    expect(JSON.stringify(s.audit.calls)).toContain('"nameValidated":false');
  });

  it("no invita a quien ya tiene cuenta, ni siquiera si otra solicitud se adelantó", async () => {
    await expect(subject({ existing: { id: "w", fullName: "X" } }).service.invite(ACTOR, { dni: DNI, role: UserRole.OPERATOR })).rejects.toThrow(/Ya existe una cuenta/);
    await expect(subject({ lookup: { status: "FOUND", fullName: "A B" }, createError: { code: "P2002" } }).service.invite(ACTOR, { dni: DNI, role: UserRole.OPERATOR })).rejects.toThrow(/Ya existe una cuenta/);
  });
});

describe("WorkersService.reissueInvitation", () => {
  it("anula los códigos pendientes y genera uno nuevo para una cuenta activa", async () => {
    const s = subject({ workerById: workerRecord() });

    const result = await s.service.reissueInvitation(ACTOR, "worker-2");

    expect(result.activationCode).toMatch(CODE_FORMAT);
    expect(s.revokedInvitations.calls[0]?.[0]).toEqual({ where: { workerId: "worker-2", usedAt: null, revokedAt: null }, data: { revokedAt: expect.any(Date) } });
    expect(s.createdInvitations.calls).toHaveLength(1);
    expect(JSON.stringify(s.audit.calls)).toContain("WORKER_INVITATION_REISSUED");
  });

  it("permite un código nuevo a quien nunca activó su cuenta", async () => {
    const s = subject({ workerById: workerRecord({ active: false }), totalInvitations: 1, usedInvitations: 0 });
    await expect(s.service.reissueInvitation(ACTOR, "worker-2")).resolves.toMatchObject({ activationCode: expect.stringMatching(CODE_FORMAT) });
  });

  it("no reactiva una cuenta desactivada a propósito", async () => {
    await expect(subject({ workerById: workerRecord({ active: false }), totalInvitations: 2, usedInvitations: 1 }).service.reissueInvitation(ACTOR, "worker-2")).rejects.toThrow(/desactivada/);
    await expect(subject({ workerById: workerRecord({ active: false }), totalInvitations: 0 }).service.reissueInvitation(ACTOR, "worker-2")).rejects.toThrow(/desactivada/);
  });

  it("no permite generarse un código a uno mismo y exige que la cuenta exista", async () => {
    await expect(subject().service.reissueInvitation(ACTOR, ACTOR)).rejects.toThrow(/propia cuenta/);
    await expect(subject({ workerById: null }).service.reissueInvitation(ACTOR, "worker-2")).rejects.toThrow(/no existe/);
  });
});

describe("WorkersService.update", () => {
  it("impide cambiar el propio rol o desactivar la propia cuenta", async () => {
    await expect(subject().service.update(ACTOR, ACTOR, { active: false })).rejects.toThrow(/propia cuenta/);
  });

  it("no desactiva a quien tiene incidencias asignadas", async () => {
    const s = subject({ workerById: workerRecord({ _count: { assignments: 3 } }) });
    await expect(s.service.update(ACTOR, "worker-2", { active: false })).rejects.toThrow(/3 incidencia/);
  });

  it("al desactivar cierra las sesiones y anula los códigos de activación pendientes", async () => {
    const s = subject({ workerById: workerRecord() });

    const result = await s.service.update(ACTOR, "worker-2", { active: false });

    expect(result.worker.active).toBe(false);
    expect(s.revokedSessions.calls[0]?.[0]).toEqual({ where: { workerId: "worker-2", revokedAt: null }, data: { revokedAt: expect.any(Date) } });
    expect(s.revokedInvitations.calls[0]?.[0]).toEqual({ where: { workerId: "worker-2", usedAt: null, revokedAt: null }, data: { revokedAt: expect.any(Date) } });
    // Libera las asignaciones sobre incidencias ya cerradas (las abiertas bloquean la desactivación).
    expect(s.releasedAssignments.calls[0]?.[0]).toEqual({ where: { workerId: "worker-2", active: true }, data: { active: false, unassignedAt: expect.any(Date) } });
  });

  it("solo cuenta como carga las incidencias abiertas: una resuelta o rechazada no impide desactivar", async () => {
    const s = subject({ workerById: workerRecord() });
    await s.service.list();
    const query = (s.listQueries.calls[0]?.[0] as { select: { _count: { select: { assignments: { where: unknown } } } } });
    expect(query.select._count.select.assignments.where).toEqual({ active: true, incident: { is: { status: { notIn: ["RESOLVED", "REJECTED"] } } } });
  });

  it("no reactiva una cuenta que nunca se activó, pero sí una desactivada que ya estuvo activa", async () => {
    const inactive = workerRecord({ active: false });
    await expect(subject({ workerById: inactive, totalInvitations: 1, usedInvitations: 0 }).service.update(ACTOR, "worker-2", { active: true })).rejects.toThrow(/todavía no fue activada/);
    await expect(subject({ workerById: inactive, totalInvitations: 1, usedInvitations: 1 }).service.update(ACTOR, "worker-2", { active: true })).resolves.toHaveProperty("worker");
    await expect(subject({ workerById: inactive, totalInvitations: 0 }).service.update(ACTOR, "worker-2", { active: true })).resolves.toHaveProperty("worker");
  });
});
