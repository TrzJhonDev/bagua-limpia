// Geometría plana mínima para las zonas y cuadras de análisis (coordenadas [longitud, latitud] en grados). En el tamaño de una ciudad
// la curvatura de la Tierra no importa, así que se trabaja directamente en grados.

export type LonLat = [number, number];
export type Rectangle = { south: number; west: number; north: number; east: number };

export function polygonArea(polygon: LonLat[]) {
  let sum = 0;
  for (let index = 0; index < polygon.length; index += 1) {
    const [x1, y1] = polygon[index]!;
    const [x2, y2] = polygon[(index + 1) % polygon.length]!;
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

/** Punto dentro de un polígono (regla par-impar). */
export function pointInPolygon(longitude: number, latitude: number, polygon: LonLat[]) {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const [x1, y1] = polygon[index]!;
    const [x2, y2] = polygon[previous]!;
    if (y1 > latitude !== y2 > latitude && longitude < ((x2 - x1) * (latitude - y1)) / (y2 - y1) + x1) inside = !inside;
  }
  return inside;
}

export function polygonBounds(polygon: LonLat[]): Rectangle {
  const longitudes = polygon.map(([longitude]) => longitude);
  const latitudes = polygon.map(([, latitude]) => latitude);
  return { south: Math.min(...latitudes), north: Math.max(...latitudes), west: Math.min(...longitudes), east: Math.max(...longitudes) };
}

/** Un punto que cae dentro del polígono, el más cercano al centro del rectángulo que lo contiene. */
export function interiorPoint(polygon: LonLat[]): LonLat {
  const box = polygonBounds(polygon);
  const centre: LonLat = [(box.west + box.east) / 2, (box.south + box.north) / 2];
  let best: LonLat | null = null;
  let bestDistance = Infinity;
  const steps = 24;
  for (let row = 0; row <= steps; row += 1) {
    for (let column = 0; column <= steps; column += 1) {
      const candidate: LonLat = [box.west + ((box.east - box.west) * column) / steps, box.south + ((box.north - box.south) * row) / steps];
      if (!pointInPolygon(candidate[0], candidate[1], polygon)) continue;
      const distance = (candidate[0] - centre[0]) ** 2 + (candidate[1] - centre[1]) ** 2;
      if (distance < bestDistance) {
        best = candidate;
        bestDistance = distance;
      }
    }
  }
  return best ?? polygon[0]!;
}
