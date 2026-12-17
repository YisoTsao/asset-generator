import { useState, useRef } from "react";
import { useScene, select, commit, type Snapshot } from "./commands";
import { encode, decode } from "./project";
import { hash } from "./map";
import { readGlb, missing } from "./external";
import { download, archive, glb, png } from "./output";
let saved = encode(useScene.getState().current);
export function loadProject(json: string) {
  const next = decode(json);
  saved = encode(next);
  useScene.setState({
    current: next,
    focus: "",
    placing: "",
    brush: false,
    gesture: null,
    clipboard: [],
    past: [],
    future: [],
    notice: "",
  });
}
window.addEventListener("beforeunload", (e) => {
  if (encode(useScene.getState().current) !== saved) {
    e.preventDefault();
    e.returnValue = true;
  }
});
export function Files() {
  const { current: s } = useScene();
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState(1920);
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState("all");
  const file = useRef<HTMLInputElement>(null),
    model = useRef<HTMLInputElement>(null);
  async function run(task: () => Promise<string>) {
    setBusy(true);
    try {
      useScene.setState({ notice: await task() });
    } catch (e) {
      useScene.setState({
        notice: e instanceof Error ? e.message : "檔案處理失敗",
      });
    } finally {
      setBusy(false);
    }
  }
  const env = s.environment;
  function environment(patch: Partial<Snapshot["environment"]>) {
    commit({ environment: { ...env, ...patch } });
  }
  return (
    <>
      <button aria-expanded={open} onClick={() => setOpen(!open)}>
        檔案與匯出
      </button>
      {open && (
        <fieldset
          disabled={busy}
          className="absolute z-30 right-4 top-16 bg-slate-800 p-4 rounded-lg shadow-xl w-80 max-h-[85vh] overflow-auto"
        >
          <h2>專案 · {hash(JSON.parse(encode(s)))}</h2>
          <input
            hidden
            type="file"
            accept=".json"
            ref={file}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f)
                run(async () => {
                  loadProject(await f.text());
                  const absent = useScene
                    .getState()
                    .current.items.some(
                      (o) =>
                        "fileName" in o.params &&
                        missing(String(o.params.fileName)),
                    );
                  return absent
                    ? "已載入 · 請重新匯入同名 GLB"
                    : "已載入 map.json v2";
                });
            }}
          />
          <button
            onClick={() => {
              saved = encode(s);
              download("map.json", saved);
              useScene.setState({ notice: "已下載 map.json v2" });
            }}
          >
            下載 map.json
          </button>
          <button onClick={() => file.current?.click()}>載入 map.json</button>
          <button
            onClick={() =>
              run(async () => {
                await navigator.clipboard.writeText(encode(s));
                return "已複製 JSON";
              })
            }
          >
            複製 JSON
          </button>
          <button
            onClick={() =>
              run(async () => {
                const json = encode(s);
                await archive(json);
                saved = json;
                return "已下載專案 ZIP";
              })
            }
          >
            下載專案 ZIP
          </button>
          <label>
            截圖寬度
            <select
              value={width}
              onChange={(e) => setWidth(Number(e.target.value))}
            >
              {[1280, 1920, 2560].map((w) => (
                <option key={w}>{w}</option>
              ))}
            </select>
          </label>
          <button
            onClick={() =>
              run(async () => {
                await png(width);
                return "已下載 PNG";
              })
            }
          >
            下載 PNG
          </button>
          <h3>模型 · Y 朝上 · 公尺</h3>
          <input
            hidden
            ref={model}
            type="file"
            accept=".glb"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f)
                run(async () => {
                  await readGlb(f);
                  select([]);
                  const current = useScene.getState().current;
                  const exists = current.items.some(
                    (o) =>
                      "fileName" in o.params && o.params.fileName === f.name,
                  );
                  if (exists)
                    useScene.setState({
                      current: { ...current, world: { ...current.world } },
                    });
                  else useScene.setState({ placing: "file:" + f.name });
                  setOpen(false);
                  return exists
                    ? "已重新連結 " + f.name
                    : "點擊地形放置 " + f.name;
                });
            }}
          />
          <button onClick={() => model.current?.click()}>匯入靜態 GLB</button>
          <p className="text-xs text-amber-200">
            外部 GLB 請另外保留原檔，讀檔後重新匯入同名檔案。
          </p>
          <label>
            匯出範圍
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="all">全場景</option>
              <option value="selected">選取物件</option>
            </select>
          </label>
          {[false, true].map((gpu) => (
            <button
              key={String(gpu)}
              onClick={() => run(() => glb(s, scope === "selected", gpu))}
            >
              {gpu ? "匯出 GPU 實例化 GLB" : "匯出標準 GLB"}
            </button>
          ))}
          <h3>環境</h3>
          <label>
            日夜
            <input
              type="range"
              min="0"
              max="1"
              step=".05"
              value={env.timeOfDay}
              onChange={(e) =>
                environment({ timeOfDay: e.target.valueAsNumber })
              }
            />
          </label>
          <label>
            霧
            <input
              type="range"
              min="0"
              max="1"
              step=".05"
              value={env.fog}
              onChange={(e) => environment({ fog: e.target.valueAsNumber })}
            />
          </label>
          <label>
            天氣
            <select
              value={env.weather}
              onChange={(e) => environment({ weather: e.target.value })}
            >
              <option value="clear">晴</option>
              <option value="rain">雨</option>
              <option value="snow">雪</option>
            </select>
          </label>
          <label>
            陰影
            <input
              type="checkbox"
              checked={env.shadows}
              onChange={(e) => environment({ shadows: e.target.checked })}
            />
          </label>
          <button onClick={() => setOpen(false)}>關閉</button>
        </fieldset>
      )}
    </>
  );
}
