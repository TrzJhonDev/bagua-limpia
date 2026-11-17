import type { AuthCryptoService } from "../auth/auth-crypto.service";
import type { AuthRateLimitService } from "../auth/auth-rate-limit.service";
import type { SessionService } from "../auth/session.service";
import type { PrismaService } from "../prisma/prisma.service";
import { CitizenPinResetService } from "./citizen-pin-reset.service";

type AsyncMock<T> = ((...args: unknown[]) => Promise<T>) & { calls: unknown[][] };

function resolvedMock<T>(value: T): AsyncMock<T> {
  const calls: unknown[][] = [];
  const mock = (async (...args: unknown[]) => { calls.push(args); return value; }) as AsyncMock<T>;
  mock.calls = calls;
  return mock;
}

const DNI = "12345678";
const CODE = "ABCDEFGHJK";
const NEW_PIN = "483915";
const fakeHash = (value: string) => "h-" + Buffer.from(value).toString("hex");
const codeHash = (code: string) => "c" + Buffer.from(code).toString("hex").padEnd(63, "0").slice(0, 63);

type Options = {
  citizen?: { id: string; identityVerifiedAt: Date | null; pinResets: { id: string; codeHash: string }[] } | null;
  issueCitizen?: { id: string; pinHash: string | null } | null;
  consumedCount?: number;
  rateLimitError?: Error;
  enabled?: boolean;
};

function subject(options: Options = {}) {
  const citizen = options.citizen === undefined
    ? { id: "citizen-1", identityVerifiedAt: new Date(0), pinResets: [{ id: "reset-1", codeHash: codeHash(CODE) }] }
    : options.citizen;
  const issueCitizen = options.issueCitizen === undefined ? { id: "citizen-1", pinHash: "old-pin-hash" } : options.issueCitizen;
  const findUnique = resolvedMock(citizen);
  const findForIssue = resolvedMock(issueCitizen);
  const revokePending = resolvedMock({ count: 1 });
  const createReset = resolvedMock({});
  const consumeReset = resolvedMock({ count: options.consumedCount ?? 1 });
  const updateCitizen = resolvedMock({});
  const revokeSessions = resolvedMock({ count: 2 });
  const audit = resolvedMock({});
  const records: boolean[] = [];
  const db = {
    citizen: { findUnique: undefined as unknown as AsyncMock<unknown>, update: updateCitizen },
    citizenPinReset: { updateMany: undefined as unknown as AsyncMock<unknown>, create: createReset },
    authSession: { updateMany: revokeSessions },
    auditEvent: { create: audit },
    $transaction: async (callback: (client: unknown) => Promise<unknown>) => callback(db),
  };
  // issue() y redeem() consultan al ciudadano con formas distintas: se elige según el contexto.
  db.citizen.findUnique = (async (...args: unknown[]) => {
    const query = args[0] as { select?: { pinHash?: boolean } };
    return query.select?.pinHash ? findForIssue(...args) : findUnique(...args);
  }) as AsyncMock<unknown>;
  db.citizenPinReset.updateMany = (async (...args: unknown[]) => {
    const query = args[0] as { data: { revokedAt?: Date; usedAt?: Date } };
    return query.data.usedAt ? consumeReset(...args) : revokePending(...args);
  }) as AsyncMock<unknown>;

  const prisma = { enabled: options.enabled ?? true, db } as unknown as PrismaService;
  const crypto = {
    protectIdentifier: fakeHash,
    protectPinResetCode: codeHash,
    hashPin: async () => "new-pin-hash",
  } as unknown as AuthCryptoService;
  const rateLimit = {
    check: async () => { if (options.rateLimitError) throw options.rateLimitError; },
    record: async (_scope: unknown, _id: unknown, _ip: unknown, successful: boolean) => { records.push(successful); },
  } as unknown as AuthRateLimitService;
  const sessions = { create: async () => ({ token: "token", expiresAt: new Date(0) }) } as unknown as SessionService;
  return {
    records,
    findUnique,
    findForIssue,
    revokePending,
    createReset,
    consumeReset,
    updateCitizen,
    revokeSessions,
    audit,
    service: new CitizenPinResetService(prisma, crypto, rateLimit, sessions),
  };
}

const validInput = { dni: DNI, code: CODE, pin: NEW_PIN };

