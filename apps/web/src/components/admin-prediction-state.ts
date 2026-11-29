// Lógica pura de las pantallas de predicción y zonas (textos, orden, niveles de color).

export type RiskLevel = "ALTO" | "MEDIO" | "BAJO";

export const riskLabels: Record<RiskLevel, string> = { ALTO: "Probabilidad alta", MEDIO: "Probabilidad media", BAJO: "Probabilidad baja" };
// Los colores del sistema: rojo, amarillo y verde; siempre acompañados de texto para no depender solo del color.
export const riskColors: Record<RiskLevel, string> = { ALTO: "#c82727", MEDIO: "#fccd07", BAJO: "#10992e" };

export type SectorBlock = { code: string; label: string; open: boolean; ring: [number, number][] };
export type RecentIncident = { code: string; status: string; latitude: number; longitude: number; createdAt: string; place: string };

export const incidentStatusLabels: Record<string, string> = {
  REPORTED: "Reportada",
  VERIFIED: "Verificada",
  IN_PROGRESS: "En proceso",
  RESOLVED: "Resuelta",
  REJECTED: "Rechazada",
  REOPENED: "Reabierta",
};

/** Incidencias recientes agrupadas por cuadra: primero las cuadras con más reportes. */
export function groupByPlace<T extends { place: string }>(incidents: T[]) {
  const groups = new Map<string, T[]>();
  for (const incident of incidents) groups.set(incident.place, [...(groups.get(incident.place) ?? []), incident]);
  return [...groups].map(([place, items]) => ({ place, items })).sort((a, b) => b.items.length - a.items.length || a.place.localeCompare(b.place, "es"));
}

/** Busca por número de zona o por calle, sin distinguir tildes ni mayúsculas. */
export function matchesZone(zone: { name: string; places?: { label: string }[] }, query: string) {
  const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es");
  const wanted = plain(query.trim());
  if (!wanted) return true;
  if (/^\d{1,2}$/.test(wanted)) return zone.name.startsWith(`Zona ${wanted.padStart(2, "0")} `);
  return plain([zone.name, ...(zone.places ?? []).map((place) => place.label)].join(" ")).includes(wanted);
}

export type PredictionSector = {
  id: string;
  name: string;
  code: string | null;
  isSynthetic: boolean;
  ring: [number, number][];
  blocks?: SectorBlock[];
  recent?: RecentIncident[];
  poiCounts: { mercado: number; hospital: number; terminal: number; colegio: number };
  history: number[];
  actual?: number | null;
  probability: number | null;
  riskLevel: RiskLevel | null;
  factors: { factor: string; peso: number }[];
};

export function isRiskLevel(value: unknown): value is RiskLevel {
  return value === "ALTO" || value === "MEDIO" || value === "BAJO";
}

// Mayor probabilidad primero; sin predicción, por actividad reciente.
export function rankSectors<T extends { name: string; probability: number | null; history: number[] }>(sectors: T[]) {
  const activity = (sector: T) => sector.history.reduce((sum, value) => sum + value, 0);
  return [...sectors].sort((a, b) => {
    const byRisk = (b.probability ?? -1) - (a.probability ?? -1);
    if (byRisk !== 0) return byRisk;
    return activity(b) - activity(a) || a.name.localeCompare(b.name, "es");
  });
}

export function riskCounts(sectors: { riskLevel: RiskLevel | null }[]) {
  const counts: Record<RiskLevel, number> = { ALTO: 0, MEDIO: 0, BAJO: 0 };
  for (const sector of sectors) if (sector.riskLevel) counts[sector.riskLevel] += 1;
  return counts;
}

// 0 = sin incidencias; 1 a 4 = de menos a más según el máximo de la tabla.
export function heatLevel(count: number, max: number) {
  if (count <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4)));
}

export function formatProbability(probability: number | null) {
  return probability === null ? "—" : `${Math.round(probability * 100)} %`;
}

