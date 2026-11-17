import assert from "node:assert/strict";
import test from "node:test";
import { attentionItems, categoryBars, formatToday, statusShares, statusSummaryText } from "./admin-dashboard-state.ts";

const byStatus = [
  { status: "REPORTED", count: 4 },
  { status: "VERIFIED", count: 1 },
  { status: "IN_PROGRESS", count: 3 },
  { status: "RESOLVED", count: 10 },
  { status: "REJECTED", count: 1 },
  { status: "REOPENED", count: 1 },
];

test("reparte las incidencias por estado con su porcentaje", () => {
  const shares = statusShares(byStatus, 20);
  assert.equal(shares.length, 6);
  assert.deepEqual(shares.find((share) => share.status === "RESOLVED"), { status: "RESOLVED", label: "Resueltas", count: 10, percent: 50 });
  assert.equal(statusShares([], 0).every((share) => share.count === 0 && share.percent === 0), true);
});

test("describe la barra de estados para lectores de pantalla", () => {
  assert.equal(statusSummaryText(statusShares([], 0), 0), "Todavía no hay incidencias registradas.");
  const text = statusSummaryText(statusShares(byStatus, 20), 20);
  assert.match(text, /^20 incidencias\. Reportadas: 4, Verificadas: 1/);
  assert.match(text, /Resueltas: 10/);
});

test("lista lo que requiere atención en orden de urgencia", () => {
  const supervisor = attentionItems({ byStatus, pendingConfirmation: 2, canManage: true });
  assert.deepEqual(supervisor.map((item) => [item.key, item.count]), [["pending", 2], ["reported", 4], ["reopened", 1]]);
  assert.equal(supervisor[0].label, "Trabajos por confirmar");
  assert.equal(supervisor[2].label, "Incidencia reabierta");
});

test("un operario no ve lo que solo supervisión puede resolver", () => {
  const operator = attentionItems({ byStatus, pendingConfirmation: 2, canManage: false });
  assert.deepEqual(operator.map((item) => item.key), ["reported", "reopened"]);
  assert.match(operator[0].hint, /Supervisión debe verificarlos/);
  assert.equal(operator[0].action, "Ver");
});

test("sin pendientes no hay elementos que mostrar", () => {
  const calm = [{ status: "RESOLVED", count: 5 }, { status: "REJECTED", count: 1 }];
  assert.deepEqual(attentionItems({ byStatus: calm, pendingConfirmation: 0, canManage: true }), []);
  assert.deepEqual(attentionItems({ byStatus: [], canManage: true }), []);
});

test("ordena las categorías de mayor a menor y calcula el ancho de las barras", () => {
  const bars = categoryBars([
    { id: "a", name: "Maleza", count: 5 },
    { id: "b", name: "Contenedor lleno", count: 20 },
    { id: "c", name: "Vacía", count: 0 },
    { id: "d", name: "Alcantarilla", count: 5 },
  ]);
  assert.deepEqual(bars.map((bar) => [bar.name, bar.share]), [["Contenedor lleno", 100], ["Alcantarilla", 25], ["Maleza", 25]]);
  assert.deepEqual(categoryBars([]), []);
});

test("da formato a la fecha de hoy en hora de Lima", () => {
  assert.equal(formatToday(new Date("2026-11-17T15:00:00Z")), "Martes 17 de noviembre");
  assert.equal(formatToday(new Date("2026-11-18T03:00:00Z")), "Martes 17 de noviembre"); // en Lima todavía es martes
});
