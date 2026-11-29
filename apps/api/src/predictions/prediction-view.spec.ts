import { groupByBlock, limaWeekKey, locateBlock, locateSector, parseSectorBoundary, recentWeekKeys, summarizeMetrics, weeklyHistory } from "./prediction-view";

describe("vista de predicción", () => {
  it("calcula el lunes de la semana en hora de Lima", () => {
    // El domingo 22 a las 21:00 en Lima (lunes 23 a las 02:00 UTC) sigue en la semana que empezó el 16.
    expect(limaWeekKey(new Date("2026-11-23T02:00:00Z"))).toBe("2026-11-16");
    expect(limaWeekKey(new Date("2026-11-23T05:00:00Z"))).toBe("2026-11-23");
  });

  it("entrega las últimas semanas en orden y cuenta las incidencias por sector", () => {
    const keys = recentWeekKeys(new Date("2026-11-21T18:00:00Z"), 3);
    expect(keys).toEqual(["2026-11-02", "2026-11-09", "2026-11-16"]);
    const history = weeklyHistory(
      [
        { sectorId: "a", createdAt: new Date("2026-11-10T15:00:00Z") },
        { sectorId: "a", createdAt: new Date("2026-11-18T15:00:00Z") },
        { sectorId: "a", createdAt: new Date("2026-11-19T15:00:00Z") },
        { sectorId: "a", createdAt: new Date("2025-01-01T15:00:00Z") },
        { sectorId: null, createdAt: new Date("2026-11-18T15:00:00Z") },
      ],
      keys,
    );
    expect(history.get("a")).toEqual([0, 1, 2]);
    expect(history.size).toBe(1);
  });

  it("lee un límite GeoJSON y tolera datos incompletos", () => {
    const parsed = parseSectorBoundary({
      type: "Feature",
      properties: { code: "B3", poiCounts: { mercado: 1, hospital: 2 }, pois: [{ name: "Mercado Principal", kind: "mercado", latitude: -5.63, longitude: -78.53 }] },
      geometry: { type: "Polygon", coordinates: [[[-78.5, -5.6], [-78.4, -5.6], [-78.4, -5.7], [-78.5, -5.6]]] },
    });
    expect(parsed.code).toBe("B3");
    expect(parsed.poiCounts).toEqual({ mercado: 1, hospital: 2, terminal: 0, colegio: 0 });
    expect(parsed.ring[0]).toEqual([-5.6, -78.5]);
    expect(parseSectorBoundary(null).ring).toEqual([]);
    expect(parseSectorBoundary("x").poiCounts.mercado).toBe(0);
  });

  it("ubica cada incidencia en su cuadra y agrupa primero las pendientes", () => {
    const square = (west: number) => [[west, -5.64], [west + 0.001, -5.64], [west + 0.001, -5.639], [west, -5.639]];
    const { blocks } = parseSectorBoundary({
      properties: {
        blocks: [
          { code: "01-1", label: "Cuadra entre Jr. Lima y Jr. Ica", open: false, ring: square(-78.532) },
          { code: "01-2", label: "Cuadra en Av. Bagua", open: false, ring: square(-78.53) },
          { code: "01-3", label: "sin contorno", ring: [] },
        ],
      },
    });
    expect(blocks).toHaveLength(2);
    expect(locateBlock(blocks, -5.6395, -78.5315)?.code).toBe("01-1");
    expect(locateBlock(blocks, -5.6, -78.5)).toBeNull();
    expect(locateSector([{ id: "z1", blocks }], -5.6395, -78.5295)?.id).toBe("z1");

    const at = (code: string, longitude: number, status: string, day: number) => ({ code, status, latitude: -5.6395, longitude, createdAt: new Date(Date.UTC(2026, 10, day)) });
    const groups = groupByBlock(blocks, [at("A", -78.5315, "RESOLVED", 1), at("B", -78.5315, "RESOLVED", 3), at("C", -78.5295, "REPORTED", 2), at("D", -78.5, "RESOLVED", 4)], ["REPORTED"]);
    expect(groups.map((group) => [group.label, group.total, group.open])).toEqual([
      ["Cuadra en Av. Bagua", 1, 1],
      ["Cuadra entre Jr. Lima y Jr. Ica", 2, 0],
      ["Fuera de las cuadras trazadas", 1, 0],
    ]);
    expect(groups[1]!.incidents.map((incident) => incident.code)).toEqual(["B", "A"]);
  });

  it("resume las métricas del modelo elegido sin fallar con JSON desconocido", () => {
    const summary = summarizeMetrics({
      synthetic: true,
      modelo_elegido: "Random Forest",
      umbral: 0.4,
      linea_base_pr_auc: 0.2,
      modelos: { "Random Forest": { prueba: { precision: 0.5, recall: 0.6, f1: 0.55, pr_auc: 0.6, roc_auc: 0.7 } } },
    });
    expect(summary).toMatchObject({ synthetic: true, chosenModel: "Random Forest", f1: 0.55, prAuc: 0.6, threshold: 0.4 });
    expect(summarizeMetrics(null).chosenModel).toBeNull();
  });
});
