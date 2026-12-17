import { it, expect } from "vitest";
import { generateMap, initialMap } from "./map";
it("reproduces three distinct playable maps", () => {
  const hashes = new Set();
  for (const seed of [1001, 1002, 1003]) {
    const world = generateMap({ ...initialMap, seed });
    const { digest, width, error, flatness, tris, gates, objects } = world;
    console.log({
      seed,
      digest,
      width,
      error,
      flatness,
      tris,
      count: objects.length,
      gates,
    });
    expect(Object.values(gates).every(Boolean)).toBe(true);
    expect(world).toEqual(generateMap({ ...initialMap, seed }));
    hashes.add(digest);
  }
  expect(hashes.size).toBe(3);
});
it("detects blocked crossings and over-budget terrain", () => {
  const world = generateMap({
    ...initialMap,
    fordCount: 0,
    grid: 161,
    scatterMax: 1,
  });
  expect(world.gates.出生連通).toBe(false);
  expect(world.gates.地形面數).toBe(false);
  expect(world.gates.散佈數).toBe(false);
});
it("handles mirror symmetry and disabled river for every landform", () => {
  for (const terrainForm of [
    "plain",
    "hills",
    "mountain",
    "canyon",
    "island",
    "volcano",
    "basin",
    "plateau",
    "dunes",
  ]) {
    const w = generateMap({
      ...initialMap,
      terrainForm,
      symmetry: "mirror",
      riverEnabled: false,
      grid: 64,
    });
    expect(w.terrain.river.points).toHaveLength(0);
    expect(w.terrain.fords).toHaveLength(0);
    expect(w.error).toBe(0);
    expect(w.objects.every((o) => Number.isFinite(o.transform.z))).toBe(true);
  }
});
it("blocks a narrow river on a coarse even grid", () => {
  const w = generateMap({
    ...initialMap,
    mapSize: 400,
    grid: 50,
    riverWidth: 4,
    riverMeander: 0,
    fordCount: 0,
  });
  expect(w.width).toBe(0);
});
