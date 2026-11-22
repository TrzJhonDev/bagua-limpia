// Geometría plana mínima para los sectores de análisis (coordenadas [longitud, latitud] en grados). En el tamaño de una ciudad
// la curvatura de la Tierra no importa, así que se trabaja directamente en grados.

export type LonLat = [number, number];
export type Rectangle = { south: number; west: number; north: number; east: number };

/** Recorta un polígono contra un rectángulo (Sutherland–Hodgman). Devuelve [] si no se tocan. */
export function clipPolygon(polygon: LonLat[], box: Rectangle): LonLat[] {
  const inside: ((point: LonLat) => boolean)[] = [
    (point) => point[0] >= box.west,
    (point) => point[0] <= box.east,
    (point) => point[1] >= box.south,
    (point) => point[1] <= box.north,
  ];
  const cross: ((from: LonLat, to: LonLat) => LonLat)[] = [
    (from, to) => [box.west, from[1] + ((to[1] - from[1]) * (box.west - from[0])) / (to[0] - from[0])],
    (from, to) => [box.east, from[1] + ((to[1] - from[1]) * (box.east - from[0])) / (to[0] - from[0])],
    (from, to) => [from[0] + ((to[0] - from[0]) * (box.south - from[1])) / (to[1] - from[1]), box.south],
    (from, to) => [from[0] + ((to[0] - from[0]) * (box.north - from[1])) / (to[1] - from[1]), box.north],
  ];
  let output = polygon;
  for (let edge = 0; edge < 4 && output.length > 0; edge += 1) {
    const input = output;
    output = [];
    for (let index = 0; index < input.length; index += 1) {
      const current = input[index]!;
      const previous = input[(index + input.length - 1) % input.length]!;
      if (inside[edge]!(current)) {
        if (!inside[edge]!(previous)) output.push(cross[edge]!(previous, current));
        output.push(current);
      } else if (inside[edge]!(previous)) {
        output.push(cross[edge]!(previous, current));
      }
    }
  }
  return output;
}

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
