import type { ConfigService } from "@nestjs/config";
import type { AuthCryptoService } from "../auth/auth-crypto.service";
import type { AuthRateLimitService } from "../auth/auth-rate-limit.service";
import type { SessionService } from "../auth/session.service";
import { LEGAL_DOCUMENTS } from "../legal/legal-documents";
import { LegalService } from "../legal/legal.service";
import type { PrismaService } from "../prisma/prisma.service";
import { WorkerActivationService } from "./worker-activation.service";

type AsyncMock<T> = ((...args: unknown[]) => Promise<T>) & { calls: unknown[][] };

function resolvedMock<T>(value: T): AsyncMock<T> {
  const calls: unknown[][] = [];
  const mock = (async (...args: unknown[]) => { calls.push(args); return value; }) as AsyncMock<T>;
  mock.calls = calls;
  return mock;
}

const DNI = "12345678";
const CODE = "ABCDEFGHJK";
const PASSWORD = "Rio-Utcubamba-2026!";
const fakeHash = (value: string) => "h-" + Buffer.from(value).toString("hex");
const codeHash = (code: string) => "c" + Buffer.from(code).toString("hex").padEnd(63, "0").slice(0, 63);
const accepted = [{ key: "staff-terms", version: LEGAL_DOCUMENTS["staff-terms"].version }];
const validInput = { dni: DNI, code: CODE, password: PASSWORD, acceptedDocuments: accepted };

type Options = {
  worker?: { id: string; fullName: string; role: { code: string }; invitations: { id: string; codeHash: string }[] } | null;
  consumedCount?: number;
  rateLimitError?: Error;
};

const validWorker = {
  id: "worker-1",
  fullName: "ANA TORRES RIOS",
  role: { code: "OPERATOR" },
  invitations: [{ id: "invitation-1", codeHash: "" }],
};

function subject(options: Options = {}) {
  const worker = options.worker === undefined ? { ...validWorker, invitations: [{ id: "invitation-1", codeHash: codeHash(CODE) }] } : options.worker;
  const findUnique = resolvedMock(worker);
  const consumeInvitation = resolvedMock({ count: options.consumedCount ?? 1 });
  const updateWorker = resolvedMock({});
  const revokeSessions = resolvedMock({ count: 1 });
  const createAcceptances = resolvedMock({ count: 1 });
  const audit = resolvedMock({});
  const records: boolean[] = [];
  const db = {
    worker: { findUnique, update: updateWorker },
    workerInvitation: { updateMany: consumeInvitation },
    authSession: { updateMany: revokeSessions },
    legalAcceptance: { createMany: createAcceptances },
    auditEvent: { create: audit },
    $transaction: async (callback: (client: unknown) => Promise<unknown>) => callback(db),
  };
  const prisma = { enabled: true, db } as unknown as PrismaService;
  const crypto = {
    protectIdentifier: fakeHash,
    protectActivationCode: codeHash,
    hashPassword: async () => "new-password-hash",
  } as unknown as AuthCryptoService;
  const rateLimit = {
    check: async () => { if (options.rateLimitError) throw options.rateLimitError; },
    record: async (_scope: unknown, _id: unknown, _ip: unknown, successful: boolean) => { records.push(successful); },
  } as unknown as AuthRateLimitService;
  const sessions = { create: async () => ({ token: "token", expiresAt: new Date(0) }) } as unknown as SessionService;
  const legal = new LegalService(prisma, { get: () => "development" } as unknown as ConfigService);
  return {
    records,
    findUnique,
    consumeInvitation,
    updateWorker,
    revokeSessions,
    createAcceptances,
    audit,
    service: new WorkerActivationService(prisma, crypto, rateLimit, sessions, legal),
  };
}

