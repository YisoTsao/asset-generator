import { useEffect, useRef, useState } from "react";
import { ViewTools, Overlay } from "./ViewTools";
import { BrushPanel } from "./BrushPanel";
import { Toolbar, Assets, Inspector } from "./Tools";
import { useScene, regenerate } from "./commands";
import { generateMap, biomes, type MapParams } from "./map";
import { mountMap, type CameraMemory } from "./mapView";
import { names } from "./schema";

type Field = [keyof MapParams, string, number?, number?, number?];
const fields: Record<string, Field[]> = {
  地形: [
    ["seed", "種子", 0, 2147483647],
    ["terrainForm", "地貌"],
    ["symmetry", "對稱"],
    ["biome", "生態系"],
    ["mapSize", "邊長（公尺）", 80, 400],
    ["grid", "網格", 49, 161],
    ["heightAmplitude", "起伏", 0, 14, 0.1],
    ["hillCount", "山丘數", 0, 14],
    ["cliffBorder", "邊界峭壁"],
  ],
  水系: [
    ["riverEnabled", "河流"],
    ["riverWidth", "河寬", 4, 20],
    ["riverMeander", "蜿蜒度", 0, 1, 0.05],
    ["fordCount", "淺灘數", 0, 4],
    ["fordWidth", "淺灘寬度", 8, 28],
    ["bridge", "架橋"],
  ],
  通行: [
    ["spawnInset", "出生點內縮", 8, 39],
    ["spawnFlatRadius", "整平半徑", 5, 40],
    ["resourceNodeCount", "總資源點", 0, 60],
    ["neutralNodeCount", "中立資源點", 0, 60],
    ["minPathWidth", "最小路寬", 1, 50],
  ],
  散佈: [
    ["treeDensity", "樹木密度", 0, 1, 0.01],
    ["rockDensity", "岩石密度", 0, 1, 0.01],
    ["crystalDensity", "水晶密度", 0, 1, 0.01],
    ["clearRadius", "出生淨空", 0, 60],
  ],
  預算: [
    ["terrainTrisMax", "地形三角面", 1, 30000],
    ["scatterMax", "散佈上限", 1, 1500],
  ],
};
const options: Record<string, Record<string, string>> = {
  terrainForm: {
    plain: "平原",
    hills: "丘陵",
    mountain: "高山",
    canyon: "峽谷",
    island: "島嶼",
    volcano: "火山",
    basin: "盆地",
    plateau: "高原階地",
    dunes: "沙丘",
  },
  symmetry: { rotational_180: "旋轉 180°", mirror: "鏡像", none: "無" },
  biome: Object.fromEntries(
    Object.entries(biomes).map(([key, b]) => [key, b[0]]),
  ),
};
export function MapEditor() {
  const memory = useRef<CameraMemory | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const {
    current: { world, items, selected },
    brush,
    notice,
  } = useScene();
  const applied = world.params;
  const [params, setParams] = useState(applied);
  useEffect(() => {
    setParams(applied);
    setDirty(false);
  }, [applied]);
  const [dirty, setDirty] = useState(false);
  const item = items.find((o) => o.id === selected[0]);
  useEffect(() => mountMap(host.current!, world, memory), [world]);
  const failures = Object.entries(world.gates)
    .filter(([, ok]) => !ok)
    .map(([name]) => name);
  function change(key: keyof MapParams, value: string | number | boolean) {
    setParams({ ...params, [key]: value });
    setDirty(true);
  }
  function build(next: MapParams) {
    setParams(next);
    regenerate(generateMap(next));
    setDirty(false);
  }
  return (
    <>
      <Toolbar />
      <ViewTools />
      <div className="flex flex-1 min-h-0">
        <aside className="w-52">
          <Assets />
          <h2>地圖檢查</h2>
          <h3>種子 {world.params.seed}</h3>
          {Object.entries(world.gates).map(([name, ok]) => (
            <div key={name} className="flex justify-between py-1">
              {name}
              <span className={ok ? "text-emerald-300" : "text-red-400"}>
                {ok ? "PASS" : "FAIL"}
              </span>
            </div>
          ))}
          <h3>分析</h3>
          <div className="text-xs leading-6">
            對稱誤差 {world.error.toFixed(2)} m<br />
            淨寬 {world.width.toFixed(1)} m<br />
            出生高差 {world.flatness.toFixed(2)} m<br />
            地形 {world.tris} 面<br />
            雜湊 {world.digest}
          </div>
          <h3>圖例</h3>
          <div className="leading-7 text-xs">
            🔵 🔴　出生點
            <br />
            🔶　資源點
            <br />
            ◇　中立資源點
          </div>
          <h3>選取物件</h3>
          <div data-testid="selection" className="text-xs leading-6">
            {item ? (
              <>
                {names[item.subtype] ?? "岩石"} · {item.id}
                <br />X {item.transform.x.toFixed(1)}　Y{" "}
                {item.transform.y.toFixed(1)}
                <br />
                高度 {item.transform.z} m<br />
                縮放 {item.transform.scale.toFixed(2)}
              </>
            ) : (
              "點選樹木、岩石或水晶"
            )}
          </div>
        </aside>
        <div className="relative min-w-0 flex-1" ref={host}>
          <Overlay />
          <small className="absolute bottom-5 left-5">
            {brush
              ? "拖曳筆刷，放開套用　Esc 返回選取"
              : "空白處旋轉　Shift 加選或框選　拖曳移動　Esc 取消"}
          </small>
        </div>
        {item && selected.length === 1 && (
          <Inspector key={item.id} item={item} />
        )}
        {brush && <BrushPanel />}
        <form
          className={
            brush || (item && selected.length === 1)
              ? "hidden"
              : "flex flex-col bg-[#1c232d]"
          }
          onSubmit={(e) => {
            e.preventDefault();
            build(params);
          }}
        >
          <aside className="w-80 flex-1 min-h-0">
            <h2>地圖參數</h2>
            {Object.entries(fields).map(([section, list]) => (
              <section key={section}>
                <h3>{section}</h3>
                {list.map(([key, title, min, max, step]) => {
                  const v = params[key];
                  return (
                    <label key={key}>
                      {title}
                      {typeof v === "boolean" ? (
                        <input
                          type="checkbox"
                          checked={v}
                          onChange={(e) => change(key, e.target.checked)}
                        />
                      ) : typeof v === "string" ? (
                        <select
                          value={v}
                          onChange={(e) => change(key, e.target.value)}
                        >
                          {Object.entries(options[key]).map(([id, text]) => (
                            <option key={id} value={id}>
                              {text}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          required
                          type="number"
                          key={key + world.digest}
                          defaultValue={v}
                          min={min}
                          max={max}
                          step={step ?? 1}
                          onChange={(e) => {
                            if (e.target.validity.valid)
                              change(key, e.target.valueAsNumber);
                          }}
                        />
                      )}
                    </label>
                  );
                })}
              </section>
            ))}
          </aside>
          <div className="p-3 border-t border-slate-700 flex gap-2">
            <button
              className="justify-center"
              type="button"
              onClick={(e) => {
                if (e.currentTarget.form!.reportValidity())
                  build({ ...params, seed: (params.seed + 1) % 2147483648 });
              }}
            >
              下一個種子
            </button>
            <button className="justify-center bg-emerald-300 text-slate-950 hover:bg-emerald-200">
              {dirty ? "套用並生成" : "重新生成"}
            </button>
          </div>
        </form>
      </div>
      <footer className="flex-wrap">
        <span
          id="status"
          className={failures.length ? "text-red-400" : "text-emerald-300"}
        >
          {items.length} 物件 · 地圖檢查{" "}
          {failures.length ? "FAIL · " + failures.join("、") : "PASS · 8/8"}
        </span>
        <span role="status">{notice}</span>
        <span key={world.digest} id="mapFps" className="ml-auto" />
      </footer>
    </>
  );
}
