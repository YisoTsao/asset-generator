import { externalModel } from "./external";
import { stroke, useBrush } from "./brush";
import * as T from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { registry } from "./generator";
import {
  action,
  commit,
  draft,
  editable,
  grounded,
  insert,
  moved,
  select,
  snapped,
  useScene,
  type Item,
} from "./commands";

export function templateFor({ params, subtype }: Item) {
  if (subtype === "external" && "fileName" in params)
    return externalModel(String(params.fileName));
  const group = new T.Group();
  if ("radius" in params) {
    const radius = Number(params.radius);
    const rock = new T.Mesh(
      new T.DodecahedronGeometry(radius),
      new T.MeshStandardMaterial({
        color: params.palette.stone,
        flatShading: true,
      }),
    );
    rock.position.y = radius * 0.45;
    rock.scale.y = 0.8;
    group.add(rock);
  } else group.add(registry[subtype].generate(params));
  return group;
}
function release(group: T.Group) {
  group.removeFromParent();
  group.traverse((child) => {
    if (child instanceof T.Mesh) {
      child.geometry.dispose();
      child.material.dispose();
    }
  });
}
export function interactions(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  controls: OrbitControls,
  canvas: HTMLCanvasElement,
  terrain: T.Mesh,
  batches: T.InstancedMesh[],
) {
  const state = useScene.getState;
  const world = state().current.world;
  const half = world.params.mapSize / 2;
  const originals = batches.map((b) => b.instanceMatrix.array.slice());
  const singles = new Map<string, T.Group>();
  const highlight = new T.Box3Helper(new T.Box3(), 0xffeb58);
  scene.add(highlight);
  // Share immutable shapes across duplicates. A palette edit swaps the materials only.
  const shapes = new Map<string, T.Group>();
  const materials = new Map<string, T.MeshStandardMaterial>();
  function acquire(o: Item) {
    if (o.subtype === "external" || "radius" in o.params) return templateFor(o);
    const params = o.params;
    const { palette, ...shape } = params;
    const key = o.subtype + JSON.stringify(shape);
    let template = shapes.get(key);
    if (!template) {
      template = templateFor(o);
      shapes.set(key, template);
    }
    const model = template.clone();
    model.userData.shapeKey = key;
    model.traverse((part) => {
      if (!(part instanceof T.Mesh)) return;
      const source: T.MeshStandardMaterial = part.material;
      const color = palette?.[source.name] ?? String(params[source.name]);
      const materialKey = [source.name, color, source.emissiveIntensity].join(
        "/",
      );
      let material = materials.get(materialKey);
      if (!material) {
        material = source.clone();
        material.color.set(color);
        material.emissive.copy(material.color);
        materials.set(materialKey, material);
      }
      part.material = material;
    });
    return model;
  }
  function detach(group: T.Group) {
    if (group.userData.shapeKey) group.removeFromParent();
    else release(group);
  }
  function prune() {
    const usedShapes = new Set<string>();
    const usedMaterials = new Set<T.Material>();
    for (const model of singles.values()) {
      usedShapes.add(model.userData.shapeKey);
      model.traverse((o) => {
        if (o instanceof T.Mesh) usedMaterials.add(o.material);
      });
    }
    for (const [key, template] of shapes)
      if (!usedShapes.has(key)) {
        release(template);
        shapes.delete(key);
      }
    for (const [key, material] of materials)
      if (!usedMaterials.has(material)) {
        material.dispose();
        materials.delete(key);
      }
  }
  let preview: T.Group | undefined;
  function position(group: T.Group, t: Item["transform"]) {
    group.position.set(t.x - half, t.z, half - t.y);
    group.rotation.y = T.MathUtils.degToRad(t.rotDeg);
    group.scale.setScalar(t.scale);
    group.updateMatrixWorld();
  }
  function sync(items = state().current.items) {
    const { current: s, placing } = state();
    if (s.world !== world) return;
    const visible = new Map(
      items.filter((o) => !s.hidden.includes(o.category)).map((o) => [o.id, o]),
    );
    highlight.box.makeEmpty();
    const matrix = new T.Matrix4();
    batches.forEach((batch, i) => {
      const indices: number[] = batch.userData.indices;
      const ids: string[] = [];
      for (let k = 0; k < indices.length; k++) {
        const o = world.objects[indices[k]];
        if (visible.get(o.id)?.source !== o.source) continue;
        matrix.fromArray(originals[i], k * 16);
        batch.setMatrixAt(ids.length, matrix);
        ids.push(o.id);
        if (s.selected.includes(o.id)) {
          if (!batch.geometry.boundingBox) batch.geometry.computeBoundingBox();
          highlight.box.union(
            batch.geometry.boundingBox!.clone().applyMatrix4(matrix),
          );
        }
      }
      batch.userData.ids = ids;
      batch.count = ids.length;
      batch.instanceMatrix.needsUpdate = true;
      batch.boundingSphere = null;
    });
    for (const [id, group] of singles)
      if (
        !visible.has(id) ||
        ["scatter", "brush"].includes(visible.get(id)!.source)
      ) {
        detach(group);
        singles.delete(id);
      }
    for (const o of visible.values()) {
      if (["scatter", "brush"].includes(o.source)) continue;
      let group = singles.get(o.id);
      const old = group?.userData.params;
      if (group && old !== o.params) {
        detach(group);
        group = undefined;
      }
      if (!group) {
        group = acquire(o);
        group.traverse((c) => (c.userData.id = o.id));
        singles.set(o.id, group);
        scene.add(group);
      }
      group.userData.params = o.params;
      position(group, o.transform);
      if (s.selected.includes(o.id)) highlight.box.expandByObject(group);
    }
    prune();
    highlight.visible = !highlight.box.isEmpty();
    if (preview?.name !== placing) {
      if (preview) release(preview);
      preview = undefined;
      if (placing) {
        preview = templateFor(draft(placing));
        preview.name = placing;
        preview.visible = false;
        preview.traverse((c) => {
          if (c instanceof T.Mesh) {
            c.material.transparent = true;
            c.material.opacity = 0.55;
            c.material.depthWrite = false;
          }
        });
        scene.add(preview);
      }
    }
    canvas.style.cursor = placing ? "crosshair" : "grab";
  }
  sync();
  const unsubscribe = useScene.subscribe((s, prev) => {
    if (s.current.world !== world) return;
    if (s.current !== prev.current || s.placing !== prev.placing) sync();
    if (s.focus && s.current !== prev.current) {
      const t = s.current.items.find((o) => o.id === s.focus)!.transform;
      const center = new T.Vector3(t.x - half, t.z, half - t.y);
      camera.position.sub(controls.target).setLength(42).add(center);
      controls.target.copy(center);
      controls.update();
    }
  });
  const ray = new T.Raycaster();
  const frame = document.createElement("div");
  frame.className =
    "absolute pointer-events-none border border-emerald-300 bg-emerald-300/15 z-10";
  frame.hidden = true;
  canvas.parentElement!.append(frame);
  function pointer(e: MouseEvent) {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left,
      y = e.clientY - rect.top;
    ray.setFromCamera(
      new T.Vector2((2 * x) / rect.width - 1, 1 - (2 * y) / rect.height),
      camera,
    );
    const hit = ray.intersectObject(terrain, false)[0]?.point;
    return { x, y, ground: hit && { x: hit.x + half, y: half - hit.z } };
  }
  type Drag = {
    start: ReturnType<typeof pointer>;
    id?: string;
    items: Item[];
    mode: "box" | "move" | "place" | "empty";
    next?: Item[];
  };
  let drag: Drag | undefined;
  const ring = new T.Mesh(
    new T.RingGeometry(0.96, 1, 64),
    new T.MeshBasicMaterial({
      color: 0xffef93,
      depthTest: false,
      side: T.DoubleSide,
    }),
  );
  ring.userData.editorOnly = true;
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  ring.renderOrder = 99;
  scene.add(ring);
  const trail = new T.Group();
  scene.add(trail);
  let points: { x: number; y: number }[] | undefined;
  function dab(q: { x: number; y: number }) {
    const b = useBrush.getState();
    const radius = b.mode === "road" ? b.roadWidth / 2 : b.radius;
    ring.position.set(q.x - half, grounded(q.x, q.y).z + 0.1, half - q.y);
    ring.scale.setScalar(radius);
    ring.visible = true;
    if (!points) return;
    const last = points.at(-1);
    const length = last ? Math.hypot(q.x - last.x, q.y - last.y) : 0;
    const spacing = b.mode === "road" ? Math.min(radius, b.spacing) : b.spacing;
    const count = last ? Math.floor(length / spacing) : 1;
    for (let i = 1; i <= count; i++) {
      const t = last ? (i * spacing) / length : 1;
      const a = last
        ? { x: last.x + t * (q.x - last.x), y: last.y + t * (q.y - last.y) }
        : q;
      points.push(a);
      const mark = ring.clone();
      mark.position.set(a.x - half, grounded(a.x, a.y).z + 0.1, half - a.y);
      trail.add(mark);
    }
  }
  const stop = useScene.subscribe((s) => {
    if (!s.brush) {
      ring.visible = false;
      points = undefined;
      trail.clear();
    }
  });
  function down(e: PointerEvent) {
    if (e.button !== 0 || drag) return;
    const start = pointer(e);
    const { current: s, placing } = state();
    if (state().brush) {
      e.stopImmediatePropagation();
      canvas.setPointerCapture(e.pointerId);
      points = [];
      if (start.ground) dab(start.ground);
      return;
    }
    const hits = ray.intersectObjects<T.Object3D>(
      [...batches, ...singles.values()],
      true,
    );
    const id = hits
      .map((h) =>
        h.instanceId === undefined
          ? h.object.userData.id
          : h.object.userData.ids[h.instanceId],
      )
      .find((id) => s.items.some((o) => o.id === id && editable(o)));
    const mode = placing ? "place" : id ? "move" : e.shiftKey ? "box" : "empty";
    const items = s.items.filter((o) =>
      s.selected.includes(id) ? s.selected.includes(o.id) : o.id === id,
    );
    drag = { start, id, items, mode };
    if (mode !== "empty") {
      e.stopImmediatePropagation();
      canvas.setPointerCapture(e.pointerId);
    }
  }
  function move(e: PointerEvent) {
    if (state().brush) {
      const q = pointer(e).ground;
      if (q) dab(q);
      else ring.visible = false;
      return;
    }
    if (!drag && !preview) return;
    const p = pointer(e);
    if (preview) {
      preview.visible = !!p.ground;
      if (p.ground)
        preview.position.set(
          snapped(p.ground.x) - half,
          grounded(snapped(p.ground.x), snapped(p.ground.y)).z,
          half - snapped(p.ground.y),
        );
    }
    if (!drag) return;
    const { start, items, mode } = drag;
    if (mode === "box") {
      frame.hidden = false;
      Object.assign(frame.style, {
        left: Math.min(start.x, p.x) + "px",
        top: Math.min(start.y, p.y) + "px",
        width: Math.abs(p.x - start.x) + "px",
        height: Math.abs(p.y - start.y) + "px",
      });
    }
    if (
      mode === "move" &&
      drag.next &&
      Math.hypot(start.x - p.x, start.y - p.y) <= 3
    ) {
      drag.next = undefined;
      sync();
    }
    if (
      mode === "move" &&
      p.ground &&
      start.ground &&
      Math.hypot(start.x - p.x, start.y - p.y) > 3
    ) {
      const t = items.find((o) => o.id === drag?.id)!.transform;
      const shifted = moved(
        items,
        snapped(t.x + p.ground.x - start.ground.x) - t.x,
        snapped(t.y + p.ground.y - start.ground.y) - t.y,
      );
      const replacements = new Map(shifted.map((o) => [o.id, o]));
      drag.next = state().current.items.map((o) => replacements.get(o.id) ?? o);
      sync(drag.next);
    }
  }
  function up(e: PointerEvent) {
    if (points) {
      const path = points;
      points = undefined;
      trail.clear();
      if (path.length) commit(stroke(state().current, path));
      return;
    }
    if (!drag || e.button !== 0) return;
    const { start, id, items, mode, next } = drag;
    drag = undefined;
    frame.hidden = true;
    const p = pointer(e);
    const { current: s, placing } = state();
    if (mode === "place" && placing && p.ground) {
      const o = draft(placing);
      Object.assign(
        o.transform,
        grounded(snapped(p.ground.x), snapped(p.ground.y)),
      );
      insert([o]);
      if (!e.shiftKey) useScene.setState({ placing: "" });
    } else if (mode === "box") {
      const ids = s.items
        .filter((o) => {
          const t = o.transform;
          const v = new T.Vector3(t.x - half, t.z, half - t.y).project(camera);
          const x = ((v.x + 1) * canvas.clientWidth) / 2,
            y = ((1 - v.y) * canvas.clientHeight) / 2;
          return (
            Math.abs(v.z) <= 1 &&
            (x - start.x) * (x - p.x) <= 0 &&
            (y - start.y) * (y - p.y) <= 0
          );
        })
        .map((o) => o.id);
      select([...s.selected, ...ids]);
    } else if (next) commit({ items: next, selected: items.map((o) => o.id) });
    else if (id)
      select(
        e.shiftKey
          ? s.selected.includes(id)
            ? s.selected.filter((k) => k !== id)
            : [...s.selected, id]
          : [id],
      );
    else if (Math.hypot(p.x - start.x, p.y - start.y) < 4) select([]);
  }
  function cancel() {
    points = undefined;
    trail.clear();
    drag = undefined;
    frame.hidden = true;
    sync();
  }
  function keydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      cancel();
      select([]);
      return;
    }
    if (
      drag ||
      (e.target instanceof HTMLInputElement && e.target.type !== "range") ||
      e.target instanceof HTMLSelectElement
    )
      return;
    const key = e.key.toLowerCase();
    if (
      e.ctrlKey || e.metaKey
        ? ["d", "c", "v", "z", "y"].includes(key)
        : ["q", "e", "delete", "backspace"].includes(key)
    ) {
      e.preventDefault();
      action(
        key === "backspace" ? "delete" : key === "z" && e.shiftKey ? "y" : key,
      );
    }
  }
  canvas.addEventListener("pointerdown", down, true);
  canvas.onpointermove = move;
  canvas.onpointerup = up;
  canvas.onpointercancel = cancel;
  window.addEventListener("keydown", keydown);
  return () => {
    for (const template of shapes.values()) release(template);
    stop();
    unsubscribe();
    frame.remove();
    window.removeEventListener("keydown", keydown);
  };
}
