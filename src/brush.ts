import { create } from "zustand";
import {
  commit,
  draft,
  editable,
  grounded,
  useScene,
  type Item,
  type Snapshot,
} from "./commands";
import { generateMap, biomes, hash, type World } from "./map";
import { mulberry32 } from "./generator";
export const useBrush = create(() => ({
  mode: "mixed",
  radius: 12,
  strength: 0.75,
  falloff: "smooth",
  spacing: 4,
  density: 0.5,
  scaleMin: 0.65,
  scaleMax: 1.3,
  rotRandom: true,
  slopeLimit: 38,
  waterAvoid: true,
  seed: 42,
  stepHeight: 2,
  surface: "0",
  roadWidth: 7,
  tree: 60,
  rock: 25,
  grass: 15,
}));
type Point = { x: number; y: number };
export const surfaces = ["#6faf49", "#ebc382", "#ffffff", "#82858a", "#966744"];
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export function rebuild(
  world: World,
  items: Item[],
  weights = world.terrain.surfaceWeights,
) {
  const next = generateMap(world.params, world.terrain.heightmap);
  next.terrain.surfaceWeights = weights;
  const placed = items.map((o) => ({
    ...o,
    transform: {
      ...o.transform,
      ...grounded(o.transform.x, o.transform.y, next),
    },
  }));
  next.objects = placed.filter((o) => ["scatter", "brush"].includes(o.source));
  next.gates.散佈數 = next.objects.length <= world.params.scatterMax;
  next.digest = hash([next.params, next.terrain, placed]);
  return { world: next, items: placed, selected: [] };
}
export function biomeChange(biome: string) {
  const { world, items } = useScene.getState().current;
  const next = generateMap({ ...world.params, biome });
  const offset = next.water - world.water;
  next.terrain.heightmap = world.terrain.heightmap.map((row) =>
    row.map((h) => h + offset),
  );
  const existing = items.filter((o) => o.source !== "scatter");
  const ids = new Set(existing.map((o) => o.id));
  const scatter = next.objects.filter(
    (o) =>
      !ids.has(o.id) &&
      !existing.some(
        (b) =>
          b.category === "building" &&
          dist(o.transform, b.transform) < world.params.clearRadius,
      ),
  );
  commit(
    rebuild(next, [...scatter, ...existing], world.terrain.surfaceWeights),
  );
}
export function stroke(
  s: Snapshot,
  points: Point[],
  mode = useBrush.getState().mode,
) {
  const b = useBrush.getState();
  const world = s.world,
    p = world.params,
    n = p.grid,
    step = p.mapSize / (n - 1);
  const r = mode === "road" ? b.roadWidth / 2 : b.radius;
  const rng = mulberry32(b.seed);
  const heights = world.terrain.heightmap.map((row) => row.slice());
  const weights = world.terrain.surfaceWeights.length
    ? structuredClone(world.terrain.surfaceWeights)
    : heights.map((row) => row.map(() => [0, 0, 0, 0, 0]));
  let items = s.items.slice();
  const heightsWorld = {
    ...world,
    terrain: { ...world.terrain, heightmap: heights, surfaceWeights: weights },
  };
  const base = grounded(points[0].x, points[0].y, world).z;
  const obstacles = [
    ...world.terrain.spawns,
    ...items.filter((o) => o.category === "building").map((o) => o.transform),
  ];
  let count = items.filter((o) =>
    ["scatter", "brush"].includes(o.source),
  ).length;
  const ids = new Set(items.map((o) => o.id));
  let serial = items.length;
  const weight = (d: number) =>
    b.falloff === "flat"
      ? 1
      : b.falloff === "linear"
        ? 1 - d
        : 1 - d * d * (3 - 2 * d);
  let warning = "";
  for (const q of points) {
    if (mode === "erase") {
      items = items.filter(
        (o) =>
          !["scatter", "brush"].includes(o.source) ||
          !editable(o, s) ||
          dist(q, o.transform) > r,
      );
      continue;
    }
    if (
      [
        "mixed",
        "tree",
        "pine",
        "grass",
        "flower",
        "crystal",
        "mushroom",
        "bush",
        "rock",
      ].includes(mode)
    ) {
      for (let k = 0; k < Math.ceil(r * r * b.density * 0.24); k++) {
        if (count >= p.scatterMax) {
          warning = "已達散佈上限";
          break;
        }
        const angle = rng() * Math.PI * 2,
          d = Math.sqrt(rng());
        const x = q.x + Math.cos(angle) * d * r,
          y = q.y + Math.sin(angle) * d * r;
        if (
          x < 0 ||
          y < 0 ||
          x > p.mapSize ||
          y > p.mapSize ||
          rng() > weight(d) * b.strength ||
          obstacles.some((o) => dist(o, { x, y }) < p.clearRadius)
        )
          continue;
        const center = world.terrain.river.points[Math.round(y / step)];
        if (
          b.waterAvoid &&
          center &&
          Math.abs(x - center[0]) < p.riverWidth / 2
        )
          continue;
        const pos = grounded(x, y, world);
        const slope = Math.hypot(
          grounded(x + (x + 1 > p.mapSize ? -1 : 1), y, world).z - pos.z,
          grounded(x, y + (y + 1 > p.mapSize ? -1 : 1), world).z - pos.z,
        );
        if ((Math.atan(slope) * 180) / Math.PI > b.slopeLimit) continue;
        if (mode === "mixed" && !(b.tree + b.rock + b.grass)) continue;
        const choice = rng() * (b.tree + b.rock + b.grass);
        const type =
          mode === "mixed"
            ? choice < b.tree
              ? "tree"
              : choice < b.tree + b.rock
                ? "rock"
                : "grass"
            : mode;
        const o: Item =
          type === "rock"
            ? {
                ...draft("tree"),
                category: "prop",
                subtype: "rock",
                params: {
                  radius: 1.7,
                  palette: { stone: "#85817b" },
                  seed: b.seed,
                },
              }
            : draft(type);
        if (!editable(o, s)) continue;
        o.params.seed = b.seed;
        if (type === "tree" && "trisMax" in o.params)
          o.params.palette.leaf = biomes[p.biome as keyof typeof biomes][4];
        do {
          o.id = "brush_" + ++serial;
        } while (ids.has(o.id));
        ids.add(o.id);
        items.push({
          ...o,
          source: "brush",
          transform: {
            ...pos,
            scale: b.scaleMin + rng() * (b.scaleMax - b.scaleMin),
            rotDeg: b.rotRandom ? rng() * 360 : 0,
          },
        });
        count++;
      }
      continue;
    }
    const road = mode === "road";
    const target = road ? grounded(q.x, q.y, world).z : base;
    const before =
      mode === "smooth" ? heights.map((row) => row.slice()) : heights;
    for (
      let j = Math.max(0, Math.floor((q.y - r) / step));
      j < n && j * step <= q.y + r;
      j++
    )
      for (
        let i = Math.max(0, Math.floor((q.x - r) / step));
        i < n && i * step <= q.x + r;
        i++
      ) {
        const d = dist(q, { x: i * step, y: j * step }) / r;
        if (d > 1) continue;
        const f = weight(d) * b.strength,
          h = heights[j][i];
        if (mode === "paint" || road) {
          const layer = road ? 4 : Number(b.surface);
          weights[j][i] = weights[j][i].map(
            (v, k) => v * (1 - f) + (k === layer ? f : 0),
          );
        }
        if (mode === "paint") continue;
        let to = target;
        if (mode === "raise") to = h + 2;
        if (mode === "lower") to = h - 2;
        if (mode === "noise") to = h + 4 * rng() - 2;
        if (mode === "terrace")
          to = Math.round(h / b.stepHeight) * b.stepHeight;
        if (mode === "smooth")
          to =
            ((before[j - 1]?.[i] ?? h) +
              (before[j + 1]?.[i] ?? h) +
              (before[j][i - 1] ?? h) +
              (before[j][i + 1] ?? h)) /
            4;
        heights[j][i] = h + (to - h) * f;
      }
  }
  useScene.setState({ notice: warning });
  return rebuild(heightsWorld, items);
}
export function village() {
  const s = useScene.getState().current;
  const size = s.world.params.mapSize;
  const rng = mulberry32(s.world.params.seed);
  const x = size * 0.27,
    y = size * 0.5;
  const paths: Point[] = [];
  for (let i = -size * 0.18; i < size * 0.18; i += 1.5)
    paths.push({ x: x + i, y }, { x, y: y + i });
  const result = stroke(s, paths, "road");
  const roadEdge = useBrush.getState().roadWidth / 2;
  const offset = Math.min(size * 0.13, roadEdge + 5);
  result.items = result.items.filter(
    (o) =>
      o.source !== "village" &&
      (!["brush", "scatter"].includes(o.source) ||
        !paths.some((q) => dist(o.transform, q) < roadEdge + 2)),
  );
  const serial = result.items.length;
  let counter = 0;

  for (const dx of [-1, 1])
    for (const dy of [-1, 1]) {
      const house = draft("house");
      house.params.seed = Math.floor(rng() * 100000);
      if ("trisMax" in house.params)
        house.params.floors = 1 + Math.floor(rng() * 3);
      house.transform = {
        ...grounded(x + dx * size * 0.11, y + dy * offset, result.world),
        rotDeg: dy < 0 ? 180 : 0,
        scale: Math.min(1, size / 120),
      };
      house.source = "village";
      do {
        house.id = "village_" + (serial + counter++);
      } while (result.items.some((o) => o.id === house.id));
      result.items = result.items.filter(
        (o) =>
          !["scatter", "brush"].includes(o.source) ||
          dist(o.transform, house.transform) > 7,
      );
      result.items.push(house);
    }
  const garden = [
    { x: x - size * 0.16, y: y + size * 0.13 },
    { x: x + size * 0.16, y: y - size * 0.13 },
  ];
  const village = stroke({ ...s, ...result }, garden, "tree");
  commit(village);
}
