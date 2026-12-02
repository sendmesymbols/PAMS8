"""Weak bridges: the bridges whose own record says they cannot carry a heavy vehicle, for the wargame's road routes.

Reads an existing bundle's crossing features (features/10/x/y.json, written by grotbc.py from the 1:50k sheets: the
bridge's type words `bt` and status `bs` read from its name and the sheet's text beside it) and, when given, the OSM
extract's bridge structure tags, and writes <bundle>/network/weak_bridges.json: one point per weak bridge with what made
it weak. Nothing else in the bundle changes (network.json, its stamp and the class tiles stay as they are).

A bridge is weak when:
  * its type words name a structure that does not carry a tank: temporary, suspension, wooden, rope, snow, natural,
    boats (a bridge of boats), foot;
  * the sheet writes it under construction (u/c) or disused;
  * it is a boat bridge (features kind boat_bridge);
  * OSM tags it bridge:structure suspension / simple-suspension / floating, or bridge=boardwalk / low_water_crossing.

The wargame service takes the network crossing nearest each point (within WargameDoctrine road.bridgeSnapM) as below
class 50 (WargameDoctrine road.weakBridges, E). A class the planner gives for that bridge (engineer recce) wins.

    python scripts/weak_bridges.py --bundle ../../MS/Data/terrain-bundle --osm work/raw/osm_pakistan/pakistan.osm.pbf
"""
from __future__ import annotations

import argparse
import json
import math
import re
import struct
from pathlib import Path

from common import setup_logging

log = setup_logging("weak_bridges")

WEAK_TYPES = ["temporary", "suspension", "wooden", "rope", "snow", "natural", "boats", "foot"]
WEAK_STATUS = ["u/c", "disused"]
BRIDGE_KINDS = {"bridge", "bridge_iron", "boat_bridge"}
OSM_STRUCT = {"suspension", "simple-suspension", "floating"}
OSM_BRIDGE = {"boardwalk", "low_water_crossing"}


def tile_lonlat(z: int, tx: int, ty: int, x: float, y: float, quant: int) -> tuple[float, float]:
    """Tile-local units (0..quant-1, y down) of a Web Mercator tile -> lon, lat."""
    n = 2 ** z
    gx, gy = (tx + x / quant) / n, (ty + y / quant) / n
    lon = gx * 360.0 - 180.0
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * gy))))
    return round(lon, 6), round(lat, 6)


def from_features(bundle: Path) -> list[dict]:
    root = bundle / "features"
    idx = json.loads((root / "index.json").read_text(encoding="utf-8"))
    z, quant = idx["z"], idx["quant"]
    kinds = idx["kinds"]
    key_of = {int(k): v["key"] for k, v in kinds.items()} if isinstance(kinds, dict) else {i: v["key"] for i, v in enumerate(kinds)}
    want = {k for k, key in key_of.items() if key in BRIDGE_KINDS}
    out = []
    for f in sorted(root.glob(f"{z}/*/*.json")):
        tx, ty = int(f.parent.name), int(f.stem)
        d = json.loads(f.read_text(encoding="utf-8"))
        for it in d.get("p", []):
            k = it[0]
            if k not in want:
                continue
            a = (it[3] if len(it) > 3 else None) or {}
            types = [t for t in (a.get("bt") or "").split() if t in WEAK_TYPES]
            status = a.get("bs") if a.get("bs") in WEAK_STATUS else None
            boat = key_of[k] == "boat_bridge"
            if not (types or status or boat):
                continue
            lon, lat = tile_lonlat(z, tx, ty, it[1], it[2], quant)
            why = types + ([status] if status else []) + (["boat bridge"] if boat and "boats" not in types else [])
            out.append({"lon": lon, "lat": lat, "why": why, "name": a.get("n"), "src": "map"})
    return out


def wkb_mid(b: bytes) -> tuple[float, float] | None:
    """Middle vertex of a WKB LineString (2D or 3D), or None for another geometry."""
    if not b or len(b) < 9:
        return None
    end = "<" if b[0] == 1 else ">"
    gtype = struct.unpack(end + "I", b[1:5])[0]
    dims = 3 if gtype in (1002, 0x80000002) else 2
    if gtype % 1000 != 2 and gtype != 0x80000002:
        return None
    n = struct.unpack(end + "I", b[5:9])[0]
    if n == 0:
        return None
    i = n // 2
    x, y = struct.unpack(end + "dd", b[9 + i * 8 * dims: 9 + i * 8 * dims + 16])
    return round(x, 6), round(y, 6)


def from_osm(pbf: Path) -> list[dict]:
    from pyogrio.raw import read
    meta, _fids, geom, fields = read(str(pbf), layer="lines", columns=["highway", "name", "other_tags"],
                                     where="highway IS NOT NULL AND other_tags LIKE '%\"bridge%'")
    names = list(meta["fields"])
    hw, nm, ot = (fields[names.index(c)] for c in ("highway", "name", "other_tags"))
    tag = lambda s, k: (re.search(r'"%s"=>"([^"]*)"' % re.escape(k), s or "") or [None, None])[1]
    out = []
    for g, h, n, o in zip(geom, hw, nm, ot):
        if h in ("footway", "path", "steps", "cycleway", "pedestrian"):
            continue                      # not on the road network a column uses
        st, br = tag(o, "bridge:structure"), tag(o, "bridge")
        why = ([st] if st in OSM_STRUCT else []) + ([br.replace("_", " ")] if br in OSM_BRIDGE else [])
        if not why:
            continue
        mid = wkb_mid(g)
        if mid:
            out.append({"lon": mid[0], "lat": mid[1], "why": why, "name": n or None, "src": "osm"})
    return out


def write(bundle: Path, osm: Path | None) -> dict:
    """Write <bundle>/network/weak_bridges.json from the bundle's crossing features (and the OSM extract when given);
    returns its counts. package.py calls this after it copies network/ into the bundle, before the zip."""
    pts = from_features(bundle)
    n_map = len(pts)
    if osm and osm.exists():
        pts += from_osm(osm)
    n_osm = len(pts) - n_map
    why = {}
    for p in pts:
        for w in p["why"]:
            why[w] = why.get(w, 0) + 1
    out = {
        "format": "pams-weak-bridges", "version": 1,
        "source": "the bundle's crossing features (1:50k sheet labels: bt type words, bs status) and OSM bridge structure tags",
        "rule": {"types": WEAK_TYPES, "status": WEAK_STATUS, "kinds": sorted(BRIDGE_KINDS), "osmStructure": sorted(OSM_STRUCT),
                 "osmBridge": sorted(OSM_BRIDGE)},
        "counts": {"map": n_map, "osm": n_osm, "why": dict(sorted(why.items(), key=lambda kv: -kv[1]))},
        "layout": "bridges: [lon, lat, why (words joined by ' '), name or '', src map | osm]",
        "bridges": [[p["lon"], p["lat"], " ".join(p["why"]), p["name"] or "", p["src"]] for p in pts],
    }
    dest = bundle / "network" / "weak_bridges.json"
    dest.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    log.info("weak bridges: %d from the map, %d from OSM -> %s (%s)", n_map, n_osm, dest, ", ".join(f"{k} {v}" for k, v in out["counts"]["why"].items()))
    return out["counts"]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--bundle", type=Path, default=Path("../../MS/Data/terrain-bundle"))
    ap.add_argument("--osm", type=Path, default=None, help="the OSM extract (.pbf) for bridge structure tags; left out when not given")
    args = ap.parse_args()
    write(args.bundle, args.osm)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
