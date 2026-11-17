import { resolveReportPeriod } from "./report-period";

const now = new Date("2026-11-16T03:00:00Z"); // en Lima todavía es el 15 de noviembre

describe("resolveReportPeriod", () => {
  it("sin fechas usa los últimos 30 días contando el día de hoy en Lima", () => {
    const period = resolveReportPeriod({}, now);
    expect(period).toMatchObject({ fromDay: "2026-10-17", toDay: "2026-11-15", days: 30 });
    expect(period.from.toISOString()).toBe("2026-10-17T05:00:00.000Z");
    expect(period.to.toISOString()).toBe("2026-11-16T04:59:59.999Z");
  });

  it("con las dos fechas incluye ambos extremos", () => {
    expect(resolveReportPeriod({ from: "2026-11-01", to: "2026-11-01" }, now).days).toBe(1);
    expect(resolveReportPeriod({ from: "2026-11-01", to: "2026-11-10" }, now).days).toBe(10);
  });

  it("con una sola fecha completa la otra", () => {
    expect(resolveReportPeriod({ from: "2026-11-01" }, now)).toMatchObject({ fromDay: "2026-11-01", toDay: "2026-11-30" });
    expect(resolveReportPeriod({ to: "2026-11-30" }, now)).toMatchObject({ fromDay: "2026-11-01", toDay: "2026-11-30" });
  });

  it("rechaza fechas imposibles, invertidas o de más de un año", () => {
    expect(() => resolveReportPeriod({ from: "2026-02-31", to: "2026-03-10" }, now)).toThrow(/no son válidas/);
    expect(() => resolveReportPeriod({ from: "2026-13-01", to: "2026-13-02" }, now)).toThrow(/no son válidas/);
    expect(() => resolveReportPeriod({ from: "2026-11-10", to: "2026-11-01" }, now)).toThrow(/no puede ser posterior/);
    expect(() => resolveReportPeriod({ from: "2025-01-01", to: "2026-11-01" }, now)).toThrow(/no puede superar 366 días/);
    expect(resolveReportPeriod({ from: "2025-11-01", to: "2026-10-31" }, now).days).toBe(365);
  });
});
