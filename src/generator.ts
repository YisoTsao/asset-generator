import * as T from "three";
import {
  props,
  extraFields,
  building,
  flora,
  species,
  validate,
  type Params,
} from "./schema";

export function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Shape = "box" | "ball" | "cone" | "rod" | "roof";
export function paint(group: T.Group, p: Params) {
  const paints = new Map<string, T.MeshStandardMaterial>();
  for (const part of group.children as T.Mesh<
    T.BufferGeometry,
    T.MeshStandardMaterial
  >[]) {
    const key = part.material.name;
    if (paints.has(key)) continue;
    const material = part.material as T.MeshStandardMaterial;
    material.color.set(String(p.palette?.[key] ?? p[key]));
    if (key !== "rock" && key !== "trunk") {
      material.emissive.copy(material.color);
      material.emissiveIntensity = Number(p.glowIntensity ?? 0);
    }
    paints.set(key, material);
  }
}
function generate(subtype: string, p: Params, rng: () => number) {
  const group = new T.Group();
  group.name = subtype;
  const shapes = new Map<Shape, T.BufferGeometry>();
  const paints = new Map<string, T.MeshStandardMaterial>();
  function part(
    name: string,
    key: string,
    shape: Shape,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    if (!shapes.has(shape)) {
      let geo: T.BufferGeometry;
      switch (shape) {
        case "ball":
          geo = new T.IcosahedronGeometry(0.5);
          break;
        case "rod":
          geo = new T.CylinderGeometry(0.42, 0.5, 1, 6);
          break;
        case "cone":
          geo = new T.ConeGeometry(0.5, 1, 6);
          break;
        case "roof": {
          geo = new T.BoxGeometry();
          const pos = geo.attributes.position;
          for (let i = 0; i < pos.count; i++)
            if (pos.getY(i) > 0) {
              pos.setX(i, 0);
              if (p.roofType === "hip") pos.setZ(i, pos.getZ(i) * 0.55);
            }
          geo.computeVertexNormals();
          break;
        }
        default:
          geo = new T.BoxGeometry();
      }
      shapes.set(shape, geo);
    }
    if (!paints.has(key))
      paints.set(
        key,
        new T.MeshStandardMaterial({ name: key, flatShading: true }),
      );
    const mesh = new T.Mesh(shapes.get(shape), paints.get(key));
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  const n = (key: string) => Number(p[key]);
  if (props.includes(subtype)) {
    const size = n("size"),
      jitter = 0.88 + rng() * 0.24;
    if (subtype === "crate") {
      part("case", "wood", "box", 0, 0.5, 0, 1, 1, 1);
      for (const a of [-1, 1]) {
        part(
          "band_" + a,
          "metal",
          "box",
          0,
          0.5 + a * 0.37,
          0,
          1.04,
          0.09,
          1.04,
        );
        part(
          "brace_" + a,
          "glow",
          "box",
          0,
          0.5,
          a * 0.51,
          0.1,
          1.1,
          0.04,
        ).rotation.z = 0.76 * jitter;
      }
    } else if (subtype === "barrel") {
      part("barrel", "wood", "rod", 0, 0.65, 0, 1, 1.3, 1);
      for (const [i, y] of [0.12, 0.65 * jitter, 1.18].entries())
        part(
          "ring_" + i,
          "metal",
          "rod",
          0,
          y,
          0,
          1.06 - y * 0.12,
          0.09,
          1.06 - y * 0.12,
        );
    } else if (subtype === "lamp") {
      const h = n("height");
      part("base", "metal", "rod", 0, 0.16, 0, 0.64, 0.32, 0.64);
      part("pole", "metal", "rod", 0, h / 2, 0, 0.16, h, 0.16);
      part("lantern", "glow", "box", 0, h, 0, 0.55, 0.72 * jitter, 0.55);
      part("cap", "metal", "cone", 0, h + 0.55, 0, 0.98, 0.42, 0.98);
    } else if (subtype === "rock") {
      for (let i = 0; i < 3; i++)
        part(
          "stone_" + i,
          "metal",
          "ball",
          i * 0.4,
          0.3,
          0,
          1,
          0.65 + rng() * 0.66,
          0.9,
        ).rotation.y = rng() * 3;
    } else if (subtype === "fence") {
      const h = n("height");
      for (let i = 0; i <= n("count"); i++) {
        part("post_" + i, "wood", "box", i * 2, h / 2, 0, 0.2, h, 0.2);
        if (i)
          for (const k of [1, 2])
            part(
              "rail_" + i + "_" + k,
              "wood",
              "box",
              i * 2 - 1,
              h * k * 0.31,
              0,
              2,
              0.16 * jitter,
              0.12,
            );
      }
    } else {
      part("post", "wood", "box", 0, 1, 0, 0.16, 2, 0.16);
      part("board", "metal", "box", 0, 1.7, 0.15, 1.65, 0.6, 0.18);
      part("arrow", "glow", "box", 0, 1.7, 0.25, 1, 0.1, 0.04);
      for (const k of [-1, 1])
        part(
          "tip_" + k,
          "glow",
          "box",
          0.38,
          1.7 + k * 0.11,
          0.25,
          0.38,
          0.09,
          0.04,
        ).rotation.z = -k * 0.7 * jitter;
    }
    for (const mesh of group.children) {
      mesh.position.multiplyScalar(size);
      mesh.scale.multiplyScalar(size);
    }
  } else if (subtype === "car") {
    const l = n("length"),
      w = n("width"),
      r = n("wheelR"),
      h = n("bodyHeight"),
      z = l * n("cabinOffset"),
      roof = r + h + 0.18;
    part("body", "paint", "box", 0, r + h * 0.35, 0, w, h, l);
    part(
      "windows",
      "glass",
      "box",
      0,
      roof,
      z,
      w * 0.86,
      0.78,
      l * n("cabinRatio"),
    );
    part(
      "roof",
      "paint",
      "box",
      0,
      roof + 0.39,
      z,
      w * 0.88,
      0.12,
      l * n("cabinRatio"),
    );
    for (const a of [-1, 1]) {
      part(
        "stripe_" + a,
        "trim",
        "box",
        a * w * 0.5,
        r + h * 0.45,
        0,
        0.035,
        0.09,
        l * 0.94,
      );
      part(
        "front_" + a,
        "light",
        "box",
        a * w * 0.32,
        r + h * 0.44,
        l / 2,
        w * 0.22,
        0.16,
        0.08,
      );
      part(
        "rear_" + a,
        "tail",
        "box",
        a * w * 0.32,
        r + h * 0.44,
        -l / 2,
        w * 0.22,
        0.16,
        0.08,
      );
      for (const b of [-1, 1]) {
        const id = a + "_" + b;
        part(
          "wheel_" + id,
          "tire",
          "rod",
          a * w * 0.48,
          r,
          b * l * 0.31,
          2 * r,
          0.32,
          2 * r,
        ).rotation.z = Math.PI / 2;
        part(
          "hub_" + id,
          "hub",
          "rod",
          a * (w * 0.48 + 0.17),
          r,
          b * l * 0.31,
          r,
          0.05,
          r,
        ).rotation.z = Math.PI / 2;
      }
    }
    if (p.spoiler) {
      for (const a of [-1, 1])
        part(
          "support_" + a,
          "tire",
          "box",
          a * w * 0.28,
          roof - 0.1,
          -l * 0.43,
          0.07,
          0.55,
          0.08,
        );
      part("spoiler", "trim", "box", 0, roof + 0.17, -l * 0.43, w, 0.09, 0.32);
    }
    part(
      "hood",
      "trim",
      "box",
      0,
      r + h * 0.85,
      l * 0.38,
      0.12 + rng() * 0.24,
      0.025,
      l * 0.2,
    );
  } else if (subtype === "human") {
    const w = 0.48 * n("bodyBuild"),
      head = 0.39 * n("headScale"),
      sit = p.pose === "sit",
      walk = p.pose === "walk";
    const armor = p.outfitStyle === "armor",
      robe = p.outfitStyle === "robe";
    part("torso", "topColor", "box", 0, 1.04, 0, w, 0.6, 0.31);
    part("belt", "shoeColor", "box", 0, 0.81, 0, w + 0.02, 0.07, 0.33);
    part("head", "skinTone", "box", 0, 1.37 + head / 2, 0, head, head, head);
    if (p.hairStyle !== "none") {
      part(
        "hair",
        "hairColor",
        "box",
        0,
        1.38 + head,
        0,
        head * 1.08,
        0.12,
        head * 1.08,
      );
      if (p.hairStyle === "long")
        part(
          "hair_back",
          "hairColor",
          "box",
          0,
          1.46,
          -head * 0.5,
          head,
          0.63,
          0.09,
        );
      if (p.hairStyle === "hat")
        part("brim", "topColor", "rod", 0, 1.36 + head, 0, 0.75, 0.05, 0.75);
      if (p.hairStyle === "helmet")
        part(
          "helmet",
          "bottomColor",
          "ball",
          0,
          1.37 + head,
          0,
          head * 1.42,
          0.36,
          head * 1.42,
        );
    }
    if (robe) part("robe", "topColor", "rod", 0, 0.55, 0, w * 1.45, 0.65, 0.52);
    if (p.outfitStyle === "worker")
      part("bib", "bottomColor", "box", 0, 1, 0.16, w * 0.76, 0.36, 0.04);
    part(
      "badge",
      "shoeColor",
      "box",
      w * (rng() - 0.5) * 0.6,
      1.22,
      0.163,
      0.07,
      0.07,
      0.02,
    );
    for (const side of [-1, 1]) {
      const id = side < 0 ? "l" : "r";
      if (armor)
        part(
          "pauldron_" + id,
          "bottomColor",
          "ball",
          side * w * 0.55,
          1.3,
          0,
          0.32,
          0.24,
          0.38,
        );
      const arm = T.MathUtils.degToRad(
        n("armAngle") +
          (walk
            ? side * 32
            : p.pose === "wave" && side === 1
              ? 154
              : sit
                ? 50
                : 0),
      );
      const leg = T.MathUtils.degToRad(
        n("legAngle") + (walk ? -side * 34 : sit ? 90 : 0),
      );
      function segment(
        name: string,
        color: string,
        start: T.Vector3,
        angle: number,
        length: number,
        width: number,
        depth: number,
      ) {
        const delta = new T.Vector3(
          0,
          -Math.cos(angle) * length,
          Math.sin(angle) * length,
        );
        const mid = start.clone().addScaledVector(delta, 0.5);
        part(
          name + "_" + id,
          color,
          "box",
          mid.x,
          mid.y,
          mid.z,
          width,
          length,
          depth,
        ).rotation.x = -angle;
        return start.add(delta);
      }
      const shoulder = new T.Vector3(side * (w / 2 + 0.09), 1.3, 0);
      segment("arm_upper", "topColor", shoulder, arm, 0.29, 0.155, 0.2);
      segment("arm_fore", "skinTone", shoulder, arm, 0.245, 0.135, 0.16);
      segment("hand", "skinTone", shoulder, arm, 0.13, 0.145, 0.17);
      const hip = new T.Vector3(side * w * 0.26, 0.8, 0);
      segment("leg", "bottomColor", hip, leg, 0.36, w * 0.42, 0.24);
      segment("shin", "bottomColor", hip, sit ? 0 : leg, 0.34, w * 0.39, 0.2);
      part(
        "foot_" + id,
        "shoeColor",
        "box",
        hip.x,
        hip.y - 0.04,
        hip.z + 0.04,
        w * 0.44,
        0.15,
        0.32,
      );
    }
  } else if (subtype === "house") {
    const w = n("width"),
      d = n("depth"),
      floor = n("floorHeight"),
      h = floor * n("floors"),
      edge = n("roofOverhang");
    const rise = p.roofType === "flat" ? 0 : n("roofHeight");
    part("walls", "wall", "box", 0, h / 2, 0, w, h, d);
    part("eaves", "trim", "box", 0, h, 0, w + 2 * edge, 0.18, d + 2 * edge);
    part(
      "roof_0",
      "roof",
      rise ? "roof" : "box",
      0,
      h + 0.09 + Math.max(0.15, rise) / 2,
      0,
      w + 2 * edge,
      Math.max(0.15, rise),
      d + 2 * edge,
    );
    if (p.chimney)
      part(
        "chimney",
        "trim",
        "box",
        w * 0.27,
        h + rise * 0.5,
        -d * 0.22,
        0.58,
        rise + 1,
        0.58,
      );
    const cols = n("windowCols"),
      door = n("doorWidth");
    for (let row = 0; row < n("floors"); row++) {
      if (row)
        part(
          "belt_" + row,
          "trim",
          "box",
          0,
          row * floor,
          0,
          w + 0.12,
          0.12,
          d + 0.12,
        );
      for (let side = 0; side < 4; side++) {
        const front = side < 2,
          sign = side % 2 ? -1 : 1;
        const span = (front ? w : d) / cols;
        const width = Math.min(span * 0.68, n("windowW")),
          height = Math.min(floor * 0.7, n("windowH"));
        for (let col = 0; col < cols; col++) {
          const u = (col + 0.5 - cols / 2) * span;
          if (!row && !side && Math.abs(u) < (door + width) / 2 + 0.15)
            continue;
          const id = [row, side, col].join("_");
          const y = (row + 0.52) * floor;
          const key = rng() < n("litWindowRatio") ? "glassLit" : "glass";
          part(
            "frame_" + id,
            "trim",
            "box",
            front ? u : (sign * w) / 2,
            y,
            front ? (sign * d) / 2 : u,
            front ? width + 0.14 : 0.12,
            height + 0.14,
            front ? 0.12 : width + 0.14,
          );
          part(
            "pane_" + id,
            key,
            "box",
            front ? u : sign * (w / 2 + 0.07),
            y,
            front ? sign * (d / 2 + 0.07) : u,
            front ? width : 0.04,
            height,
            front ? 0.04 : width,
          );
        }
      }
    }
    part("door", "door", "box", 0, 1.08, d / 2, door, 2.16, 0.2);
    if (p.awning)
      part(
        "awning",
        "roof",
        "box",
        0,
        2.36,
        d / 2 + 0.45,
        door + 0.6,
        0.15,
        1,
      ).rotation.x = 0.18;
    if (p.balcony && h > floor) {
      part("deck", "trim", "box", 0, floor, d / 2 + 0.55, w * 0.58, 0.2, 1.1);
      part(
        "rail",
        "door",
        "box",
        0,
        floor + 0.48,
        d / 2 + 1.05,
        w * 0.58,
        0.8,
        0.12,
      );
    }
  } else {
    const h = n("height"),
      r = n("canopyR"),
      lean = Math.tan((n("leanDeg") * Math.PI) / 180);
    const tree = ["tree", "pine", "bush"].includes(subtype);
    const count = n(tree ? "canopyBlobs" : "stemCount");
    if (tree) {
      part(
        "trunk",
        "trunk",
        "rod",
        0,
        h * 0.3,
        0,
        n("trunkR") * 2,
        h * 0.6,
        n("trunkR") * 2,
      );
      for (let i = 0; i < n("branchCount"); i++) {
        const angle = i * 2.4;
        const branch = part(
          "branch_" + i,
          "trunk",
          "rod",
          0,
          h * (0.32 + 0.22 * rng()),
          0,
          n("trunkR"),
          h * 0.35,
          n("trunkR"),
        );
        branch.rotation.set(0, angle, 0.82, "YXZ");
      }
    }
    for (let i = 0; i < count; i++) {
      const t = i / count,
        angle = i * 2.4 + rng() * 0.5;
      const radius = i === 0 ? 0 : rng() * (tree ? r * 0.78 : n("spreadR"));
      const x = Math.cos(angle) * radius,
        z = Math.sin(angle) * radius;
      const tint = i % 3 ? "leaf" : "leafDark";
      if (tree) {
        const pine = subtype === "pine";
        const bush = subtype === "bush";
        const size = r * (pine ? 2 - t : 1 + rng() * 0.5);
        part(
          "canopy_" + i,
          tint,
          pine ? "cone" : "ball",
          x * (bush ? 1.5 : 0.55) + h * lean * 0.4,
          h *
            (pine
              ? 0.42 + t * 0.48
              : bush
                ? 0.32 + rng() * 0.18
                : 0.63 + rng() * 0.15),
          z * (bush ? 1.5 : 0.55),
          size * (bush ? 1.6 : 1),
          h * (pine ? 0.42 : bush ? 0.7 : 0.56),
          size,
        );
      } else {
        const crystal = subtype === "crystal",
          grass = subtype === "grass";
        const length = h * (0.55 + 0.45 * rng()),
          diam = n("stemR") * (crystal ? 4 : 2);
        const stem = part(
          "stem_" + i,
          crystal
            ? i % 2
              ? "crystal"
              : "crystalDark"
            : grass
              ? tint
              : "trunk",
          grass || crystal ? "cone" : "rod",
          x,
          length / 2,
          z,
          diam,
          length,
          diam,
        );
        stem.rotation.z = -Math.atan(lean);
        stem.position.y = (length * Math.cos(stem.rotation.z)) / 2;
        if (!grass && !crystal) {
          const cap = subtype === "mushroom";
          part(
            "cap_" + i,
            tint,
            cap ? "cone" : "ball",
            x + (Math.sin(-stem.rotation.z) * length) / 2,
            stem.position.y * 2,
            z,
            r,
            cap ? h * 0.25 : r * 0.6,
            r,
          );
        }
      }
    }
  }
  paint(group, p);
  const bounds = new T.Box3().setFromObject(group, true);
  const center = bounds.getCenter(new T.Vector3());
  const scale =
    subtype === "house" || props.includes(subtype) || subtype === "car"
      ? 1
      : n("height") / (bounds.max.y - bounds.min.y);
  group.scale.setScalar(scale);
  group.position.set(-center.x, -bounds.min.y, -center.z).multiplyScalar(scale);
  return group;
}
export const registry = Object.fromEntries(
  ["house", ...species, ...props, "car", "human"].map((subtype) => {
    const [id, label, subtypes, trisMax, materialsMax]: [
      string,
      string,
      string[],
      number,
      number,
    ] =
      subtype === "house"
        ? ["building", "建築", ["house"], 5000, 6]
        : species.includes(subtype)
          ? ["flora", "花草", species, 2000, 4]
          : props.includes(subtype)
            ? ["prop", "道具", props, 1500, 4]
            : subtype === "car"
              ? ["vehicle", "載具", ["car"], 5000, 8]
              : ["character", "人物", ["human"], 3000, 8];
    const params =
      id === "building"
        ? building
        : id === "flora"
          ? flora(subtype)
          : extraFields(subtype);
    return [
      subtype,
      {
        id,
        label,
        subtypes,
        params,
        budget: { trisMax, materialsMax },
        generate(p: Params, rng = mulberry32(p.seed)) {
          validate(params, p);
          return generate(subtype, p, rng);
        },
      },
    ];
  }),
);
export function stats(group: T.Group) {
  const parts = group.children as T.Mesh<
    T.BufferGeometry,
    T.MeshStandardMaterial
  >[];
  const tris = parts.reduce(
    (sum, m) =>
      sum + (m.geometry.index ?? m.geometry.attributes.position).count / 3,
    0,
  );
  return { tris, materials: new Set(parts.map((m) => m.material)).size };
}
export function dispose(group: T.Group) {
  const parts = group.children as T.Mesh<T.BufferGeometry, T.Material>[];
  new Set(parts.map((m) => m.geometry)).forEach((g) => g.dispose());
  new Set(parts.map((m) => m.material)).forEach((m) => m.dispose());
}
