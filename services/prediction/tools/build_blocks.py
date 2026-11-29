"""Genera las cuadras y las zonas de análisis de la ciudad de Bagua a partir de las calles de OpenStreetMap.

Escribe apps/api/src/scripts/bagua-blocks.data.ts. Requiere shapely y numpy (pip install shapely numpy); no usa la base de datos.

Uso (desde la raíz del repositorio):
    py services/prediction/tools/build_blocks.py                      # descarga las calles con Overpass
    py services/prediction/tools/build_blocks.py --osm calles.json    # usa una descarga guardada

Si cambian las cuadras o las zonas, hay que borrar los datos sintéticos (db:seed:prediccion -- --limpiar), sembrar y reentrenar.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import urllib.parse
import urllib.request
from collections import Counter
from datetime import date
from pathlib import Path

import numpy as np
from shapely.geometry import LineString, Polygon
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[3]
CONTEXT = ROOT / "apps/api/src/scripts/prediction-context.ts"
OUTPUT = ROOT / "apps/api/src/scripts/bagua-blocks.data.ts"
ZONES = 92
SEED = 2026
SLIVER_M2 = 900  # retazos (separadores, esquinas) que se unen a la cuadra vecina
OPEN_AREA_M2 = 40_000  # un polígono más grande no es una cuadra: es terreno sin calles trazadas
OVERPASS = "https://overpass-api.de/api/interpreter"
QUERY = '[out:json][timeout:60];(way["highway"](-5.6482,-78.5458,-5.6276,-78.5198););out geom;'

LAT0 = -5.637
MX, MY = 111320 * math.cos(math.radians(LAT0)), 110574


def to_m(lon: float, lat: float) -> tuple[float, float]:
    return ((lon + 78.533) * MX, (lat - LAT0) * MY)


def to_degrees(x: float, y: float) -> list[float]:
    return [round(x / MX - 78.533, 6), round(y / MY + LAT0, 6)]


def city_boundary() -> Polygon:
    text = CONTEXT.read_text(encoding="utf-8")
    block = text[text.index("export const BAGUA_CITY_BOUNDARY") :]
    block = block[: block.index("];")]
    pairs = re.findall(r"\[(-?\d+\.\d+), (-?\d+\.\d+)\]", block)
    return Polygon([to_m(float(lon), float(lat)) for lon, lat in pairs])


def load_osm(path: str | None) -> dict:
    if path:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    body = urllib.parse.urlencode({"data": QUERY}).encode()
    request = urllib.request.Request(OVERPASS, data=body, headers={"User-Agent": "bagua-limpia-dev"})
    with urllib.request.urlopen(request, timeout=90) as response:
        return json.load(response)


def short_name(name: str) -> str:
    for long, short in (("Jirón", "Jr."), ("Avenida", "Av."), ("Pasaje", "Psje."), ("Calle", "Ca.")):
        name = name.replace(long, short)
    return name


def read_streets(osm: dict) -> list[dict]:
    streets = []
    for element in osm["elements"]:
        tags = element.get("tags", {})
        if element["type"] != "way" or tags.get("highway") in (None, "footway", "path", "track", "steps"):
            continue
        line = LineString([to_m(g["lon"], g["lat"]) for g in element["geometry"]])
        streets.append({"line": line, "name": tags.get("name"), "kind": tags["highway"]})
    return streets


def build_blocks(streets: list[dict], boundary: Polygon) -> list[Polygon]:
    # Las calles y el contorno se cortan entre sí; cada polígono cerrado es una cuadra.
    network = unary_union([s["line"].intersection(boundary.buffer(5)) for s in streets] + [boundary.exterior])
    raw = [p for p in polygonize(network) if boundary.buffer(1).contains(p.representative_point())]

    # Retazos pequeños se unen a la cuadra vecina con la que comparten más borde.
    blocks = sorted(raw, key=lambda p: -p.area)
    changed = True
    while changed:
        changed = False
        for i in range(len(blocks) - 1, -1, -1):
            if blocks[i].area >= SLIVER_M2:
                continue
            shared = [(blocks[i].boundary.intersection(b.boundary).length, j) for j, b in enumerate(blocks) if j != i and blocks[i].distance(b) < 0.5]
            shared = [s for s in shared if s[0] > 1]
            if not shared:
                continue
            j = max(shared)[1]
            merged = unary_union([blocks[i].buffer(0.2), blocks[j].buffer(0.2)]).buffer(-0.2)
            if merged.geom_type != "Polygon":
                continue
            blocks[j] = merged
            del blocks[i]
            changed = True
    return blocks


def block_neighbors(blocks: list[Polygon]) -> list[set[int]]:
    """Cuadras vecinas: separadas como mucho por el ancho de una calle."""
    tree = STRtree(blocks)
    neighbors: list[set[int]] = [set() for _ in blocks]
    for i, b in enumerate(blocks):
        for j in tree.query(b.buffer(2)):
            j = int(j)
            if j != i and b.distance(blocks[j]) < 2 and b.buffer(2).intersection(blocks[j]).area > 5:
                neighbors[i].add(j)
                neighbors[j].add(i)
    return neighbors


def build_zones(blocks: list[Polygon], k: int) -> np.ndarray:
    """Agrupa cuadras vecinas en k zonas compactas de tamaño parecido, cada una de una sola pieza."""
    neighbors = block_neighbors(blocks)
    cents = np.array([[b.centroid.x, b.centroid.y] for b in blocks])
    rng = np.random.default_rng(SEED)
    best = None
    for _ in range(20):
        centers = cents[rng.choice(len(blocks), 1)]
        while len(centers) < k:
            d = ((cents[:, None] - centers[None]) ** 2).sum(-1).min(1)
            centers = np.vstack([centers, cents[rng.choice(len(blocks), p=d / d.sum())]])
        for _ in range(60):
            lab = ((cents[:, None] - centers[None]) ** 2).sum(-1).argmin(1)
            centers = np.array([cents[lab == c].mean(0) if (lab == c).any() else centers[c] for c in range(k)])
        sizes = np.bincount(lab, minlength=k)
        score = sizes.std() * 150 + np.sqrt(((cents - centers[lab]) ** 2).sum(1)).mean()
        if best is None or score < best[0]:
            best = (score, lab.copy())
    lab = best[1]
    # Los pedazos sueltos de una zona pasan a la zona vecina.
    for _ in range(5):
        for c in range(lab.max() + 1):
            members = set(np.where(lab == c)[0].tolist())
            parts = []
            while members:
                stack = [members.pop()]
                part = set(stack)
                while stack:
                    n = stack.pop()
                    for m in neighbors[n] & members:
                        members.remove(m)
                        part.add(m)
                        stack.append(m)
                parts.append(part)
            for part in sorted(parts, key=len, reverse=True)[1:]:
                around = Counter(lab[m] for n in part for m in neighbors[n] if lab[m] != c)
                if around:
                    new = around.most_common(1)[0][0]
                    for n in part:
                        lab[n] = new
    # Numeración de norte a sur (franjas de 350 m) y de oeste a este.
    order = sorted(set(lab.tolist()), key=lambda c: (-cents[lab == c][:, 1].mean() // 350, cents[lab == c][:, 0].mean()))
    ids = {old: new for new, old in enumerate(order)}
    return np.array([ids[c] for c in lab.tolist()])


def streets_around(poly: Polygon, streets: list[dict], distance: float, minimum: float, limit: int) -> list[str]:
    ring = poly.exterior.buffer(distance)
    scores: Counter = Counter()
    for street in streets:
        if street["name"]:
            length = street["line"].intersection(ring).length
            if length > minimum:
                weight = 1.25 if street["kind"] in ("primary", "secondary", "tertiary") else 1.0
                scores[short_name(street["name"])] += length * weight
    return [name for name, _ in scores.most_common(limit)]


def ring_of(poly: Polygon) -> list[list[float]]:
    return [to_degrees(x, y) for x, y in poly.simplify(0.5).exterior.coords][:-1]


def main() -> None:
    parser = argparse.ArgumentParser(description="Genera las cuadras y zonas de Bagua.")
    parser.add_argument("--osm", help="archivo JSON de Overpass ya descargado")
    parser.add_argument("--fecha", default=date.today().isoformat(), help="fecha de la consulta a OpenStreetMap")
    args = parser.parse_args()

    streets = read_streets(load_osm(args.osm))
    blocks = build_blocks(streets, city_boundary())
    labels = build_zones(blocks, ZONES)

    zone_rows, block_rows = [], []
    for zone in range(int(labels.max()) + 1):
        members = [blocks[i] for i in np.where(labels == zone)[0]]
        union = unary_union(members)
        if union.geom_type != "Polygon":
            union = unary_union([m.buffer(1.0) for m in members]).buffer(-1.0)
        if union.geom_type != "Polygon":
            raise SystemExit(f"La zona {zone + 1} no es de una sola pieza.")
        around = unary_union([m.buffer(8) for m in members])
        if around.geom_type != "Polygon":
            around = max(around.geoms, key=lambda g: g.area)
        zone_rows.append({"streets": streets_around(around, streets, 14, 40, 2), "ring": ring_of(union)})
        # Cuadras de la zona ordenadas de norte a sur y de oeste a este.
        for block in sorted(members, key=lambda b: (-round(b.representative_point().y / 60), b.representative_point().x)):
            block_rows.append(
                {
                    "zone": zone + 1,
                    "open": bool(block.area > OPEN_AREA_M2),
                    "streets": streets_around(block, streets, 9, 20, 4),
                    "ring": ring_of(block),
                }
            )

    def compact(value: object) -> str:
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))

    lines = [
        "// Generado por services/prediction/tools/build_blocks.py: no editar a mano.",
        f"// Calles: © colaboradores de OpenStreetMap (licencia ODbL), consultadas el {args.fecha}.",
        "// Las cuadras son los polígonos que forman las calles dentro de BAGUA_CITY_BOUNDARY; las zonas agrupan cuadras vecinas.",
        "// No son límites administrativos. Coordenadas [longitud, latitud]; los contornos no repiten el primer punto.",
        "",
        "export type ZoneData = { streets: string[]; ring: [number, number][] };",
        "export type BlockData = { zone: number; open: boolean; streets: string[]; ring: [number, number][] };",
        "",
        "export const ZONE_DATA: ZoneData[] = [",
        *[f"  {compact(row)}," for row in zone_rows],
        "];",
        "",
        "export const BLOCK_DATA: BlockData[] = [",
        *[f"  {compact(row)}," for row in block_rows],
        "];",
        "",
    ]
    OUTPUT.write_text("\n".join(lines), encoding="utf-8", newline="\n")
    open_areas = sum(b["open"] for b in block_rows)
    print(f"{len(zone_rows)} zonas, {len(block_rows) - open_areas} cuadras y {open_areas} áreas abiertas -> {OUTPUT}")


if __name__ == "__main__":
    main()
