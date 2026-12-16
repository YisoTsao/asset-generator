#!/usr/bin/env python3
"""ASSET_GENERATOR - universal parametric 3D asset producer.

Input: params JSON (category + parameters + seed).
Output: model.sculta -> Sculta strict build -> model.glb + previews + report.
Categories: building, flora, prop, vehicle. More categories plug in as
generator functions that emit named, flat-shaded Sculta parts.
Standard library only; Sculta runs via npx sculta-3d.
"""
import argparse, hashlib, json, math, random, re, shutil, struct, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent

def rgb(hex_color):
    h = hex_color.lstrip("#")
    return tuple(round(int(h[i:i+2], 16) / 255, 3) for i in (0, 2, 4))

class Builder:
    def __init__(self, name, palette):
        self.name, self.palette, self.lines = name, palette, ['units("m")']
    def mat(self, key):
        spec = self.palette[key]
        color = rgb(spec["color"])
        extra = ""
        if spec.get("emissive"):
            e = rgb(spec["emissive"])
            extra = f', emissive={e}, emissive_strength={spec.get("emissive_strength", 1.2)}'
        return f'mat("{key}", color={color}, roughness={spec.get("roughness", 0.85)}, metallic={spec.get("metallic", 0)}{extra})'
    def part(self, name, expr, material):
        self.lines.append(f'{name} = {expr} | {self.mat(material)} | flat() | group("{self.name}")')
    def script(self):
        return "\n".join(self.lines) + "\n"

def ellipsoid(cx, cy, cz, rx, ry, rz, segs=12, rings=7):
    return f"sphere(1, segs={segs}, rings={rings}) | scale({rx:.3f}, {ry:.3f}, {rz:.3f}) | move({cx:.3f}, {cy:.3f}, {cz:.3f})"

# ---------------------------------------------------------------- building
def gen_building(p, rng):
    b = Builder(p["name"], p["palette"])
    W, D = p["width"], p["depth"]
    floors, fh = p["floors"], p["floor_height"]
    H = floors * fh
    b.part("foundation", f"box({W+0.6:.2f}, {D+0.6:.2f}, 0.4, at=(0, 0, 0.2))", "trim")
    b.part("walls", f"box({W:.2f}, {D:.2f}, {H:.2f}, at=(0, 0, {0.4 + H/2:.2f}))", "wall")
    # corner pillars
    for i, (x, y) in enumerate([(W/2, D/2), (-W/2, D/2), (W/2, -D/2), (-W/2, -D/2)]):
        b.part(f"pillar_{i}", f"box(0.45, 0.45, {H:.2f}, at=({x:.2f}, {y:.2f}, {0.4 + H/2:.2f}))", "trim")
    # roof
    rh, over = p["roof_height"], p["roof_overhang"]
    if p["roof_type"] == "gable":
        slope = math.hypot(D/2 + over, rh)
        ang = math.degrees(math.atan2(rh, D/2 + over))
        for i, s in enumerate([-1, 1]):
            cy, cz = s * (D/4 + over/2), 0.4 + H + rh/2
            b.part(f"roof_{i}", f"box({W + 2*over:.2f}, {slope:.2f}, 0.22) | rot({-s*ang:.1f}, 0, 0) | move(0, {cy:.2f}, {cz:.2f})", "roof")
        b.part("ridge", f"box({W + 2*over:.2f}, 0.3, 0.3, at=(0, 0, {0.4 + H + rh:.2f}))", "trim")
    elif p["roof_type"] == "hip":
        b.part("roof", f"cone({max(W, D)*0.72:.2f}, 0.4, {rh:.2f}, segs=4, z0={0.4+H:.2f}) | rot(0, 0, 45) | scale({(W+2*over)/max(W,D):.2f}, {(D+2*over)/max(W,D):.2f}, 1)", "roof")
    else:  # flat
        b.part("roof", f"box({W + 2*over:.2f}, {D + 2*over:.2f}, 0.35, at=(0, 0, {0.4 + H + 0.17:.2f}))", "roof")
    if p.get("chimney"):
        b.part("chimney", f"box(0.7, 0.7, {rh + 1.2:.2f}, at=({W*0.28:.2f}, {D*0.15:.2f}, {0.4 + H + rh/2 + 0.4:.2f}))", "trim")
    # door + steps (front = -Y)
    dw = p["door_width"]
    b.part("door", f"box({dw:.2f}, 0.18, 2.3, at=(0, {-D/2 - 0.05:.2f}, 1.55))", "door")
    b.part("door_frame", f"box({dw + 0.4:.2f}, 0.12, 0.3, at=(0, {-D/2 - 0.08:.2f}, 2.85))", "trim")
    b.part("step", f"box({dw + 0.8:.2f}, 0.9, 0.35, at=(0, {-D/2 - 0.5:.2f}, 0.17))", "trim")
    # windows front/back, seed decides lit windows
    cols = p["window_cols"]
    for side, sy in enumerate([-1, 1]):
        for f in range(floors):
            for c in range(cols):
                x = (c - (cols - 1) / 2) * (W / max(cols, 1)) * 0.82
                if side == 0 and f == 0 and abs(x) < dw:
                    continue
                z = 0.4 + f * fh + fh * 0.58
                lit = rng.random() < p["lit_window_ratio"]
                b.part(f"win_{side}_{f}_{c}",
                       f"box({p['window_w']:.2f}, 0.14, {p['window_h']:.2f}, at=({x:.2f}, {sy*(D/2 + 0.04):.2f}, {z:.2f}))",
                       "glass_lit" if lit else "glass")
    return b.script()

