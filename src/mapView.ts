import { navigate, useView } from "./navigation";
import { view } from "./output";
import { useScene } from "./commands";
import { mulberry32 } from "./generator";
import { surfaces } from "./brush";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { biomes, type World } from "./map";
import { interactions, templateFor } from "./interactions";

export type CameraMemory = {
  size: number;
  position: T.Vector3;
  target: T.Vector3;
};
export function mountMap(
  host: HTMLElement,
  world: World,
  memory: { current: CameraMemory | null },
) {
  const { params: p, terrain, water, objects } = world;
  const size = p.mapSize,
    half = size / 2,
    step = size / (p.grid - 1);
  const biome = biomes[p.biome as keyof typeof biomes];
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  host.append(renderer.domElement);
  const scene = new T.Scene();
  scene.background = new T.Color("#202c38");
  const camera = new T.PerspectiveCamera(38, 1, 0.2, 3000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.maxPolarAngle = 1.48;
  controls.maxDistance = size * 4;
  controls.minDistance = 6;
  const sun = new T.DirectionalLight(0xfff3db, 2);
  sun.position.set(-50, 80, 40);
  scene.add(sun, new T.HemisphereLight(0xffffff, 0xb9c6e1, 1.6));
  const ground = new T.PlaneGeometry(size, size, p.grid - 1, p.grid - 1);
  ground.rotateX(-Math.PI / 2);
  const colors = [];
  const low = new T.Color(biome[1]),
    high = new T.Color(biome[2]);
  for (let row = 0; row < p.grid; row++) {
    const j = p.grid - 1 - row;
    for (let i = 0; i < p.grid; i++) {
      const h = terrain.heightmap[j][i];
      ground.attributes.position.setY(row * p.grid + i, h);
      const color = low
        .clone()
        .lerp(high, Math.min(1, Math.max(0, (h - water) / 11)));
      if (p.cliffBorder && Math.min(i, row, p.grid - 1 - i, j) * step < 6)
        color.set("#827d70");
      const weights = terrain.surfaceWeights[j]?.[i];
      if (weights) {
        color.multiplyScalar(1 - weights.reduce((a, b) => a + b, 0));
        weights.forEach((w, k) => {
          if (w) color.add(new T.Color(surfaces[k]).multiplyScalar(w));
        });
      }
      colors.push(...color.toArray());
    }
  }
  ground.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  const terrainMesh = new T.Mesh(
    ground,
    new T.MeshStandardMaterial({ vertexColors: true, flatShading: true }),
  );
  scene.add(terrainMesh);
  const cube = new T.BoxGeometry();
  function box(
    x: number,
    y: number,
    h: number,
    w: number,
    d: number,
    height: number,
    color: string,
  ) {
    const mesh = new T.Mesh(cube, new T.MeshStandardMaterial({ color }));
    mesh.scale.set(w, height, d);
    mesh.position.set(x - half, h, half - y);
    scene.add(mesh);
  }
  if (p.riverEnabled) {
    const strip = new T.PlaneGeometry(1, size, 1, p.grid - 1);
    strip.rotateX(-Math.PI / 2);
    for (let j = 0; j < p.grid; j++) {
      const [x, y] = terrain.river.points[j];
      for (let k = 0; k < 2; k++) {
        strip.attributes.position.setXYZ(
          2 * j + k,
          x - half + (k - 0.5) * p.riverWidth,
          water + 0.15,
          half - y,
        );
      }
    }
    scene.add(
      new T.Mesh(
        strip,
        new T.MeshStandardMaterial({ color: biome[3], side: T.DoubleSide }),
      ),
    );
    for (const ford of terrain.fords) {
      const span = p.riverWidth + step * 2;
      box(ford.x, ford.y, water + 0.24, span, ford.width, 0.22, "#d1ba82");
      if (p.bridge) {
        for (let i = 0; i < 12; i++)
          box(
            ford.x + span * ((i + 0.5) / 12 - 0.5),
            ford.y,
            water + 0.8,
            (span / 12) * 0.96,
            ford.width,
            0.65,
            "#ad673a",
          );
        for (const side of [-1, 1])
          box(
            ford.x,
            ford.y + side * ford.width * 0.48,
            water + 1.65,
            span,
            0.55,
            1.2,
            "#633d29",
          );
      }
    }
  }
  terrain.spawns.forEach((q, i) => {
    const ring = new T.Mesh(
      new T.RingGeometry(5, 6.4, 32),
      new T.MeshBasicMaterial({ color: i ? "#ff7953" : "#65f7ff" }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(q.x - half, water + 1, half - q.y);
    scene.add(ring);
  });
  for (const q of terrain.resources) {
    const h = terrain.heightmap[Math.round(q.y / step)][Math.round(q.x / step)];
    const node = new T.Mesh(
      new T.OctahedronGeometry(2.8),
      new T.MeshStandardMaterial({
        color: q.neutral ? "#fff5df" : "#ffae19",
        flatShading: true,
      }),
    );
    node.position.set(q.x - half, h + 2.5, half - q.y);
    scene.add(node);
  }
  const batches: T.InstancedMesh[] = [];
  const groups = new Map<string, number[]>();
  objects.forEach((o, i) => {
    const key = o.subtype + JSON.stringify(o.params);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(i);
  });
  for (const indices of groups.values()) {
    const template = templateFor(objects[indices[0]]);
    template.updateMatrixWorld();
    // One instance per part. Keep the owner index for picking and promotion.
    const parts = new Map<string, T.Mesh[]>();
    template.traverse((part) => {
      if (!(part instanceof T.Mesh)) return;
      const key = part.geometry.id + "-" + part.material.id;
      if (!parts.has(key)) parts.set(key, []);
      parts.get(key)!.push(part);
    });
    for (const set of parts.values()) {
      const batch = new T.InstancedMesh(
        set[0].geometry,
        set[0].material,
        indices.length * set.length,
      );
      batch.name = set[0].name;
      batch.castShadow = true;
      const owners: number[] = [];
      batch.userData.indices = owners;
      const transform = new T.Object3D(),
        matrix = new T.Matrix4();
      for (const index of indices) {
        const t = objects[index].transform;
        transform.position.set(t.x - half, t.z, half - t.y);
        transform.rotation.y = T.MathUtils.degToRad(t.rotDeg);
        transform.scale.setScalar(t.scale);
        transform.updateMatrix();
        for (const part of set) {
          batch.setMatrixAt(
            owners.length,
            matrix.multiplyMatrices(transform.matrix, part.matrixWorld),
          );
          owners.push(index);
        }
      }
      scene.add(batch);
      batches.push(batch);
    }
  }
  Object.assign(view, { scene, camera, renderer });
  const rng = mulberry32(p.seed);
  const particles = new T.Points(
    new T.BufferGeometry(),
    new T.PointsMaterial({ size: 0.45 }),
  );
  particles.geometry.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      Array.from({ length: 6000 }, () => rng() * size - half),
      3,
    ),
  );
  scene.add(particles);
  sun.position.set(-size, size * 1.6, size * 0.8);
  Object.assign(sun.shadow.camera, {
    left: -size,
    right: size,
    top: size,
    bottom: -size,
    far: size * 4,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.castShadow = true;
  sun.shadow.normalBias = 0.1;
  terrainMesh.receiveShadow = true;
  function environment() {
    const env = useScene.getState().current.environment;
    sun.intensity = 0.1 + 1.9 * Math.sin(Math.PI * env.timeOfDay);
    const q = useView.getState().quality;
    const resolution = [512, 1024, 2048][q];
    if (sun.shadow.mapSize.width !== resolution) {
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.set(resolution, resolution);
    }
    renderer.shadowMap.enabled = q > 0 && env.shadows;
    renderer.setPixelRatio(Math.min(devicePixelRatio, [0.75, 1.25, 2][q]));
    scene.fog = env.fog ? new T.FogExp2(0xacbdcf, env.fog / size) : null;
    particles.visible = env.weather !== "clear";
    particles.material.color.set(env.weather === "rain" ? 0x76c4ed : 0xffffff);
  }
  environment();
  const stopEnvironment = useScene.subscribe((s, prev) => {
    if (s.current.environment !== prev.current.environment) environment();
  });
  const canvas = renderer.domElement;
  const nav = navigate(camera, controls, canvas, size);
  const stopQuality = useView.subscribe((s, prev) => {
    if (s.quality !== prev.quality) environment();
  });
  const unbind = interactions(
    scene,
    camera,
    controls,
    canvas,
    terrainMesh,
    batches,
  );
  const resize = new ResizeObserver(() => {
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth, host.clientHeight);
    if (memory.current?.size === size) {
      camera.position.copy(memory.current.position);
      controls.target.copy(memory.current.target);
      memory.current = null;
    } else
      camera.position
        .set(0.32, 1.52, 1.05)
        .multiplyScalar(size / Math.min(1, camera.aspect));
    controls.update();
  });
  resize.observe(host);
  let lastTris = -1,
    fps = 0;
  let frames = 0,
    start = performance.now();
  const meter = document.getElementById("performance")!;
  let previous = performance.now();
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    nav.frame(Math.min(0.1, (now - previous) / 1000));
    previous = now;
    if (particles.visible)
      particles.position.y = half - ((performance.now() * 0.01) % half);
    renderer.render(scene, camera);
    frames++;
    const elapsed = performance.now() - start;
    const tick = elapsed > 1000;
    if (tick) {
      fps = Math.round((frames * 1000) / elapsed);
      const info = renderer.info.render;
      const current = useScene.getState().current;
      const instanceCount = batches.reduce((total, b) => total + b.count, 0);
      meter.textContent = [
        fps + " FPS · " + (elapsed / frames).toFixed(2) + " ms",
        info.calls + " 繪製呼叫",
        info.triangles + " 三角面",
        current.items.length + " 物件",
        instanceCount + " 零件實例",
        renderer.getPixelRatio().toFixed(2) +
          "× 像素比 · " +
          (renderer.shadowMap.enabled
            ? sun.shadow.mapSize.width + " 陰影"
            : "陰影關閉"),
      ].join("\n");
      frames = 0;
      start = performance.now();
    }
    if (tick || lastTris !== renderer.info.render.triangles) {
      lastTris = renderer.info.render.triangles;
      document.getElementById("mapFps")!.textContent =
        lastTris + " 總三角面　" + (fps ? fps + " FPS" : "");
    }
  });
  return () => {
    memory.current = {
      size,
      position: camera.position.clone(),
      target: controls.target.clone(),
    };
    renderer.setAnimationLoop(null);
    nav.dispose();
    stopQuality();
    stopEnvironment();
    particles.geometry.dispose();
    particles.material.dispose();
    sun.dispose();
    unbind();
    resize.disconnect();
    controls.dispose();
    scene.traverse((child) => {
      if (child instanceof T.InstancedMesh) child.dispose();
      if (child instanceof T.Mesh || child instanceof T.Line) {
        child.geometry.dispose();
        child.material.dispose();
      }
    });
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
}