const monthNames = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

// «2026-11-16» → «16 nov»
export function shortWeekLabel(day: string) {
  const [, month, date] = day.split("-").map(Number);
  return month && date ? `${date} ${monthNames[month - 1]}` : day;
}

// «2026-11-16» a «2026-11-22» → «16 nov al 22 nov»
export function targetLabel(target: { start: string; end: string } | null) {
  return target ? `${shortWeekLabel(target.start)} al ${shortWeekLabel(target.end)}` : "sin definir";
}

export function modelStatus(model: { active: boolean; approvedAt: string | null } | null) {
  if (!model) return { label: "Sin modelo entrenado", tone: "idle" as const };
  return model.active ? { label: "Activa", tone: "active" as const } : { label: "Pendiente de aprobación", tone: "pending" as const };
}

export function formatMetric(value: number | null | undefined) {
  return typeof value === "number" ? value.toFixed(2).replace(".", ",") : "—";
}

export const poiLabels = { mercado: "Mercado", hospital: "Hospitales", terminal: "Terminal", colegio: "Colegios" } as const;

export function describePois(counts: { mercado: number; hospital: number; terminal: number; colegio: number }) {
  const parts: string[] = [];
  if (counts.mercado > 0) parts.push(counts.mercado === 1 ? "1 mercado" : `${counts.mercado} mercados`);
  if (counts.hospital > 0) parts.push(counts.hospital === 1 ? "1 hospital" : `${counts.hospital} hospitales`);
  if (counts.terminal > 0) parts.push(counts.terminal === 1 ? "1 terminal" : `${counts.terminal} terminales`);
  if (counts.colegio > 0) parts.push(counts.colegio === 1 ? "1 colegio" : `${counts.colegio} colegios`);
  return parts.length > 0 ? parts.join(", ") : "Sin puntos de interés registrados";
}

export type FitState = "SUBAJUSTE" | "AJUSTE_ADECUADO" | "SOBREAJUSTE_MODERADO" | "SOBREAJUSTE_ALTO";

export const fitLabels: Record<FitState, { label: string; tone: "good" | "warn" | "bad" }> = {
  AJUSTE_ADECUADO: { label: "Ajuste adecuado", tone: "good" },
  SOBREAJUSTE_MODERADO: { label: "Sobreajuste moderado", tone: "warn" },
  SOBREAJUSTE_ALTO: { label: "Sobreajuste alto", tone: "bad" },
  SUBAJUSTE: { label: "Subajuste", tone: "bad" },
};

export function isFitState(value: unknown): value is FitState {
  return typeof value === "string" && value in fitLabels;
}

// «0.757» → «75,7 %»
export function formatPercentMetric(value: number | null | undefined) {
  return typeof value === "number" ? `${(value * 100).toFixed(1).replace(".", ",")} %` : "—";
}

// La exactitud engaña con clases desbalanceadas: se compara siempre con «responder siempre lo más frecuente».
export function accuracyVerdict(accuracy: number, baseline: number) {
  const diff = accuracy - baseline;
  if (diff > 0.02) return "supera";
  if (diff < -0.02) return "queda por debajo de";
  return "iguala a";
}

// ---- Lenguaje sencillo para quien no conoce de modelos ----

const percent = (value: number) => `${Math.round(value * 100)} %`;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

// «De cada 10»: 0,53 → 5.
export function perTen(value: number | null | undefined) {
  return typeof value === "number" ? Math.round(value * 10) : null;
}

type ExplainableSector = Pick<PredictionSector, "poiCounts" | "history" | "factors">;

