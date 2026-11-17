import assert from "node:assert/strict";
import test from "node:test";
import { categoryBarOptions, categoryChartHeight, formatDay, statusColors, statusDonutOptions, timelineOptions, weekdayOptions, weekdayTotals } from "./admin-dashboard-charts.ts";
import { statusShares } from "./admin-dashboard-state.ts";

test("da formato corto a los días del gráfico", () => {
  assert.equal(formatDay("2026-11-17"), "17 nov");
  assert.equal(formatDay("2026-01-05"), "5 ene");
});

test("la serie de la evolución separa registradas y resueltas", () => {
  const options = timelineOptions([{ date: "2026-11-16", reported: 4, resolved: 1 }, { date: "2026-11-17", reported: 2, resolved: 3 }]);
  assert.deepEqual(options.series.map((serie) => [serie.name, serie.data]), [["Registradas", [4, 2]], ["Resueltas", [1, 3]]]);
  assert.deepEqual(options.xaxis.categories, ["16 nov", "17 nov"]);
});

test("la dona omite los estados sin incidencias y usa los colores de la leyenda", () => {
  const shares = statusShares([{ status: "REPORTED", count: 3 }, { status: "RESOLVED", count: 7 }], 10);
  const options = statusDonutOptions(shares, 10);
  assert.deepEqual(options.series, [3, 7]);
  assert.deepEqual(options.labels, ["Reportadas", "Resueltas"]);
  assert.deepEqual(options.colors, [statusColors.REPORTED, statusColors.RESOLVED]);
  assert.equal(options.plotOptions.pie.donut.labels.total.formatter(), "10");
});

test("las barras de categoría conservan el orden recibido y el alto crece con la cantidad", () => {
  const options = categoryBarOptions([{ id: "a", name: "Contenedor lleno", count: 9, share: 100 }, { id: "b", name: "Maleza", count: 3, share: 33 }]);
  assert.deepEqual(options.series[0].data, [9, 3]);
  assert.deepEqual(options.xaxis.categories, ["Contenedor lleno", "Maleza"]);
  assert.ok(categoryChartHeight(6) > categoryChartHeight(2));
  assert.equal(categoryChartHeight(0), 120);
});

test("suma las incidencias registradas por día de la semana, con el lunes primero", () => {
  // 2026-11-16 es lunes, 2026-11-17 martes y 2026-11-22 domingo.
  const totals = weekdayTotals([
    { date: "2026-11-16", reported: 2, resolved: 0 },
    { date: "2026-11-17", reported: 5, resolved: 1 },
    { date: "2026-11-22", reported: 1, resolved: 1 },
    { date: "2026-11-23", reported: 3, resolved: 0 },
  ]);
  assert.deepEqual(totals, [5, 5, 0, 0, 0, 0, 1]);
  assert.equal(weekdayOptions(totals).series[0].data.length, 7);
});
