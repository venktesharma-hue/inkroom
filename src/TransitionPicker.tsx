import {
  transitionLabels,
  type ClipTransition,
  type TransitionKind,
} from "./clipTransitions";

export default function TransitionPicker({
  value,
  onChange,
  disabled = false,
}: {
  value?: ClipTransition;
  onChange: (transition: ClipTransition) => void;
  disabled?: boolean;
}) {
  const kind = value?.kind ?? "cut",
    duration = value?.duration ?? 0.6;
  return (
    <fieldset
      aria-label="Transition at cut"
      disabled={disabled}
      className="grid min-w-0 gap-3"
    >
      <label className="vsLine">
        Transition
        <select
          aria-label="Transition style"
          value={kind}
          onChange={(e) =>
            onChange({ kind: e.target.value as TransitionKind, duration })
          }
        >
          {Object.entries(transitionLabels).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {kind !== "cut" && (
        <label className="control">
          <span>
            Duration<output>{Number(duration.toFixed(2))} s</output>
          </span>
          <input
            aria-label="Transition duration"
            aria-valuetext={duration + " seconds"}
            type="range"
            min="0.1"
            max="2"
            step="0.05"
            value={duration}
            onChange={(e) =>
              onChange({ kind, duration: Number(e.target.value) })
            }
          />
        </label>
      )}
    </fieldset>
  );
}
