import { it, expect } from "vitest";
import { stroke, biomeChange, village } from "./brush";
import { encode, decode } from "./project";
import { useScene, commit, historyStep } from "./commands";
it("forest, desert, raise and three undos", () => {
  const scene = () => useScene.getState().current;
  const initial = encode(scene());
  const path = [
    { x: 64, y: 110 },
    { x: 69, y: 110 },
  ];
  const forest = stroke(scene(), path);
  expect(forest.items.length).toBeGreaterThan(scene().items.length);
  commit(forest);
  biomeChange("desert");
  expect(scene().world.params.biome).toBe("desert");
  const before = scene().world.terrain.heightmap;
  commit(stroke(scene(), path, "raise"));
  expect(scene().world.terrain.heightmap).not.toEqual(before);
  const saved = encode(scene());
  expect(decode(saved).items).toEqual(scene().items);
  expect(decode(saved).world.objects.length).toBe(scene().world.objects.length);
  console.log("instances", scene().world.objects.length);
  for (let i = 0; i < 3; i++) historyStep();
  expect(encode(scene())).toBe(initial);
});
it("applies terrain tools, independent paint, roads and a village", () => {
  const scene = () => useScene.getState().current;
  const path = [
    { x: 42, y: 88 },
    { x: 43, y: 89 },
  ];
  const initial = scene();
  for (const mode of [
    "raise",
    "lower",
    "smooth",
    "flatten",
    "terrace",
    "noise",
    "road",
  ]) {
    const next = stroke(initial, path, mode);
    expect(next.world.terrain.heightmap).not.toEqual(
      initial.world.terrain.heightmap,
    );
    expect(next.items.every((o) => Number.isFinite(o.transform.z))).toBe(true);
  }
  const painted = stroke(initial, path, "paint");
  expect(painted.world.terrain.surfaceWeights.flat(2).some((v) => v > 0)).toBe(
    true,
  );
  expect(painted.world.terrain.heightmap).toEqual(
    initial.world.terrain.heightmap,
  );
  village();
  expect(scene().items.filter((o) => o.source === "village")).toHaveLength(4);
  expect(encode(decode(encode(scene())))).toEqual(encode(scene()));
  historyStep();
});
