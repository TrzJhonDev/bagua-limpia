import { BAGUA_CITY_BOUNDARY, buildSectorCells, countPois, sectorBoundary } from "./prediction-context";
import { clipPolygon, pointInPolygon, polygonArea } from "./prediction-geometry";
import { dateIntensity, generateIncidentPoints, isHolidayWeek, statusForAge } from "./prediction-seed";
import { DAY_MS, seededRandom } from "./synthetic-common";

const NOW = Date.UTC(2026, 10, 21, 18);
const COUNT = 1200;

describe("geometría de los sectores", () => {
  const square = [[0, 0], [4, 0], [4, 4], [0, 4]] as [number, number][];

  it("recorta un polígono contra un rectángulo y calcula su superficie", () => {
    const piece = clipPolygon(square, { west: 1, east: 3, south: 1, north: 5 });
    expect(polygonArea(piece)).toBeCloseTo(6);
    expect(clipPolygon(square, { west: 10, east: 12, south: 0, north: 1 })).toHaveLength(0);
  });

  it("decide si un punto está dentro o fuera, incluso en un polígono cóncavo", () => {
    const concave = [[0, 0], [4, 0], [4, 4], [2, 1], [0, 4]] as [number, number][];
    expect(pointInPolygon(1, 0.5, concave)).toBe(true);
    expect(pointInPolygon(2, 3, concave)).toBe(false);
    expect(pointInPolygon(9, 9, concave)).toBe(false);
  });
});

describe("sectores recortados al límite de Bagua", () => {
  const cells = buildSectorCells();

  it("construye 21 sectores únicos, sin territorio de otros centros poblados", () => {
    expect(cells).toHaveLength(21);
    expect(new Set(cells.map((cell) => cell.name)).size).toBe(21);
    for (const code of ["A1", "D1", "D2", "E4", "A6", "B6"]) expect(cells.some((cell) => cell.code === code)).toBe(false);
    const west = Math.min(...cells.map((cell) => cell.bounds.west));
    const east = Math.max(...cells.map((cell) => cell.bounds.east));
    expect(west).toBeGreaterThan(-78.5452); // Nuevo Bagua y El Milagro quedan al oeste
    expect(east).toBeLessThan(-78.5204); // Tomaque queda al este
  });

  it("une el territorio sobrante al sector vecino y no deja partes del límite sin sector", () => {
    expect(cells.find((cell) => cell.code === "A5")!.merged).toEqual(["A6"]);
    expect(cells.find((cell) => cell.code === "B5")!.merged).toEqual(["B6"]);
    expect(cells.find((cell) => cell.code === "D3")!.merged).toEqual(["D2"]);
    const covered = cells.reduce((sum, cell) => sum + polygonArea(cell.ring), 0);
    expect(covered / polygonArea(BAGUA_CITY_BOUNDARY)).toBeGreaterThan(0.99);
  });

  it("reparte el mercado y los hospitales en sectores distintos", () => {
    const market = cells.find((cell) => countPois(cell.pois).mercado === 1)!;
    expect(market.code).toBe("B4");
    expect(countPois(market.pois).hospital).toBe(0);
    expect(cells.filter((cell) => countPois(cell.pois).hospital > 0)).toHaveLength(2);
    expect(cells.filter((cell) => countPois(cell.pois).terminal > 0)).toHaveLength(1);
  });

  it("solo conserva puntos de interés que caen dentro de su contorno", () => {
    for (const cell of cells) {
      for (const poi of cell.pois) expect(pointInPolygon(poi.longitude, poi.latitude, cell.ring)).toBe(true);
    }
    const names = cells.flatMap((cell) => cell.pois.map((poi) => poi.name));
    expect(names).not.toContain("I.E. N.° 16197"); // al noreste, fuera de la ciudad
    expect(names).not.toContain("I.E. Juan Velasco Alvarado"); // en El Milagro
  });

  it("guarda el contorno como un polígono cerrado dentro de un GeoJSON", () => {
    const feature = sectorBoundary(cells[0]!);
    const ring = feature.geometry.coordinates[0]!;
    expect(feature.geometry.type).toBe("Polygon");
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    expect(ring.length).toBeGreaterThanOrEqual(5);
  });
});

describe("sembrador sintético de predicción", () => {
  const cells = buildSectorCells();

  it("genera la cantidad pedida, dentro del contorno de su sector y sin fechas futuras", () => {
    const points = generateIncidentPoints(cells, COUNT, NOW, 730, seededRandom(1));
    expect(points).toHaveLength(COUNT);
    for (const point of points) {
      const cell = cells.find((item) => item.code === point.sectorCode)!;
      expect(pointInPolygon(point.longitude, point.latitude, cell.ring)).toBe(true);
      expect(pointInPolygon(point.longitude, point.latitude, BAGUA_CITY_BOUNDARY)).toBe(true);
      expect(point.createdAt.getTime()).toBeLessThanOrEqual(NOW);
    }
  });

  it("es reproducible con la misma semilla y concentra más incidencias en el sector con mercado", () => {
    const first = generateIncidentPoints(cells, COUNT, NOW, 730, seededRandom(7));
    const second = generateIncidentPoints(cells, COUNT, NOW, 730, seededRandom(7));
    expect(first.map((point) => point.createdAt.getTime())).toEqual(second.map((point) => point.createdAt.getTime()));
    const market = cells.find((cell) => countPois(cell.pois).mercado === 1)!.code;
    const inMarket = first.filter((point) => point.sectorCode === market).length;
    expect(inMarket).toBeGreaterThan(COUNT / cells.length * 2);
  });

  it("reparte incidencias en todos los sectores", () => {
    const points = generateIncidentPoints(cells, COUNT, NOW, 730, seededRandom(2026));
    const counts = new Map<string, number>();
    for (const point of points) counts.set(point.sectorCode, (counts.get(point.sectorCode) ?? 0) + 1);
    expect(counts.size).toBe(cells.length);
    expect(Math.min(...counts.values())).toBeGreaterThanOrEqual(10);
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
