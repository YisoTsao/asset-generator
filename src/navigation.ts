import * as T from "three";
import { create } from "zustand";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { grounded } from "./commands";
export const modes = ["俯視", "斜視", "自由", "漫遊", "飛行"];
export const useView = create(() => ({
  mode: 2,
  quality: 1,
  stats: false,
  jump: null as null | { x: number; y: number },
}));
export function setMode(mode: number) {
  useView.setState({ mode });
}
export function navigate(
  camera: T.PerspectiveCamera,
  controls: OrbitControls,
  canvas: HTMLCanvasElement,
  size: number,
) {
  const keys = new Set<string>();
  const half = size / 2;
  const cursor = document.getElementById("mapCursor")!;
  let preview = false,
    dragging = false;
  let restore = camera.position.clone();
  const target = controls.target;
  let start = camera.position.clone(),
    end = start.clone(),
    transition = 1;
  const angles = new T.Euler(0, 0, 0, "YXZ");
  const clamp = (v: number) => T.MathUtils.clamp(v, -half, half);
  function floor(x: number, z: number) {
    return grounded(x + half, half - z).z;
  }
  function moveTo(x: number, z: number) {
    const y = floor(x, z);
    if (preview)
      camera.position.set(x, y + (useView.getState().mode === 3 ? 1.7 : 10), z);
    else {
      camera.position.sub(target).setLength(44);
      target.set(x, y, z);
      camera.position.add(target);
      transition = 1;
      controls.update();
    }
  }
  function switchTo(mode: number) {
    keys.clear();
    dragging = false;
    transition = 1;
    if (mode >= 3) {
      if (!preview) {
        restore.copy(camera.position);
        const dir = camera.getWorldDirection(new T.Vector3());
        angles.set(-0.16, Math.atan2(-dir.x, -dir.z), 0, "YXZ");
      }
      preview = true;
      controls.enabled = false;
      camera.fov = 68;
      camera.updateProjectionMatrix();
      moveTo(clamp(target.x), clamp(target.z));
      camera.quaternion.setFromEuler(angles);
    } else {
      if (preview) {
        camera.fov = 38;
        camera.updateProjectionMatrix();
        camera.position.copy(restore);
        preview = false;
        controls.enabled = true;
        controls.update();
      }
      if (mode < 2) {
        start.copy(camera.position);
        end
          .set(mode === 0 ? 0 : 0.32, 1.52, mode === 0 ? 0.0001 : 1.05)
          .setLength(camera.position.distanceTo(target))
          .add(target);
        transition = 0;
      }
    }
  }
  const unsubscribe = useView.subscribe((s, prev) => {
    if (s.mode !== prev.mode) switchTo(s.mode);
    if (s.jump && s.jump !== prev.jump)
      moveTo(s.jump.x - half, half - s.jump.y);
  });
  function down(e: KeyboardEvent) {
    if (e.key === "Escape" && preview) {
      setMode(2);
      e.stopImmediatePropagation();
      return;
    }
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLSelectElement ||
      e.metaKey ||
      e.ctrlKey
    )
      return;
    if (["1", "2", "3"].includes(e.key)) {
      setMode(Number(e.key) - 1);
      return;
    }
    if (preview) {
      e.stopImmediatePropagation();
      if (
        [
          "KeyW",
          "KeyS",
          "KeyA",
          "KeyD",
          "KeyQ",
          "KeyE",
          "ShiftLeft",
          "ShiftRight",
        ].includes(e.code)
      ) {
        e.preventDefault();
        keys.add(e.code);
      }
    }
  }
  function up(e: KeyboardEvent) {
    keys.delete(e.code);
  }
  function reset() {
    keys.clear();
    dragging = false;
  }
  function pointer(e: PointerEvent) {
    if (!preview) {
      if (e.type === "pointerdown") {
        transition = 1;
        setMode(2);
      }
      return;
    }
    e.stopImmediatePropagation();
    if (e.type === "pointerdown") {
      dragging = true;
      canvas.setPointerCapture(e.pointerId);
    } else if (e.type === "pointermove" && dragging) {
      angles.y -= e.movementX * 0.005;
      angles.x = T.MathUtils.clamp(angles.x - e.movementY * 0.005, -1.48, 1.48);
    } else if (e.type !== "pointermove") dragging = false;
  }
  const events = [
    "pointerdown",
    "pointermove",
    "pointerup",
    "pointercancel",
  ] as const;
  events.forEach((name) => canvas.addEventListener(name, pointer, true));
  window.addEventListener("keydown", down, true);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", reset);
  const direction = new T.Vector3(),
    velocity = new T.Vector3();
  function frame(dt: number) {
    const mode = useView.getState().mode;
    if (preview) {
      camera.quaternion.setFromEuler(angles);
      const fly = mode === 4;
      const axis = (a: string, b: string) =>
        Number(keys.has("Key" + a)) - Number(keys.has("Key" + b));
      velocity
        .set(axis("D", "A"), fly ? axis("E", "Q") : 0, axis("S", "W"))
        .normalize();

      velocity.applyAxisAngle(camera.up, angles.y);
      const boost = keys.has("ShiftLeft") || keys.has("ShiftRight");
      const p = camera.position.addScaledVector(
        velocity,
        dt * (fly ? 16 : 5) * (boost ? 3 : 1),
      );
      p.x = clamp(p.x);
      p.z = clamp(p.z);
      if (!fly) p.y = floor(p.x, p.z) + 1.7;
    } else if (transition < 1) {
      transition = Math.min(1, transition + dt * 2.5);
      camera.position.lerpVectors(
        start,
        end,
        transition * transition * (3 - 2 * transition),
      );
      controls.update();
    }
    camera.getWorldDirection(direction);
    const x = 50 + (clamp(camera.position.x) * 96) / size,
      y = 50 + (clamp(camera.position.z) * 96) / size;
    cursor.setAttribute(
      "transform",
      "translate(" +
        x +
        " " +
        y +
        ") rotate(" +
        T.MathUtils.radToDeg(Math.atan2(direction.x, -direction.z)) +
        ")",
    );
    cursor.dataset.position = camera.position
      .toArray()
      .map((v) => v.toFixed(2))
      .join(",");
  }
  return {
    frame,
    dispose() {
      unsubscribe();
      events.forEach((name) => canvas.removeEventListener(name, pointer, true));
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", reset);
      useView.setState({ mode: 2, jump: null });
    },
  };
}
