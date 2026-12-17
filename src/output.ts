import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { strToU8, zipSync } from "three/addons/libs/fflate.module.js";
import { type Snapshot } from "./commands";
import { templateFor } from "./interactions";
import { missing } from "./external";
export const view: {
  scene?: T.Scene;
  camera?: T.PerspectiveCamera;
  renderer?: T.WebGLRenderer;
} = {};
export function download(name: string, content: BlobPart) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content]));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export async function png(width: number) {
  const { scene, camera, renderer } = view;
  if (!scene || !camera || !renderer) throw Error("視口尚未就緒");
  const ratio = renderer.getPixelRatio(),
    size = renderer.getSize(new T.Vector2());
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(width, Math.round(width / camera.aspect), false);
    renderer.render(scene, camera);
    const image = await new Promise<Blob | null>((resolve) =>
      renderer.domElement.toBlob(resolve),
    );
    if (!image) throw Error("截圖失敗");
    download("viewport.png", image);
  } finally {
    renderer.setPixelRatio(ratio);
    renderer.setSize(size.x, size.y);
  }
}
export async function glb(s: Snapshot, selected: boolean, instanced: boolean) {
  const scene = new T.Scene();
  const half = s.world.params.mapSize / 2;
  if (!selected)
    for (const mesh of view.scene!.children) {
      if (
        mesh instanceof T.Mesh &&
        !(mesh instanceof T.InstancedMesh) &&
        !mesh.userData.editorOnly
      )
        scene.add(mesh.clone());
    }
  const objects = s.items.filter((o) => !selected || s.selected.includes(o.id));
  if (selected && !objects.length) throw Error("請先選取物件");
  const groups = new Map<string, typeof objects>();
  for (const o of objects) {
    if (
      o.subtype === "external" &&
      "fileName" in o.params &&
      missing(String(o.params.fileName))
    )
      throw Error("請先重新匯入 " + o.params.fileName);
    const key = o.subtype + JSON.stringify(o.params);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(o);
  }
  for (const items of groups.values()) {
    const template = templateFor(items[0]);
    template.updateMatrixWorld();
    const transforms = items.map((o) => {
      const t = o.transform,
        m = new T.Object3D();
      m.position.set(t.x - half, t.z, half - t.y);
      m.rotation.y = T.MathUtils.degToRad(t.rotDeg);
      m.scale.setScalar(t.scale);
      m.updateMatrix();
      return m.matrix;
    });
    if (instanced && items.length > 1 && items[0].subtype !== "external") {
      template.traverse((part) => {
        if (!(part instanceof T.Mesh)) return;
        const batch = new T.InstancedMesh(
          part.geometry,
          part.material,
          items.length,
        );
        batch.name = part.name;
        transforms.forEach((matrix, i) =>
          batch.setMatrixAt(i, matrix.clone().multiply(part.matrixWorld)),
        );
        scene.add(batch);
      });
    } else
      items.forEach((o, i) => {
        const model = template.clone();
        model.name = o.id;
        model.applyMatrix4(transforms[i]);
        scene.add(model);
      });
  }
  scene.updateMatrixWorld();
  const bytes = await new GLTFExporter().parseAsync(scene, {
    binary: true,
    trs: true,
  });
  download(
    (selected ? "selection" : "scene") + (instanced ? "-gpu" : "") + ".glb",
    bytes as ArrayBuffer,
  );
  return (
    "GLB · Y 朝上 · 公尺 · " +
    objects.length +
    " 件 · " +
    (instanced ? "GPU 實例化" : "標準")
  );
}
export async function archive(json: string) {
  let html: string;
  if (location.protocol === "file:") {
    html =
      "<!doctype html>" +
      document.documentElement.outerHTML.replace(
        /<body>[\s\S]*?<script id="app"/,
        '<body><div id="root"></div><script id="app"',
      );
  } else if (import.meta.env.DEV) {
    const res = await fetch("/offline.html");
    if (!res.ok) throw Error("離線版本建置失敗");
    html = await res.text();
  } else {
    const script = document.querySelector<HTMLScriptElement>(
      "script[type=module]",
    )!;
    const js = await (await fetch(script.src)).text();
    const css = Array.from(document.styleSheets)
      .flatMap((s) => Array.from(s.cssRules, (r) => r.cssText))
      .join("\n");
    html =
      '<html lang="zh-Hant"><head><meta charset="utf-8"><style>' +
      css +
      '</style></head><body><div id="root"></div><script id="app" type="module">' +
      js.replace(/<\/script/gi, "<\\/script") +
      "</script></body></html>";
  }
  html = html.replace(
    "<body>",
    () =>
      '<body><script id="snapshot" type="application/json">' +
      json.replaceAll("<", "\\u003c") +
      "</script>",
  );
  const files = zipSync({
    "index.html": strToU8(html),
    "map.json": strToU8(json),
    "README.txt": strToU8(
      "解壓後用 Chrome 開啟 index.html。外部 GLB 請另外保留原檔，重新匯入同名檔案。",
    ),
  });
  download("project.zip", new Uint8Array(files));
}
