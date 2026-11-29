import assert from "node:assert/strict";
import test from "node:test";
import { explainSector, generalizationLines, groupByPlace, matchesZone, headlineSentence, perTen, reliabilityLines, describePois, formatMetric, formatProbability, heatLevel, modelStatus, rankSectors, riskCounts, shortWeekLabel, targetLabel } from "./admin-prediction-state.ts";

test("los sectores se ordenan por probabilidad y, sin predicción, por actividad", () => {
  const sectors = [
    { name: "B", probability: 0.2, history: [0, 0] },
    { name: "A", probability: 0.7, history: [0, 0] },
    { name: "D", probability: null, history: [1, 1] },
    { name: "C", probability: null, history: [3, 0] },
  ];
  assert.deepEqual(rankSectors(sectors).map((sector) => sector.name), ["A", "B", "C", "D"]);
  assert.equal(sectors[0].name, "B", "no modifica el arreglo original");
});

test("cuenta los sectores por nivel de riesgo", () => {
  assert.deepEqual(riskCounts([{ riskLevel: "ALTO" }, { riskLevel: "BAJO" }, { riskLevel: "BAJO" }, { riskLevel: null }]), { ALTO: 1, MEDIO: 0, BAJO: 2 });
});

test("el nivel de calor va de 0 a 4 según el máximo", () => {
  assert.equal(heatLevel(0, 5), 0);
  assert.equal(heatLevel(1, 8), 1);
  assert.equal(heatLevel(5, 8), 3);
  assert.equal(heatLevel(8, 8), 4);
  assert.equal(heatLevel(3, 0), 0);
});

test("da formato a probabilidades, semanas y métricas", () => {
  assert.equal(formatProbability(0.4249), "42 %");
  assert.equal(formatProbability(null), "—");
  assert.equal(shortWeekLabel("2026-11-16"), "16 nov");
  assert.equal(targetLabel({ start: "2026-11-16", end: "2026-11-22" }), "16 nov al 22 nov");
  assert.equal(targetLabel(null), "sin definir");
  assert.equal(formatMetric(0.5634), "0,56");
  assert.equal(formatMetric(null), "—");
});

test("el estado del modelo distingue activo, pendiente y ausente", () => {
  assert.equal(modelStatus(null).tone, "idle");
  assert.equal(modelStatus({ active: true, approvedAt: "2026-11-21T00:00:00Z" }).label, "Activa");
  assert.equal(modelStatus({ active: false, approvedAt: null }).label, "Pendiente de aprobación");
});

test("describe los puntos de interés con singular y plural", () => {
  assert.equal(describePois({ mercado: 1, hospital: 2, terminal: 1, colegio: 0 }), "1 mercado, 2 hospitales, 1 terminal");
  assert.equal(describePois({ mercado: 0, hospital: 0, terminal: 0, colegio: 3 }), "3 colegios");
  assert.equal(describePois({ mercado: 0, hospital: 0, terminal: 0, colegio: 0 }), "Sin puntos de interés registrados");
});

test("explica un sector en frases sencillas", () => {
  const reasons = explainSector({ poiCounts: { mercado: 1, hospital: 2, terminal: 0, colegio: 5 }, history: [0, 0, 1, 2, 1, 3, 0], factors: [{ factor: "Semana con feriado", peso: 0.1 }] });
  assert.match(reasons[0], /últimas 4 semanas completas hubo 7 incidencias/);
  assert.match(reasons[1], /1 mercado, 2 hospitales/);
  assert.match(reasons[2], /feriado/);
  const quiet = explainSector({ poiCounts: { mercado: 0, hospital: 0, terminal: 0, colegio: 0 }, history: [0, 0, 0, 0, 0, 0], factors: [] });
  assert.deepEqual(quiet, ["No tuvo incidencias en las últimas 4 semanas completas."]);
});

test("la frase principal nombra al sector con más probabilidad y a quienes le siguen", () => {
  const ranked = [
    { name: "B3", probability: 0.98, riskLevel: "ALTO" },
    { name: "C5", probability: 0.49, riskLevel: "MEDIO" },
    { name: "B1", probability: 0.3, riskLevel: "MEDIO" },
    { name: "A1", probability: 0.1, riskLevel: "BAJO" },
  ];
  assert.equal(headlineSentence(ranked, "16 nov al 22 nov"), "Para la semana del 16 nov al 22 nov, la zona con más probabilidad de acumular residuos es B3 (98 %). Le siguen C5 (49 %) y B1 (30 %).");
  assert.match(headlineSentence([{ name: "A1", probability: 0.1, riskLevel: "BAJO" }], "x"), /Ninguna zona supera/);
  assert.match(headlineSentence([], "x"), /Todavía no hay/);
});

test("traduce la confiabilidad a «de cada 10»", () => {
  assert.equal(perTen(0.525), 5);
  assert.equal(perTen(null), null);
  const lines = reliabilityLines({ precision: 0.7, recall: 0.39 });
  assert.match(lines[0], /7 de cada 10/);
  assert.match(lines[1], /4 de cada 10|unas 4/);
});

test("resume las pruebas de generalización frente al azar", () => {
  const lines = generalizationLines({ temporal: { media: 0.55, desviacion: 0.1 }, sectores_no_vistos: { media: 0.4, desviacion: 0.2 } }, 0.22);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].tone, "good");
  assert.match(lines[1].text, /nunca vio/);
  assert.deepEqual(generalizationLines(undefined, 0.2), []);
});

test("agrupa las incidencias recientes por cuadra, primero las que más tienen", () => {
  const groups = groupByPlace([{ place: "Cuadra en Av. Bagua", code: "A" }, { place: "Cuadra en Jr. Lima", code: "B" }, { place: "Cuadra en Jr. Lima", code: "C" }]);
  assert.deepEqual(groups.map((group) => [group.place, group.items.length]), [["Cuadra en Jr. Lima", 2], ["Cuadra en Av. Bagua", 1]]);
});

test("busca zonas por número o por calle sin importar tildes", () => {
  const zone = { name: "Zona 08 · Av. Héroes del Cenepa / Jr. Amazonas", places: [{ label: "Cuadra entre Jr. Áncash y Jr. Ica" }] };
  assert.equal(matchesZone(zone, "8"), true);
  assert.equal(matchesZone(zone, "08"), true);
  assert.equal(matchesZone(zone, "38"), false);
  assert.equal(matchesZone(zone, "heroes"), true);
  assert.equal(matchesZone(zone, "ancash"), true);
  assert.equal(matchesZone(zone, "Marañón"), false);
  assert.equal(matchesZone(zone, "  "), true);
});
