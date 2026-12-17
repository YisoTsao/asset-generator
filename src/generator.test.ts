import { it, expect } from "vitest";
import { Box3, Mesh, Group } from "three";
import { registry, stats, dispose } from "./generator";
import { defaults } from "./schema";
function snapshot(g: Group) {
  const box = new Box3().setFromObject(g, true);
  expect(box.min.y).toBeCloseTo(0, 5);
  return {
    box,
    counts: stats(g),
    parts: (g.children as Mesh[]).map((m) => [
      m.name,
      m.matrixWorld.elements,
      m.geometry.attributes.position.array,
      m.geometry.index?.array,
      (m.material as { name: string }).name,
    ]),
  };
}
for (const [id, def] of Object.entries(registry)) {
  it(id + " deterministic and bounded", () => {
    const params = defaults(def.params);
    const a = def.generate(params),
      b = def.generate(JSON.parse(JSON.stringify(params)));
    expect(snapshot(a)).toEqual(snapshot(b));
    dispose(a);
    dispose(b);
    for (const bound of ["min", "max"] as const) {
      for (const roofType of id === "house" ? ["gable", "hip", "flat"] : [""]) {
        const p = defaults(def.params);
        if (roofType) p.roofType = roofType;
        for (const f of def.params)
          if (f.layer !== "budget" && f[bound] !== undefined)
            p[f.key] = f[bound];
        const g = def.generate(p);
        const { counts } = snapshot(g);
        expect(counts.tris).toBeLessThanOrEqual(def.budget.trisMax);
        expect(counts.materials).toBeLessThanOrEqual(def.budget.materialsMax);
        dispose(g);
      }
    }
    expect(() => def.generate({ ...params, seed: NaN })).toThrow();
  });
}
