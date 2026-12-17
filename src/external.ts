import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
const models = new Map<string, T.Group>();
export function missing(fileName: string) {
  return !models.has(fileName);
}
export async function readGlb(file: File) {
  const bytes = await file.arrayBuffer(),
    view = new DataView(bytes);
  if (
    bytes.byteLength < 20 ||
    view.getUint32(0, true) !== 0x46546c67 ||
    view.getUint32(4, true) !== 2
  )
    throw Error("請選擇 GLB 2.0");
  const json = JSON.parse(
    new TextDecoder().decode(
      new Uint8Array(bytes, 20, view.getUint32(12, true)),
    ),
  );
  if (
    json.images?.length ||
    json.textures?.length ||
    json.animations?.length ||
    json.skins?.length ||
    json.buffers?.some((b: { uri?: string }) => b.uri) ||
    json.meshes?.some((m: { primitives: { targets?: unknown }[] }) =>
      m.primitives.some((p) => p.targets),
    )
  )
    throw Error(
      "僅接受內嵌幾何的靜態 GLB，請移除貼圖、骨架、動畫、形態鍵與外部資源",
    );
  const { scene } = await new GLTFLoader().parseAsync(bytes, "");
  const bounds = new T.Box3().setFromObject(scene);
  if (bounds.isEmpty()) throw Error("GLB 沒有可見幾何");
  const center = bounds.getCenter(new T.Vector3());
  scene.position.sub(center);
  scene.position.y += center.y - bounds.min.y;
  models.set(file.name, scene);
}
export function externalModel(fileName: string) {
  const root = new T.Group();
  const model = models.get(fileName);
  if (!model) {
    const box = new T.Mesh(
      new T.BoxGeometry(3, 3, 3),
      new T.MeshBasicMaterial({ wireframe: true, color: 0xff7755 }),
    );
    box.position.y = 1.5;
    root.add(box);
  } else {
    const copy = model.clone();
    copy.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.geometry = o.geometry.clone();
        o.material = o.material.clone();
      }
    });
    root.add(copy);
  }
  return root;
}
