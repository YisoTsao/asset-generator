#!/usr/bin/env python3
"""Convert Python mapgen output (terrain v1) to editor map.json v2, and validate v2 files.

Why: three different things were all called "map.json":
  1. examples/map.json        -> mapgen *input params*
  2. output/map_s*/map.json   -> mapgen *terrain output* (heightmap/scatter/obstacle_grid)
  3. editor save file         -> map.json v2 per docs/THREEJS_MAP_EDITOR_SPEC.md section 4.2
This tool makes (3) concrete so a local Claude implementation has a golden file
instead of inventing its own schema.

Usage:
  python3 map_v2.py convert output/map_s1001/map.json examples/starter-map.json
  python3 map_v2.py validate examples/starter-map.json
  python3 map_v2.py convert-v1 prototype-map.json editor-map-v2.json
"""
import hashlib
import json
import sys

CATEGORIES = {"building", "flora", "prop", "vehicle", "character"}


def convert(src: dict) -> dict:
    objects = []
    for i, s in enumerate(src.get("scatter", []), 1):
        objects.append({
            "id": f"obj_{i:04d}",
            "category": s["category"],
            "subtype": s.get("type") or s.get("subtype"),
            "source": "scatter",
            "params": {"seed": s.get("seed")},
            "transform": {
                "x": s["x"], "y": s["y"], "z": s.get("z", 0),
                "rotDeg": s.get("rot_deg", 0), "scale": s.get("scale", 1),
            },
        })
    river = src.get("river") or {}
    return {
        "version": 2,
        "name": src.get("name", "map"),
        "map": {
            "seed": src.get("seed"),
            "mapSize": src.get("map_size"),
            "grid": src.get("grid"),
            "cellSize": src.get("cell_size"),
            "symmetry": src.get("symmetry"),
        },
        "terrain": {
            "heightmap": src.get("heightmap"),
            "river": {"width": river.get("width"), "points": river.get("points", [])},
            "fords": river.get("fords", []),
            "spawns": src.get("spawns", []),
            "resources": src.get("resources", []),
            "obstacleGrid": src.get("obstacle_grid"),
        },
        "objects": objects,
    }


# Prototype (Three.js editor artifact) downloads version:1:
#   {version:1, map:{size,amplitude,hills,seed,waterLevel,palette,scatter,scatterSeed,timeOfDay},
#    objects:[{type, params, pos:[x,z], rotDeg, scale}]}   # Three.js Y-up, origin at centre
# It has NO baked terrain and scatter instances are not in objects (density+seed only),
# so conversion below preserves placed objects and map params, and marks terrain unbaked.
TYPE_CATEGORY = {
    "house": "building", "tower": "building", "warehouse": "building",
    "tree": "flora", "pine": "flora", "flower": "flora", "mushroom": "flora", "crystal": "flora",
    "rock": "prop", "lamp": "prop", "crate": "prop", "barrel": "prop",
    "human": "character", "robot": "character",
}


def convert_v1(src: dict) -> dict:
    if src.get("version") != 1:
        raise ValueError(f"expected prototype version:1, got {src.get('version')!r}")
    m = src.get("map") or {}
    size = m.get("size", 96)
    objects = []
    for i, o in enumerate(src.get("objects", []), 1):
        t = o.get("type")
        if t not in TYPE_CATEGORY:
            raise ValueError(f"unknown prototype type: {t!r}")
        px, pz = o["pos"]
        params = dict(o.get("params") or {})
        if "litRatio" in params:  # prototype name -> spec section 5.1 name
            params["litWindowRatio"] = params.pop("litRatio")
        objects.append({
            "id": f"obj_{i:04d}",
            "category": TYPE_CATEGORY[t],
            "subtype": t,
            "source": "manual",
            "params": params,
            # centre-origin Three [x,z] -> corner-origin X/Y plane, Z up.
            # z (height) was never saved in v1; 0 means "recompute from heightmap on load".
            # rotDeg sign flips under the z->-y reflection; verify facing in the M2 screenshot test.
            "transform": {"x": round(px + size / 2, 3), "y": round(-pz + size / 2, 3),
                          "z": 0, "rotDeg": -o.get("rotDeg", 0), "scale": o.get("scale", 1)},
        })
    return {
        "version": 2,
        "name": "converted-from-prototype-v1",
        "map": {"seed": m.get("seed"), "mapSize": size, "heightAmplitude": m.get("amplitude"),
                "hillCount": m.get("hills"), "waterLevel": m.get("waterLevel"),
                "paletteName": m.get("palette"), "scatterDensity": m.get("scatter"),
                "scatterSeed": m.get("scatterSeed"), "timeOfDay": m.get("timeOfDay")},
        "terrain": {"heightmap": [], "river": {}, "fords": [], "spawns": [],
                    "resources": [], "obstacleGrid": [], "baked": False},
        "objects": objects,
    }