describe("WorkerActivationService", () => {
  it("activa la cuenta: consume el código, guarda la contraseña protegida, cierra sesiones anteriores y registra la aceptación", async () => {
    const s = subject();

    const result = await s.service.activate(validInput, "127.0.0.1");

    expect(result.principal).toEqual({ kind: "worker", id: "worker-1", fullName: "ANA TORRES RIOS", role: "OPERATOR" });
    expect(s.consumeInvitation.calls[0]?.[0]).toEqual({
      where: { id: "invitation-1", usedAt: null, revokedAt: null, expiresAt: { gt: expect.any(Date) } },
      data: { usedAt: expect.any(Date) },
    });
    expect(s.updateWorker.calls[0]?.[0]).toEqual({ where: { id: "worker-1" }, data: { passwordHash: "new-password-hash", active: true, updatedAt: expect.any(Date) } });
    expect(s.revokeSessions.calls[0]?.[0]).toEqual({ where: { workerId: "worker-1", revokedAt: null }, data: { revokedAt: expect.any(Date) } });

    const acceptances = (s.createAcceptances.calls[0]?.[0] as { data: { workerId: string; documentKey: string; contentSha256: string }[] }).data;
    expect(acceptances).toHaveLength(1);
    expect(acceptances[0]).toEqual(expect.objectContaining({ workerId: "worker-1", documentKey: "staff-terms" }));
    expect(acceptances[0]?.contentSha256).toMatch(/^[0-9a-f]{64}$/);

    const stored = JSON.stringify([s.audit.calls, s.createAcceptances.calls]);
    for (const secret of [DNI, CODE, PASSWORD]) expect(stored).not.toContain(secret);
    expect(stored).toContain("WORKER_ACTIVATED");
    expect(s.records).toEqual([true]);
  });

  it("acepta el código como lo escriba la persona: minúsculas, con guion o con espacios", async () => {
    for (const code of ["abcde-fghjk", " ABCDE FGHJK ", "abcdefghjk"]) {
      await expect(subject().service.activate({ ...validInput, code }, "127.0.0.1")).resolves.toMatchObject({ principal: { kind: "worker" } });
    }
  });

  it("solo considera invitaciones sin usar, sin anular y sin vencer", async () => {
    const s = subject();
    await s.service.activate(validInput, "127.0.0.1");

    const query = s.findUnique.calls[0]?.[0] as { where: unknown; select: { invitations: { where: unknown } } };
    expect(query.where).toEqual({ dniHash: fakeHash(DNI) });
    expect(query.select.invitations.where).toEqual({ usedAt: null, revokedAt: null, expiresAt: { gt: expect.any(Date) } });
  });

  it("con un código equivocado responde un mensaje genérico, cuenta el intento fallido y no escribe nada", async () => {
    const s = subject();

    await expect(s.service.activate({ ...validInput, code: "ZZZZZZZZZZ" }, "127.0.0.1")).rejects.toThrow(/no son válidos o ya vencieron/);

    expect(s.records).toEqual([false]);
    expect(s.consumeInvitation.calls).toHaveLength(0);
    expect(s.updateWorker.calls).toHaveLength(0);
  });

  it("responde exactamente lo mismo si no hay cuenta, no hay invitación vigente (usada, vencida o anulada) o el formato es imposible", async () => {
    const noInvitation = { ...validWorker, invitations: [] };
    const cases = [
      { options: { worker: null }, input: validInput },
      { options: { worker: noInvitation }, input: validInput },
      { options: {}, input: { ...validInput, code: "ABC" } },
      { options: {}, input: { ...validInput, code: "ABCDEFGHI0" } },
    ];
    for (const { options, input } of cases) {
      const s = subject(options);
      await expect(s.service.activate(input, "127.0.0.1")).rejects.toThrow(/no son válidos o ya vencieron/);
      expect(s.records).toEqual([false]);
      expect(s.updateWorker.calls).toHaveLength(0);
    }
  });

  it("rechaza sin tocar la base: contraseña débil o términos sin aceptar o desactualizados", async () => {
    const cases = [
      { ...validInput, password: "corta" },
      { ...validInput, password: "a".repeat(20) },
      { ...validInput, password: "Clave" + DNI + "xyz" },
      { ...validInput, acceptedDocuments: [] },
      { ...validInput, acceptedDocuments: [{ key: "staff-terms", version: "1999-01-01" }] },
    ];
    for (const input of cases) {
      const s = subject();
      await expect(s.service.activate(input, "127.0.0.1")).rejects.toThrow();
      expect(s.findUnique.calls).toHaveLength(0);
      expect(s.records).toEqual([]);
    }
  });

  it("no consulta nada si ya se alcanzó el límite de intentos", async () => {
    const s = subject({ rateLimitError: new Error("Demasiados intentos") });
    await expect(s.service.activate(validInput, "127.0.0.1")).rejects.toThrow(/Demasiados/);
    expect(s.findUnique.calls).toHaveLength(0);
  });

  it("el código es de un solo uso: si otra solicitud lo gastó primero, esta falla sin cambiar la contraseña", async () => {
    const s = subject({ consumedCount: 0 });

    await expect(s.service.activate(validInput, "127.0.0.1")).rejects.toThrow(/no son válidos o ya vencieron/);

    expect(s.updateWorker.calls).toHaveLength(0);
    expect(s.createAcceptances.calls).toHaveLength(0);
  });
});
