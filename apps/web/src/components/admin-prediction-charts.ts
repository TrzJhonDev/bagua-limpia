// Gráficos del módulo de predicción (ApexCharts): curva de aprendizaje y calibración. Funciones puras.

import type { ApexOptions } from "apexcharts";

export type LearningPoint = { filas: number; entrenamiento: number; validacion: number };
export type CalibrationBin = { desde: number; hasta: number; filas: number; probabilidad_media: number; frecuencia_observada: number };

// Mismos colores que admin-dashboard-charts.ts (no se importa para que esta lógica se pruebe sin compilador).
const chartColors = { green: "#10992e", blue: "#0166cd", muted: "#617067", grid: "#e7eee9" };

const baseChart = { fontFamily: "inherit", foreColor: chartColors.muted, toolbar: { show: false }, zoom: { enabled: false } } as const;

// Curva de aprendizaje: PR-AUC con el historial que va creciendo. La línea base es lo que logra quien no sabe nada.
export function learningCurveOptions(points: readonly LearningPoint[], baseline: number | null): ApexOptions {
  const series: ApexOptions["series"] = [
    { name: "Entrenamiento", data: points.map((point) => point.entrenamiento) },
    { name: "Validación (datos no vistos)", data: points.map((point) => point.validacion) },
  ];
  if (baseline !== null) series.push({ name: "Línea base (azar informado)", data: points.map(() => baseline) });
  return {
    chart: { ...baseChart, type: "line" },
    series,
    colors: [chartColors.blue, chartColors.green, "#8a9a90"],
    stroke: { width: [3, 3, 2], curve: "smooth", dashArray: [0, 0, 6] },
    markers: { size: [4, 4, 0] },
    xaxis: { categories: points.map((point) => String(point.filas)), title: { text: "Filas de entrenamiento usadas" } },
    yaxis: { min: 0, max: 1, tickAmount: 5, title: { text: "PR-AUC" }, labels: { formatter: (value: number) => value.toFixed(1) } },
    grid: { borderColor: chartColors.grid },
    legend: { position: "top", horizontalAlign: "left" },
    tooltip: { y: { formatter: (value: number) => value.toFixed(3) } },
    dataLabels: { enabled: false },
  };
}

// Calibración: si el modelo dice «30 %», ¿cuántas veces ocurrió realmente? Barras cercanas = probabilidades confiables.
export function calibrationOptions(bins: readonly CalibrationBin[]): ApexOptions {
  return {
    chart: { ...baseChart, type: "bar" },
    series: [
      { name: "Probabilidad estimada", data: bins.map((bin) => Math.round(bin.probabilidad_media * 100)) },
      { name: "Frecuencia observada", data: bins.map((bin) => Math.round(bin.frecuencia_observada * 100)) },
    ],
    colors: [chartColors.blue, chartColors.green],
    plotOptions: { bar: { columnWidth: "55%", borderRadius: 3 } },
    xaxis: { categories: bins.map((bin) => `${Math.round(bin.desde * 100)}–${Math.round(bin.hasta * 100)} % (${bin.filas})`), title: { text: "Tramo de probabilidad (casos en la prueba)" } },
    yaxis: { min: 0, max: 100, tickAmount: 5, title: { text: "%" } },
    grid: { borderColor: chartColors.grid },
    legend: { position: "top", horizontalAlign: "left" },
    tooltip: { y: { formatter: (value: number) => `${value} %` } },
    dataLabels: { enabled: false },
  };
}

// Lectura en palabras de la curva, para quien no domina el gráfico.
export function describeLearningCurve(points: readonly LearningPoint[]) {
  if (points.length < 2) return "No hay suficientes puntos para describir la curva.";
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const gap = last.entrenamiento - last.validacion;
  const validationGain = last.validacion - first.validacion;
  const trend = validationGain > 0.03 ? "mejora" : validationGain < -0.03 ? "empeora" : "se mantiene estable";
  const closeness = Math.abs(gap) <= 0.1 ? "las dos curvas están cerca" : gap > 0.1 ? "la de entrenamiento queda claramente por encima" : "la de validación queda por encima";
  return `Con más historial, el rendimiento en datos no vistos ${trend} (de ${first.validacion.toFixed(2)} a ${last.validacion.toFixed(2)}) y ${closeness}.`;
}
