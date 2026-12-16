#!/usr/bin/env python3
"""Universal parametric map generator for ASSET_GENERATOR.

params JSON -> map.json (heightmap, river, fords, spawns, resources,
scatter placements, obstacle grid) + preview.png + terrain.obj + report.
Deterministic per seed. Symmetry modes: rotational_180 / mirror / none.
Validation gates: reproducibility hash, symmetry, spawn-to-spawn
connectivity, path clearance, resource reachability, spawn flatness,
scatter placement rules, budgets.
"""
import argparse, hashlib, json, math, random, sys
from collections import deque
from pathlib import Path

ROOT = Path(__file__).resolve().parent

def hex_rgb(h):
    h = h.lstrip("#"); return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))

def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a))); return t * t * (3 - 2 * t)

class Noise:
    """Seeded value-noise fbm."""
    def __init__(self, rng, cells=24):
        self.cells = cells
        self.grid = [[rng.random() for _ in range(cells + 1)] for _ in range(cells + 1)]
    def at(self, u, v):
        x, y = u * self.cells, v * self.cells
        xi, yi = min(int(x), self.cells - 1), min(int(y), self.cells - 1)
        xf, yf = x - xi, y - yi
        sx, sy = xf*xf*(3-2*xf), yf*yf*(3-2*yf)
        g = self.grid
        return (g[yi][xi]*(1-sx)*(1-sy) + g[yi][xi+1]*sx*(1-sy) +
                g[yi+1][xi]*(1-sx)*sy + g[yi+1][xi+1]*sx*sy)
    def fbm(self, u, v, octaves=4):
        total, amp, freq, norm = 0.0, 1.0, 1.0, 0.0
        for _ in range(octaves):
            total += amp * self.at((u * freq) % 1.0, (v * freq) % 1.0)
            norm += amp; amp *= 0.5; freq *= 2.1
        return total / norm

