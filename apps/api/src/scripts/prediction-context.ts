// Base de contexto territorial de Bagua para el módulo de predicción.
//
// Fuente: © colaboradores de OpenStreetMap (licencia ODbL, https://www.openstreetmap.org/copyright). Los puntos de interés se
// consultaron con Overpass el 21 de noviembre de 2026 y las calles el 28 de noviembre de 2026. Las cuadras son los polígonos que
// forman esas calles dentro del límite de la ciudad y las zonas de análisis agrupan cuadras vecinas (bagua-blocks.data.ts, generado
// con services/prediction/tools/build_blocks.py). No son límites administrativos y se marcan siempre como sintéticas.
// Solo se usan los puntos de interés que caen dentro del límite de la ciudad.

import { BLOCK_DATA, ZONE_DATA } from "./bagua-blocks.data";
import { interiorPoint, pointInPolygon, type LonLat } from "./prediction-geometry";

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

export type Block = {
  /** Identificador estable «zona-cuadra», por ejemplo «38-2». */
  code: string;
  /** Descripción por calles, para saber dónde está una incidencia. */
  label: string;
  /** Terreno sin calles trazadas dentro del límite (no es una cuadra). */
  open: boolean;
  streets: string[];
  ring: LonLat[];
  interior: LonLat;
};

export type SectorCell = {
  name: string;
  code: string;
  /** Contorno de la zona, [longitud, latitud], sin repetir el primer punto. */
  ring: LonLat[];
  blocks: Block[];
  pois: PointOfInterest[];
};

export const SECTOR_NAME_PREFIX = "Zona ";

function listStreets(streets: string[]) {
  return streets.length > 1 ? `${streets.slice(0, -1).join(", ")} y ${streets[streets.length - 1]}` : streets[0]!;
}

export function blockLabel(open: boolean, streets: string[]) {
  if (open) return streets.length > 0 ? `Área abierta junto a ${listStreets(streets.slice(0, 2))}` : "Área abierta sin calle con nombre";
  if (streets.length === 0) return "Cuadra sin calle con nombre";
  return streets.length === 1 ? `Cuadra en ${streets[0]}` : `Cuadra entre ${listStreets(streets)}`;
}

export function buildSectorCells(): SectorCell[] {
  const cells = ZONE_DATA.map((zone, index): SectorCell => {
    const code = String(index + 1).padStart(2, "0");
    const blocks = BLOCK_DATA.filter((block) => block.zone === index + 1).map((block, position) => ({
      code: `${code}-${position + 1}`,
      label: blockLabel(block.open, block.streets),
      open: block.open,
      streets: block.streets,
      ring: block.ring,
      interior: interiorPoint(block.ring),
    }));
    const streets = zone.streets.length > 0 ? zone.streets.join(" / ") : "sin calle con nombre";
    return { name: `${SECTOR_NAME_PREFIX}${code} · ${streets}`, code, ring: zone.ring, blocks, pois: [] };
  });
  for (const poi of POINTS_OF_INTEREST) {
    const owner = cells.find((cell) => cell.blocks.some((block) => pointInPolygon(poi.longitude, poi.latitude, block.ring)));
    if (owner) owner.pois.push(poi);
  }
  return cells;
}

export function countPois(pois: PointOfInterest[]) {
  const counts: Record<PoiKind, number> = { mercado: 0, hospital: 0, terminal: 0, colegio: 0 };
  for (const poi of pois) counts[poi.kind] += 1;
  return counts;
}

// El límite se guarda como GeoJSON (Feature); las cuadras y los puntos de interés van en las propiedades.
export function sectorBoundary(cell: SectorCell) {
  return {
    type: "Feature",
    properties: {
      code: cell.code,
      kind: "zona-de-cuadras",
      note: "Zona de análisis formada por cuadras vecinas dentro de la ciudad; no es un límite administrativo.",
      synthetic: true,
      source: OSM_ATTRIBUTION,
      poiCounts: countPois(cell.pois),
      pois: cell.pois,
      blocks: cell.blocks.map((block) => ({ code: block.code, label: block.label, open: block.open, ring: block.ring })),
    },
    geometry: {
      type: "Polygon",
      coordinates: [[...cell.ring, cell.ring[0]!]],
    },
  };
}
