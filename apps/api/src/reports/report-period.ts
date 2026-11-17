import { BadRequestException } from "@nestjs/common";
import { isRealCalendarDay } from "../common/calendar";
import { limaDayKey } from "./report-metrics";

export const DEFAULT_REPORT_DAYS = 30;
export const MAX_REPORT_DAYS = 366;
const DAY_MS = 86_400_000;
const LIMA_UTC_OFFSET = "-05:00";

export type ReportPeriod = { fromDay: string; toDay: string; from: Date; to: Date; days: number };

function parseDay(day: string, edge: "start" | "end") {
  if (!isRealCalendarDay(day)) throw new BadRequestException("Las fechas del reporte no son válidas.");
  const date = new Date(`${day}T${edge === "start" ? "00:00:00.000" : "23:59:59.999"}${LIMA_UTC_OFFSET}`);
  if (Number.isNaN(date.getTime())) throw new BadRequestException("Las fechas del reporte no son válidas.");
  return date;
}

function addDays(day: string, amount: number) {
  return new Date(new Date(`${day}T00:00:00.000Z`).getTime() + amount * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Periodo del reporte en días calendario de Lima (ambos extremos incluidos). Sin fechas: los últimos 30 días.
 * Con una sola fecha se completa la otra con 30 días de diferencia. Máximo un año, para acotar la consulta.
 */
export function resolveReportPeriod(query: { from?: string; to?: string }, now: Date = new Date()): ReportPeriod {
  const toDay = query.to ?? (query.from ? addDays(query.from, DEFAULT_REPORT_DAYS - 1) : limaDayKey(now));
  const fromDay = query.from ?? addDays(toDay, -(DEFAULT_REPORT_DAYS - 1));
  const from = parseDay(fromDay, "start");
  const to = parseDay(toDay, "end");
  if (from > to) throw new BadRequestException("La fecha inicial no puede ser posterior a la fecha final.");
  const days = Math.round((new Date(`${toDay}T00:00:00.000Z`).getTime() - new Date(`${fromDay}T00:00:00.000Z`).getTime()) / DAY_MS) + 1;
  if (days > MAX_REPORT_DAYS) throw new BadRequestException(`El periodo no puede superar ${MAX_REPORT_DAYS} días.`);
  return { fromDay, toDay, from, to, days };
}
