import { mulberry32, registry } from "./generator";
import { defaults } from "./schema";

export const initialMap = {
  seed: 1001,
  mapSize: 240,
  grid: 97,
  terrainForm: "hills",
  heightAmplitude: 7,
  hillCount: 7,
  cliffBorder: true,
  symmetry: "rotational_180",
  riverEnabled: true,
  riverWidth: 10,
  riverMeander: 0.45,
  fordCount: 2,
  fordWidth: 16,
  bridge: true,
  spawnInset: 35,
  spawnFlatRadius: 18,
  resourceNodeCount: 8,
  neutralNodeCount: 2,
  minPathWidth: 12,
  treeDensity: 0.5,
  rockDensity: 0.3,
  crystalDensity: 0.18,
  clearRadius: 16,
  biome: "grassland",
  terrainTrisMax: 30000,
  scatterMax: 1500,
};
export type MapParams = typeof initialMap;
export const biomes = {
  grassland: ["草原", "#7cb669", "#d7ce89", "#388bc1", "#286d47", 1, 1, 1, 0],
  desert: [
    "沙漠",
    "#e5b66a",
    "#c67140",
    "#46afbf",
    "#8f954b",
    0.16,
    1.5,
    0.6,
    -0.4,
  ],
  snow: ["雪原", "#c4deee", "#ffffff", "#5c91be", "#42757a", 0.65, 1, 1, 0.2],
  alien: [
    "異星",
    "#8260ac",
    "#eb9bde",
    "#58e1cb",
    "#44358a",
    0.6,
    0.5,
    2,
    0.35,
  ],
  volcano: [
    "火山",
    "#61545a",
    "#b05339",
    "#ff7a30",
    "#733834",
    0.1,
    2,
    1.5,
    -0.3,
  ],
} as const;
type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const round = (n: number) => Math.round(n * 10000) / 10000;

// Four-neighbour obstacle distance followed by a widest-path flood in decreasing clearance.
function navigation(blocked: number[], n: number, start: number) {
  const adjacent = (i: number) => [
    i - n,
    i + n,
    i % n ? i - 1 : -1,
    i % n < n - 1 ? i + 1 : -1,
  ];
  const dist = blocked.map((v, i) =>
    v
      ? 0
      : Math.min(
          (i % n) + 1,
          n - (i % n),
          1 + Math.floor(i / n),
          n - Math.floor(i / n),
        ),
  );
  const queue = blocked.flatMap((v, i) => (v ? [i] : []));
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    for (const j of adjacent(i))
      if (dist[j] > dist[i] + 1) {
        dist[j] = dist[i] + 1;
        queue.push(j);
      }
  }
  const best = new Int32Array(n * n);
  const buckets: number[][] = Array.from({ length: n + 1 }, () => []);
  best[start] = dist[start];
  buckets[best[start]].push(start);
  for (let d = n; d > 0; d--)
    while (buckets[d].length) {
      const i = buckets[d].pop()!;
      for (const j of adjacent(i))
        if (dist[j] && !best[j]) {
          best[j] = Math.min(d, dist[j]);
          buckets[best[j]].push(j);
        }
    }
  return best;
}

