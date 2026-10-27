import { BadRequestException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { BAGUA_URBAN_SERVICE_AREA, isSyntheticTestLocation, isWithinBaguaUrbanServiceArea } from "./location-policy";

type NominatimResult = {
  place_id?: number;
  display_name?: string;
  lat?: string;
  lon?: string;
  address?: {
    road?: string;
    pedestrian?: string;
    residential?: string;
    house_number?: string;
    suburb?: string;
    neighbourhood?: string;
    quarter?: string;
  };
};

type CachedSearch = {
  expiresAt: number;
  results: LocationSearchResult[];
};

type CachedReverse = {
  expiresAt: number;
  result: LocationAddressResult | null;
};

export type LocationSearchResult = {
  id: string;
  displayName: string;
  latitude: number;
  longitude: number;
};

export type LocationAddressResult = {
  displayName: string;
  street: string | null;
  houseNumber: string | null;
  neighborhood: string | null;
};

@Injectable()
export class LocationService {
  private readonly cache = new Map<string, CachedSearch>();
  private readonly reverseCache = new Map<string, CachedReverse>();
  private providerQueue: Promise<void> = Promise.resolve();
  private nextProviderRequestAt = 0;

  constructor(private readonly config: ConfigService) {}

  getClientConfig() {
    return {
      serviceArea: BAGUA_URBAN_SERVICE_AREA,
      map: {
        tileUrl: this.config.get<string>("MAP_TILE_URL", "https://tile.openstreetmap.org/{z}/{x}/{y}.png"),
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
      },
      search: {
        attribution: "Búsqueda de direcciones por OpenStreetMap Nominatim",
        explicitOnly: true,
      },
    };
  }

  async search(rawQuery: string | undefined) {
    const query = rawQuery?.trim().replace(/\s+/g, " ") ?? "";
    if (query.length < 3 || query.length > 120) {
      throw new BadRequestException("La búsqueda debe contener entre 3 y 120 caracteres.");
    }

    const cacheKey = query.toLocaleLowerCase("es-PE");
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return { results: cached.results };

    const results = await this.withProviderLimit(() => this.searchProvider(query));
    this.cache.set(cacheKey, { results, expiresAt: Date.now() + 10 * 60 * 1000 });
    return { results };
  }

  async reverse(latitudeValue: string | number | undefined, longitudeValue: string | number | undefined) {
    const point = { latitude: Number(latitudeValue), longitude: Number(longitudeValue) };
    if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) {
      throw new BadRequestException("Las coordenadas no son válidas.");
    }
    if (isSyntheticTestLocation(point)) {
      return { result: null };
    }
    if (!isWithinBaguaUrbanServiceArea(point)) {
      throw new BadRequestException("Las coordenadas están fuera de la zona urbana de Bagua Chica.");
    }

    const cacheKey = `${point.latitude.toFixed(6)},${point.longitude.toFixed(6)}`;
    const cached = this.reverseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return { result: cached.result };

    const result = await this.withProviderLimit(() => this.reverseProvider(point));
    this.reverseCache.set(cacheKey, { result, expiresAt: Date.now() + 24 * 60 * 60 * 1000 });
    return { result };
  }

  private async searchProvider(query: string): Promise<LocationSearchResult[]> {
    const endpoint = new URL(
      this.config.get<string>("GEOCODING_SEARCH_URL", "https://nominatim.openstreetmap.org/search"),
    );
    const { west, north, east, south } = BAGUA_URBAN_SERVICE_AREA.bounds;
    endpoint.searchParams.set("q", query);
    endpoint.searchParams.set("format", "jsonv2");
    endpoint.searchParams.set("limit", "5");
    endpoint.searchParams.set("countrycodes", "pe");
    endpoint.searchParams.set("viewbox", `${west},${north},${east},${south}`);
    endpoint.searchParams.set("bounded", "1");
    endpoint.searchParams.set("addressdetails", "1");
    endpoint.searchParams.set("accept-language", "es");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch(endpoint, {
        headers: {
          Accept: "application/json",
          "User-Agent": "BaguaLimpia/0.1 (municipal incident location search)",
        },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Geocoder returned ${response.status}`);
      const payload = (await response.json()) as NominatimResult[];
      if (!Array.isArray(payload)) throw new Error("Invalid geocoder response");

      return payload
        .map((item) => ({
          id: String(item.place_id ?? ""),
          displayName: item.display_name?.trim() ?? "",
          latitude: Number(item.lat),
          longitude: Number(item.lon),
        }))
        .filter(
          (item) =>
            item.id.length > 0 &&
            item.displayName.length > 0 &&
            Number.isFinite(item.latitude) &&
            Number.isFinite(item.longitude) &&
            isWithinBaguaUrbanServiceArea(item),
        );
    } catch {
      throw new ServiceUnavailableException("No fue posible buscar direcciones en este momento. Intenta nuevamente.");
    } finally {
      clearTimeout(timeout);
    }
  }

  private async reverseProvider(point: { latitude: number; longitude: number }): Promise<LocationAddressResult | null> {
    const endpoint = new URL(
      this.config.get<string>("GEOCODING_REVERSE_URL", "https://nominatim.openstreetmap.org/reverse"),
    );
    endpoint.searchParams.set("lat", String(point.latitude));
    endpoint.searchParams.set("lon", String(point.longitude));
    endpoint.searchParams.set("format", "jsonv2");
    endpoint.searchParams.set("addressdetails", "1");
    endpoint.searchParams.set("accept-language", "es");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch(endpoint, {
        headers: {
          Accept: "application/json",
          "User-Agent": "BaguaLimpia/0.1 (municipal incident reverse geocoding)",
        },
        signal: controller.signal,
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`Geocoder returned ${response.status}`);
      const payload = (await response.json()) as NominatimResult;
      const displayName = payload.display_name?.trim() ?? "";
      if (!displayName) return null;
      return {
        displayName,
        street: payload.address?.road ?? payload.address?.pedestrian ?? payload.address?.residential ?? null,
        houseNumber: payload.address?.house_number ?? null,
        neighborhood: payload.address?.suburb ?? payload.address?.neighbourhood ?? payload.address?.quarter ?? null,
      };
    } catch {
      throw new ServiceUnavailableException("No fue posible resolver la dirección en este momento.");
    } finally {
      clearTimeout(timeout);
    }
  }

  private async withProviderLimit<T>(operation: () => Promise<T>): Promise<T> {
    const previous = this.providerQueue;
    let release!: () => void;
    this.providerQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      const wait = Math.max(0, this.nextProviderRequestAt - Date.now());
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      this.nextProviderRequestAt = Date.now() + 1_000;
      return await operation();
    } finally {
      release();
    }
  }
}
