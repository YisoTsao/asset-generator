import { useScene } from "./commands";
import { useView, setMode, modes } from "./navigation";
import { looks, styleScene } from "./styles";

export function ViewTools() {
  const { mode, quality, stats } = useView();
  const selected = useScene((s) => s.current.selected.length);
  return (
    <div className="tools viewTools">
      {modes.map((label, i) => (
        <button
          key={label}
          aria-pressed={mode === i}
          onClick={() => setMode(i)}
        >
          {label}
          {i < 3 ? " " + (i + 1) : ""}
        </button>
      ))}
      <select
        aria-label="畫質"
        value={quality}
        onChange={(e) => {
          useView.setState({ quality: Number(e.target.value) });
          e.target.blur();
        }}
      >
        {["低", "中", "高"].map((v, i) => (
          <option key={v} value={i}>
            畫質 · {v}
          </option>
        ))}
      </select>
      <button
        aria-pressed={stats}
        onClick={() => useView.setState({ stats: !stats })}
      >
        效能
      </button>
      <select
        aria-label="風格預設"
        value=""
        disabled={mode >= 3}
        onChange={(e) => {
          styleScene(Number(e.target.value));
          e.target.blur();
        }}
      >
        <option disabled value="">
          {selected ? "選取風格" : "場景風格"}
        </option>
        {looks.map((v, i) => (
          <option key={v} value={i}>
            {v}
          </option>
        ))}
      </select>
    </div>
  );
}
export function Overlay() {
  const { world, items, hidden } = useScene((s) => s.current);
  const { stats, mode } = useView();
  const n = world.params.mapSize;
  const k = 100 / n;
  const { river, fords } = world.terrain;
  return (
    <>
      <output
        id="performance"
        hidden={!stats}
        className="absolute top-3 left-3 z-10 pointer-events-none whitespace-pre rounded-lg bg-slate-950/85 p-3 text-xs leading-5 text-emerald-200"
      />
      {mode >= 3 && (
        <small className="absolute left-3 bottom-12 bg-slate-950/85 p-2 rounded">
          無碰撞預覽 · WASD 移動 · 拖曳轉向 · Shift 加速{" "}
          {mode === 4 ? "· Q 降 E 升" : ""} · Esc 返回
        </small>
      )}
      <svg
        viewBox="0 0 100 100"
        aria-label="小地圖"
        className="mini"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          useView.setState({
            jump: {
              x: (n * (e.clientX - rect.left)) / rect.width,
              y: n * (1 - (e.clientY - rect.top) / rect.height),
            },
          });
        }}
      >
        <g transform={"translate(0 100) scale(" + k + " " + -k + ")"}>
          <polyline
            points={river.points.map((q) => q.join(",")).join(" ")}
            fill="none"
            stroke="#5daccf"
            strokeWidth={river.width}
          />
          {fords.map((f) => (
            <rect
              key={f.y}
              x={f.x - river.width * 0.7}
              y={f.y - f.width / 2}
              width={river.width * 1.4}
              height={f.width}
              fill="#ffcd8b"
            />
          ))}
          {items.map((o) =>
            hidden.includes(o.category) ? null : (
              <circle
                key={o.id}
                cx={o.transform.x}
                cy={o.transform.y}
                r={(o.category === "building" ? 1.6 : 0.58) / k}
                fill={o.category === "building" ? "#ffae89" : "#97c7a6"}
              />
            ),
          )}
        </g>
        <g id="mapCursor">
          <path
            d="M0 -5 L3 3 L0 2 L-3 3 Z"
            fill="#fff"
            stroke="#143333"
            strokeWidth=".6"
          />
        </g>
      </svg>
    </>
  );
}
