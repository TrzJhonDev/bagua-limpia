import assert from "node:assert/strict";
import test from "node:test";
import { calibrationOptions, describeLearningCurve, learningCurveOptions } from "./admin-prediction-charts.ts";
import { accuracyVerdict, fitLabels, formatPercentMetric, isFitState } from "./admin-prediction-state.ts";

const points = [
  { filas: 135, entrenamiento: 0.81, validacion: 0.57 },
  { filas: 945, entrenamiento: 0.81, validacion: 0.56 },
];

test("la curva de aprendizaje tiene entrenamiento, validación y línea base", () => {
  const options = learningCurveOptions(points, 0.22);
  assert.equal(options.series.length, 3);
  assert.deepEqual(options.xaxis.categories, ["135", "945"]);
  assert.deepEqual(options.series[2].data, [0.22, 0.22]);
  assert.equal(learningCurveOptions(points, null).series.length, 2);
});

test("la calibración compara probabilidad estimada y frecuencia observada en porcentaje", () => {
  const options = calibrationOptions([{ desde: 0.1, hasta: 0.2, filas: 40, probabilidad_media: 0.153, frecuencia_observada: 0.3 }]);
  assert.deepEqual(options.series[0].data, [15]);
  assert.deepEqual(options.series[1].data, [30]);
  assert.match(options.xaxis.categories[0], /10–20 %/);
});

test("describe la curva con palabras", () => {
  assert.match(describeLearningCurve(points), /entrenamiento queda claramente por encima/);
  assert.match(describeLearningCurve([{ filas: 1, entrenamiento: 0.5, validacion: 0.5 }]), /No hay suficientes/);
  assert.match(describeLearningCurve([{ filas: 1, entrenamiento: 0.5, validacion: 0.4 }, { filas: 2, entrenamiento: 0.55, validacion: 0.56 }]), /mejora/);
});

test("etiquetas de ajuste y exactitud frente a la línea base", () => {
  assert.equal(isFitState("SOBREAJUSTE_ALTO"), true);
  assert.equal(isFitState("otro"), false);
  assert.equal(fitLabels.SUBAJUSTE.tone, "bad");
  assert.equal(formatPercentMetric(0.757), "75,7 %");
  assert.equal(accuracyVerdict(0.8, 0.743), "supera");
  assert.equal(accuracyVerdict(0.695, 0.743), "queda por debajo de");
  assert.equal(accuracyVerdict(0.75, 0.743), "iguala a");
});