# ---------------------------------------------------------------- flora
def gen_flora(p, rng):
    b = Builder(p["name"], p["palette"])
    kind = p["flora_type"]
    if kind == "tree":
        th = p["height"] * 0.45
        b.part("trunk", f"cone({p['trunk_r']*1.4:.2f}, {p['trunk_r']*0.7:.2f}, {th:.2f}, segs=8, z0=0)", "trunk")
        n = p["canopy_blobs"]
        for i in range(n):
            ang = rng.uniform(0, 6.283); rad = rng.uniform(0, p["canopy_r"] * 0.55)
            x, y = rad * math.cos(ang), rad * math.sin(ang)
            z = th + p["height"] * 0.28 + rng.uniform(-0.3, 0.5)
            r = p["canopy_r"] * rng.uniform(0.45, 0.75)
            b.part(f"canopy_{i}", ellipsoid(x, y, z, r, r, r * 0.85, 10, 6), "leaf" if i % 3 else "leaf_dark")
        for i in range(p["branch_count"]):
            ang = i * 6.283 / max(p["branch_count"], 1) + rng.uniform(-0.3, 0.3)
            x1, y1 = math.cos(ang) * p["canopy_r"] * 0.6, math.sin(ang) * p["canopy_r"] * 0.6
            b.part(f"branch_{i}", f"tube([(0, 0, {th*0.8:.2f}), ({x1/2:.2f}, {y1/2:.2f}, {th + 0.4:.2f}), ({x1:.2f}, {y1:.2f}, {th + p['height']*0.25:.2f})], r={p['trunk_r']*0.45:.2f})", "trunk")
    elif kind == "crystal":
        for i in range(p["stem_count"]):
            ang = rng.uniform(0, 6.283); rad = rng.uniform(0, p["spread_r"])
            x, y = rad * math.cos(ang), rad * math.sin(ang)
            h = p["height"] * rng.uniform(0.4, 1.0)
            r = p["stem_r"] * rng.uniform(0.7, 1.3)
            tilt = rng.uniform(0, p["lean_deg"])
            b.part(f"crystal_{i}",
                   f"cone({r:.2f}, 0.02, {h:.2f}, segs=6, z0=0) | rot({tilt:.1f}, {rng.uniform(-tilt, tilt):.1f}, 0) | move({x:.2f}, {y:.2f}, 0.05) | intersect(box(8, 8, 8, z0=0))",
                   "crystal" if i % 3 else "crystal_dark")
        b.part("base_rock", ellipsoid(0, 0, 0.3, p["spread_r"] + 0.3, p["spread_r"] + 0.3, 0.32, 10, 5), "rock")
    elif kind == "mushroom":
        for i in range(p["stem_count"]):
            ang = rng.uniform(0, 6.283); rad = rng.uniform(0, p["spread_r"])
            x, y = rad * math.cos(ang), rad * math.sin(ang)
            h = p["height"] * rng.uniform(0.5, 1.0)
            b.part(f"stem_{i}", f"cone({p['stem_r']:.2f}, {p['stem_r']*0.65:.2f}, {h:.2f}, segs=8, z0=0) | move({x:.2f}, {y:.2f}, 0)", "stem")
            cap_r = p["canopy_r"] * rng.uniform(0.6, 1.0)
            b.part(f"cap_{i}", ellipsoid(x, y, h + cap_r * 0.25, cap_r, cap_r, cap_r * 0.55, 12, 6), "cap")
    else:  # grass / coral tuft
        for i in range(p["stem_count"]):
            ang = rng.uniform(0, 6.283); rad = rng.uniform(0, p["spread_r"])
            x, y = rad * math.cos(ang), rad * math.sin(ang)
            h = p["height"] * rng.uniform(0.5, 1.0)
            lean = rng.uniform(0, p["lean_deg"])
            b.part(f"blade_{i}",
                   f"cone({p['stem_r']:.2f}, 0.01, {h:.2f}, segs=5, z0=0) | rot({lean:.1f}, {rng.uniform(-lean, lean):.1f}, 0) | move({x:.2f}, {y:.2f}, 0.03) | intersect(box(8, 8, 8, z0=0))",
                   "leaf" if i % 2 else "leaf_dark")
    return b.script()

