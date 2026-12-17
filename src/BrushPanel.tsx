import { biomeChange, useBrush, village } from "./brush";
import { biomes } from "./map";
import { useScene } from "./commands";
const modes = {
  mixed: "混合森林",
  tree: "樹木",
  pine: "松樹",
  grass: "草叢",
  flower: "花",
  mushroom: "蘑菇",
  bush: "灌木",
  rock: "岩石",
  crystal: "水晶",
  erase: "橡皮擦",
  raise: "隆起",
  lower: "凹陷",
  smooth: "平滑",
  flatten: "整平",
  terrace: "梯田",
  noise: "粗糙",
  paint: "地表繪製",
  road: "道路",
};
export function BrushPanel() {
  const b = useBrush();
  const biome = useScene((s) => s.current.world.params.biome);
  const ranges: [keyof typeof b, string, number, number, number][] = [
    ["radius", "半徑", 1, 45, 1],
    ["strength", "強度", 0, 1, 0.05],
    ["spacing", "間距", 0.5, 12, 0.5],
    ["density", "密度", 0, 1, 0.05],
    ["scaleMin", "最小縮放", 0.1, 3, 0.05],
    ["scaleMax", "最大縮放", 0.1, 3, 0.05],
    ["slopeLimit", "最大坡度", 0, 90, 1],
    ["seed", "種子", 0, 99999, 1],
    ["tree", "樹權重", 0, 100, 1],
    ["rock", "石權重", 0, 100, 1],
    ["grass", "草權重", 0, 100, 1],
    ["stepHeight", "階高", 0.5, 8, 0.5],
    ["roadWidth", "路寬", 2, 24, 1],
  ];
  return (
    <aside className="w-80">
      <h2>筆刷</h2>
      <label>
        類型
        <select
          value={b.mode}
          onChange={(e) => useBrush.setState({ mode: e.target.value })}
        >
          {Object.entries(modes).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        生態切換
        <select value={biome} onChange={(e) => biomeChange(e.target.value)}>
          {Object.entries(biomes).map(([k, v]) => (
            <option key={k} value={k}>
              {v[0]}
            </option>
          ))}
        </select>
      </label>
      <label>
        衰減
        <select
          value={b.falloff}
          onChange={(e) => useBrush.setState({ falloff: e.target.value })}
        >
          <option value="smooth">平滑</option>
          <option value="linear">線性</option>
          <option value="flat">固定</option>
        </select>
      </label>
      {b.mode === "paint" && (
        <label>
          地表
          <select
            value={b.surface}
            onChange={(e) => useBrush.setState({ surface: e.target.value })}
          >
            {["草", "沙", "雪", "岩", "泥土"].map((v, i) => (
              <option value={i} key={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
      )}
      {ranges.map(([key, label, min, max, step]) => (
        <label key={key}>
          {label}
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={Number(b[key])}
            onChange={(e) =>
              useBrush.setState({ [key]: e.target.valueAsNumber })
            }
          />
          {String(b[key])}
        </label>
      ))}
      <label>
        避開河流
        <input
          type="checkbox"
          checked={b.waterAvoid}
          onChange={(e) => useBrush.setState({ waterAvoid: e.target.checked })}
        />
      </label>
      <label>
        隨機旋轉
        <input
          type="checkbox"
          checked={b.rotRandom}
          onChange={(e) => useBrush.setState({ rotRandom: e.target.checked })}
        />
      </label>
      <button onClick={village}>生成村莊</button>
    </aside>
  );
}
