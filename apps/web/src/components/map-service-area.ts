import type { LatLngBounds, Map as LeafletMap } from "leaflet";

export type ServiceAreaBounds = { south: number; west: number; north: number; east: number };

// Nunca se permite alejar más que esto, aunque el contenedor todavía no tenga tamaño al crearse el mapa.
const MIN_ZOOM_FLOOR = 13;

/**
 * Limita un mapa de Leaflet al área de servicio de Bagua: no se puede desplazar fuera de ella
 * ni alejar hasta ver otras zonas. El zoom mínimo se recalcula cuando cambia el tamaño del mapa.
 * Devuelve una función que libera el observador de tamaño.
 */
export function restrictMapToServiceArea(map: LeafletMap, bounds: LatLngBounds) {
  map.setMaxBounds(bounds);
  map.options.maxBoundsViscosity = 1;

  const lockZoom = () => {
    const size = map.getSize();
    const fitted = size.x > 0 && size.y > 0 ? map.getBoundsZoom(bounds, true) : MIN_ZOOM_FLOOR;
    const minZoom = Math.max(fitted, MIN_ZOOM_FLOOR);
    map.setMinZoom(minZoom);
    if (map.getZoom() < minZoom) map.setZoom(minZoom, { animate: false });
  };

  lockZoom();
  map.whenReady(lockZoom);
  map.on("resize", lockZoom);

  // Cubre contenedores que se muestran o cambian de tamaño después de crear el mapa (paneles, móviles).
  const observer = typeof ResizeObserver === "undefined"
    ? null
    : new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
        lockZoom();
      });
  observer?.observe(map.getContainer());

  return () => {
    observer?.disconnect();
    map.off("resize", lockZoom);
  };
}

export function toLatLngBounds(L: typeof import("leaflet"), area: ServiceAreaBounds) {
  return L.latLngBounds([area.south, area.west], [area.north, area.east]);
}
