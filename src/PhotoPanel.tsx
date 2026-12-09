import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { defaultPhotoSettings, type PhotoSettings } from "./photo";

const groups = {
  Light: ["exposure", "toneContrast", "highlights", "shadows", "blackPoint"],
  Color: ["warmth", "tint", "vibrance", "saturation"],
  Detail: ["clarity", "noiseReduction"],
} as const;
const labels: Record<keyof PhotoSettings, string> = {
  exposure: "Exposure",
  toneContrast: "Tonal contrast",
  blackPoint: "Black point",
  highlights: "Highlights",
  shadows: "Shadows",
  warmth: "Warmth",
  tint: "Tint",
  vibrance: "Vibrance",
  saturation: "Saturation",
  clarity: "Clarity",
  noiseReduction: "Noise reduction",
};

export function PhotoPanel({
  settings,
  onChange,
  histogram,
}: {
  settings: PhotoSettings;
  onChange: (value: PhotoSettings) => void;
  histogram?: number[];
}) {
  const [group, setGroup] = useState<keyof typeof groups>("Light");
  const peak = histogram ? Math.max(1, ...histogram) : 1;
  const dirty = groups[group].some(
    (k) => settings[k] !== defaultPhotoSettings[k],
  );
  function resetGroup() {
    const next = { ...settings };
    for (const k of groups[group]) next[k] = 0;
    onChange(next);
  }
  return (
    <section className="photoControls" aria-label="Photo adjustments">
      {histogram && (
        <figure className="photoHistogram">
          <figcaption>Photo luminance</figcaption>
          <svg
            viewBox="0 0 256 44"
            preserveAspectRatio="none"
            role="img"
            aria-label="Photo histogram from shadows on the left to highlights on the right"
          >
            <path
              fill="currentColor"
              d={histogram
                .map((count, i) => {
                  const height = 40 * Math.sqrt(count / peak);
                  return `M${i * 4},44v-${height}h4v${height}z`;
                })
                .join(" ")}
            />
          </svg>
        </figure>
      )}
      <div className="photoNav">
        <div className="seg" role="group" aria-label="Photo adjustment group">
          {(Object.keys(groups) as (keyof typeof groups)[]).map((g) => (
            <button
              key={g}
              aria-pressed={g === group}
              onClick={() => setGroup(g)}
            >
              {g}
            </button>
          ))}
        </div>
        <button
          className="iconbtn"
          disabled={!dirty}
          aria-label={"Reset " + group.toLowerCase() + " adjustments"}
          title={"Reset " + group.toLowerCase()}
          onClick={resetGroup}
        >
          <RotateCcw size={15} />
        </button>
      </div>
      {groups[group].map((k) => {
        const ev = k === "exposure",
          value = settings[k],
          min = k === "noiseReduction" ? 0 : ev ? -3 : -100,
          max = ev ? 3 : 100;
        const percent = (100 * (value - min)) / (max - min),
          zero = (100 * (0 - min)) / (max - min);
        const formatted =
          (value > 0 ? "+" : "") +
          (ev ? value.toFixed(1) + " EV" : String(value));
        return (
          <label key={k} className="control">
            <span>
              {labels[k]}
              <output>{formatted}</output>
            </span>
            <input
              type="range"
              min={min}
              max={max}
              step={ev ? 0.1 : 1}
              value={value}
              aria-label={labels[k]}
              aria-valuetext={formatted}
              style={{
                background: `linear-gradient(to right,#494d44 ${Math.min(percent, zero)}%,var(--lime) ${Math.min(percent, zero)}%,var(--lime) ${Math.max(percent, zero)}%,#494d44 ${Math.max(percent, zero)}%)`,
              }}
              onChange={(e) =>
                onChange({ ...settings, [k]: Number(e.target.value) })
              }
            />
          </label>
        );
      })}
    </section>
  );
}
