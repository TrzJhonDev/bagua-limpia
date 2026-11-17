import { csvCell, toCsv } from "./csv";

describe("csv", () => {
  it("escapa comas, comillas y saltos de línea", () => {
    expect(csvCell("Frente al mercado, cerca de la plaza")).toBe('"Frente al mercado, cerca de la plaza"');
    expect(csvCell('Dijo "basura"')).toBe('"Dijo ""basura"""');
    expect(csvCell("línea 1\nlínea 2")).toBe('"línea 1\nlínea 2"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(12.5)).toBe("12.5");
    expect(csvCell(true)).toBe("true");
  });

  it("neutraliza las fórmulas de Excel en textos escritos por personas", () => {
    for (const dangerous of ["=HYPERLINK(\"http://malo\")", "+1+1", "-2+3", "@SUM(A1)", "\tdato"]) {
      expect(csvCell(dangerous).replace(/^"/, "").startsWith("'")).toBe(true);
    }
    expect(csvCell("Calle -5")).toBe("Calle -5");
  });

  it("arma el archivo con BOM, encabezado y saltos CRLF", () => {
    const content = toCsv(["Código", "Estado"], [["BL-1", "Resuelta"], ["BL-2", null]]);
    expect(content.startsWith("﻿")).toBe(true);
    expect(content.slice(1)).toBe("Código,Estado\r\nBL-1,Resuelta\r\nBL-2,\r\n");
  });
});
