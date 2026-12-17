import { looks, styleParams } from "./styles";
import { registry } from "./generator";
import { names, defaults, type Params, type ParamDef } from "./schema";
import { useEditor, update } from "./store";
export function Library() {
  const current = useEditor((s) => s.subtype);
  return (
    <aside className="w-40">
      <h2>資產庫</h2>
      {Object.entries(registry).map(([id, def]) => (
        <div key={id}>
          {def.subtypes[0] === id && <h3>{def.label}</h3>}
          <button
            aria-pressed={current === id}
            onClick={() => {
              if (current !== id)
                useEditor.setState({
                  subtype: id,
                  params: defaults(def.params),
                });
            }}
          >
            {names[id]}
          </button>
        </div>
      ))}
    </aside>
  );
}
export function Control({
  field: f,
  p,
  update,
}: {
  field: ParamDef;
  p: Params;
  update: (patch: Partial<Params>) => void;
}) {
  const value = p[f.key];
  if (f.type === "color")
    return (
      <label>
        {f.label}
        <input
          type="color"
          value={String(value)}
          onChange={(e) => update({ [f.key]: e.target.value })}
        />
      </label>
    );
  if (f.type === "palette")
    return (
      <>
        {Object.entries(p.palette).map(([key, color]) => (
          <label key={key}>
            {names[key]}
            <input
              type="color"
              value={color}
              onChange={(e) =>
                update({ palette: { ...p.palette, [key]: e.target.value } })
              }
            />
          </label>
        ))}
      </>
    );
  if (f.type === "bool")
    return (
      <label>
        {f.label}
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(e) => update({ [f.key]: e.target.checked })}
        />
      </label>
    );
  if (f.type === "enum")
    return (
      <label>
        {f.label}
        <select
          value={String(value)}
          onChange={(e) => update({ [f.key]: e.target.value })}
        >
          {f.options?.map((k) => (
            <option key={k} value={k}>
              {names[k]}
            </option>
          ))}
        </select>
      </label>
    );
  const attrs = {
    min: f.min,
    max: f.max,
    step: f.step,
    value: Number(value),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const v = e.target.valueAsNumber;
      if (
        Number.isFinite(v) &&
        v >= f.min! &&
        v <= f.max! &&
        (f.type !== "int" || Number.isInteger(v))
      )
        update({ [f.key]: v });
    },
  };
  return (
    <label>
      {f.label}
      {f.layer === "form" || f.layer === "style" ? (
        <input aria-label={f.label} type="range" {...attrs} />
      ) : null}
      <input
        aria-label={f.label + "數值"}
        type="number"
        min={f.min}
        max={f.max}
        step={f.step}
        key={String(value)}
        defaultValue={Number(value)}
        onBlur={(event) => {
          const input = event.currentTarget;
          if (input.value && input.validity.valid)
            update({ [f.key]: input.valueAsNumber });
          else input.value = String(value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
    </label>
  );
}
export function Panel() {
  const id = useEditor((s) => s.subtype);
  const fields = registry[id].params;
  const p = useEditor((s) => s.params);
  return (
    <aside className="w-80">
      {id === "human" && <p>低多邊形人偶 · 靜態姿勢，無臉部細節</p>}
      <h2>{names[id]}　/　參數</h2>
      <button onClick={() => update({ seed: (p.seed + 1) % 2147483648 })}>
        下一個變體
      </button>
      <h3>風格預設</h3>
      <div className="grid grid-cols-2 gap-1">
        {looks.map((title, i) => (
          <button
            className="bg-slate-700"
            key={title}
            onClick={() => update(styleParams(id, p, i))}
          >
            {title}
          </button>
        ))}
      </div>
      {Array.from(new Set(fields.map((f) => f.group))).map((group) => (
        <section key={group}>
          <h3>{group}</h3>
          {fields
            .filter((f) => f.group === group)
            .map((f) => (
              <Control p={p} update={update} key={f.key} field={f} />
            ))}
        </section>
      ))}
    </aside>
  );
}