// Motivos en frases cortas por las que un sector tiene más o menos probabilidad (asociaciones, no causas).
export function explainSector(sector: ExplainableSector) {
  const reasons: string[] = [];
  const lastFour = sum(sector.history.slice(-5, -1));
  reasons.push(lastFour > 0
    ? `En las últimas 4 semanas completas hubo ${lastFour} ${lastFour === 1 ? "incidencia" : "incidencias"}.`
    : "No tuvo incidencias en las últimas 4 semanas completas.");
  const { mercado, hospital, terminal, colegio } = sector.poiCounts;
  if (mercado + hospital + terminal > 0) {
    reasons.push(`Tiene ${describePois({ mercado, hospital, terminal, colegio: 0 })}, zonas donde suele acumularse más basura.`);
  } else if (colegio > 0) {
    reasons.push(`Hay ${colegio === 1 ? "1 colegio" : `${colegio} colegios`} en la zona, con más movimiento de personas.`);
  }
  const labels = sector.factors.map((factor) => factor.factor);
  if (labels.includes("Semana con feriado")) reasons.push("La semana tiene feriado, cuando suelen aumentar los residuos.");
  if (labels.includes("Época del año (lluvias)")) reasons.push("Es una época del año con más reportes (lluvias).");
  return reasons.slice(0, 4);
}

// Frase principal del tablero: quién encabeza y quién sigue.
export function headlineSentence(ranked: { name: string; probability: number | null; riskLevel: RiskLevel | null }[], targetText: string) {
  const flagged = ranked.filter((sector) => sector.probability !== null && sector.riskLevel !== "BAJO");
  const top = ranked[0];
  if (!top || top.probability === null) return "Todavía no hay una predicción para mostrar.";
  const lead = `Para la semana del ${targetText}, la zona con más probabilidad de acumular residuos es ${top.name} (${percent(top.probability)}).`;
  const others = flagged.slice(1, 3);
  if (flagged.length === 0) return `${lead} Ninguna zona supera el umbral de alerta.`;
  return others.length > 0
    ? `${lead} Le siguen ${others.map((sector) => `${sector.name} (${percent(sector.probability ?? 0)})`).join(" y ")}.`
    : `${lead} Es la única zona en alerta.`;
}

export type TrustInput = {
  precision: number | null;
  recall: number | null;
  exactitud?: number | null;
  exactitud_base?: number | null;
};

export function reliabilityLines(test: TrustInput) {
  const lines: string[] = [];
  const precision = perTen(test.precision);
  const recall = perTen(test.recall);
  if (precision !== null) lines.push(`Cuando el modelo avisa que una zona es probable, acierta en unos ${precision} de cada 10 casos.`);
  if (recall !== null) lines.push(`De cada 10 semanas en que sí hubo incidencias en una zona, el modelo avisó con anticipación en unas ${recall}.`);
  return lines;
}

type CrossSummary = { media: number | null; desviacion: number | null } | undefined;

// Pruebas «hacia adelante» y en sectores que el modelo nunca vio: evidencia de que no memoriza.
export function generalizationLines(cv: { temporal?: CrossSummary; sectores_no_vistos?: CrossSummary } | undefined, baseline: number | null) {
  const lines: { text: string; tone: "good" | "warn" }[] = [];
  const base = baseline ?? 0;
  if (cv?.temporal?.media != null) {
    lines.push({
      text: `Probado hacia adelante en el tiempo (entrena con el pasado, prueba con semanas posteriores, 5 veces): rinde ${cv.temporal.media.toFixed(2).replace(".", ",")} frente a ${base.toFixed(2).replace(".", ",")} del azar.`,
      tone: cv.temporal.media > base + 0.15 ? "good" : "warn",
    });
  }
  if (cv?.sectores_no_vistos?.media != null) {
    lines.push({
      text: `Probado en zonas que nunca vio: rinde ${cv.sectores_no_vistos.media.toFixed(2).replace(".", ",")} (azar: ${base.toFixed(2).replace(".", ",")}). Con zonas sin historial propio el modelo acierta menos.`,
      tone: cv.sectores_no_vistos.media > base + 0.1 ? "good" : "warn",
    });
  }
  return lines;
}
