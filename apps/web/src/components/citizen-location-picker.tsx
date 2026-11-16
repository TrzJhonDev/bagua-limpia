"use client";

import { CheckCircle2, Crosshair, MapPinned, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, Marker as LeafletMarker } from "leaflet";
import {
  createLocationSelection,
  isWithinLocationBounds,
  LOCATION_MAP_MIN_WIDTH,
  shouldMountLocationMap,
} from "./location-selection-state";
import { restrictMapToServiceArea, toLatLngBounds } from "./map-service-area";
import type { IncidentLocation, LocationSelection, LocationSource } from "./location-selection-state";

type LocationConfig = {
  serviceArea: {
    approximate: true;
    center: IncidentLocation;
    bounds: { south: number; west: number; north: number; east: number };
    defaultZoom: number;
  };
  map: { tileUrl: string; attribution: string; maxZoom: number };
  search: { attribution: string; explicitOnly: true };
};

type SearchResult = {
  id: string;
  displayName: string;
  latitude: number;
  longitude: number;
};

type AddressResult = {
  displayName: string;
  street: string | null;
  houseNumber: string | null;
  neighborhood: string | null;
};

type Props = {
  selection: LocationSelection | null;
  localSandboxAvailable: boolean;
  disabled: boolean;
  formError?: string;
  onChange: (selection: LocationSelection) => void;
  onClear: () => void;
  // Ruta base de los servicios de ubicación: el portal ciudadano o el panel municipal.
  apiBasePath?: string;
};

