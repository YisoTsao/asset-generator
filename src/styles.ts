import { type Params } from "./schema";
import { useScene, commit, editable, type Item } from "./commands";
import { hash } from "./map";

export const looks = ["中世紀", "科幻", "賽博龐克", "粉彩"];
const swatches = [
  ["#ead5a4", "#934636", "#523731", "#c28145", "#42654c", "#ffcf66"],
  ["#d5e2e9", "#377eac", "#22364d", "#e5eff5", "#4fabb6", "#86fbff"],
  ["#49446a", "#c33787", "#201b36", "#8b56ce", "#305582", "#1cf5db"],
  ["#fff0cd", "#f69990", "#82658d", "#ffcab8", "#80cfc0", "#fff79c"],
];
export function styleParams(id: string, p: Params, i: number): Params {
  const [base, accent, trim, detail, tint, glow] = swatches[i];
  const palette = { ...p.palette };
  const next: Params = { ...p, palette };
  if (id === "house") {
    Object.assign(palette, {
      wall: base,
      roof: accent,
      trim,
      door: detail,
      glass: tint,
      glassLit: glow,
    });
    Object.assign(next, {
      roofType: ["gable", "flat", "flat", "hip"][i],
      roofHeight: [3.4, 0.5, 0.9, 1.7][i],
      roofOverhang: [0.9, 0.15, 1.1, 0.55][i],
      windowCols: [2, 5, 6, 4][i],
      chimney: i === 0,
      awning: i !== 1,
      balcony: i !== 0,
      litWindowRatio: [0.35, 0.6, 0.95, 0.45][i],
    });
  } else if (id === "car") {
    Object.assign(palette, {
      paint: accent,
      glass: tint,
      trim: detail,
      tire: trim,
      light: glow,
      hub: base,
    });
    Object.assign(next, {
      cabinRatio: [0.42, 0.65, 0.37, 0.59][i],
      spoiler: i === 2,
      wheelR: [0.5, 0.31, 0.46, 0.38][i],
    });
  } else if (id === "human") {
    Object.assign(next, {
      outfitStyle: ["robe", "armor", "worker", "casual"][i],
      hairStyle: ["long", "helmet", "short", "hat"][i],
      topColor: accent,
      bottomColor: tint,
      shoeColor: trim,
    });
  } else if ("wood" in palette) {
    Object.assign(palette, { wood: detail, metal: trim, glow });
    next.size = [1.2, 0.85, 1.1, 0.95][i];
  } else {
    if ("leaf" in palette)
      Object.assign(palette, {
        trunk: trim,
        leaf: tint,
        leafDark: i === 0 ? "#274833" : accent,
      });
    else
      Object.assign(palette, {
        rock: trim,
        crystal: glow,
        crystalDark: accent,
      });
    if ("canopyBlobs" in next)
      Object.assign(next, {
        canopyBlobs: [7, 3, 9, 5][i],
        leanDeg: [12, 0, 18, 5][i],
        canopyR: [1.5, 0.95, 1.15, 1.8][i],
      });
    else
      Object.assign(next, {
        stemCount: [5, 3, 11, 8][i],
        leanDeg: [8, 0, 22, 4][i],
      });
  }
  return next;
}
export function styleScene(i: number) {
  const s = useScene.getState().current;
  const items = s.items.map((o): Item => {
    if (
      o.subtype === "external" ||
      !editable(o) ||
      (s.selected.length && !s.selected.includes(o.id))
    )
      return o;
    const params =
      "radius" in o.params
        ? {
            seed: o.params.seed,
            radius: [1.9, 1.2, 2.2, 1.5][i],
            palette: { stone: swatches[i][2] },
          }
        : styleParams(o.subtype, o.params, i);
    return { ...o, params, source: s.selected.length ? "manual" : o.source };
  });
  const objects = items.filter((o) => ["scatter", "brush"].includes(o.source));
  commit({
    items,
    world: {
      ...s.world,
      objects,
      digest: hash([s.world.params, s.world.terrain, items]),
    },
  });
}
