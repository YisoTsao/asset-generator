import { create } from "zustand";
import { generateMap, initialMap, type World } from "./map";
import { registry } from "./generator";
import { defaults, type Params } from "./schema";

export type Item = {
  id: string;
  category: string;
  source: string;
  params: Params | { radius: number; seed: number; palette: { stone: string } };
  transform: { x: number; y: number; z: number; scale: number; rotDeg: number };
  subtype: string;
};
export type Snapshot = {
  environment: {
    timeOfDay: number;
    fog: number;
    weather: string;
    shadows: boolean;
  };
  world: World;
  items: Item[];
  selected: string[];
  hidden: string[];
  locked: string[];
};
function snapshot(world: World): Snapshot {
  return {
    environment: { timeOfDay: 0.5, fog: 0, weather: "clear", shadows: false },
    world,
    items: world.objects,
    selected: [],
    hidden: [],
    locked: [],
  };
}
export const useScene = create(() => ({
  current: snapshot(generateMap(initialMap)),
  past: [] as Snapshot[],
  future: [] as Snapshot[],
  brush: false,
  notice: "",
  placing: "",
  snap: 1,
  clipboard: [] as Item[],
  focus: "",
  gesture: null as Snapshot | null,
}));
const state = useScene.getState;
export function editable(o: Item, s = state().current) {
  return !s.hidden.includes(o.category) && !s.locked.includes(o.category);
}
export function select(ids: string[], focus = "") {
  const s = state().current;
  useScene.setState({
    current: {
      ...s,
      selected: s.items
        .filter((o) => ids.includes(o.id) && editable(o))
        .map((o) => o.id),
    },
    focus,
    brush: false,
    notice: "",
    placing: "",
  });
}
export function commit(patch: Partial<Snapshot>) {
  const { current, past, gesture } = state();
  useScene.setState({
    current: { ...current, ...patch },
    past: gesture && gesture !== current ? past : [...past.slice(-79), current],
    future: [],
    focus: "",
    gesture,
  });
}
export function startGesture() {
  useScene.setState({ gesture: state().current });
}
export function finishGesture() {
  useScene.setState({ gesture: null });
}
export function historyStep(redo = false) {
  const { past, current, future } = state();
  const target = (redo ? future : past).at(-1);
  if (target)
    useScene.setState({
      past: redo ? [...past, current] : past.slice(0, -1),
      future: redo ? future.slice(0, -1) : [...future, current],
      current: target,
      notice: "",
      placing: "",
      focus: "",
      gesture: null,
    });
}
export function regenerate(world: World) {
  finishGesture();
  commit(snapshot(world));
  useScene.setState({ placing: "" });
}
export function toggleLayer(key: "hidden" | "locked", category: string) {
  const s = state().current;
  const list = s[key];
  const next = list.includes(category)
    ? list.filter((c) => c !== category)
    : [...list, category];
  commit({
    [key]: next,
    selected: s.selected.filter(
      (id) => s.items.find((o) => o.id === id)?.category !== category,
    ),
  });
  useScene.setState({ placing: "" });
}
export function changeSelected(fn: (o: Item) => Item) {
  const s = state().current;
  if (!s.selected.length) return;
  commit({
    items: s.items.map((o) =>
      s.selected.includes(o.id) && editable(o)
        ? { ...fn(o), source: "manual" }
        : o,
    ),
  });
}
export function removeSelected() {
  const { items, selected } = state().current;
  if (selected.length)
    commit({
      items: items.filter((o) => !selected.includes(o.id)),
      selected: [],
    });
}
// Use the same diagonal as Three's PlaneGeometry, with map Y increasing north.
export function grounded(x: number, y: number, world = state().current.world) {
  const { grid, mapSize } = world.params;
  const h = world.terrain.heightmap;
  const u = (x / mapSize) * (grid - 1),
    v = (y / mapSize) * (grid - 1);
  const i = Math.min(grid - 2, Math.floor(u)),
    j = Math.min(grid - 2, Math.floor(v));
  const a = u - i,
    b = v - j;
  const z =
    (1 - Math.max(a, b)) * h[j][i] +
    Math.min(a, b) * h[j + 1][i + 1] +
    (a > b ? (a - b) * h[j][i + 1] : (b - a) * h[j + 1][i]);
  return { x, y, z };
}
export function snapped(value: number) {
  const { snap, current } = state();
  return Math.max(
    0,
    Math.min(
      current.world.params.mapSize,
      snap ? Math.round(value / snap) * snap : value,
    ),
  );
}
export function moved(items: Item[], dx: number, dy: number) {
  const size = state().current.world.params.mapSize;
  for (const { transform: t } of items) {
    dx = Math.max(-t.x, Math.min(size - t.x, dx));
    dy = Math.max(-t.y, Math.min(size - t.y, dy));
  }
  return items.map((o) => ({
    ...o,
    source: "manual",
    transform: {
      ...o.transform,
      ...grounded(
        Math.min(size, Math.max(0, o.transform.x + dx)),
        Math.min(size, Math.max(0, o.transform.y + dy)),
      ),
    },
  }));
}
let serial = 0;
export function draft(subtype: string): Item {
  if (subtype.startsWith("file:"))
    return {
      id: "preview",
      category: "external",
      source: "import",
      subtype: "external",
      params: {
        seed: 0,
        trisMax: 0,
        materialsMax: 0,
        palette: {},
        fileName: subtype.slice(5),
      },
      transform: { x: 0, y: 0, z: 0, rotDeg: 0, scale: 1 },
    };
  const def = registry[subtype];
  return {
    id: "preview",
    category: def.id,
    source: "manual",
    subtype,
    params: defaults(def.params),
    transform: { x: 0, y: 0, z: 0, scale: 1, rotDeg: 0 },
  };
}
export function insert(input: Item[]) {
  const { items } = state().current;
  if (!input.length || input.some((o) => !editable(o))) return;
  const copies = input.map((o) => {
    let id: string;
    do {
      id = "obj_" + ++serial;
    } while (items.some((a) => a.id === id));
    return { ...o, id };
  });
  commit({ items: [...items, ...copies], selected: copies.map((o) => o.id) });
}
export function action(key: string) {
  const { current: s, clipboard } = state();
  const chosen = s.items.filter((o) => s.selected.includes(o.id));
  switch (key) {
    case "z":
      historyStep();
      break;
    case "y":
      historyStep(true);
      break;
    case "c":
      useScene.setState({ clipboard: chosen });
      break;
    case "v":
      insert(moved(clipboard, 4, 4));
      break;
    case "d":
      insert(moved(chosen, 4, 4));
      break;
    case "delete":
      removeSelected();
      break;
    case "q":
    case "e":
      changeSelected((o) => ({
        ...o,
        transform: {
          ...o.transform,
          rotDeg: (o.transform.rotDeg + (key === "q" ? 345 : 15)) % 360,
        },
      }));
      break;
  }
}
