import assert from "node:assert/strict";
import test from "node:test";
import { barPercent, filterProblem, formatHours, formatPercent, limaToday, presetRange, reportQuery, shortDate } from "./admin-reports-state.ts";

test("el día de hoy se calcula en hora de Lima", () => {
  assert.equal(limaToday(new Date("2026-11-16T03:00:00Z")), "2026-11-15");
  assert.equal(limaToday(new Date("2026-11-16T05:00:00Z")), "2026-11-16");
});

test("los atajos de periodo incluyen el día de hoy", () => {
  const now = new Date("2026-11-16T15:00:00Z");
  assert.deepEqual(presetRange("7d", now), { from: "2026-11-10", to: "2026-11-16" });
  assert.deepEqual(presetRange("30d", now), { from: "2026-10-18", to: "2026-11-16" });
  assert.deepEqual(presetRange("90d", now), { from: "2026-08-19", to: "2026-11-16" });
  assert.deepEqual(presetRange("month", now), { from: "2026-11-01", to: "2026-11-16" });
  assert.deepEqual(presetRange("year", now), { from: "2026-01-01", to: "2026-11-16" });
});

test("arma la consulta con los filtros elegidos", () => {
  assert.equal(reportQuery({ from: "2026-11-01", to: "2026-11-10", categoryId: "", includeTestData: true }), "from=2026-11-01&to=2026-11-10&includeTestData=true");
  assert.equal(reportQuery({ from: "2026-11-01", to: "2026-11-10", categoryId: "abc", includeTestData: false }), "from=2026-11-01&to=2026-11-10&categoryId=abc&includeTestData=false");
});

test("señala filtros imposibles antes de consultar", () => {
  assert.equal(filterProblem({ from: "2026-11-01", to: "2026-11-10" }), null);
  assert.match(filterProblem({ from: "", to: "2026-11-10" }), /fecha inicial y la final/);
  assert.match(filterProblem({ from: "2026-11-10", to: "2026-11-01" }), /posterior/);
  assert.match(filterProblem({ from: "2025-01-01", to: "2026-11-01" }), /un año/);
  assert.equal(filterProblem({ from: "2025-11-01", to: "2026-10-31" }), null);
});

test("da formato legible a las horas", () => {
  assert.equal(formatHours(null), "—");
  assert.equal(formatHours(0.5), "30 min");
  assert.equal(formatHours(4), "4 h");
  assert.equal(formatHours(4.3), "4,3 h");
  assert.equal(formatHours(26), "1 d 2 h");
  assert.equal(formatHours(72), "3 d");
});

test("da formato a porcentajes y proporciones de barras", () => {
  assert.equal(formatPercent(0.5), "50 %");
  assert.equal(formatPercent(null), "—");
  assert.equal(barPercent(0, 10), 0);
  assert.equal(barPercent(10, 10), 100);
  assert.equal(barPercent(1, 1000), 2);
  assert.equal(barPercent(5, 0), 0);
});

test("acorta las fechas", () => {
  assert.equal(shortDate("2026-11-05"), "5 nov");
  assert.equal(shortDate("2026-01-31"), "31 ene");
});
