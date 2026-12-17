import { type Snapshot, type Item } from "./commands";
import { generateMap, initialMap, biomes, hash, type MapParams } from "./map";
import { registry } from "./generator";
import { defaults, validate } from "./schema";

export function encode(s: Snapshot) {
  const { mapSize, riverEnabled, riverWidth, riverMeander, ...params } =
    s.world.params;
  const terrain = s.world.terrain;
  const surfaceWeights = terrain.surfaceWeights.length
    ? terrain.surfaceWeights
    : terrain.heightmap.map((row) => row.map(() => [0, 0, 0, 0, 0]));
  const files = new Set(
    s.items
      .filter((o) => o.subtype === "external")
      .map((o) => String("fileName" in o.params ? o.params.fileName : "")),
  );
  return JSON.stringify({
    version: 2,
    map: {
      ...params,
      size: mapSize,
      river: {
        enabled: riverEnabled,
        width: riverWidth,
        meander: riverMeander,
      },
    },
    terrain: { ...terrain, surfaceWeights },
    environment: s.environment,
    objects: s.items,
    imports: Array.from(files, (fileName, i) => ({
      id: "imp_" + (i + 1),
      fileName,
    })),
  });
}
function check(valid: unknown, label: string): asserts valid {
  if (!valid) throw Error("地圖資料錯誤：" + label);
}
function between(v: number, min: number, max: number) {
  return Number.isFinite(v) && v >= min && v <= max;
}
export function decode(text: string): Snapshot {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw Error("檔案不是有效的 JSON");
  }
  check(data?.version === 2, "需要 map.json v2，舊版請先轉換");
  check(
    data.map?.river &&
      data.terrain &&
      data.environment &&
      Array.isArray(data.objects) &&
      Array.isArray(data.imports),
    "缺少必要欄位",
  );
  const { size, river, ...rest } = data.map;
  const params: MapParams = {
    ...initialMap,
    ...rest,
    mapSize: size,
    riverEnabled: river.enabled,
    riverWidth: river.width,
    riverMeander: river.meander,
  };
  const n = params.grid;
  check(
    Number.isInteger(n) &&
      between(n, 49, 161) &&
      between(size, 80, 400) &&
      Object.hasOwn(biomes, params.biome),
    "網格、尺寸或生態系",
  );
  for (const k of Object.keys(initialMap) as (keyof MapParams)[]) {
    const v = params[k];
    check(
      typeof v === typeof initialMap[k] &&
        (typeof v !== "number" || between(v, 0, 2147483647)),
      k,
    );
  }
  check(
    params.hillCount <= 14 &&
      params.fordCount <= 4 &&
      params.resourceNodeCount <= 60 &&
      params.neutralNodeCount <= 60 &&
      params.spawnFlatRadius > 0 &&
      ["treeDensity", "rockDensity", "crystalDensity"].every(
        (k) => params[k as "treeDensity"] <= 1,
      ),
    "地圖參數超出範圍",
  );
  check(
    ["none", "rotational_180", "mirror"].includes(params.symmetry) &&
      [
        "plain",
        "hills",
        "mountain",
        "canyon",
        "island",
        "volcano",
        "basin",
        "plateau",
        "dunes",
      ].includes(params.terrainForm),
    "地形類型",
  );
  const terrain = data.terrain;
  for (const key of ["heightmap", "surfaceWeights", "obstacleGrid"]) {
    const rows = terrain[key];
    check(
      Array.isArray(rows) &&
        rows.length === n &&
        rows.every(
          (row) =>
            Array.isArray(row) &&
            row.length === n &&
            row.every((v) =>
              key === "surfaceWeights"
                ? Array.isArray(v) &&
                  v.length === 5 &&
                  v.every((w) => between(w, 0, 1))
                : key === "heightmap"
                  ? between(v, -10000, 10000)
                  : v === 0 || v === 1,
            ),
        ),
      key,
    );
  }
  check(
    Array.isArray(terrain.river?.points) &&
      terrain.river.points.length === (params.riverEnabled ? n : 0) &&
      terrain.river.points.every(
        (a: number[]) =>
          Array.isArray(a) && a.length === 2 && a.every(Number.isFinite),
      ),
    "河道",
  );
  for (const key of ["spawns", "resources", "fords"])
    check(
      Array.isArray(terrain[key]) &&
        terrain[key].every(
          (q: { x: number; y: number }) =>
            between(q.x, 0, size) && between(q.y, 0, size),
        ),
      key,
    );
  check(
    terrain.spawns.length === 2 &&
      terrain.fords.every((q: { width: number }) => between(q.width, 1, 400)),
    "出生點或淺灘",
  );
  const environment = data.environment;
  check(
    between(environment.timeOfDay, 0, 1) &&
      between(environment.fog, 0, 1) &&
      typeof environment.shadows === "boolean" &&
      ["clear", "rain", "snow"].includes(environment.weather),
    "環境",
  );
  const ids = new Set<string>();
  const items: Item[] = data.objects;
  for (const item of items) {
    const { id, params: p, subtype, source, transform: t } = item;
    check(
      typeof id === "string" &&
        id &&
        !ids.has(id) &&
        ["scatter", "brush", "village", "manual", "import"].includes(source),
      "物件識別碼或來源",
    );
    ids.add(id);
    check(
      t &&
        between(t.x, 0, size) &&
        between(t.y, 0, size) &&
        Number.isFinite(t.z) &&
        Number.isFinite(t.rotDeg) &&
        between(t.scale, 0.001, 1000),
      "座標或縮放",
    );
    check(p && typeof p === "object", "物件參數");
    if (subtype === "external") {
      check(
        "fileName" in p &&
          typeof p.fileName === "string" &&
          data.imports.some(
            (v: { fileName: string }) => v.fileName === p.fileName,
          ),
        "外部檔案",
      );
    } else if (subtype === "rock" && "radius" in p)
      check(between(Number(p.radius), 0.1, 10) && p.palette?.stone, "岩石");
    else {
      check(Object.hasOwn(registry, subtype) && !("radius" in p), "未知模型");
      const fields = registry[subtype].params;
      const full = { ...defaults(fields), ...p };
      validate(fields, full);
      if (fields.some((f) => !(f.key in p))) item.params = full;
    }
  }
  const world = generateMap(params, terrain.heightmap);
  world.terrain = terrain;
  world.objects = items.filter((o) => ["scatter", "brush"].includes(o.source));
  world.gates.散佈數 = world.objects.length <= params.scatterMax;
  world.digest = hash(data);
  return { world, items, environment, selected: [], hidden: [], locked: [] };
}
