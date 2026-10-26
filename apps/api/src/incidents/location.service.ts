import { BadRequestException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { BAGUA_URBAN_SERVICE_AREA, isWithinBaguaUrbanServiceArea } from "./location-policy";

type NominatimResult = {
  place_id?: number;
  display_name?: string;
  lat?: string;
  lon?: string;
};

type CachedSearch = {
  expiresAt: number;
  results: LocationSearchResult[];
};

export type LocationSearchResult = {
  id: string;
  displayName: string;
  latitude: number;
  longitude: number;
};

@Injectable()
export class LocationService {
  private readonly cache = new Map<string, CachedSearch>();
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