# ---------------------------------------------------------------- prop
def gen_prop(p, rng):
    b = Builder(p["name"], p["palette"])
    kind = p["prop_type"]
    s = p["size"]
    if kind == "crate":
        b.part("body", f"box({s:.2f}, {s:.2f}, {s:.2f}, at=(0, 0, {s/2:.2f}))", "wood")
        t = s * 0.12
        for i, z in enumerate([t/2 + 0.02, s - t/2 - 0.02]):
            b.part(f"band_{i}", f"box({s + 0.06:.2f}, {s + 0.06:.2f}, {t:.2f}, at=(0, 0, {z:.2f}))", "trim")
        for i, (x, y) in enumerate([(s/2, s/2), (-s/2, s/2), (s/2, -s/2), (-s/2, -s/2)]):
            b.part(f"corner_{i}", f"box({t:.2f}, {t:.2f}, {s:.2f}, at=({x:.2f}, {y:.2f}, {s/2:.2f}))", "trim")
    elif kind == "barrel":
        r, h = s * 0.38, s
        b.part("body", f"revolve([(0.01, 0), ({r*0.9:.2f}, 0), ({r:.2f}, {h*0.5:.2f}), ({r*0.9:.2f}, {h:.2f}), (0.01, {h:.2f})], segs=14)", "wood")
        for i, z in enumerate([h * 0.18, h * 0.5, h * 0.82]):
            b.part(f"ring_{i}", f"torus({r * (1.02 if i == 1 else 0.97):.2f}, 0.045, segs=18, rings=6) | move(0, 0, {z:.2f})", "metal")
    elif kind == "lamp":
        h = p["height"]
        b.part("base", f"cone(0.32, 0.2, 0.5, segs=10, z0=0)", "metal")
        b.part("post", f"cyl(0.07, {h:.2f}, segs=8, z0=0.3)", "metal")
        b.part("head_frame", f"cone(0.42, 0.12, 0.4, segs=6, z0={h + 0.55:.2f})", "metal")
        b.part("bulb", ellipsoid(0, 0, h + 0.35, 0.26, 0.26, 0.32, 10, 6), "glow")
    elif kind == "rock":
        for i in range(p["stem_count"]):
            ang = rng.uniform(0, 6.283); rad = rng.uniform(0, s * 0.4)
            r = s * rng.uniform(0.3, 0.55)
            b.part(f"rock_{i}", ellipsoid(rad*math.cos(ang), rad*math.sin(ang), r*0.78, r, r*rng.uniform(0.7, 1), r*0.8, 8, 5),
                   "rock" if i % 2 else "rock_dark")
    return b.script()

