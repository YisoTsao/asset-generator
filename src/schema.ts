export type Params = {
  palette: Record<string, string>;
  seed: number;
  trisMax: number;
  materialsMax: number;
  [key: string]: unknown;
};
export interface ParamDef {
  key: string;
  label: string;
  type: "number" | "int" | "bool" | "enum" | "color" | "palette";
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  default: unknown;
  layer: "form" | "style" | "seed" | "budget";
  group: string;
}
export const names: Record<string, string> = {
  house: "住宅",
  external: "外部模型",
  tree: "闊葉樹",
  pine: "松樹",
  crystal: "水晶",
  mushroom: "蘑菇",
  grass: "草叢",
  bush: "灌木",
  flower: "花叢",
  gable: "雙坡頂",
  hip: "四坡頂",
  flat: "平頂",
  wall: "牆面",
  roof: "屋頂",
  trim: "飾框",
  door: "門板",
  glass: "玻璃",
  glassLit: "亮窗",
  leaf: "葉片",
  leafDark: "深葉",
  trunk: "枝幹",
  rock: "岩石",
  crystalDark: "深晶",
};
const field = (
  key: string,
  label: string,
  value: unknown,
  type: ParamDef["type"],
  layer: ParamDef["layer"] = "form",
): ParamDef => ({
  key,
  label,
  type,
  layer,
  default: value,
  group: { form: "造型", style: "材質", seed: "種子", budget: "預算" }[layer],
});
function range(
  key: string,
  label: string,
  value: number,
  min: number,
  max: number,
  step = 1,
  layer: ParamDef["layer"] = "form",
): ParamDef {
  return {
    ...field(key, label, value, step === 1 ? "int" : "number", layer),
    min,
    max,
    step,
  };
}
function common(trisMax: number, materialsMax: number) {
  return [
    range("seed", "隨機種子", 42, 0, 2147483647, 1, "seed"),
    range("trisMax", "三角面上限", trisMax, 1, trisMax, 1, "budget"),
    range(
      "materialsMax",
      "材質上限",
      materialsMax,
      1,
      materialsMax,
      1,
      "budget",
    ),
  ];
}
export const building = [
  range("floors", "樓層", 2, 1, 8),
  {
    ...field("roofType", "屋頂形式", "gable", "enum"),
    options: ["gable", "hip", "flat"],
  },
  range("width", "寬度", 8, 4, 16, 0.1),
  range("depth", "深度", 6, 4, 16, 0.1),
  range("floorHeight", "層高", 3, 2.6, 4, 0.1),
  range("roofHeight", "屋頂高度", 2, 0, 5, 0.1),
  range("roofOverhang", "出簷", 0.5, 0, 1.2, 0.1),
  field("chimney", "煙囪", true, "bool"),
  range("doorWidth", "門寬", 1.4, 0.9, 2, 0.1),
  range("windowCols", "窗列", 3, 1, 6),
  range("windowW", "窗寬", 1.2, 0.3, 3, 0.1),
  range("windowH", "窗高", 1.4, 0.4, 2.4, 0.1),
  field("balcony", "陽台", true, "bool"),
  field("awning", "遮雨棚", true, "bool"),
  range("litWindowRatio", "亮窗比例", 0.45, 0, 1, 0.05, "style"),
  field(
    "palette",
    "色票",
    {
      wall: "#f2d7ac",
      roof: "#bd5341",
      trim: "#694335",
      door: "#287876",
      glass: "#36546a",
      glassLit: "#ffce70",
    },
    "palette",
    "style",
  ),
  ...common(5000, 6),
];
export const species = [
  "tree",
  "pine",
  "crystal",
  "mushroom",
  "grass",
  "bush",
  "flower",
];
export function flora(subtype: string) {
  const tree = ["tree", "pine", "bush"].includes(subtype);
  const palette =
    subtype === "crystal"
      ? { crystal: "#6bdeff", crystalDark: "#716edb", rock: "#606577" }
      : { trunk: "#9a623e", leaf: "#83bc66", leafDark: "#347e63" };
  return [
    range("height", "高度", 5, 0.5, 9, 0.1),
    range("canopyBlobs", "樹冠數", 6, 1, 12),
    range("canopyR", "樹冠半徑", 1.4, 0.2, 3, 0.1),
    range("trunkR", "樹幹半徑", 0.25, 0.05, 0.8, 0.05),
    range("branchCount", "分枝數", 4, 0, 8),
    range("stemCount", "莖數", 6, 1, 16),
    range("stemR", "莖半徑", 0.15, 0.05, 0.6, 0.05),
    range("spreadR", "散布半徑", 1.5, 0, 4, 0.1),
    range("leanDeg", "傾斜角", 6, 0, 30),
    range("glowIntensity", "發光強度", 0, 0, 2, 0.1, "style"),
    field("palette", "色票", palette, "palette", "style"),
    ...common(2000, 4),
  ].filter(({ key }) => {
    if (["canopyBlobs", "branchCount", "trunkR"].includes(key)) return tree;
    if (["stemCount", "stemR", "spreadR"].includes(key)) return !tree;
    if (key === "canopyR")
      return tree || subtype === "flower" || subtype === "mushroom";
    return true;
  });
}
export function defaults(fields: ParamDef[]) {
  return structuredClone(
    Object.fromEntries(fields.map((f) => [f.key, f.default])),
  ) as Params;
}
export function validate(fields: ParamDef[], p: Params) {
  for (const f of fields) {
    const v = p[f.key];
    let valid = false;
    switch (f.type) {
      case "bool":
        valid = typeof v === "boolean";
        break;
      case "enum":
        valid = typeof v === "string" && !!f.options?.includes(v);
        break;
      case "palette":
        valid =
          !!v &&
          typeof v === "object" &&
          Object.keys(f.default as object).every((k) =>
            /^#[0-9a-f]{6}$/i.test(p.palette[k]),
          );
        break;
      case "color":
        valid = typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
        break;
      default:
        valid =
          typeof v === "number" &&
          v >= f.min! &&
          v <= f.max! &&
          (f.type !== "int" || Number.isInteger(v));
    }
    if (!valid) throw new Error("參數錯誤：" + f.label);
  }
}

