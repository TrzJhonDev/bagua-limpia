import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { LocationService } from "./location.service";

function createService(overrides: Record<string, string> = {}) {
  const values = {
    GEOCODING_SEARCH_URL: "https://nominatim.openstreetmap.org/search",
    GEOCODING_REVERSE_URL: "https://nominatim.openstreetmap.org/reverse",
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

  it("resuelve y almacena en caché una dirección de Bagua usando el mismo proveedor", async () => {
    let calls = 0;
    let requestedUrl = "";
    global.fetch = async (input) => {
      calls += 1;
      requestedUrl = String(input);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          display_name: "Jirón Comercio 450, Bagua, Amazonas, Perú",
          address: { road: "Jirón Comercio", house_number: "450", neighbourhood: "Centro" },
        }),
      } as Response;
    };
    const service = createService();

    const first = await service.reverse(-5.639, -78.532);
    const second = await service.reverse(-5.639, -78.532);

    expect(first).toEqual({ result: {
      displayName: "Jirón Comercio 450, Bagua, Amazonas, Perú",
      street: "Jirón Comercio",
      houseNumber: "450",
      neighborhood: "Centro",
    } });
    expect(second).toEqual(first);
    expect(calls).toBe(1);
    const requested = new URL(requestedUrl);
    expect(requested.pathname).toBe("/reverse");
    expect(requested.searchParams.get("lat")).toBe("-5.639");
  });

  it("no intenta geocodificar la coordenada sintética 0,0", async () => {
    let called = false;
    global.fetch = async () => {
      called = true;
      throw new Error("No debe consultar al proveedor");
    };
    await expect(createService().reverse(0, 0)).resolves.toEqual({ result: null });
    expect(called).toBe(false);
  });
});
