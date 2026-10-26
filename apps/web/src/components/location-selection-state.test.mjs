import assert from "node:assert/strict";
import test from "node:test";
import {
  createLocationSelection,
  isWithinLocationBounds,
  shouldMountLocationMap,
} from "./location-selection-state.ts";

const bounds = { south: -5.6790867, west: -78.5717246, north: -5.5990867, east: -78.4917246 };

test("acepta puntos dentro de la zona urbana aproximada y rechaza los externos", () => {
  assert.equal(isWithinLocationBounds({ latitude: -5.6390867, longitude: -78.5317246 }, bounds), true);
  assert.equal(isWithinLocationBounds({ latitude: -6.2, longitude: -78.5317246 }, bounds), false);
});

test("en móvil monta el mapa solo después de una solicitud explícita", () => {
  assert.equal(shouldMountLocationMap(899), false);
  assert.equal(shouldMountLocationMap(899, true), true);
  assert.equal(shouldMountLocationMap(900), true);
});

test("una selección nueva mantiene coordinadas, referencia y origen coherentes", () => {
  assert.deepEqual(
    createLocationSelection({ latitude: -5.64, longitude: -78.53 }, "  Avenida Héroes del Cenepa  ", "search"),
    {
      location: { latitude: -5.64, longitude: -78.53 },
      reference: "Avenida Héroes del Cenepa",
      source: "search",
    },
  );
});

test("una selección por mapa reemplaza la referencia anterior", () => {
  const selected = createLocationSelection(
    { latitude: -5.638, longitude: -78.532 },
    "Punto seleccionado en el mapa de Bagua Chica",
    "map",
  );
  assert.equal(selected.reference, "Punto seleccionado en el mapa de Bagua Chica");
  assert.equal(selected.source, "map");
});