export const props = ["crate", "barrel", "lamp", "rock", "fence", "sign"];
Object.assign(names, {
  crate: "木箱",
  barrel: "木桶",
  lamp: "路燈",
  rock: "岩石",
  fence: "圍欄",
  sign: "路牌",
  car: "汽車",
  human: "人物",
  wood: "木材",
  metal: "金屬",
  glow: "光源",
  paint: "車漆",
  tire: "輪胎",
  hub: "輪圈",
  light: "車燈",
  tail: "尾燈",
  none: "無",
  short: "短髮",
  long: "長髮",
  hat: "帽子",
  helmet: "頭盔",
  casual: "休閒",
  armor: "鎧甲",
  robe: "長袍",
  worker: "工裝",
  stand: "站立",
  walk: "走路",
  wave: "揮手",
  sit: "坐姿",
});
const option = (key: string, label: string, options: string[]) => ({
  ...field(key, label, options[0], "enum"),
  options,
});
export function extraFields(type: string) {
  if (type === "human")
    return [
      option("pose", "姿勢", ["stand", "walk", "wave", "sit"]),
      option("hairStyle", "髮型", ["short", "long", "none", "hat", "helmet"]),
      option("outfitStyle", "服裝", ["casual", "armor", "robe", "worker"]),
      range("height", "身高", 1.75, 1.4, 2.1, 0.01),
      range("bodyBuild", "體格", 1, 0.7, 1.4, 0.05),
      range("headScale", "頭部比例", 1, 0.8, 1.3, 0.05),
      range("armAngle", "手臂角度", 0, -80, 80),
      range("legAngle", "腿部角度", 0, -60, 60),
      ...Object.entries({
        hairColor: ["髮色", "#472c25"],
        skinTone: ["膚色", "#eeb684"],
        topColor: ["上衣", "#208984"],
        bottomColor: ["下身", "#345177"],
        shoeColor: ["鞋子", "#493737"],
      }).map(([k, [label, value]]) => field(k, label, value, "color", "style")),
      ...common(3000, 8),
    ];
  if (type === "car")
    return [
      range("length", "車長", 4.5, 2.5, 7, 0.1),
      range("width", "車寬", 1.9, 1.4, 2.6, 0.1),
      range("bodyHeight", "車身高度", 0.75, 0.4, 1.4, 0.05),
      range("wheelR", "輪胎半徑", 0.42, 0.2, 0.6, 0.01),
      range("cabinRatio", "座艙比例", 0.53, 0.3, 0.7, 0.01),
      range("cabinOffset", "座艙偏移", -0.04, -0.14, 0.14, 0.01),
      field("spoiler", "尾翼", true, "bool"),
      field(
        "palette",
        "色票",
        {
          paint: "#d84833",
          glass: "#284862",
          tire: "#212832",
          hub: "#aec2ce",
          trim: "#efb448",
          light: "#fff2ad",
          tail: "#ad132e",
        },
        "palette",
        "style",
      ),
      ...common(5000, 8),
    ];
  return [
    range("size", "尺寸", 1, 0.3, 3, 0.1),
    ...(["lamp", "fence"].includes(type)
      ? [range("height", "高度", type === "lamp" ? 4 : 1.4, 0.8, 7, 0.1)]
      : []),
    ...(type === "fence" ? [range("count", "段數", 4, 1, 16)] : []),
    field(
      "palette",
      "色票",
      {
        wood: "#b57844",
        metal: type === "rock" ? "#788493" : "#344652",
        glow: "#ffda76",
      },
      "palette",
      "style",
    ),
    ...common(1500, 4),
  ];
}
