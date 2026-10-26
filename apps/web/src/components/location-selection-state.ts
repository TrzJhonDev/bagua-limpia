export const LOCATION_MAP_MIN_WIDTH = 900;

export type IncidentLocation = {
  latitude: number;
  longitude: number;
};

export type LocationBounds = {
  south: number;
  west: number;
  north: number;
  east: number;
};

export type LocationSource = "device" | "map" | "search" | "synthetic";

export type LocationSelection = {
  location: IncidentLocation;
  reference: string;
  source: LocationSource;
};

export function isWithinLocationBounds(location: IncidentLocation, bounds: LocationBounds) {
  return (
    location.latitude >= bounds.south &&
    location.latitude <= bounds.north &&
    location.longitude >= bounds.west &&
    location.longitude <= bounds.east
  );
}

export function shouldMountLocationMap(viewportWidth: number, mobileMapRequested = false) {
  return viewportWidth >= LOCATION_MAP_MIN_WIDTH || mobileMapRequested;
}

export function createLocationSelection(
  location: IncidentLocation,
  reference: string,
  source: LocationSource,
): LocationSelection {
  return { location, reference: reference.trim(), source };
}
