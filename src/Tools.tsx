import { useState } from "react";
import { registry } from "./generator";
import { names } from "./schema";
import { Control } from "./Panel";
import {
  useScene,
  action,
  changeSelected,
  select,
  toggleLayer,
  editable,
  startGesture,
  finishGesture,
  type Item,
} from "./commands";

export function Toolbar() {
  const { current, placing, past, future, snap, brush } = useScene();
  const empty = !current.selected.length;
  return (
    <div className="tools">
      <button onClick={() => select([])} aria-pressed={!placing && !brush}>
        選取
      </button>
      <button
        aria-pressed={brush}
        onClick={() => {
          select([]);
          useScene.setState({ brush: !brush });
        }}
      >
        筆刷
      </button>
      <select
        aria-label="格線吸附"
        value={snap}
        onChange={(e) => {
          useScene.setState({ snap: Number(e.target.value) });
          e.target.blur();
        }}
      >
        {[0, 0.5, 1, 2].map((n) => (
          <option key={n} value={n}>
            {n ? "吸附 " + n + " m" : "自由移動"}
          </option>
        ))}
      </select>
      {(
        [
          ["q", "左轉 Q", empty],
          ["e", "右轉 E", empty],
          ["d", "複製", empty],
          ["delete", "刪除", empty],
          ["z", "復原", !past.length],
          ["y", "重做", !future.length],
        ] as const
      ).map(([key, label, disabled]) => (
        <button key={key} disabled={disabled} onClick={() => action(key)}>
          {label}
        </button>
      ))}
      <span className="text-emerald-300">
        {placing
          ? "放置" +
            (names[placing] ?? placing.slice(5)) +
            " · Shift 連放 · Esc 取消"
          : "已選 " + current.selected.length + " 件"}
      </span>
    </div>
  );
}
export function Assets() {
  const [query, setQuery] = useState("");
  const { current: s, placing } = useScene();
  return (
    <>
      <h2>放置資產</h2>
      <div className="grid grid-cols-2 gap-x-1">
        {Object.entries(registry).map(([key, def]) => (
          <button
            key={key}
            disabled={s.hidden.includes(def.id) || s.locked.includes(def.id)}
            aria-pressed={placing === key}
            onClick={() => {
              select([]);
              useScene.setState({ placing: placing === key ? "" : key });
            }}
          >
            {names[key]}
          </button>
        ))}
      </div>
      <h3>圖層</h3>
      {Object.entries({
        building: "建築",
        flora: "花草",
        prop: "道具",
        vehicle: "載具",
        character: "人物",
        external: "外部",
      }).map(([key, title]) => (
        <div className="flex items-center gap-1" key={key}>
          {title}
          {(["hidden", "locked"] as const).map((k) => (
            <button
              className="flex-1 px-1"
              key={k}
              aria-label={title + (k === "locked" ? "鎖定" : "隱藏")}
              aria-pressed={s[k].includes(key)}
              onClick={() => toggleLayer(k, key)}
            >
              {k === "locked" ? "鎖定" : "隱藏"}
            </button>
          ))}
        </div>
      ))}
      <h3>物件清單</h3>
      <input
        className="w-full bg-slate-900 rounded p-2"
        type="search"
        placeholder="搜尋名稱或編號"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="overflow-auto max-h-52">
        {s.items
          .filter((o) => ((names[o.subtype] ?? "岩石") + o.id).includes(query))
          .map((o) => (
            <button
              key={o.id}
              disabled={!editable(o)}
              aria-pressed={s.selected.includes(o.id)}
              onClick={(e) =>
                select(e.shiftKey ? [...s.selected, o.id] : [o.id], o.id)
              }
            >
              {names[o.subtype] ?? "岩石"}{" "}
              <span className="text-xs text-slate-400">{o.id}</span>
            </button>
          ))}
      </div>
    </>
  );
}
export function Inspector({ item }: { item: Item }) {
  const t = item.transform;
  const params = item.params;
  return (
    <aside
      className="w-80"
      onPointerDown={(e) => {
        if (e.target instanceof HTMLInputElement && e.target.type === "range")
          startGesture();
      }}
      onPointerUp={finishGesture}
      onPointerCancel={finishGesture}
    >
      <h2>
        {names[item.subtype] ?? "岩石"} · {item.id}
      </h2>
      <h3>變換</h3>
      <div data-testid="transform" className="text-xs">
        X {t.x.toFixed(2)}　Y {t.y.toFixed(2)}　Z {t.z.toFixed(2)}　{" · 旋轉 "}
        {t.rotDeg.toFixed(1)}°
      </div>
      <label>
        縮放
        <input
          type="range"
          min=".1"
          max="4"
          step=".05"
          value={t.scale}
          onChange={(e) =>
            changeSelected((o) => ({
              ...o,
              transform: { ...o.transform, scale: Number(e.target.value) },
            }))
          }
        />
        {t.scale.toFixed(2)}
      </label>
      {item.subtype === "external" ? (
        <p>{String("fileName" in params ? params.fileName : "")}</p>
      ) : "trisMax" in params ? (
        registry[item.subtype].params
          .filter((f) => f.layer !== "budget")
          .map((f) => (
            <Control
              key={f.key}
              field={f}
              p={params}
              update={(patch) =>
                changeSelected((o) => ({
                  ...o,
                  params: { ...params, ...patch },
                }))
              }
            />
          ))
      ) : (
        <label>
          半徑
          <input
            type="range"
            min=".2"
            max="5"
            step=".1"
            value={params.radius}
            onChange={(e) =>
              changeSelected((o) => ({
                ...o,
                params: { ...params, radius: Number(e.target.value) },
              }))
            }
          />
        </label>
      )}
    </aside>
  );
}