def generate_map(p):
    size, grid, seed = p["map_size"], p["grid"], p.get("seed", 0)
    rng = random.Random(seed)
    noise = Noise(rng)
    hills = [(rng.uniform(0.15, 0.85), rng.uniform(0.15, 0.85),
              rng.uniform(0.08, 0.2), rng.uniform(0.4, 1.0)) for _ in range(p["hill_count"])]
    inset = p["spawn_inset"]
    spawns = [(inset, inset), (size - inset, size - inset)]
    river_sign = rng.choice([-1, 1]); river_freq = rng.choice([1.0, 1.5, 2.0])
    def river_x(y):
        # antisymmetric around map center so rotational_180 symmetry holds
        return size/2 + river_sign * math.sin(6.283 * river_freq * (y/size - 0.5)) * size * 0.14 * p["river_meander"]
    ford_ys = []
    if p["ford_count"] == 1:
        ford_ys = [size/2]
    elif p["ford_count"] > 1:
        ford_ys = [size * (i + 1) / (p["ford_count"] + 1) for i in range(p["ford_count"])]

    def raw_height(u, v):
        h = noise.fbm(u, v) * 0.65
        for hx, hy, hr, ha in hills:
            d2 = ((u-hx)**2 + (v-hy)**2) / (hr*hr)
            h += ha * 0.55 * math.exp(-d2 * 2.2)
        return h

    heights = []
    for j in range(grid):
        row = []
        for i in range(grid):
            u, v = i/(grid-1), j/(grid-1)
            h = raw_height(u, v)
            if p["symmetry"] == "rotational_180":
                h = (h + raw_height(1-u, 1-v)) / 2
            elif p["symmetry"] == "mirror":
                h = (h + raw_height(1-u, v)) / 2
            h *= p["height_amplitude"]
            x, y = u*size, v*size
            # flatten spawn areas
            for sx, sy in spawns:
                d = math.hypot(x-sx, y-sy)
                h *= smoothstep(p["spawn_flat_radius"]*0.45, p["spawn_flat_radius"], d)
            # carve river
            if p["river_enabled"]:
                d = abs(x - river_x(y))
                h -= (1 - smoothstep(p["river_width"]*0.35, p["river_width"]*0.85, d)) * 2.2
            # cliff border
            if p["cliff_border"]:
                edge = min(x, y, size-x, size-y)
                h += (1 - smoothstep(2, 14, edge)) * p["height_amplitude"] * 0.9
            row.append(round(h, 3))
        heights.append(row)

    cell = size/(grid-1)
    def height_at(x, y):
        i = max(0, min(grid-1, round(x/cell))); j = max(0, min(grid-1, round(y/cell)))
        return heights[j][i]
    def in_river(x, y):
        return p["river_enabled"] and abs(x - river_x(y)) < p["river_width"]/2
    def in_ford(x, y):
        return any(abs(y-fy) < p["ford_width"]/2 and abs(x-river_x(y)) < p["river_width"]*0.8 for fy in ford_ys)
    def walkable(i, j):
        x, y = i*cell, j*cell
        if p["cliff_border"] and min(x, y, size-x, size-y) < 6:
            return False
        if in_river(x, y) and not in_ford(x, y):
            return False
        h = heights[j][i]
        for di, dj in [(1,0),(-1,0),(0,1),(0,-1)]:
            ni, nj = i+di, j+dj
            if 0 <= ni < grid and 0 <= nj < grid and abs(heights[nj][ni]-h) > cell*0.85:
                return False
        return True

    obstacle = [[0 if walkable(i, j) else 1 for i in range(grid)] for j in range(grid)]

    # BFS connectivity + clearance (distance to nearest obstacle, in meters)
    dist_obs = [[-1]*grid for _ in range(grid)]
    dq = deque()
    for j in range(grid):
        for i in range(grid):
            if obstacle[j][i]:
                dist_obs[j][i] = 0; dq.append((i, j))
    while dq:
        i, j = dq.popleft()
        for di, dj in [(1,0),(-1,0),(0,1),(0,-1)]:
            ni, nj = i+di, j+dj
            if 0 <= ni < grid and 0 <= nj < grid and dist_obs[nj][ni] < 0:
                dist_obs[nj][ni] = dist_obs[j][i] + 1; dq.append((ni, nj))

    def bfs_path(start, goal):
        si, sj = round(start[0]/cell), round(start[1]/cell)
        gi, gj = round(goal[0]/cell), round(goal[1]/cell)
        prev = {(si, sj): None}; dq = deque([(si, sj)])
        while dq:
            i, j = dq.popleft()
            if (i, j) == (gi, gj):
                path = []
                while (i, j) is not None:
                    path.append((i, j)); i, j = prev[(i, j)] or (None, None)
                    if i is None: break
                return path[::-1]
            for di, dj in [(1,0),(-1,0),(0,1),(0,-1)]:
                ni, nj = i+di, j+dj
                if 0 <= ni < grid and 0 <= nj < grid and (ni, nj) not in prev and not obstacle[nj][ni]:
                    prev[(ni, nj)] = (i, j); dq.append((ni, nj))
        return None

    path = bfs_path(spawns[0], spawns[1])
    # widest-path clearance: maximize the bottleneck distance to obstacles
    clearance = None
    if path:
        import heapq
        si, sj = round(spawns[0][0]/cell), round(spawns[0][1]/cell)
        gi, gj = round(spawns[1][0]/cell), round(spawns[1][1]/cell)
        best = {(si, sj): 10**9}; pq = [(-10**9, si, sj)]
        while pq:
            neg, i, j = heapq.heappop(pq); cur = -neg
            if (i, j) == (gi, gj):
                clearance = round(min(cur, 30) * cell * 2, 1); break
            if cur < best.get((i, j), -1):
                continue
            for di, dj in [(1,0),(-1,0),(0,1),(0,-1)]:
                ni, nj = i+di, j+dj
                if 0 <= ni < grid and 0 <= nj < grid and not obstacle[nj][ni]:
                    nb = min(cur, dist_obs[nj][ni])
                    if nb > best.get((ni, nj), -1):
                        best[(ni, nj)] = nb; heapq.heappush(pq, (-nb, ni, nj))

    # resources: symmetric pairs + neutral center nodes
    resources = []
    attempts = 0
    while len(resources) < p["resource_node_count"] - p["neutral_node_count"] and attempts < 4000:
        attempts += 1
        x, y = rng.uniform(20, size-20), rng.uniform(20, size-20)
        if in_river(x, y) or any(math.hypot(x-sx, y-sy) < p["scatter"]["clear_radius"] for sx, sy in spawns):
            continue
        if obstacle[round(y/cell)][round(x/cell)]:
            continue
        resources.append((round(x,1), round(y,1), "paired"))
        if p["symmetry"] == "rotational_180" and len(resources) < p["resource_node_count"] - p["neutral_node_count"]:
            resources.append((round(size-x,1), round(size-y,1), "paired"))
    for k in range(p["neutral_node_count"]):
        y = size * (k+1)/(p["neutral_node_count"]+1)
        x = river_x(y) + (14 if k % 2 == 0 else -14)
        resources.append((round(x,1), round(y,1), "neutral"))
    resource_reachable = all(bfs_path(spawns[0], (x, y)) or bfs_path(spawns[1], (x, y))
                             for x, y, _ in resources)

    # scatter placements (asset references for the asset generator)
    scatter = []
    kinds = [("flora", "tree", p["scatter"]["tree_density"]),
             ("prop", "rock", p["scatter"]["rock_density"]),
             ("flora", "crystal", p["scatter"]["crystal_density"])]
    for category, subtype, density in kinds:
        target = int(density * 260)
        placed, attempts = 0, 0
        while placed < target and attempts < target * 30 + 100:
            attempts += 1
            x, y = rng.uniform(10, size-10), rng.uniform(10, size-10)
            if in_river(x, y) or obstacle[round(y/cell)][round(x/cell)]:
                continue
            if any(math.hypot(x-sx, y-sy) < p["scatter"]["clear_radius"] for sx, sy in spawns):
                continue
            if any(math.hypot(x-rx, y-ry) < 7 for rx, ry, _ in resources):
                continue
            entry = {"category": category, "type": subtype, "x": round(x,1), "y": round(y,1),
                     "z": height_at(x, y), "rot_deg": round(rng.uniform(0, 360), 1),
                     "scale": round(rng.uniform(0.75, 1.35), 2), "seed": rng.randrange(100000)}
            scatter.append(entry); placed += 1
            if p["symmetry"] == "rotational_180":
                twin = dict(entry, x=round(size-x,1), y=round(size-y,1),
                            z=height_at(size-x, size-y))
                scatter.append(twin)

    # symmetry check on heights
    sym_err = 0.0
    if p["symmetry"] == "rotational_180":
        sym_err = max(abs(heights[j][i] - heights[grid-1-j][grid-1-i])
                      for j in range(grid) for i in range(grid))
    spawn_flat = []
    for sx, sy in spawns:
        vals = [heights[j][i] for j in range(grid) for i in range(grid)
                if math.hypot(i*cell-sx, j*cell-sy) < p["spawn_flat_radius"]*0.5]
        spawn_flat.append(round(max(vals)-min(vals), 2) if vals else 0)

    river_points = [[round(river_x(y),1), round(y,1)] for y in
                    [size*k/40 for k in range(41)]] if p["river_enabled"] else []
    map_data = {
        "name": p["name"], "seed": seed, "map_size": size, "grid": grid, "cell_size": round(cell,3),
        "symmetry": p["symmetry"], "heightmap": heights,
        "river": {"width": p["river_width"], "points": river_points,
                  "fords": [{"x": round(river_x(fy),1), "y": round(fy,1), "width": p["ford_width"]} for fy in ford_ys]},
        "spawns": [{"x": sx, "y": sy} for sx, sy in spawns],
        "resources": [{"x": x, "y": y, "kind": k, "amount": p["resource_per_node"]} for x, y, k in resources],
        "scatter": scatter,
        "obstacle_grid": obstacle,
    }
    terrain_tris = (grid-1)*(grid-1)*2
    gates = {
        "symmetry": sym_err < 0.6,
        "spawn_connected": path is not None,
        "path_clearance": clearance is not None and clearance >= p["min_path_width"] * 0.6,
        "resources_reachable": resource_reachable,
        "spawn_flat": max(spawn_flat) < 0.6,
        "terrain_budget": terrain_tris <= p["budget"]["terrain_tris_max"],
        "scatter_budget": len(scatter) <= p["budget"]["scatter_max"],
    }
    report = {"name": p["name"], "seed": seed, "map_size": size, "grid": grid,
              "terrain_tris": terrain_tris, "scatter_count": len(scatter),
              "resource_count": len(resources), "path_cells": len(path) if path else 0,
              "path_clearance_m": clearance, "symmetry_max_err": round(sym_err,3),
              "spawn_flat_range": spawn_flat, "gates": gates,
              "verdict": "PASS" if all(gates.values()) else "FAIL"}
    return map_data, report, river_x, ford_ys

