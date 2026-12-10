import { defaultClipEffects, type ClipEffectSettings } from "./clipFraming";

export default function ClipEffects({
  value = defaultClipEffects,
  duration,
  onChange,
}: {
  value?: ClipEffectSettings;
  duration: number;
  onChange: (effects: ClipEffectSettings) => void;
}) {
  const maxFade = Math.min(5, duration);
  const controls = [
    { key: "zoom", name: "Zoom", min: 50, max: 300, step: 1, unit: "%" },
    {
      key: "positionX",
      name: "Horizontal position",
      min: -50,
      max: 50,
      step: 1,
      unit: "%",
    },
    {
      key: "positionY",
      name: "Vertical position",
      min: -50,
      max: 50,
      step: 1,
      unit: "%",
    },
    {
      key: "fadeIn",
      name: "Fade in",
      min: 0,
      max: maxFade,
      step: 0.05,
      unit: " s",
    },
    {
      key: "fadeOut",
      name: "Fade out",
      min: 0,
      max: maxFade,
      step: 0.05,
      unit: " s",
    },
  ] as const;

  return (
    <details open className="vsEffects">
      <summary className="cursor-pointer text-sm font-medium">
        Framing and fades
      </summary>
      <div className="mt-3 grid gap-3">
        {controls.map(({ key, name, min, max, step, unit }) => {
          const current = Math.min(max, value[key]);
          return (
            <label className="control" key={key}>
              <span>
                {name}
                <output>
                  {Number(current.toFixed(2))}
                  {unit}
                </output>
              </span>
              <input
                aria-label={name}
                aria-valuetext={Number(current.toFixed(2)) + unit}
                type="range"
                min={min}
                max={max}
                step={step}
                value={current}
                onChange={(event) =>
                  onChange({ ...value, [key]: Number(event.target.value) })
                }
              />
            </label>
          );
        })}
        <label className="vsLine">
          Animate framing
          <input
            type="checkbox"
            aria-label="Animate framing"
            checked={!!value.endFrame}
            onChange={(e) =>
              onChange({
                ...value,
                endFrame: e.target.checked
                  ? {
                      zoom: Math.min(300, value.zoom + 15),
                      positionX: value.positionX,
                      positionY: value.positionY,
                    }
                  : undefined,
              })
            }
          />
        </label>
        {value.endFrame &&
          controls.map(({ key, name, min, max }) => {
            if (key === "fadeIn" || key === "fadeOut") return null;
            const end = value.endFrame!;
            return (
              <label key={key} className="control">
                <span>
                  End {name.toLowerCase()}
                  <output>{Math.round(end[key])}%</output>
                </span>
                <input
                  aria-label={"End " + name.toLowerCase()}
                  type="range"
                  min={min}
                  max={max}
                  step={1}
                  value={end[key]}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      endFrame: { ...end, [key]: Number(e.target.value) },
                    })
                  }
                />
              </label>
            );
          })}
        <button
          className="vsAction justify-self-start"
          type="button"
          disabled={
            !value.endFrame &&
            controls.every(({ key }) => value[key] === defaultClipEffects[key])
          }
          onClick={() => onChange({ ...defaultClipEffects })}
        >
          Reset framing and fades
        </button>
      </div>
    </details>
  );
}