describe("CitizenPinResetService.issue", () => {
  it("emite un código de un solo uso, anula el anterior y deja constancia de quién lo emitió, sin guardar el código ni el DNI", async () => {
    const s = subject();

    const result = await s.service.issue("worker-9", DNI);

    expect(result.code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    expect(result.ttlHours).toBe(24);
    expect(s.revokePending.calls[0]?.[0]).toEqual({
      where: { citizenId: "citizen-1", usedAt: null, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    const created = (s.createReset.calls[0]?.[0] as { data: { citizenId: string; codeHash: string; createdById: string; expiresAt: Date } }).data;
    expect(created).toEqual({ citizenId: "citizen-1", codeHash: codeHash(result.code.replace("-", "")), expiresAt: expect.any(Date), createdById: "worker-9" });
    expect(created.expiresAt.getTime()).toBeGreaterThan(Date.now() + 23 * 3_600_000);

    const stored = JSON.stringify([s.createReset.calls, s.audit.calls]);
    expect(stored).toContain("CITIZEN_PIN_RESET_ISSUED");
    expect(stored).toContain("worker-9");
    expect(stored).not.toContain(DNI);
    expect(stored).not.toContain(result.code.replace("-", ""));
  });

  it("no emite código si no existe una cuenta ciudadana con PIN para ese DNI", async () => {
    for (const issueCitizen of [null, { id: "citizen-2", pinHash: null }]) {
      const s = subject({ issueCitizen });
      await expect(s.service.issue("worker-9", DNI)).rejects.toThrow(/No hay una cuenta ciudadana/);
      expect(s.createReset.calls).toHaveLength(0);
    }
  });

  it("no funciona sin base de datos", async () => {
    await expect(subject({ enabled: false }).service.issue("worker-9", DNI)).rejects.toThrow(/base de datos/);
  });
});

describe("CitizenPinResetService.redeem", () => {
  it("guarda el PIN nuevo protegido, consume el código, cierra todas las sesiones y registra el canje sin datos sensibles", async () => {
    const s = subject();

    const result = await s.service.redeem(validInput, "127.0.0.1");

    expect(result.principal).toEqual({ kind: "citizen", id: "citizen-1", identityVerified: true });
    expect(s.consumeReset.calls[0]?.[0]).toEqual({
      where: { id: "reset-1", usedAt: null, revokedAt: null, expiresAt: { gt: expect.any(Date) } },
      data: { usedAt: expect.any(Date) },
    });
    expect(s.updateCitizen.calls[0]?.[0]).toEqual({
      where: { id: "citizen-1" },
      data: { pinHash: "new-pin-hash", pinSetAt: expect.any(Date), lastActivityAt: expect.any(Date) },
    });
    expect(s.revokeSessions.calls[0]?.[0]).toEqual({ where: { citizenId: "citizen-1", revokedAt: null }, data: { revokedAt: expect.any(Date) } });

    const stored = JSON.stringify(s.audit.calls);
    expect(stored).toContain("CITIZEN_PIN_RESET_COMPLETED");
    for (const secret of [DNI, CODE, NEW_PIN]) expect(stored).not.toContain(secret);
    expect(s.records).toEqual([true]);
  });

  it("acepta el código como lo escriba la persona: minúsculas, con guion o con espacios", async () => {
    for (const code of ["abcde-fghjk", " ABCDE FGHJK ", "abcdefghjk"]) {
      await expect(subject().service.redeem({ ...validInput, code }, "127.0.0.1")).resolves.toMatchObject({ principal: { kind: "citizen" } });
    }
  });

  it("solo considera códigos sin usar, sin anular y sin vencer", async () => {
    const s = subject();
    await s.service.redeem(validInput, "127.0.0.1");

    const query = s.findUnique.calls[0]?.[0] as { where: unknown; select: { pinResets: { where: unknown } } };
    expect(query.where).toEqual({ dniHash: fakeHash(DNI) });
    expect(query.select.pinResets.where).toEqual({ usedAt: null, revokedAt: null, expiresAt: { gt: expect.any(Date) } });
  });

  it("con un código equivocado responde un mensaje genérico, cuenta el intento fallido y no cambia nada", async () => {
    const s = subject();

    await expect(s.service.redeem({ ...validInput, code: "ZZZZZZZZZZ" }, "127.0.0.1")).rejects.toThrow(/no son válidos o el código ya venció/);

    expect(s.records).toEqual([false]);
    expect(s.consumeReset.calls).toHaveLength(0);
    expect(s.updateCitizen.calls).toHaveLength(0);
  });

  it("responde exactamente lo mismo si no hay cuenta, no hay código vigente (usado, vencido o anulado) o el formato es imposible", async () => {
    const noReset = { id: "citizen-1", identityVerifiedAt: new Date(0), pinResets: [] };
    const cases = [
      { options: { citizen: null }, input: validInput },
      { options: { citizen: noReset }, input: validInput },
      { options: {}, input: { ...validInput, code: "ABC" } },
      { options: {}, input: { ...validInput, code: "ABCDEFGHI0" } },
    ];
    for (const { options, input } of cases) {
      const s = subject(options);
      await expect(s.service.redeem(input, "127.0.0.1")).rejects.toThrow(/no son válidos o el código ya venció/);
      expect(s.records).toEqual([false]);
      expect(s.updateCitizen.calls).toHaveLength(0);
    }
  });

  it("rechaza un PIN débil o con formato incorrecto sin tocar la base ni contar intentos", async () => {
    for (const pin of ["111111", "123456", "12345", "abcdef", "345678"]) {
      const s = subject();
      await expect(s.service.redeem({ ...validInput, pin }, "127.0.0.1")).rejects.toThrow();
      expect(s.findUnique.calls).toHaveLength(0);
      expect(s.records).toEqual([]);
    }
  });

  it("no consulta nada si ya se alcanzó el límite de intentos", async () => {
    const s = subject({ rateLimitError: new Error("Demasiados intentos") });
    await expect(s.service.redeem(validInput, "127.0.0.1")).rejects.toThrow(/Demasiados/);
    expect(s.findUnique.calls).toHaveLength(0);
  });

  it("el código es de un solo uso: si otra solicitud lo gastó primero, esta falla sin cambiar el PIN", async () => {
    const s = subject({ consumedCount: 0 });

    await expect(s.service.redeem(validInput, "127.0.0.1")).rejects.toThrow(/no son válidos o el código ya venció/);

    expect(s.updateCitizen.calls).toHaveLength(0);
    expect(s.revokeSessions.calls).toHaveLength(0);
  });
});