def write_preview(p, map_data, river_x, ford_ys, path):
    from PIL import Image, ImageDraw
    size, grid = p["map_size"], p["grid"]
    px = 720; scale = px/size
    img = Image.new("RGB", (px, px), (30, 30, 36))
    d = ImageDraw.Draw(img)
    pal = {k: hex_rgb(v) for k, v in p["palette"].items()}
    hmax = max(max(r) for r in map_data["heightmap"]) or 1
    cell_px = px/(grid-1)
    for j in range(grid):
        for i in range(grid):
            h = map_data["heightmap"][j][i]/hmax
            if h < 0.35: c = pal["low"]
            elif h < 0.62: c = pal["mid"]
            elif h < 0.85: c = pal["high"]
            else: c = pal["cliff"]
            x, y = i*cell_px, px - j*cell_px
            d.rectangle([x-cell_px/2, y-cell_px/2, x+cell_px/2, y+cell_px/2], fill=c)
    if p["river_enabled"]:
        pts = [(river_x(y)*scale, px-y*scale) for y in range(0, size+1, 4)]
        d.line(pts, fill=pal["river"], width=max(2, int(p["river_width"]*scale)))
        for fy in ford_ys:
            x, y = river_x(fy)*scale, px-fy*scale
            r = p["ford_width"]*scale/2
            d.ellipse([x-r, y-r*0.6, x+r, y+r*0.6], fill=pal["ford"])
    for s in map_data["scatter"]:
        x, y = s["x"]*scale, px-s["y"]*scale
        c = {"tree": (24,90,40), "rock": (110,105,100), "crystal": (150,110,220)}[s["type"]]
        d.ellipse([x-2, y-2, x+2, y+2], fill=c)
    for r in map_data["resources"]:
        x, y = r["x"]*scale, px-r["y"]*scale
        d.polygon([(x, y-7), (x+5, y), (x, y+7), (x-5, y)], fill=(255, 210, 60), outline=(90,70,0))
    for idx, s in enumerate(map_data["spawns"]):
        x, y = s["x"]*scale, px-s["y"]*scale
        c = (60, 220, 140) if idx == 0 else (240, 120, 60)
        d.ellipse([x-11, y-11, x+11, y+11], outline=c, width=4)
        d.ellipse([x-3, y-3, x+3, y+3], fill=c)
    img.save(path)

