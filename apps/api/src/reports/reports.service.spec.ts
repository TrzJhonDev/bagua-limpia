import type { ConfigService } from "@nestjs/config";
import { IncidentStatus } from "../generated/prisma/client";
import type { PrismaService } from "../prisma/prisma.service";
import { MAX_REPORT_INCIDENTS, ReportsService } from "./reports.service";

type AsyncMock<T> = ((...args: unknown[]) => Promise<T>) & { calls: unknown[][] };

function resolvedMock<T>(value: T): AsyncMock<T> {
  const calls: unknown[][] = [];
  const mock = (async (...args: unknown[]) => { calls.push(args); return value; }) as AsyncMock<T>;
  mock.calls = calls;
  return mock;
}

const now = new Date("2026-11-10T17:00:00Z");
const row = (id: string, createdAt: string, status: IncidentStatus, extra: Record<string, unknown> = {}) => ({
  id,
  publicCode: `BL-${id}`,
  addressReference: null,
  createdAt: new Date(createdAt),
  status,
  source: "CITIZEN",
  isSynthetic: false,
  category: { id: "cat-1", name: "Residuos" },
  sector: null,
  ...extra,
});

function subject(options: { incidents?: unknown[]; nodeEnv?: string; enabled?: boolean } = {}) {
  const findIncidents = resolvedMock(options.incidents ?? [
    row("1", "2026-11-01T10:00:00Z", IncidentStatus.RESOLVED),
    row("2", "2026-11-05T10:00:00Z", IncidentStatus.IN_PROGRESS, { addressReference: "=HYPERLINK(\"http://malo\")" }),
  ]);
  const findHistory = resolvedMock([
    { incidentId: "1", newStatus: IncidentStatus.VERIFIED, changedAt: new Date("2026-11-01T12:00:00Z") },
    { incidentId: "1", newStatus: IncidentStatus.RESOLVED, changedAt: new Date("2026-11-02T10:00:00Z") },
  ]);
  const findInterventions = resolvedMock([{ workerId: "w1", result: "COMPLETED", worker: { fullName: "ANA TORRES" } }, { workerId: null, result: "COMPLETED", worker: null }]);
  const groupAssignments = resolvedMock([{ workerId: "w1", _count: { _all: 2 } }]);
  const findWorkers = resolvedMock([{ id: "w1", fullName: "ANA TORRES" }]);
  const audit = resolvedMock({});
  const db = {
    incident: { findMany: findIncidents },
    incidentHistory: { findMany: findHistory },
    intervention: { findMany: findInterventions },
    incidentAssignment: { groupBy: groupAssignments },
    worker: { findMany: findWorkers },
    auditEvent: { create: audit },
  };
  const config = { get: (key: string) => (key === "NODE_ENV" ? options.nodeEnv ?? "development" : undefined) } as unknown as ConfigService;
  return {
    findIncidents,
    findHistory,
    findInterventions,
    audit,
    service: new ReportsService({ enabled: options.enabled ?? true, db } as unknown as PrismaService, config),
  };
}

describe("ReportsService.summary", () => {
  it("devuelve el periodo, los filtros y las métricas calculadas", async () => {
    const s = subject();

    const report = await s.service.summary({ from: "2026-11-01", to: "2026-11-10" }, now);

    expect(report.period).toEqual({ from: "2026-11-01", to: "2026-11-10", days: 10 });
    expect(report.totals).toMatchObject({ reported: 2, open: 1, resolved: 1 });
    expect(report.timing.resolution).toMatchObject({ count: 1, average: 24 });
    // La atención sin persona asignada no se atribuye a nadie; la de Ana sí.
    expect(report.workers).toEqual([{ workerId: "w1", name: "ANA TORRES", completedInterventions: 1, openAssigned: 2 }]);
  });

  it("acota la consulta al periodo en hora de Lima y a la categoría pedida", async () => {
    const s = subject();
    await s.service.summary({ from: "2026-11-01", to: "2026-11-10", categoryId: "11111111-1111-4111-8111-111111111111" }, now);

    const where = (s.findIncidents.calls[0]?.[0] as { where: { createdAt: { gte: Date; lte: Date }; categoryId: string } }).where;
    expect(where.createdAt.gte.toISOString()).toBe("2026-11-01T05:00:00.000Z");
    expect(where.createdAt.lte.toISOString()).toBe("2026-11-11T04:59:59.999Z");
    expect(where.categoryId).toBe("11111111-1111-4111-8111-111111111111");
  });

  it("fuera de producción incluye los datos de prueba por defecto; en producción los excluye", async () => {
    const development = subject({ nodeEnv: "development" });
    await development.service.summary({}, now);
    expect((development.findIncidents.calls[0]?.[0] as { where: object }).where).not.toHaveProperty("isSynthetic");

    const production = subject({ nodeEnv: "production" });
    const report = await production.service.summary({}, now);
    expect((production.findIncidents.calls[0]?.[0] as { where: object }).where).toMatchObject({ isSynthetic: false });
    expect(report.filters.includeTestData).toBe(false);

    const forced = subject({ nodeEnv: "production" });
    await forced.service.summary({ includeTestData: true }, now);
    expect((forced.findIncidents.calls[0]?.[0] as { where: object }).where).not.toHaveProperty("isSynthetic");
  });

  it("solo usa hitos del historial público", async () => {
    const s = subject();
    await s.service.summary({}, now);
    expect((s.findHistory.calls[0]?.[0] as { where: { isPublic: boolean } }).where.isPublic).toBe(true);
  });

  it("pide un periodo más corto si hay demasiadas incidencias", async () => {
    const s = subject({ incidents: Array.from({ length: MAX_REPORT_INCIDENTS + 1 }, (_, index) => row(String(index), "2026-11-01T10:00:00Z", IncidentStatus.REPORTED)) });
    await expect(s.service.summary({}, now)).rejects.toThrow(/periodo más corto/);
  });

  it("sin base de datos responde que no está disponible", async () => {
    await expect(subject({ enabled: false }).service.summary({}, now)).rejects.toThrow(/base de datos/);
  });
});

describe("ReportsService.exportCsv", () => {
  it("genera una fila por incidencia con tiempos y deja constancia de quién exportó", async () => {
    const s = subject();

    const file = await s.service.exportCsv("worker-9", { from: "2026-11-01", to: "2026-11-10" }, now);

    expect(file.filename).toBe("reporte-incidencias-2026-11-01_2026-11-10.csv");
    const lines = file.content.replace("﻿", "").trim().split("\r\n");
    expect(lines[0]).toBe("Código,Registro (hora de Lima),Estado,Categoría,Sector,Canal,Referencia del lugar,Horas hasta la primera respuesta,Horas hasta la resolución,Dato de prueba");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain("BL-1,");
    expect(lines[1]).toContain(",Resuelta,Residuos,,Portal ciudadano,,2,24,No");
    expect(s.audit.calls[0]?.[0]).toEqual({
      data: { actorId: "worker-9", eventType: "REPORT_EXPORTED", objectType: "report", objectId: null, metadata: { from: "2026-11-01", to: "2026-11-10", rows: 2, includeTestData: true } },
    });
  });

  it("neutraliza las fórmulas escritas en la referencia del lugar", async () => {
    const file = await subject().service.exportCsv("worker-9", {}, now);
    expect(file.content).toContain("\"'=HYPERLINK(\"\"http://malo\"\")\"");
    expect(file.content).not.toMatch(/,=HYPERLINK/);
  });
});