function layout(p: MapParams, override?: number[][]) {
  const { grid: n, mapSize: size, symmetry } = p;
  const cell = size / (n - 1),
    mid = size / 2;
  const biome = biomes[p.biome as keyof typeof biomes];
  const water = biome[8];
  const rng = mulberry32(p.seed);
  const mirror = symmetry === "mirror",
    paired = symmetry !== "none";
  const flip = ({ x, y }: Point) => ({ x: size - x, y: mirror ? y : size - y });
  const first = { x: p.spawnInset, y: mirror ? mid : p.spawnInset };
  const spawns = [first, flip(first)];
  const frequency = 1 + Math.floor(rng() * 2),
    sign = rng() < 0.5 ? -1 : 1;
  const riverX = (y: number) =>
    mid +
    (mirror
      ? 0
      : sign *
        size *
        0.14 *
        p.riverMeander *
        Math.sin(2 * Math.PI * frequency * (y / size - 0.5)));
  const fords = Array.from(
    { length: p.riverEnabled ? p.fordCount : 0 },
    (_, i) => {
      const y = (size * (i + 1)) / (p.fordCount + 1);
      return { x: round(riverX(y)), y, width: p.fordWidth };
    },
  );
  const hills = Array.from({ length: p.hillCount }, () => [
    rng(),
    rng(),
    0.02 + rng() * 0.08,
  ]);
  function terrain(x: number, y: number) {
    const u = x / size,
      v = y / size,
      r = Math.hypot(u - 0.5, v - 0.5) * 2;
    let h = 0;
    for (const [a, b, width] of hills)
      h += Math.exp(-((u - a) ** 2 + (v - b) ** 2) / width);
    h /= Math.max(1, Math.sqrt(hills.length));
    switch (p.terrainForm) {
      case "plain":
        return h * 0.12;
      case "mountain":
        return h * h + 1 - r;
      case "canyon":
        return 0.25 * h + clamp(Math.abs(u - 0.5) * 6);
      case "island":
        return 0.3 * h + 1 - r;
      case "volcano":
        return 0.2 * h + Math.exp(-((r - 0.35) ** 2) / 0.04);
      case "basin":
        return 0.2 * h + r * r * 0.6;
      case "plateau":
        return Math.floor((h + 1 - r) * 4) / 4;
      case "dunes":
        return 0.3 * h + 0.24 * Math.sin(32 * u + 4 * Math.cos(10 * v));
      default:
        return h;
    }
  }
  const point = (i: number) => ({
    x: (i % n) * cell,
    y: Math.floor(i / n) * cell,
  });
  const index = ({ x, y }: Point) =>
    Math.round(y / cell) * n + Math.round(x / cell);
  const bank = (q: Point) =>
    p.riverEnabled ? Math.abs(q.x - riverX(q.y)) - p.riverWidth / 2 : Infinity;
  // Rasterize even a sub-cell river so a coarse grid cannot open a dry route.
  const riverCell = (q: Point) =>
    bank(q) <= Math.max(0, (cell - p.riverWidth) / 2) + 1e-8;
  const crossing = (q: Point) =>
    fords.some((f) => Math.abs(q.y - f.y) <= f.width / 2);
  const spawnDistance = (q: Point) =>
    Math.min(...spawns.map((s) => distance(q, s)));
  const border = ({ x, y }: Point) => Math.min(x, y, size - x, size - y);
  const heights =
    override?.flat() ??
    Array.from({ length: n * n }, (_, i) => {
      const q = point(i),
        other = flip(q);
      const shape = paired
        ? (terrain(q.x, q.y) + terrain(other.x, other.y)) / 2
        : terrain(q.x, q.y);
      const flat = clamp((spawnDistance(q) / p.spawnFlatRadius - 0.6) * 2.5);
      const edge = bank(q);
      let h =
        water +
        0.65 +
        Math.max(0, shape) * p.heightAmplitude * flat * clamp(edge / 14);
      if (riverCell(q)) h = water - (crossing(q) ? 0.12 : 1.4);
      if (p.cliffBorder) h += Math.max(0, 6 - border(q)) * 0.9;
      return round(h);
    });
  const blocked = heights.map((h, i) => {
    const q = point(i);
    return Number(
      (p.cliffBorder && border(q) < 6) ||
        (riverCell(q) && !crossing(q)) ||
        [i - n, i + n, i % n ? i - 1 : -1, i % n < n - 1 ? i + 1 : -1].some(
          (j) => Math.abs(h - heights[j]) > cell * 0.85,
        ),
    );
  });
  const paths = navigation(blocked, n, index(first));
  const width = round(paths[index(spawns[1])] * cell * 2);
  const resources: (Point & { neutral: boolean })[] = [];
  const occupied = new Set<number>();
  function sample(count: number, neutral: boolean) {
    for (let tries = 0; count > 0 && tries < 2000; tries++) {
      const y = rng() * size;
      const q = {
        x: neutral ? riverX(y) + p.riverWidth / 2 + 8 : rng() * size,
        y,
      };
      const pair = paired && count >= 2 ? [q, flip(q)] : [q];
      if (
        pair.some(
          (a) =>
            border(a) < 7 ||
            bank(a) < 3 ||
            spawnDistance(a) < p.clearRadius ||
            blocked[index(a)] ||
            occupied.has(index(a)),
        )
      )
        continue;
      for (const a of pair) {
        occupied.add(index(a));
        resources.push({ x: round(a.x), y: round(a.y), neutral });
        count--;
      }
    }
  }
  sample(Math.max(0, p.resourceNodeCount - p.neutralNodeCount), false);
  sample(Math.min(p.resourceNodeCount, p.neutralNodeCount), true);
  const objects: import("./commands").Item[] = [];
  for (const [subtype, density] of [
    ["tree", p.treeDensity * biome[5]],
    ["rock", p.rockDensity * biome[6]],
    ["crystal", p.crystalDensity * biome[7]],
  ] as const) {
    const count = Math.round((size * size * density) / 110 / (paired ? 2 : 1));
    for (let i = 0; i < count; i++) {
      const q = point(Math.floor(rng() * n * n));
      const pair = paired ? [q, flip(q)] : [q];
      if (
        pair.some(
          (a) =>
            border(a) < 5 ||
            bank(a) < 3 ||
            spawnDistance(a) < p.clearRadius ||
            blocked[index(a)] ||
            occupied.has(index(a)),
        )
      )
        continue;
      const scale = 0.65 + rng() * 0.75,
        rotDeg = rng() * 360;
      const params =
        subtype === "rock"
          ? { seed: p.seed, radius: 1.7, palette: { stone: "#85817b" } }
          : defaults(registry[subtype].params);
      params.seed = p.seed;
      if (subtype === "tree")
        Object.assign(params, {
          height: 7,
          canopyR: 2,
          canopyBlobs: 4,
          palette: { ...params.palette, leaf: biome[4] },
        });
      if (subtype === "crystal")
        Object.assign(params, { height: 4, stemCount: 4, stemR: 0.35 });
      for (const a of pair) {
        if (occupied.has(index(a))) continue;
        occupied.add(index(a));
        objects.push({
          id: "scatter_" + objects.length,
          source: "scatter",
          category: subtype === "rock" ? "prop" : "flora",
          subtype,
          params,
          transform: {
            ...a,
            z: heights[index(a)],
            scale,
            rotDeg: a === q ? rotDeg : mirror ? -rotDeg : rotDeg + 180,
          },
        });
      }
    }
  }
  const rows = (values: number[]) =>
    Array.from({ length: n }, (_, i) => values.slice(i * n, i * n + n));
  const river = {
    points: p.riverEnabled
      ? Array.from({ length: n }, (_, j) => [
          round(riverX(j * cell)),
          round(j * cell),
        ])
      : [],
    width: p.riverWidth,
  };
  const terrainData = {
    heightmap: rows(heights),
    obstacleGrid: rows(blocked),
    river,
    fords,
    resources,
    spawns,
  };
  const error = paired
    ? Math.max(
        ...heights.map((h, i) => Math.abs(h - heights[index(flip(point(i)))])),
      )
    : 0;
  const flatness = Math.max(
    ...spawns.map((s) => {
      const samples = heights.filter(
        (_, i) => distance(point(i), s) <= p.spawnFlatRadius * 0.5,
      );
      return samples.length
        ? Math.max(...samples) - Math.min(...samples)
        : Infinity;
    }),
  );
  const tris = 2 * (n - 1) ** 2;
  const gates = {
    對稱: error < 0.6,
    出生連通: width > 0,
    路徑淨寬: width >= p.minPathWidth * 0.6,
    資源可達:
      resources.length === p.resourceNodeCount &&
      resources.filter((r) => r.neutral).length === p.neutralNodeCount &&
      resources.every((r) => paths[index(r)] > 0),
    出生平坦: flatness < 0.6,
    地形面數: tris <= p.terrainTrisMax,
    散佈數: objects.length <= p.scatterMax,
  };
  return {
    params: p,
    terrain: { ...terrainData, surfaceWeights: [] as number[][][] },
    objects,
    gates,
    width,
    error,
    flatness,
    tris,
    water,
  };
}
export function hash(data: unknown) {
  const json = JSON.stringify(data);
  let h = 2166136261;
  for (let i = 0; i < json.length; i++)
    h = Math.imul(h ^ json.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, "0");
}
export function generateMap(params: MapParams, heights?: number[][]) {
  const result = layout(params, heights);
  const digest = hash(result);
  return {
    ...result,
    digest,
    gates: { ...result.gates, 重現: digest === hash(layout(params, heights)) },
  };
}
export type World = ReturnType<typeof generateMap>;
