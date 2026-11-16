import assert from "node:assert/strict";
import test from "node:test";
import {
  PENDING_STATUSES,
  buildIncidentMapQuery,
  describeIncidentAge,
  describeMapCoverage,
  isHeatmapReliable,
  mostUrgentStatus,
  resolveDateRange,
  sameStatuses,
  toggleStatus,
} from "./incident-map-state.ts";

const noFilters = { statuses: [], categoryId: "", from: "", to: "" };

test("construye la consulta solo con los filtros activos", () => {
  assert.equal(buildIncidentMapQuery(noFilters), "");
  assert.equal(
    buildIncidentMapQuery({ statuses: ["REPORTED", "REOPENED"], categoryId: "c1", from: "2026-11-01", to: "2026-11-14" }),
    "?statuses=REPORTED%2CREOPENED&categoryId=c1&from=2026-11-01&to=2026-11-14",
  );
});

test("calcula los rangos de fechas en hora de Lima incluyendo el día actual", () => {
  // 02:00 UTC del 15 de noviembre todavía es 14 de noviembre en Lima.
  const now = new Date("2026-11-15T02:00:00.000Z");
  assert.deepEqual(resolveDateRange("7d", now), { from: "2026-11-08", to: "2026-11-14" });
  assert.deepEqual(resolveDateRange("30d", now), { from: "2026-10-16", to: "2026-11-14" });
  assert.deepEqual(resolveDateRange("all", now), { from: "", to: "" });
  assert.deepEqual(resolveDateRange("custom", now, { from: "2026-01-01", to: "2026-02-01" }), { from: "2026-01-01", to: "2026-02-01" });
});

test("un grupo de pines toma el estado más urgente", () => {
  assert.equal(mostUrgentStatus(["RESOLVED", "REPORTED", "IN_PROGRESS"]), "REPORTED");
  assert.equal(mostUrgentStatus(["IN_PROGRESS", "REOPENED"]), "REOPENED");
  assert.equal(mostUrgentStatus(["REJECTED", "RESOLVED"]), "RESOLVED");
});

test("alterna estados y reconoce la selección de pendientes", () => {
  assert.deepEqual(toggleStatus(["REPORTED"], "RESOLVED"), ["REPORTED", "RESOLVED"]);
  assert.deepEqual(toggleStatus(["REPORTED", "RESOLVED"], "REPORTED"), ["RESOLVED"]);
  assert.equal(sameStatuses(["REOPENED", "REPORTED", "IN_PROGRESS", "VERIFIED"], PENDING_STATUSES), true);
  assert.equal(sameStatuses(["REPORTED"], PENDING_STATUSES), false);
});

test("explica qué incidencias no aparecen en el mapa", () => {
  assert.deepEqual(describeMapCoverage({ unmapped: { withoutLocation: 0, outsideServiceArea: 0 }, truncated: false, limit: 5000 }), []);
  const notes = describeMapCoverage({ unmapped: { withoutLocation: 1, outsideServiceArea: 2 }, truncated: true, limit: 5000 });
  assert.equal(notes.length, 3);
  assert.match(notes[0], /más recientes/);
  assert.equal(notes[1], "1 incidencia no tiene ubicación registrada.");
  assert.equal(notes[2], "2 incidencias están fuera del área urbana de Bagua.");
});

test("advierte que el mapa de calor no es confiable con pocos reportes", () => {
  assert.equal(isHeatmapReliable(29), false);
  assert.equal(isHeatmapReliable(30), true);
});

test("describe la antigüedad de una incidencia en lenguaje simple", () => {
  const now = new Date("2026-11-14T12:00:00.000Z");
  assert.equal(describeIncidentAge("2026-11-14T11:30:00.000Z", now), "hace 30 minutos");
  assert.equal(describeIncidentAge("2026-11-14T09:00:00.000Z", now), "hace 3 horas");
  assert.equal(describeIncidentAge("2026-11-13T12:00:00.000Z", now), "ayer");
  assert.equal(describeIncidentAge("2026-10-31T12:00:00.000Z", now), "hace 2 semanas");
});
