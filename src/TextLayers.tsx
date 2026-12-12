import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { TextLayer } from "./timedTitles";

type Props = {
  layers: TextLayer[];
  initialSelection?: string;
  start: number;
  end: number;
  sourceTime: number;
  onChange: (layers: TextLayer[]) => void;
};

function TimeField({
  name,
  value,
  min,
  max,
  update,
}: {
  name: string;
  value: number;
  min: number;
  max: number;
  update: (seconds: number) => void;
}) {
  return (
    <label>
      {name}
      <input
        aria-label={name}
        type="number"
        min={min}
        max={max}
        step="0.01"
        defaultValue={Number(value.toFixed(3))}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const entered = e.currentTarget.valueAsNumber;
          const next = Number.isFinite(entered)
            ? Math.min(max, Math.max(min, entered))
            : value;
          e.currentTarget.value = String(Number(next.toFixed(3)));
          if (Math.abs(next - value) > 0.0005) update(next);
        }}
      />
    </label>
  );
}

export function TextLayers({
  initialSelection = "",
  layers,
  start,
  end,
  sourceTime,
  onChange,
}: Props) {
  const [selection, setSelection] = useState(initialSelection);
  const current =
    layers.find((layer) => layer.id === selection) ?? layers.at(-1);
  const minSpan = Math.min(0.01, end - start);
  function update(changes: Partial<TextLayer>) {
    if (current)
      onChange(
        layers.map((layer) =>
          layer.id === current.id ? { ...layer, ...changes } : layer,
        ),
      );
  }
  function add() {
    const id = crypto.randomUUID();
    const from =
      sourceTime > end - minSpan ? start : Math.max(start, sourceTime);
    onChange([
      ...layers,
      {
        id,
        text: "Title",
        start: from,
        end,
        size: 9,
        color: "#ffffff",
        x: 50,
        y: 22,
      },
    ]);
    setSelection(id);
  }
  return (
    <details
      open
      className="vsTextLayers"
      style={{ gridColumn: "1 / -1", minWidth: 0 }}
    >
      <summary style={{ cursor: "pointer", fontWeight: 600 }}>
        Text layers{layers.length ? ` (${layers.length})` : ""}
      </summary>
      <div style={{ display: "grid", gap: 12, marginTop: 12 }}>
        <div className="vsTools">
          <button type="button" className="vsAction" onClick={add}>
            <Plus size={14} />
            Add text layer
          </button>
          {current && (
            <button
              type="button"
              className="vsTool"
              title="Remove text layer"
              aria-label="Remove text layer"
              onClick={() =>
                onChange(layers.filter((layer) => layer.id !== current.id))
              }
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
        {current && (
          <>
            {layers.length > 1 && (
              <label className="vsLine">
                Layer
                <select
                  aria-label="Selected text layer"
                  value={current.id}
                  onChange={(e) => setSelection(e.target.value)}
                  style={{ maxWidth: "70%" }}
                >
                  {layers.map((layer, index) => (
                    <option key={layer.id} value={layer.id}>
                      {index + 1} ·{" "}
                      {layer.text.trim().slice(0, 24) || "Empty text"}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="vsCaption">
              Text
              <textarea
                aria-label="Layer text"
                rows={2}
                maxLength={240}
                placeholder="Write your title"
                value={current.text}
                onChange={(e) => update({ text: e.target.value })}
                style={{
                  width: "100%",
                  resize: "vertical",
                  background: "#191c17",
                  color: "inherit",
                  border: "1px solid var(--border)",
                  borderRadius: 5,
                  padding: 8,
                }}
              />
            </label>
            <div className="vsTrim">
              <TimeField
                key={current.id + "start" + current.start}
                name="Text in (source s)"
                value={current.start}
                min={Math.min(start, current.start)}
                max={current.end - minSpan}
                update={(value) => update({ start: value })}
              />
              <TimeField
                key={current.id + "end" + current.end}
                name="Text out (source s)"
                value={current.end}
                min={current.start + minSpan}
                max={Math.max(end, current.end)}
                update={(value) => update({ end: value })}
              />
            </div>
            <label className="vsLine">
              Text color
              <input
                aria-label="Text color"
                type="color"
                value={current.color}
                onChange={(e) => update({ color: e.target.value })}
              />
            </label>
            {(
              [
                ["size", "Text size", 3, 24],
                ["x", "Horizontal position", 0, 100],
                ["y", "Vertical position", 0, 100],
              ] as const
            ).map(([key, label, min, max]) => (
              <label className="control" key={key}>
                <span>
                  {label}
                  <output>{current[key]}%</output>
                </span>
                <input
                  aria-label={label}
                  type="range"
                  min={min}
                  max={max}
                  value={current[key]}
                  onChange={(e) => update({ [key]: Number(e.target.value) })}
                />
              </label>
            ))}
          </>
        )}
      </div>
    </details>
  );
}
