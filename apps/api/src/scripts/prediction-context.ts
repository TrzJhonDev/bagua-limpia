// Base de contexto territorial de Bagua para el módulo de predicción.
//
// Fuente de los puntos de interés: © colaboradores de OpenStreetMap (licencia ODbL, https://www.openstreetmap.org/copyright),
// consultados con Overpass el 21 de noviembre de 2026 dentro del área urbana de servicio. Se conservan solo el nombre, el tipo y
// la ubicación. OpenStreetMap NO publica límites de barrios o sectores de Bagua, por eso los sectores de análisis salen de
// una cuadrícula propia recortada al límite de la ciudad (no es un límite administrativo) y se marcan siempre como sintéticos.
// Solo se usan los puntos de interés que caen dentro de ese límite.

import { clipPolygon, interiorPoint, pointInPolygon, polygonArea, polygonBounds, type LonLat, type Rectangle } from "./prediction-geometry";

export type PoiKind = "mercado" | "hospital" | "terminal" | "colegio";
export type PointOfInterest = { name: string; kind: PoiKind; latitude: number; longitude: number };

export const OSM_ATTRIBUTION = "© colaboradores de OpenStreetMap (ODbL)";

export const POINTS_OF_INTEREST: PointOfInterest[] = [
  { name: "Mercado Principal", kind: "mercado", latitude: -5.63631, longitude: -78.53108 },
  { name: "Hospital I Héroes del Cenepa", kind: "hospital", latitude: -5.63287, longitude: -78.53367 },
  { name: "Hospital de Apoyo Gustavo Lanatta Luján", kind: "hospital", latitude: -5.63893, longitude: -78.53022 },
  { name: "Terminal Terrestre de Bagua", kind: "terminal", latitude: -5.64311, longitude: -78.52571 },
  { name: "IESPP César Abraham Vallejo Mendoza", kind: "colegio", latitude: -5.64309, longitude: -78.51084 },
  { name: "I.E. N.° 16989", kind: "colegio", latitude: -5.64889, longitude: -78.5049 },
  { name: "I.E. Militar Héroes del Cenepa", kind: "colegio", latitude: -5.6493, longitude: -78.506 },
  { name: "I.E. N.° 16197", kind: "colegio", latitude: -5.62321, longitude: -78.5022 },
  { name: "I.E. Juan Velasco Alvarado", kind: "colegio", latitude: -5.63802, longitude: -78.5581 },
  { name: "I.E. N.° 16193", kind: "colegio", latitude: -5.64102, longitude: -78.5329 },
  { name: "I.E. N.° 17300", kind: "colegio", latitude: -5.6387, longitude: -78.542 },
  { name: "I.E. Adventista del 7.º Día", kind: "colegio", latitude: -5.64006, longitude: -78.53088 },
  { name: "I.E. N.° 17298", kind: "colegio", latitude: -5.6436, longitude: -78.5502 },
  { name: "I.E. Inmaculada Virgen de la Puerta", kind: "colegio", latitude: -5.64015, longitude: -78.52809 },
  { name: "I.E. N.° 17294", kind: "colegio", latitude: -5.63301, longitude: -78.53799 },
  { name: "I.E. Técnico Industrial Bagua", kind: "colegio", latitude: -5.63271, longitude: -78.53090 },
  { name: "I.E. Sor Ana de los Ángeles", kind: "colegio", latitude: -5.63757, longitude: -78.5307 },
  { name: "I.E. Alberto Escobar", kind: "colegio", latitude: -5.6358, longitude: -78.56208 },
  { name: "I.E. N.° 16217", kind: "colegio", latitude: -5.63759, longitude: -78.5592 },
  { name: "I.E. Agropecuario Toribio Rodríguez de Mendoza", kind: "colegio", latitude: -5.64014, longitude: -78.52375 },
  { name: "I.E. La Inmaculada", kind: "colegio", latitude: -5.63885, longitude: -78.52735 },
  { name: "I.E. N.° 16194", kind: "colegio", latitude: -5.63486, longitude: -78.52964 },
  { name: "I.E. N.° 16192", kind: "colegio", latitude: -5.63942, longitude: -78.53455 },
  { name: "I.E. Emblemática Manuel Antonio Mesones Muro", kind: "colegio", latitude: -5.63711, longitude: -78.53382 },
];

// Límite de la ciudad de Bagua [longitud, latitud]: trazado a mano sobre OpenStreetMap siguiendo la mancha urbana (calles y
// manzanas) y revisado a escala de calle. Excluye Nuevo Bagua, El Milagro, Tomaque y el campo abierto.
export const BAGUA_CITY_BOUNDARY: LonLat[] = [
  [-78.5281, -5.62832], [-78.53191, -5.62832], [-78.5353, -5.62862], [-78.53784, -5.62904], [-78.53932, -5.62981],
  [-78.53996, -5.63109], [-78.54081, -5.63259], [-78.5425, -5.63408], [-78.5442, -5.63558], [-78.54513, -5.63707],
  [-78.54504, -5.63835], [-78.54377, -5.63942], [-78.54208, -5.64006], [-78.54059, -5.63998], [-78.5392, -5.64003],
  [-78.53763, -5.64113], [-78.53636, -5.64263], [-78.53488, -5.64348], [-78.53234, -5.64369], [-78.52979, -5.64391],
  [-78.5281, -5.64476], [-78.52746, -5.64583], [-78.52641, -5.64647], [-78.52429, -5.64711], [-78.52259, -5.64754],
  [-78.5209, -5.64724], [-78.5205, -5.6455], [-78.5205, -5.64049], [-78.52069, -5.6375], [-78.5212, -5.63655],
  [-78.5227, -5.63565], [-78.5232, -5.6328], [-78.52331, -5.6318], [-78.5232, -5.63132], [-78.52297, -5.631],
  [-78.52265, -5.63057], [-78.52238, -5.63009], [-78.52228, -5.62966], [-78.52238, -5.62929], [-78.52265, -5.62881],
  [-78.52302, -5.62835], [-78.52345, -5.62816], [-78.52393, -5.62816], [-78.52447, -5.62833], [-78.525, -5.62843],
  [-78.52549, -5.62854],
];

