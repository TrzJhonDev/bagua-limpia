import { IncidentStatus } from "../generated/prisma/client";
import { computeReport, incidentTimes, limaDayKey, summarizeHours, type ReportEvent, type ReportIncident } from "./report-metrics";

const at = (value: string) => new Date(value);

function incident(id: string, createdAt: string, status: IncidentStatus, extra: Partial<ReportIncident> = {}): ReportIncident {
  return { id, createdAt: at(createdAt), status, categoryId: "cat-1", categoryName: "Residuos", sectorName: null, source: "CITIZEN", isSynthetic: false, ...extra };
}
function event(incidentId: string, newStatus: IncidentStatus, changedAt: string): ReportEvent {
  return { incidentId, newStatus, changedAt: at(changedAt) };
}

const base = { interventions: [], openLoad: [], now: at("2026-11-10T12:00:00Z"), fromDay: "2026-11-01", toDay: "2026-11-10" };

describe("summarizeHours", () => {
  it("calcula promedio, mediana y percentil 90", () => {
    expect(summarizeHours([])).toBeNull();
    expect(summarizeHours([10])).toEqual({ count: 1, average: 10, median: 10, p90: 10 });
    expect(summarizeHours([1, 2, 3, 4, 100])).toEqual({ count: 5, average: 22, median: 3, p90: 100 });
  });
});

describe("limaDayKey", () => {
  it("usa el día calendario de Lima (UTC-5), no el de UTC", () => {
    expect(limaDayKey(at("2026-11-02T03:00:00Z"))).toBe("2026-11-01");
    expect(limaDayKey(at("2026-11-02T05:00:00Z"))).toBe("2026-11-02");
  });
});

describe("incidentTimes", () => {
  it("toma la primera respuesta y el último cierre, e ignora hitos que no son posteriores al registro", () => {
    const incidents = [incident("a", "2026-11-01T10:00:00Z", IncidentStatus.RESOLVED), incident("seed", "2026-11-01T10:00:00Z", IncidentStatus.RESOLVED)];
    const times = incidentTimes(incidents, [
      event("a", IncidentStatus.VERIFIED, "2026-11-01T12:00:00Z"),
      event("a", IncidentStatus.IN_PROGRESS, "2026-11-01T15:00:00Z"),
      event("a", IncidentStatus.RESOLVED, "2026-11-02T10:00:00Z"),
      event("a", IncidentStatus.RESOLVED, "2026-11-04T10:00:00Z"),
      // Dato sintético de carga: todo en el mismo instante del registro.
      event("seed", IncidentStatus.RESOLVED, "2026-11-01T10:00:00Z"),
    ]);
    expect(times.get("a")).toEqual({ firstResponseAt: at("2026-11-01T12:00:00Z"), resolvedAt: at("2026-11-04T10:00:00Z") });
    expect(times.get("seed")).toEqual({ firstResponseAt: null, resolvedAt: null });
  });

  it("no cuenta como cierre el de una incidencia que hoy no está resuelta (fue reabierta)", () => {
    const times = incidentTimes([incident("a", "2026-11-01T10:00:00Z", IncidentStatus.REOPENED)], [event("a", IncidentStatus.RESOLVED, "2026-11-02T10:00:00Z")]);
    expect(times.get("a")?.resolvedAt).toBeNull();
  });
});