# ---------------------------------------------------------------- vehicle
def gen_vehicle(p, rng):
    b = Builder(p["name"], p["palette"])
    L, W, H = p["length"], p["width"], p["body_height"]
    wr = p["wheel_r"]
    b.part("body", f"box({W:.2f}, {L:.2f}, {H:.2f}, at=(0, 0, {wr + H/2 - 0.1:.2f})) | bevel(all, 0.12, segs=1)", "paint")
    cab_l = L * p["cabin_ratio"]
    b.part("cabin", f"box({W*0.86:.2f}, {cab_l:.2f}, {H*0.85:.2f}, at=(0, {p['cabin_offset']:.2f}, {wr + H + H*0.32:.2f})) | bevel(all, 0.1, segs=1)", "glass")
    b.part("roof_panel", f"box({W*0.8:.2f}, {cab_l*0.8:.2f}, 0.1, at=(0, {p['cabin_offset']:.2f}, {wr + H + H*0.78:.2f}))", "paint")
    for i, (x, y) in enumerate([(W/2, L*0.32), (-W/2, L*0.32), (W/2, -L*0.32), (-W/2, -L*0.32)]):
        b.part(f"wheel_{i}", f"cyl({wr:.2f}, 0.3, segs=14) | rot(0, 90, 0) | move({x:.2f}, {y:.2f}, {wr:.2f})", "tire")
        b.part(f"hub_{i}", f"cyl({wr*0.45:.2f}, 0.34, segs=10) | rot(0, 90, 0) | move({x:.2f}, {y:.2f}, {wr:.2f})", "hub")
    for i, x in enumerate([-W*0.32, W*0.32]):
        b.part(f"headlight_{i}", f"box(0.42, 0.1, 0.22, at=({x:.2f}, {-L/2 - 0.03:.2f}, {wr + H*0.45:.2f}))", "light")
        b.part(f"taillight_{i}", f"box(0.42, 0.1, 0.2, at=({x:.2f}, {L/2 + 0.03:.2f}, {wr + H*0.5:.2f}))", "tail")
    if p.get("spoiler"):
        b.part("spoiler", f"box({W*0.95:.2f}, 0.5, 0.09, at=(0, {L/2 - 0.25:.2f}, {wr + H + 0.55:.2f}))", "paint")
        for i, x in enumerate([-W*0.35, W*0.35]):
            b.part(f"spoiler_leg_{i}", f"box(0.1, 0.3, 0.55, at=({x:.2f}, {L/2 - 0.25:.2f}, {wr + H + 0.25:.2f}))", "trim")
    return b.script()

GENERATORS = {"building": gen_building, "flora": gen_flora, "prop": gen_prop, "vehicle": gen_vehicle}

# ---------------------------------------------------------------- pipeline
def parse_eval(text):
    parts = []
    for line in text.splitlines():
        m = re.match(r"- (\S+): V=(\d+) F=(\d+) WT=(\S+) NM=(\d+) B=(\d+).*bbox=\[([-\d.]+),([-\d.]+),([-\d.]+)\]\.\.\[([-\d.]+),([-\d.]+),([-\d.]+)\]", line)
        if m:
            g = m.groups()
            parts.append({"name": g[0], "wt": g[3], "nm": int(g[4]), "boundary": int(g[5]),
                          "bbox_min": [float(x) for x in g[6:9]], "bbox_max": [float(x) for x in g[9:12]]})
    return parts

