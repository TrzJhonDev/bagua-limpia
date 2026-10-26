import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { LocationService } from "./location.service";

function createService(overrides: Record<string, string> = {}) {
  const values = {
    GEOCODING_SEARCH_URL: "https://nominatim.openstreetmap.org/search",
    MAP_TILE_URL: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    ...overrides,
  };
  const config = {
    get: (key: keyof typeof values, fallback?: string) => values[key] ?? fallback,
  } as unknown as ConfigService;
  return new LocationService(config);
}

describe("LocationService", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("entrega al cliente una zona marcada explícitamente como aproximada", () => {
    expect(createService().getClientConfig()).toMatchObject({
      serviceArea: { approximate: true, center: { latitude: -5.6390867, longitude: -78.5317246 } },
      search: { explicitOnly: true },
    });
  });

  it("rechaza búsquedas demasiado cortas antes de consultar al proveedor", async () => {
    let called = false;
    global.fetch = async () => {
      called = true;
      throw new Error("No debe consultar al proveedor");
    };
    await expect(createService().search("ab")).rejects.toBeInstanceOf(BadRequestException);
    expect(called).toBe(false);
  });

  it("limita la búsqueda a Perú y a la zona prevista, y filtra resultados externos", async () => {
    let requestedUrl = "";
    global.fetch = async (input) => {
      requestedUrl = String(input);
      return {
        ok: true,
        json: async () => [
          { place_id: 1, display_name: "Plaza de Armas, Bagua", lat: "-5.639", lon: "-78.532" },
          { place_id: 2, display_name: "Otro lugar", lat: "-6.2", lon: "-78.532" },
        ],
      } as Response;
    };

    await expect(createService().search("Plaza de Armas")).resolves.toEqual({
      results: [
        {
          id: "1",
          displayName: "Plaza de Armas, Bagua",
          latitude: -5.639,
          longitude: -78.532,
        },
      ],
    });
    const requested = new URL(requestedUrl);
    expect(requested.searchParams.get("bounded")).toBe("1");
    expect(requested.searchParams.get("countrycodes")).toBe("pe");
    expect(requested.searchParams.get("q")).toBe("Plaza de Armas");
  });

  it("presenta los fallos del proveedor como indisponibilidad, no como una lista vacía", async () => {
    global.fetch = async () => {
      throw new Error("network down");
    };
    await expect(createService().search("Avenida Principal")).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
