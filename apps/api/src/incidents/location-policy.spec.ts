import { BAGUA_URBAN_SERVICE_AREA, isSyntheticTestLocation, isWithinBaguaUrbanServiceArea } from "./location-policy";

describe("location policy", () => {
  it("acepta la zona urbana aproximada y rechaza puntos externos", () => {
    expect(isWithinBaguaUrbanServiceArea(BAGUA_URBAN_SERVICE_AREA.center)).toBe(true);
    expect(isWithinBaguaUrbanServiceArea({ latitude: -6.2, longitude: -78.53 })).toBe(false);
  });

  it("distingue 0,0 como ubicación sintética y no como Bagua Chica", () => {
    expect(isSyntheticTestLocation({ latitude: 0, longitude: 0 })).toBe(true);
    expect(isWithinBaguaUrbanServiceArea({ latitude: 0, longitude: 0 })).toBe(false);
  });
});