def write_terrain_obj(p, map_data, path):
    size, grid = p["map_size"], p["grid"]; cell = size/(grid-1)
    pal = {k: tuple(v/255 for v in hex_rgb(v)) for k, v in p["palette"].items()}
    hmax = max(max(r) for r in map_data["heightmap"]) or 1
    lines = [f"# {p['name']} terrain seed={p.get('seed',0)} (vertex colors)"]
    for j in range(grid):
        for i in range(grid):
            h = map_data["heightmap"][j][i]
            t = h/hmax
            c = pal["low"] if t < 0.35 else pal["mid"] if t < 0.62 else pal["high"] if t < 0.85 else pal["cliff"]
            lines.append(f"v {i*cell:.2f} {h:.2f} {j*cell:.2f} {c[0]:.3f} {c[1]:.3f} {c[2]:.3f}")
    for j in range(grid-1):
        for i in range(grid-1):
            a = j*grid+i+1; b = a+1; c = a+grid; d = c+1
            lines.append(f"f {a} {c} {b}"); lines.append(f"f {b} {c} {d}")
    Path(path).write_text("\n".join(lines)+"\n", encoding="utf-8")

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("params"); ap.add_argument("--out"); ap.add_argument("--variants", type=int, default=1)
    args = ap.parse_args()
    base = json.loads(Path(args.params).read_text(encoding="utf-8"))
    rc = 0
    for k in range(args.variants):
        p = dict(base); p["seed"] = base.get("seed", 0) + k
        name = p["name"] if args.variants == 1 else f"{p['name']}_s{p['seed']}"
        p["name"] = name
        out = Path(args.out) if args.out and args.variants == 1 else ROOT/"output"/name
        out.mkdir(parents=True, exist_ok=True)
        map_data, report, river_x, ford_ys = generate_map(p)
        # reproducibility: regenerate and compare hash
        again, _, _, _ = generate_map(p)
        h1 = hashlib.sha256(json.dumps(map_data, sort_keys=True).encode()).hexdigest()
        h2 = hashlib.sha256(json.dumps(again, sort_keys=True).encode()).hexdigest()
        report["reproducible"] = h1 == h2
        report["map_sha256"] = h1
        report["gates"]["reproducible"] = report["reproducible"]
        report["verdict"] = "PASS" if all(report["gates"].values()) else "FAIL"
        (out/"params.json").write_text(json.dumps(p, indent=2, ensure_ascii=False), encoding="utf-8")
        (out/"map.json").write_text(json.dumps(map_data), encoding="utf-8")
        (out/"report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
        write_preview(p, map_data, river_x, ford_ys, out/"preview.png")
        write_terrain_obj(p, map_data, out/"terrain.obj")
        print(f"{report['verdict']} {name} seed={p['seed']}: terrain {report['terrain_tris']} tris, "
              f"scatter {report['scatter_count']}, resources {report['resource_count']}, "
              f"path clearance {report['path_clearance_m']}m, symmetry err {report['symmetry_max_err']}")
        rc |= 0 if report["verdict"] == "PASS" else 1
    return rc

if __name__ == "__main__":
    sys.exit(main())