// Cuadrícula uniforme que cubre el límite: 5 filas (A norte → E sur) × 6 columnas (1 oeste → 6 este).
export const SECTOR_GRID = { north: -5.628, west: -78.545, columnWidth: 0.004333, rowHeight: 0.00425, rows: 5, columns: 6 } as const;

// Una celda con menos de este porcentaje del límite no es un sector por sí sola: si tiene algo de territorio se une a la celda
// vecina de su misma fila, para que ninguna parte de la ciudad quede sin sector. Un roce de menos del 1 % se ignora.
const MIN_CELL_SHARE = 0.2;
const MIN_CELL_TRACE = 0.01;

export type SectorCell = {
  name: string;
  code: string;
  /** Rectángulo mínimo que contiene el sector (para dibujar y muestrear). */
  bounds: Rectangle;
  /** Contorno real del sector: la cuadrícula recortada al límite de la ciudad, [longitud, latitud], sin repetir el primer punto. */
  ring: LonLat[];
  /** Un punto garantizado dentro del sector. */
  interior: LonLat;
  /** Celdas de la cuadrícula que se unieron a este sector por tener poco territorio. */
  merged: string[];
  /** Superficie del sector relativa a una celda completa. */
  areaRatio: number;
  pois: PointOfInterest[];
};

type GridCell = { row: number; column: number; code: string; box: Rectangle; share: number; rect: Rectangle; merged: string[]; hostedBy: string | null };

export function buildSectorCells(boundary: LonLat[] = BAGUA_CITY_BOUNDARY): SectorCell[] {
  const { north, west, columnWidth, rowHeight, rows, columns } = SECTOR_GRID;
  const cellArea = columnWidth * rowHeight;
  const grid: GridCell[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const box = { north: north - row * rowHeight, south: north - (row + 1) * rowHeight, west: west + column * columnWidth, east: west + (column + 1) * columnWidth };
      const piece = clipPolygon(boundary, box);
      grid.push({ row, column, code: `${String.fromCharCode(65 + row)}${column + 1}`, box, share: piece.length >= 3 ? polygonArea(piece) / cellArea : 0, rect: { ...box }, merged: [], hostedBy: null });
    }
  }
  const at = (row: number, column: number) => grid.find((cell) => cell.row === row && cell.column === column);
  for (const cell of grid) {
    if (cell.share >= MIN_CELL_SHARE || cell.share < MIN_CELL_TRACE) continue;
    const host = [at(cell.row, cell.column - 1), at(cell.row, cell.column + 1)]
      .filter((neighbour): neighbour is GridCell => neighbour !== undefined && neighbour.share >= MIN_CELL_SHARE)
      .sort((a, b) => b.share - a.share)[0];
    if (!host) continue;
    host.rect = { ...host.rect, west: Math.min(host.rect.west, cell.box.west), east: Math.max(host.rect.east, cell.box.east) };
    host.merged.push(cell.code);
    cell.hostedBy = host.code;
  }

  const cells: SectorCell[] = [];
  for (const cell of grid) {
    if (cell.share < MIN_CELL_SHARE) continue;
    const ring = clipPolygon(boundary, cell.rect);
    cells.push({
      name: `Cuadrante ${cell.code}`,
      code: cell.code,
      bounds: polygonBounds(ring),
      ring,
      interior: interiorPoint(ring),
      merged: cell.merged,
      areaRatio: polygonArea(ring) / cellArea,
      pois: [],
    });
  }
  for (const poi of POINTS_OF_INTEREST) {
    const owner = cells.find((cell) => pointInPolygon(poi.longitude, poi.latitude, cell.ring));
    if (owner) owner.pois.push(poi);
  }
  return cells;
}

export function countPois(pois: PointOfInterest[]) {
  const counts: Record<PoiKind, number> = { mercado: 0, hospital: 0, terminal: 0, colegio: 0 };
  for (const poi of pois) counts[poi.kind] += 1;
  return counts;
}

// El límite se guarda como GeoJSON (Feature) con los puntos de interés en las propiedades.
export function sectorBoundary(cell: SectorCell) {
  return {
    type: "Feature",
    properties: {
      code: cell.code,
      kind: "cuadricula-recortada-al-limite-urbano",
      note: "Cuadrícula de análisis recortada al límite de la ciudad; no es un límite administrativo.",
      synthetic: true,
      source: OSM_ATTRIBUTION,
      merged: cell.merged,
      poiCounts: countPois(cell.pois),
      pois: cell.pois,
    },
    geometry: {
      type: "Polygon",
      coordinates: [[...cell.ring, cell.ring[0]!]],
    },
  };
}
