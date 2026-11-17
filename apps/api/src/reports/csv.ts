// CSV que abre bien en Excel: separador coma, UTF-8 con marca BOM (para las tildes) y saltos de línea CRLF.
const BOM = "﻿";

// Un texto que empiece por = + - @ (o tabulación) lo interpretaría Excel como una fórmula. Como la referencia del lugar
// la escribe cualquier persona, se antepone un apóstrofo para que se lea como texto.
function neutralize(value: string) {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function csvCell(value: string | number | boolean | null | undefined) {
  if (value === null || value === undefined) return "";
  const text = typeof value === "string" ? neutralize(value) : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: readonly string[], rows: readonly (readonly (string | number | boolean | null | undefined)[])[]) {
  return BOM + [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
