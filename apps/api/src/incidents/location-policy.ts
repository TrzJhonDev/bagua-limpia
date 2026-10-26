export const BAGUA_URBAN_SERVICE_AREA = {
  approximate: true,
  center: { latitude: -5.6390867, longitude: -78.5317246 },
  bounds: {
    south: -5.6790867,
    west: -78.5717246,
    north: -5.5990867,
    east: -78.4917246,
  },
  defaultZoom: 15,
} as const;

export type GeographicPoint = {
  latitude: number;
  longitude: number;
};

export function isWithinBaguaUrbanServiceArea(point: GeographicPoint) {
  const { south, west, north, east } = BAGUA_URBAN_SERVICE_AREA.bounds;
  return point.latitude >= south && point.latitude <= north && point.longitude >= west && point.longitude <= east;
}

export function isSyntheticTestLocation(point: GeographicPoint) {
  return point.latitude === 0 && point.longitude === 0;
}