def validate(doc: dict) -> list:
    errors = []
    if doc.get("version") != 2:
        errors.append(f"version must be 2, got {doc.get('version')!r} "
                      "(a mapgen terrain output or params file is NOT an editor save)")
        return errors
    for key in ("map", "terrain", "objects"):
        if key not in doc:
            errors.append(f"missing top-level key: {key}")
    if errors:
        return errors
    grid = doc["map"].get("grid")
    size = doc["map"].get("mapSize")
    hm = doc["terrain"].get("heightmap") or []
    og = doc["terrain"].get("obstacleGrid") or []
    if grid and (len(hm) != grid or any(len(r) != grid for r in hm)):
        errors.append(f"heightmap must be {grid}x{grid}")
    if grid and og and (len(og) != grid or any(len(r) != grid for r in og)):
        errors.append(f"obstacleGrid must be {grid}x{grid}")
    for key in ("river", "fords", "spawns", "resources"):
        if key not in doc["terrain"]:
            errors.append(f"terrain missing key: {key}")
    seen = set()
    for o in doc["objects"]:
        oid = o.get("id")
        if not oid or oid in seen:
            errors.append(f"duplicate or missing object id: {oid!r}")
        seen.add(oid)
        if o.get("category") not in CATEGORIES:
            errors.append(f"{oid}: unknown category {o.get('category')!r}")
        if not o.get("subtype"):
            errors.append(f"{oid}: missing subtype")
        if not isinstance(o.get("params"), dict):
            errors.append(f"{oid}: params must be an object")
        t = o.get("transform") or {}
        for k in ("x", "y", "z", "rotDeg", "scale"):
            if not isinstance(t.get(k), (int, float)):
                errors.append(f"{oid}: transform.{k} must be a number")
        if size and isinstance(t.get("x"), (int, float)) and isinstance(t.get("y"), (int, float)):
            if not (0 <= t["x"] <= size and 0 <= t["y"] <= size):
                errors.append(f"{oid}: transform x/y outside 0..{size}")
    return errors


def digest(doc: dict) -> str:
    canon = json.dumps(doc, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.sha256(canon).hexdigest()[:16]


def main(argv):
    if len(argv) == 4 and argv[1] == "convert":
        src = json.load(open(argv[2]))
        doc = convert(src)
        errs = validate(doc)
        if errs:
            print("FAIL", *errs, sep="\n  ")
            return 1
        json.dump(doc, open(argv[3], "w"), ensure_ascii=False, separators=(",", ":"))
        print(f"wrote {argv[3]}: objects={len(doc['objects'])} hash={digest(doc)}")
        return 0
    if len(argv) == 4 and argv[1] == "convert-v1":
        doc = convert_v1(json.load(open(argv[2])))
        errs = validate(doc)
        if errs:
            print("FAIL", *errs, sep="\n  ")
            return 1
        json.dump(doc, open(argv[3], "w"), ensure_ascii=False, indent=2)
        print(f"wrote {argv[3]}: objects={len(doc['objects'])} hash={digest(doc)} "
              "WARNING terrain not baked (v1 never saved it); scatter instances not included")
        return 0
    if len(argv) == 3 and argv[1] == "validate":
        doc = json.load(open(argv[2]))
        errs = validate(doc)
        if errs:
            print("FAIL", *errs, sep="\n  ")
            return 1
        from collections import Counter
        counts = Counter(o["category"] for o in doc["objects"])
        print(f"PASS version=2 objects={len(doc['objects'])} {dict(counts)} hash={digest(doc)}")
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
