import { it, expect } from "vitest";
import {
  action,
  changeSelected,
  select,
  startGesture,
  finishGesture,
  useScene,
  grounded,
} from "./commands";
it("restores source and parameters after one multi-update gesture, then branches", () => {
  const original = useScene.getState().current.items[0];
  select([original.id]);
  startGesture();
  action("q");
  action("q");
  finishGesture();
  expect(useScene.getState().current.items[0].source).toBe("manual");
  action("z");
  expect(useScene.getState().current.items[0]).toBe(original);
  changeSelected((o) => ({ ...o, transform: { ...o.transform, scale: 2 } }));
  expect(useScene.getState().future).toHaveLength(0);
});
it("matches terrain vertices and the plane diagonal at arbitrary positions", () => {
  const { world } = useScene.getState().current;
  const cell = world.params.mapSize / (world.params.grid - 1);
  const h = world.terrain.heightmap;
  expect(grounded(cell, 0).z).toBe(h[0][1]);
  expect(grounded(cell / 2, cell / 2).z).toBeCloseTo((h[0][0] + h[1][1]) / 2);
});
