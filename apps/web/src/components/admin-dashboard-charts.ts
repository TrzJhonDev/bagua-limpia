// Opciones de los gráficos del panel de gestión (ApexCharts), con los colores del sistema.
// Son funciones puras: reciben datos y devuelven la configuración; el dibujo lo hace apex-chart.tsx.

import type { ApexOptions } from "apexcharts";
import type { CategoryBar, StatusKey, StatusShare } from "./admin-dashboard-state";

export const chartColors = {
  green: "#10992e",
  deep: "#065f24",
  blue: "#0166cd",
  muted: "#617067",
  text: "#173022",
  grid: "#e7eee9",
};

// Mismos colores que la leyenda de estados (--seg-*).
export const statusColors: Record<StatusKey, string> = {
  REPORTED: "#e0a21b",
  VERIFIED: "#3a8fd0",
  IN_PROGRESS: "#7057d9",
  RESOLVED: "#0b8427",
  REJECTED: "#c76b6b",
  REOPENED: "#c2661c",
};

const baseChart = { fontFamily: "inherit", foreColor: chartColors.muted, toolbar: { show: false }, zoom: { enabled: false } } as const;

const monthNames = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

// «2026-11-17» → «17 nov».
export function formatDay(isoDay: string) {
  const [, month, day] = isoDay.split("-");
  return `${Number(day)} ${monthNames[Number(month) - 1] ?? ""}`.trim();
}

export type TimelinePoint = { date: string; reported: number; resolved: number };

export function timelineOptions(points: readonly TimelinePoint[]): ApexOptions {
  return {
    chart: { ...baseChart, type: "area" },
    series: [
      { name: "Registradas", data: points.map((point) => point.reported) },
      { name: "Resueltas", data: points.map((point) => point.resolved) },
    ],
    colors: [chartColors.blue, chartColors.green],
    stroke: { curve: "monotoneCubic", width: 2.5 },
    fill: { type: "gradient", gradient: { shadeIntensity: 1, opacityFrom: 0.28, opacityTo: 0.02, stops: [0, 95] } },
    dataLabels: { enabled: false },
    xaxis: {
      categories: points.map((point) => formatDay(point.date)),
      tickAmount: Math.min(points.length - 1, 6),
      labels: { rotate: 0, hideOverlappingLabels: true },
      axisBorder: { show: false },
      axisTicks: { show: false },
      tooltip: { enabled: false },
    },
    yaxis: { min: 0, forceNiceScale: true, labels: { formatter: (value: number) => String(Math.round(value)) } },
    grid: { borderColor: chartColors.grid, strokeDashArray: 4 },
    legend: { position: "top", horizontalAlign: "right", markers: { size: 6, shape: "circle" }, itemMargin: { horizontal: 10 } },
    tooltip: { shared: true, intersect: false },
  };
}

export function statusDonutOptions(shares: readonly StatusShare[], total: number): ApexOptions {
  const visible = shares.filter((share) => share.count > 0);
  return {
    chart: { ...baseChart, type: "donut" },
    series: visible.map((share) => share.count),
    labels: visible.map((share) => share.label),
    colors: visible.map((share) => statusColors[share.status]),
    stroke: { width: 3, colors: ["#ffffff"] },
    dataLabels: { enabled: false },
    legend: { show: false },
    plotOptions: {
      pie: {
        donut: {
          size: "72%",
          labels: {
            show: true,
            name: { show: true, offsetY: 22, color: chartColors.muted },
            value: { show: true, offsetY: -14, fontSize: "34px", fontWeight: 800, color: chartColors.text, formatter: (value: string) => value },
            total: { show: true, showAlways: true, label: total === 1 ? "incidencia" : "incidencias", color: chartColors.muted, formatter: () => String(total) },
          },
        },
      },
    },
  };
}

export function categoryBarOptions(bars: readonly CategoryBar[]): ApexOptions {
  return {
    chart: { ...baseChart, type: "bar" },
    series: [{ name: "Incidencias", data: bars.map((bar) => bar.count) }],
    colors: [chartColors.green],
    fill: { opacity: 1 },
    plotOptions: { bar: { horizontal: true, borderRadius: 5, borderRadiusApplication: "end", barHeight: "58%", dataLabels: { position: "top" } } },
    dataLabels: { enabled: true, textAnchor: "start", offsetX: 6, dropShadow: { enabled: false }, style: { fontSize: "13px", fontWeight: 800, colors: [chartColors.text] } },
    xaxis: { categories: bars.map((bar) => bar.name), max: Math.ceil(Math.max(1, ...bars.map((bar) => bar.count)) * 1.2), labels: { show: false }, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { labels: { maxWidth: 160, formatter: (value: string | number) => { const text = String(value); return text.length > 20 ? `${text.slice(0, 19)}…` : text; }, style: { colors: chartColors.text, fontSize: "13px", fontWeight: 600 } } },
    grid: { show: false, padding: { left: 10, right: 12 } },
    legend: { show: false },
    tooltip: { y: { formatter: (value: number) => `${value} ${value === 1 ? "incidencia" : "incidencias"}` } },
  };
}

// Alto del gráfico de categorías según cuántas barras tenga.
export function categoryChartHeight(count: number) {
  return Math.max(120, count * 44 + 20);
}

export const weekdayLabels = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const;

// Incidencias registradas por día de la semana (lunes primero) en el periodo recibido.
export function weekdayTotals(points: readonly TimelinePoint[]) {
  const totals = [0, 0, 0, 0, 0, 0, 0];
  for (const point of points) {
    const jsDay = new Date(`${point.date}T00:00:00Z`).getUTCDay(); // 0 = domingo
    const index = (jsDay + 6) % 7;
    totals[index] = (totals[index] ?? 0) + point.reported;
  }
  return totals;
}

export function weekdayOptions(totals: readonly number[]): ApexOptions {
  const peak = Math.max(...totals);
  return {
    chart: { ...baseChart, type: "bar" },
    series: [{ name: "Registradas", data: [...totals] }],
    // El día con más reportes va en el verde fuerte; los demás, en un tono suave.
    colors: totals.map((value) => (value === peak && peak > 0 ? chartColors.green : "#b7dcc0")),
    plotOptions: { bar: { distributed: true, borderRadius: 5, borderRadiusApplication: "end", columnWidth: "52%" } },
    fill: { opacity: 1 },
    dataLabels: { enabled: false },
    legend: { show: false },
    xaxis: { categories: [...weekdayLabels], axisBorder: { show: false }, axisTicks: { show: false }, labels: { style: { colors: chartColors.muted, fontSize: "12px" } } },
    yaxis: { show: false, min: 0, max: Math.max(1, Math.ceil(peak * 1.12)) },
    grid: { show: false, padding: { left: 6, right: 6, top: 0, bottom: 0 } },
    tooltip: { y: { formatter: (value: number) => `${value} ${value === 1 ? "incidencia" : "incidencias"}` } },
  };
}