describe("computeReport", () => {
  const incidents = [
    incident("1", "2026-11-01T10:00:00Z", IncidentStatus.RESOLVED, { categoryId: "cat-1", categoryName: "Residuos", sectorName: "Centro" }),
    incident("2", "2026-11-02T10:00:00Z", IncidentStatus.RESOLVED, { categoryId: "cat-2", categoryName: "Maleza", source: "STAFF_PHONE" }),
    incident("3", "2026-11-03T10:00:00Z", IncidentStatus.IN_PROGRESS),
    incident("4", "2026-11-09T10:00:00Z", IncidentStatus.REPORTED, { isSynthetic: true }),
    incident("5", "2026-11-04T10:00:00Z", IncidentStatus.REJECTED),
  ];
  const events = [
    event("1", IncidentStatus.VERIFIED, "2026-11-01T14:00:00Z"),
    event("1", IncidentStatus.RESOLVED, "2026-11-02T10:00:00Z"),
    event("2", IncidentStatus.VERIFIED, "2026-11-02T12:00:00Z"),
    event("2", IncidentStatus.RESOLVED, "2026-11-04T10:00:00Z"),
    event("3", IncidentStatus.VERIFIED, "2026-11-03T20:00:00Z"),
    event("5", IncidentStatus.REJECTED, "2026-11-04T11:00:00Z"),
  ];
  const report = computeReport({ ...base, incidents, events });

  it("cuenta totales, abiertas, resueltas y la tasa de resolución sin contar las rechazadas", () => {
    expect(report.totals).toMatchObject({ reported: 5, open: 2, resolved: 2, rejected: 1, reopened: 0, synthetic: 1 });
    expect(report.totals.resolutionRate).toBe(0.5); // 2 resueltas / (5 − 1 rechazada)
    expect(report.byStatus.find((item) => item.status === IncidentStatus.RESOLVED)?.count).toBe(2);
  });

  it("calcula los tiempos de resolución y de primera respuesta", () => {
    expect(report.timing.resolution).toEqual({ count: 2, average: 36, median: 24, p90: 48 });
    expect(report.timing.firstResponse).toEqual({ count: 4, average: 4.3, median: 2, p90: 10 }); // 4 h, 2 h, 10 h y 1 h
    expect(report.timing.resolvedWithoutTiming).toBe(0);
  });

  it("agrupa por categoría, canal y sector", () => {
    expect(report.byCategory[0]).toMatchObject({ name: "Residuos", total: 4, resolved: 1, averageResolutionHours: 24 });
    expect(report.byCategory[1]).toMatchObject({ name: "Maleza", total: 1, resolved: 1, averageResolutionHours: 48 });
    expect(report.bySource).toEqual([{ source: "CITIZEN", count: 4 }, { source: "STAFF_PHONE", count: 1 }]);
    expect(report.bySector[0]).toEqual({ name: "Sin sector asignado", count: 4 });
  });

  it("reparte lo abierto por antigüedad", () => {
    // Ahora: 10 de noviembre 12:00 UTC. La nº3 tiene ~7,1 días y la nº4 ~1,1 días.
    expect(report.backlog).toEqual([
      { label: "Menos de 1 día", count: 0 },
      { label: "1 a 3 días", count: 1 },
      { label: "3 a 7 días", count: 0 },
      { label: "Más de 7 días", count: 1 },
    ]);
  });

  it("arma la línea de tiempo por día con los registros y los cierres", () => {
    expect(report.timeline.granularity).toBe("day");
    expect(report.timeline.points).toHaveLength(10);
    expect(report.timeline.points.find((point) => point.date === "2026-11-02")).toEqual({ date: "2026-11-02", reported: 1, resolved: 1 });
    expect(report.timeline.points.find((point) => point.date === "2026-11-04")).toEqual({ date: "2026-11-04", reported: 1, resolved: 1 });
  });

  it("un periodo largo se agrupa por semanas (lunes)", () => {
    const longReport = computeReport({ ...base, incidents, events, fromDay: "2026-08-01", toDay: "2026-11-10" });
    expect(longReport.timeline.granularity).toBe("week");
    expect(longReport.timeline.points.every((point) => new Date(`${point.date}T00:00:00Z`).getUTCDay() === 1)).toBe(true);
    expect(longReport.timeline.points.reduce((total, point) => total + point.reported, 0)).toBe(5);
  });

  it("no inventa tiempos con datos sin hitos reales y lo avisa", () => {
    const seeded = computeReport({
      ...base,
      incidents: [incident("s", "2026-11-01T10:00:00Z", IncidentStatus.RESOLVED, { isSynthetic: true })],
      events: [event("s", IncidentStatus.RESOLVED, "2026-11-01T10:00:00Z")],
    });
    expect(seeded.timing.resolution).toBeNull();
    expect(seeded.timing.resolvedWithoutTiming).toBe(1);
  });

  it("sin incidencias no divide por cero", () => {
    const empty = computeReport({ ...base, incidents: [], events: [] });
    expect(empty.totals).toMatchObject({ reported: 0, open: 0, resolutionRate: null });
    expect(empty.timing).toEqual({ resolution: null, firstResponse: null, resolvedWithoutTiming: 0 });
    expect(empty.byCategory).toEqual([]);
  });

  it("resume al equipo: atenciones completadas en el periodo y carga abierta de hoy", () => {
    const team = computeReport({
      ...base,
      incidents: [],
      events: [],
      interventions: [
        { workerId: "w1", workerName: "Ana", result: "COMPLETED" },
        { workerId: "w1", workerName: "Ana", result: "COMPLETED" },
        { workerId: "w1", workerName: "Ana", result: "PARTIAL" },
        { workerId: "w2", workerName: "Luis", result: "COMPLETED" },
      ],
      openLoad: [{ workerId: "w2", workerName: "Luis", open: 3 }, { workerId: "w3", workerName: "Rosa", open: 1 }, { workerId: "w4", workerName: "Sin carga", open: 0 }],
    });
    expect(team.workers).toEqual([
      { workerId: "w1", name: "Ana", completedInterventions: 2, openAssigned: 0 },
      { workerId: "w2", name: "Luis", completedInterventions: 1, openAssigned: 3 },
      { workerId: "w3", name: "Rosa", completedInterventions: 0, openAssigned: 1 },
    ]);
  });
});