def parse_glb(path):
    data = Path(path).read_bytes()
    ln = struct.unpack("<I", data[12:16])[0]
    g = json.loads(data[20:20 + ln])
    tris = sum(g["accessors"][prim["indices"]]["count"] // 3
               for mesh in g.get("meshes", []) for prim in mesh["primitives"])
    return {"triangles": tris, "materials": [m.get("name", "") for m in g.get("materials", [])],
            "meshes": len(g.get("meshes", [])), "bytes": len(data)}

def generate(params, outdir):
    category = params["category"]
    if category not in GENERATORS:
        raise SystemExit(f"unknown category {category}; available: {list(GENERATORS)}")
    rng = random.Random(params.get("seed", 0))
    script = GENERATORS[category](params, rng)
    outdir = Path(outdir); outdir.mkdir(parents=True, exist_ok=True)
    (outdir / "model.sculta").write_text(script, encoding="utf-8")
    (outdir / "params.json").write_text(json.dumps(params, indent=2, ensure_ascii=False), encoding="utf-8")
    npx = shutil.which("npx") or sys.exit("npx not found; install Node.js 18+")
    base = [npx, "-y", "sculta-3d"]
    t0 = time.time()
    p = subprocess.run(base + ["eval", "--strict", "--scene", "--out", str(outdir / "model.glb"),
                               "--render", str(outdir / "preview_quad.png"), str(outdir / "model.sculta")],
                       capture_output=True, text=True)
    (outdir / "sculta_eval.log").write_text(p.stdout + p.stderr, encoding="utf-8")
    if p.returncode != 0:
        print(p.stdout, p.stderr); return None
    subprocess.run(base + ["eval", "--strict", "--scene", "--view", "iso", "--size", "1024",
                           "--render", str(outdir / "preview_iso.png"), str(outdir / "model.sculta")],
                   capture_output=True, text=True)
    parts = parse_eval(p.stdout)
    glb = parse_glb(outdir / "model.glb")
    mins = [min(pt["bbox_min"][i] for pt in parts) for i in range(3)]
    maxs = [max(pt["bbox_max"][i] for pt in parts) for i in range(3)]
    size = [round(maxs[i] - mins[i], 3) for i in range(3)]
    budget = params.get("budget", {})
    gates = {
        "strict_watertight": all(pt["wt"] == "ok" and pt["nm"] == 0 and pt["boundary"] == 0 for pt in parts),
        "triangle_budget": glb["triangles"] <= budget.get("tris_max", 100000),
        "material_slots": len(glb["materials"]) <= budget.get("materials_max", 8),
        "grounded_base": abs(mins[2]) <= 0.1,
    }
    report = {"name": params["name"], "category": category, "seed": params.get("seed", 0),
              "parts": len(parts), "size_w_d_h": size, "glb": glb, "gates": gates,
              "verdict": "PASS" if all(gates.values()) else "FAIL",
              "seconds": round(time.time() - t0, 1),
              "glb_sha256": hashlib.sha256((outdir / "model.glb").read_bytes()).hexdigest()}
    (outdir / "report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"{report['verdict']} {params['name']} [{category}] seed={report['seed']}: "
          f"{glb['triangles']} tris, {len(parts)} parts, {len(glb['materials'])} materials, size {size}")
    return report

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    sub = ap.add_subparsers(dest="cmd", required=True)
    g = sub.add_parser("generate"); g.add_argument("params"); g.add_argument("--out")
    g.add_argument("--variants", type=int, default=1, help="generate N seed variants")
    sub.add_parser("categories")
    args = ap.parse_args()
    if args.cmd == "categories":
        print("\n".join(GENERATORS)); return 0
    params = json.loads(Path(args.params).read_text(encoding="utf-8"))
    rc = 0
    for i in range(args.variants):
        p = dict(params); p["seed"] = params.get("seed", 0) + i
        name = p["name"] if args.variants == 1 else f"{p['name']}_s{p['seed']}"
        p["name"] = name
        out = Path(args.out) if args.out and args.variants == 1 else ROOT / "output" / name
        report = generate(p, out)
        rc |= 0 if report and report["verdict"] == "PASS" else 1
    return rc

if __name__ == "__main__":
    sys.exit(main())