function LocationMap({ config, selection, onPick }: { config: LocationConfig; selection: LocationSelection | null; onPick: (selection: LocationSelection) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const marker = useRef<LeafletMarker | null>(null);
  const leaflet = useRef<typeof import("leaflet") | null>(null);
  const onPickRef = useRef(onPick);
  const [mapReady, setMapReady] = useState(false);
  onPickRef.current = onPick;

  useEffect(() => {
    let cancelled = false;
    let releaseRestriction: (() => void) | null = null;
    void import("leaflet").then((L) => {
      if (cancelled || !container.current) return;
      leaflet.current = L;
      const bounds = toLatLngBounds(L, config.serviceArea.bounds);
      const instance = L.map(container.current, {
        maxBounds: bounds,
        maxBoundsViscosity: 1,
        minZoom: 13,
        zoomControl: true,
      }).setView([config.serviceArea.center.latitude, config.serviceArea.center.longitude], config.serviceArea.defaultZoom);
      releaseRestriction = restrictMapToServiceArea(instance, bounds);
      L.tileLayer(config.map.tileUrl, {
        attribution: config.map.attribution,
        maxZoom: config.map.maxZoom,
        bounds,
        noWrap: true,
      }).addTo(instance);
      instance.on("click", ({ latlng }) => {
        const point = { latitude: latlng.lat, longitude: latlng.lng };
        if (!isWithinLocationBounds(point, config.serviceArea.bounds)) return;
        onPickRef.current(createLocationSelection(point, "Punto seleccionado en el mapa de Bagua Chica", "map"));
      });
      map.current = instance;
      setMapReady(true);
    });

    return () => {
      cancelled = true;
      releaseRestriction?.();
      marker.current = null;
      leaflet.current = null;
      map.current?.remove();
      map.current = null;
      setMapReady(false);
    };
  }, [config]);

  useEffect(() => {
    const L = leaflet.current;
    const instance = map.current;
    if (!L || !instance) return;
    if (!selection || selection.source === "synthetic") {
      marker.current?.remove();
      marker.current = null;
      return;
    }

    const position: [number, number] = [selection.location.latitude, selection.location.longitude];
    if (!marker.current) {
      const icon = L.divIcon({
        className: "bagua-map-marker",
        html: '<img class="bagua-map-marker-image" src="/images/pin-camion.png" alt="" aria-hidden="true" />',
        iconSize: [76, 38],
        iconAnchor: [38, 37],
      });
      marker.current = L.marker(position, { draggable: true, icon, title: "Ubicación seleccionada" }).addTo(instance);
      marker.current.on("dragstart", () => {
        marker.current?.getElement()?.classList.add("is-dragging");
      });
      marker.current.on("dragend", () => {
        marker.current?.getElement()?.classList.remove("is-dragging");
        const updated = marker.current?.getLatLng();
        if (!updated) return;
        const point = { latitude: updated.lat, longitude: updated.lng };
        if (!isWithinLocationBounds(point, config.serviceArea.bounds)) return;
        onPickRef.current(createLocationSelection(point, "Punto ajustado manualmente en Bagua Chica", "map"));
      });
    } else {
      marker.current.setLatLng(position);
    }
    instance.setView(position, Math.max(instance.getZoom(), 17));
  }, [config.serviceArea.bounds, mapReady, selection]);

  return <div ref={container} className="location-map" aria-label="Mapa interactivo de Bagua Chica" />;
}

export function CitizenLocationPicker({ selection, localSandboxAvailable, disabled, formError, onChange, onClear, apiBasePath = "/citizen/incidents" }: Props) {
  const [config, setConfig] = useState<LocationConfig | null>(null);
  const [isDesktop, setIsDesktop] = useState(false);
  const [mobileMapOpen, setMobileMapOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState("");
  const [configError, setConfigError] = useState("");
  const reverseRequest = useRef(0);

  useEffect(() => {
    const media = window.matchMedia(`(min-width: ${LOCATION_MAP_MIN_WIDTH}px)`);
    const update = () => setIsDesktop(shouldMountLocationMap(window.innerWidth));
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
    void fetch(`${apiUrl}${apiBasePath}/location-config`, {
      credentials: "include",
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as LocationConfig & { message?: string };
        if (!response.ok) throw new Error(body.message ?? "No fue posible preparar la búsqueda de ubicación.");
        setConfig(body);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setConfigError(cause instanceof Error ? cause.message : "No fue posible preparar la búsqueda de ubicación.");
        }
      });
    return () => controller.abort();
  }, [apiBasePath]);

  async function searchLocation() {
    const normalized = query.trim();
    setMessage("");
    setResults([]);
    if (normalized.length < 3) {
      setMessage("Escribe al menos 3 caracteres para buscar.");
      return;
    }

    setSearching(true);
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
      const response = await fetch(`${apiUrl}${apiBasePath}/locations/search?q=${encodeURIComponent(normalized)}`, {
        credentials: "include",
      });
      const body = (await response.json().catch(() => ({}))) as { results?: SearchResult[]; message?: string };
      if (!response.ok) throw new Error(body.message ?? "No fue posible buscar la dirección.");
      const found = body.results ?? [];
      setResults(found);
      if (found.length === 0) setMessage("No encontramos resultados dentro de la zona urbana de Bagua Chica.");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "No fue posible buscar la dirección.");
    } finally {
      setSearching(false);
    }
  }

  function selectResult(result: SearchResult) {
    reverseRequest.current += 1;
    onChange(
      createLocationSelection(
        { latitude: result.latitude, longitude: result.longitude },
        result.displayName,
        "search",
      ),
    );
    setQuery(result.displayName);
    setResults([]);
    setMessage("");
  }

  async function resolveLocationReference(selection: LocationSelection) {
    const requestId = reverseRequest.current + 1;
    reverseRequest.current = requestId;
    onChange(selection);
    setMessage("");
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
      const query = new URLSearchParams({
        latitude: String(selection.location.latitude),
        longitude: String(selection.location.longitude),
      });
      const response = await fetch(`${apiUrl}${apiBasePath}/locations/reverse?${query}`, {
        credentials: "include",
      });
      const body = (await response.json().catch(() => ({}))) as { result?: AddressResult | null };
      if (requestId !== reverseRequest.current) return;
      if (response.ok && body.result?.displayName) {
        onChange({ ...selection, reference: body.result.displayName });
      } else {
        setMessage("Conservamos las coordenadas seleccionadas, pero no encontramos una dirección legible.");
      }
    } catch {
      if (requestId === reverseRequest.current) {
        setMessage("Conservamos las coordenadas seleccionadas, pero la dirección no está disponible.");
      }
    }
  }

  function requestDeviceLocation() {
    setMessage("");
    if (!config) {
      setMessage("La zona de servicio todavía no está disponible. Intenta nuevamente.");
      return;
    }
    if (!("geolocation" in navigator)) {
      setMessage("Este dispositivo no permite obtener la ubicación. Puedes buscar una calle manualmente.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point = { latitude: coords.latitude, longitude: coords.longitude };
        if (!isWithinLocationBounds(point, config.serviceArea.bounds)) {
          setMessage("Tu ubicación está fuera de la zona urbana admitida. Busca una dirección dentro de Bagua Chica.");
        } else {
          void resolveLocationReference(createLocationSelection(point, "Coordenadas obtenidas del dispositivo; dirección no disponible", "device"));
          setMessage("");
        }
        setLocating(false);
      },
      () => {
        setMessage("No pudimos obtener tu ubicación. Revisa el permiso o utiliza la búsqueda de calles.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  function useSyntheticLocation() {
    reverseRequest.current += 1;
    onChange(createLocationSelection({ latitude: 0, longitude: 0 }, "Ubicación sintética de prueba; no representa un lugar real", "synthetic"));
    setResults([]);
    setMessage("");
  }

  function clearSelection() {
    reverseRequest.current += 1;
    onClear();
    setQuery("");
    setResults([]);
    setMessage("");
  }

  const sourceLabels: Record<LocationSource, string> = {
    search: "Dirección encontrada",
    map: "Punto elegido en el mapa",
    device: "Ubicación actual",
    synthetic: "Prueba local ficticia",
  };

  return (
    <section className="location-picker" aria-labelledby="location-heading">
      <div className="location-picker-heading">
        <MapPinned aria-hidden="true" />
        <div>
          <h2 id="location-heading">¿Dónde está la incidencia?</h2>
          <p>Elige un punto dentro de la zona urbana de Bagua Chica para ayudar a ubicar el problema.</p>
        </div>
      </div>

      <div className="location-search" role="search">
        <label htmlFor="incident-location-search">Busca una calle, avenida o referencia en Bagua Chica</label>
        <div className="location-search-row">
          <input
            id="incident-location-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void searchLocation();
              }
            }}
            placeholder="Ejemplo: Plaza de Armas de Bagua"
            autoComplete="off"
            disabled={disabled || searching || Boolean(configError)}
            aria-describedby="location-search-help"
          />
          <button className="small-button location-search-button" type="button" onClick={() => void searchLocation()} disabled={disabled || searching || Boolean(configError)}>
            <Search size={18} aria-hidden="true" />
            {searching ? "Buscando…" : "Buscar"}
          </button>
        </div>
        <span id="location-search-help" className="field-help">
          La búsqueda se realiza solo cuando pulsas Buscar y se limita a Bagua Chica.
        </span>
      </div>

      {results.length > 0 ? (
        <ul className="location-results" aria-label="Resultados de direcciones">
          {results.map((result) => (
            <li key={result.id}>
              <button type="button" onClick={() => selectResult(result)} disabled={disabled}>
                <MapPinned size={18} aria-hidden="true" />
                <span>{result.displayName}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {!isDesktop ? (
        <div className="location-mobile-actions">
          <button className="location-device-button" type="button" onClick={requestDeviceLocation} disabled={disabled || locating || Boolean(configError)}>
            <Crosshair aria-hidden="true" />
            <span>
              <strong>{locating ? "Obteniendo tu ubicación…" : "Usar mi ubicación actual"}</strong>
              <small>El permiso se solicitará únicamente al pulsar este botón.</small>
            </span>
          </button>
          <button
            className="location-mobile-map-button"
            type="button"
            onClick={() => setMobileMapOpen((open) => !open)}
            disabled={disabled || Boolean(configError) || !config}
            aria-expanded={mobileMapOpen}
            aria-controls="incident-location-mobile-map"
          >
            <MapPinned aria-hidden="true" />
            <span>
              <strong>{mobileMapOpen ? "Ocultar mapa" : "Ajustar ubicación en el mapa"}</strong>
              <small>El mapa se carga solo cuando decides abrirlo.</small>
            </span>
          </button>
        </div>
      ) : null}

      {(isDesktop || mobileMapOpen) && config ? (
        <div className={`location-map-shell${!isDesktop ? " location-map-shell-mobile" : ""}`} id={!isDesktop ? "incident-location-mobile-map" : undefined}>
          <LocationMap config={config} selection={selection} onPick={(next) => void resolveLocationReference(next)} />
          <p>Zona urbana aproximada de servicio. Haz clic en el mapa o arrastra el marcador para precisar el punto.</p>
        </div>
      ) : null}

      {selection ? (
        <div className={`location-confirmed${selection.source === "synthetic" ? " location-synthetic" : ""}`}>
          <CheckCircle2 aria-hidden="true" />
          <div>
            <strong>Ubicación confirmada</strong>
            <span>{sourceLabels[selection.source]}</span>
            <p>{selection.reference}</p>
          </div>
          <button type="button" onClick={clearSelection} disabled={disabled} aria-label="Quitar ubicación seleccionada">
            <X aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {localSandboxAvailable ? (
        <div className="location-sandbox-action">
          <button className="small-button" type="button" onClick={useSyntheticLocation} disabled={disabled || locating}>
            Usar ubicación ficticia para prueba local
          </button>
          <small>Utiliza 0,0 y nunca representa una dirección real de Bagua Chica.</small>
        </div>
      ) : null}

      {config?.search.attribution ? <p className="location-attribution">{config.search.attribution}</p> : null}
      {configError || message || formError ? (
        <p className="field-error" role="alert">
          {configError || message || formError}
        </p>
      ) : null}
    </section>
  );
}
