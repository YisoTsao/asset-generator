import { useEditor } from "./store";
import { registry, dispose, stats, paint } from "./generator";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export function mount(host: HTMLElement) {
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  host.append(renderer.domElement);
  const scene = new T.Scene();
  scene.background = new T.Color(0x222d39);
  scene.fog = new T.Fog(0x222d39, 65, 130);
  const camera = new T.PerspectiveCamera(38, 1, 0.1, 200);

  camera.position.set(12, 13, 18);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.y = 3;
  controls.maxPolarAngle = 1.54;
  controls.maxDistance = 50;
  controls.minDistance = 3;
  controls.update();
  const ground = new T.Mesh(
    new T.PlaneGeometry(140, 140),
    new T.MeshStandardMaterial({ color: 0x384858 }),
  );
  ground.receiveShadow = true;
  const grid = new T.GridHelper(120, 120, 0x759794, 0x475665);
  ground.rotation.x = -Math.PI / 2;
  grid.position.y = 0.006;
  const light = new T.DirectionalLight(0xffedd3, 2.1);
  light.position.set(-10, 20, 12);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  Object.assign(light.shadow.camera, {
    left: -16,
    right: 16,
    top: 16,
    bottom: -16,
  });
  light.shadow.normalBias = 0.03;
  scene.add(
    ground,
    grid,
    light,
    new T.HemisphereLight(0xffffff, 0xb9c6e1, 1.65),
  );
  let model: T.Group;
  function refresh(
    state: ReturnType<typeof useEditor.getState>,
    previous?: typeof state,
  ) {
    const { params, subtype } = state;
    const start = performance.now();
    if (
      previous?.subtype === subtype &&
      Object.keys(params).every(
        (key) => key === "palette" || previous.params[key] === params[key],
      )
    ) {
      paint(model, params);
    } else {
      const next = registry[subtype].generate(params);
      if (model) {
        scene.remove(model);
        dispose(model);
      }
      model = next;
      scene.add(model);
    }
    const milliseconds = performance.now() - start;
    const { tris, materials } = stats(model);
    const box = new T.Box3().setFromObject(model, true);
    const ok =
      tris <= params.trisMax &&
      materials <= params.materialsMax &&
      Math.abs(box.min.y) < 0.001;
    const status = document.getElementById("status")!;
    status.dataset.ms = String(milliseconds);
    status.dataset.parts = String(model.children.length);
    status.textContent =
      "1 物件　" +
      tris +
      " 三角面　" +
      materials +
      " 材質　" +
      (ok ? "PASS" : "FAIL") +
      "　" +
      milliseconds.toFixed(2) +
      " ms";
    status.style.color = ok ? "#79dfbc" : "#ff9985";
    if (
      previous?.subtype === subtype &&
      previous.params.palette !== params.palette
    )
      return;
    const center = box.getCenter(new T.Vector3());
    const distance =
      (box.getBoundingSphere(new T.Sphere()).radius * 1.16) /
      Math.sin(
        Math.atan(
          Math.tan((camera.fov * Math.PI) / 360) * Math.min(1, camera.aspect),
        ),
      );
    camera.position.sub(controls.target).setLength(distance).add(center);
    controls.target.copy(center);
    controls.minDistance = 0.3;
    controls.maxDistance = 120;
    controls.update();
  }
  const unsubscribe = useEditor.subscribe(refresh);
  const observer = new ResizeObserver(() => {
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth, host.clientHeight);
    refresh(useEditor.getState());
  });
  observer.observe(host);
  let start = performance.now(),
    frames = 0;
  renderer.setAnimationLoop(() => {
    renderer.render(scene, camera);
    frames++;
    const elapsed = performance.now() - start;
    if (elapsed >= 1000) {
      document.getElementById("fps")!.textContent =
        Math.round((frames * 1000) / elapsed) + " FPS";
      frames = 0;
      start = performance.now();
    }
  });
  return () => {
    unsubscribe();
    if (model) dispose(model);
    observer.disconnect();
    controls.dispose();
    renderer.setAnimationLoop(null);
    ground.geometry.dispose();
    ground.material.dispose();
    grid.dispose();
    light.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}
