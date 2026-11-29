import { BAGUA_CITY_BOUNDARY, blockLabel, buildSectorCells, countPois, sectorBoundary } from "./prediction-context";
import { pointInPolygon, polygonArea } from "./prediction-geometry";
import { dateIntensity, generateIncidentPoints, isHolidayWeek, statusForAge } from "./prediction-seed";
import { DAY_MS, seededRandom } from "./synthetic-common";

const NOW = Date.UTC(2026, 10, 28, 18);
const COUNT = 5000;

describe("geometría de las zonas", () => {
  it("calcula superficies y decide si un punto está dentro, incluso en un polígono cóncavo", () => {
    const concave = [[0, 0], [4, 0], [4, 4], [2, 1], [0, 4]] as [number, number][];
    expect(polygonArea([[0, 0], [4, 0], [4, 4], [0, 4]])).toBeCloseTo(16);
    expect(pointInPolygon(1, 0.5, concave)).toBe(true);
    expect(pointInPolygon(2, 3, concave)).toBe(false);
    expect(pointInPolygon(9, 9, concave)).toBe(false);
  });
});

describe("zonas y cuadras de Bagua", () => {
  const cells = buildSectorCells();
  const blocks = cells.flatMap((cell) => cell.blocks);

  it("construye 92 zonas con nombre único, 378 cuadras y 11 áreas abiertas", () => {
    expect(cells).toHaveLength(92);
    expect(new Set(cells.map((cell) => cell.name)).size).toBe(92);
    expect(cells[0]!.name).toMatch(/^Zona 01 · /);
    for (const cell of cells) expect(cell.name.length).toBeLessThanOrEqual(120);
    expect(blocks.filter((block) => !block.open)).toHaveLength(378);
    expect(blocks.filter((block) => block.open)).toHaveLength(11);
    expect(new Set(blocks.map((block) => block.code)).size).toBe(blocks.length);
  });

  it("cubre toda la ciudad sin salir de su límite", () => {
    const city = polygonArea(BAGUA_CITY_BOUNDARY);
    expect(blocks.reduce((sum, block) => sum + polygonArea(block.ring), 0) / city).toBeGreaterThan(0.99);
    expect(cells.reduce((sum, cell) => sum + polygonArea(cell.ring), 0) / city).toBeGreaterThan(0.98);
    const longitudes = blocks.flatMap((block) => block.ring.map(([longitude]) => longitude));
    expect(Math.min(...longitudes)).toBeGreaterThan(-78.5453);
    expect(Math.max(...longitudes)).toBeLessThan(-78.5203);
  });

  it("describe cada cuadra por sus calles", () => {
    expect(blockLabel(false, ["Jr. Lima", "Jr. Ica", "Av. Bagua"])).toBe("Cuadra entre Jr. Lima, Jr. Ica y Av. Bagua");
    expect(blockLabel(false, ["Jr. Lima"])).toBe("Cuadra en Jr. Lima");
    expect(blockLabel(false, [])).toBe("Cuadra sin calle con nombre");
    expect(blockLabel(true, ["Av. Malecón"])).toBe("Área abierta junto a Av. Malecón");
    expect(blocks.filter((block) => block.label.includes("sin calle")).length).toBeLessThan(20);
  });

  it("asigna cada punto de interés de la ciudad a una sola zona", () => {
    const count = (kind: "mercado" | "hospital" | "terminal") => cells.reduce((sum, cell) => sum + countPois(cell.pois)[kind], 0);
    expect(count("mercado")).toBe(1);
    expect(count("hospital")).toBe(2);
    expect(count("terminal")).toBe(1);
    const names = cells.flatMap((cell) => cell.pois.map((poi) => poi.name));
    expect(new Set(names).size).toBe(names.length);
    expect(names).not.toContain("I.E. N.° 16197"); // al noreste, fuera de la ciudad
    expect(names).not.toContain("I.E. Juan Velasco Alvarado"); // en El Milagro
  });

  it("guarda el contorno como polígono cerrado y las cuadras en las propiedades", () => {
    const feature = sectorBoundary(cells[0]!);
    const ring = feature.geometry.coordinates[0]!;
    expect(feature.geometry.type).toBe("Polygon");
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    expect(feature.properties.blocks).toHaveLength(cells[0]!.blocks.length);
  });
});

describe("sembrador sintético de predicción", () => {
  const cells = buildSectorCells();
  const points = generateIncidentPoints(cells, COUNT, NOW, 730, seededRandom(2026));

  it("genera la cantidad pedida, cada punto dentro de su cuadra y sin fechas futuras", () => {
    expect(points).toHaveLength(COUNT);
    const blocks = new Map(cells.flatMap((cell) => cell.blocks.map((block) => [block.code, block] as const)));
    for (const point of points) {
      const block = blocks.get(point.blockCode)!;
      expect(point.blockCode.startsWith(`${point.sectorCode}-`)).toBe(true);
      expect(pointInPolygon(point.longitude, point.latitude, block.ring)).toBe(true);
      expect(point.createdAt.getTime()).toBeLessThanOrEqual(NOW);
    }
  });

  it("no coloca incidencias en áreas abiertas de zonas que tienen cuadras", () => {
    const open = new Set(cells.flatMap((cell) => (cell.blocks.some((block) => !block.open) ? cell.blocks.filter((block) => block.open).map((block) => block.code) : [])));
    expect(points.filter((point) => open.has(point.blockCode))).toHaveLength(0);
  });

  it("es reproducible y concentra más incidencias en la zona del mercado", () => {
    const again = generateIncidentPoints(cells, COUNT, NOW, 730, seededRandom(2026));
    expect(again.map((point) => [point.blockCode, point.createdAt.getTime()])).toEqual(points.map((point) => [point.blockCode, point.createdAt.getTime()]));
    const market = cells.find((cell) => countPois(cell.pois).mercado === 1)!.code;
    expect(points.filter((point) => point.sectorCode === market).length).toBeGreaterThan((COUNT / cells.length) * 2);
  });

  it("reparte incidencias en todas las zonas", () => {
    const counts = new Map<string, number>();
    for (const point of points) counts.set(point.sectorCode, (counts.get(point.sectorCode) ?? 0) + 1);
    expect(counts.size).toBe(cells.length);
    expect(Math.min(...counts.values())).toBeGreaterThanOrEqual(5); // las zonas de terreno abierto reciben pocas
  });

  it("reconoce semanas con feriado y pondera más el lunes que el domingo", () => {
    expect(isHolidayWeek(new Date(Date.UTC(2026, 6, 27)))).toBe(true); // semana del 28 de julio
    expect(isHolidayWeek(new Date(Date.UTC(2026, 2, 2)))).toBe(false);
    const monday = Date.UTC(2026, 2, 2, 15);
    expect(dateIntensity(monday, NOW, 730 * DAY_MS)).toBeGreaterThan(dateIntensity(monday + 6 * DAY_MS, NOW, 730 * DAY_MS));
  });

  it("deja las incidencias antiguas resueltas casi siempre", () => {
    const random = seededRandom(3);
    const statuses = Array.from({ length: 200 }, () => statusForAge(120, random));
    expect(statuses.filter((status) => status === "RESOLVED").length).toBeGreaterThan(150);
  });
});
