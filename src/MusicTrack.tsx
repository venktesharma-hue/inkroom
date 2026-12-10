import { useEffect, useRef, useState } from "react";
import { Music2, Plus, Trash2, Volume2, VolumeX } from "lucide-react";
import {
  readSoundtrack,
  scheduleSoundtrack,
  type Soundtrack,
} from "./soundtrack";
import { timeLabel } from "./videoProject";

type Props = {
  track: Soundtrack | null;
  onChange: (track: Soundtrack | null) => void;
  cursor: number;
  playing: boolean;
  duration: number;
  disabled: boolean;
  onLoadingChange?: (loading: boolean) => void;
};

function Waveform({
  track,
  duration,
  cursor,
}: {
  track: Soundtrack;
  duration: number;
  cursor: number;
}) {
  const end = track.start + track.buffer.duration;
  const span = duration || end;
  const left = Math.min(1, track.start / span);
  const visible = Math.min(
    track.buffer.duration,
    Math.max(0, span - track.start),
  );
  const bins = (track.peaks.length * visible) / track.buffer.duration;
  return (
    <div className="relative mx-4 my-2 h-9 overflow-hidden rounded border border-[#374b43] bg-[#161c18]">
      {visible > 0 && (
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${bins} 2`}
          preserveAspectRatio="none"
          className="absolute inset-y-0 h-full bg-[#253f32] text-[#a3d7b5]"
          style={{
            left: left * 100 + "%",
            width: (visible / span) * 100 + "%",
            opacity: track.muted ? 0.45 : 1,
          }}
        >
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="0.7"
            d={track.peaks
              .slice(0, Math.ceil(bins))
              .map((v, i) => {
                const peak = Math.max(0.025, Math.min(1, v));
                return `M${i + 0.4},${1 - peak}v${peak * 2}`;
              })
              .join(" ")}
          />
        </svg>
      )}
      <span
        aria-hidden="true"
        className="absolute inset-y-0 w-px bg-white"
        style={{ left: Math.min(1, cursor / span) * 100 + "%" }}
      />
    </div>
  );
}

export default function MusicTrack({
  track,
  onChange,
  cursor,
  playing,
  duration,
  disabled,
  onLoadingChange,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const running = useRef<{
    start: number;
    clock: number;
    track: Soundtrack;
    duration: number;
    stop: () => void;
  }>();
  const ticket = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locked = disabled || busy;

  function stop() {
    running.current?.stop();
    running.current = undefined;
  }
  function unlockPreview() {
    try {
      const ctx = (audio.current ??= new AudioContext());
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    } catch {
      setError("Audio preview is unavailable in this browser.");
    }
  }
  useEffect(
    () => () => {
      ticket.current++;
      stop();
      if (audio.current) void audio.current.close().catch(() => {});
      audio.current = null;
    },
    [],
  );
  useEffect(() => {
    if (!playing || !track || track.muted || cursor >= duration) {
      stop();
      return;
    }
    unlockPreview();
    const ctx = audio.current;
    if (!ctx) return;
    const state = running.current;
    const expected = state && state.start + ctx.currentTime - state.clock;
    if (
      !state ||
      state.track !== track ||
      state.duration !== duration ||
      Math.abs(expected! - cursor) > 0.13
    ) {
      stop();
      running.current = {
        start: cursor,
        clock: ctx.currentTime,
        track,
        duration,
        stop: scheduleSoundtrack(
          ctx,
          ctx.destination,
          track,
          cursor,
          duration - cursor,
        ),
      };
    }
    // Stop when the video player stalls or waits for the next clip to decode.
    const timer = window.setTimeout(stop, 240);
    return () => window.clearTimeout(timer);
  }, [playing, track, cursor, duration]);

  async function load(file: File) {
    const job = ++ticket.current;
    setBusy(true);
    setError("");
    onLoadingChange?.(true);
    try {
      const decoded = await readSoundtrack(file);
      if (ticket.current === job) onChange(decoded);
    } catch {
      if (ticket.current === job)
        setError("Could not read this audio file. Try an MP3 or WAV file.");
    } finally {
      if (ticket.current === job) {
        setBusy(false);
        onLoadingChange?.(false);
      }
    }
  }
  return (
    <section className="panel vsTimeline" aria-label="Background music">
      <div className="panelHead flex-wrap">
        <h2>
          <Music2 size={16} /> Music
        </h2>
        <button
          type="button"
          className="vsAction"
          disabled={locked}
          onClick={() => {
            unlockPreview();
            input.current?.click();
          }}
        >
          <Plus size={15} />
          {busy ? "Opening audio…" : track ? "Replace audio" : "Add audio"}
        </button>
        <input
          type="file"
          hidden
          ref={input}
          aria-label="Import music"
          accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
          disabled={locked}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) {
              unlockPreview();
              void load(file);
            }
          }}
        />
      </div>
      {error && (
        <p role="alert" className="error mx-4 mt-3">
          {error}
        </p>
      )}
      {track && (
        <>
          <div className="mx-4 mt-3 flex min-w-0 items-center gap-2 text-sm">
            <span className="truncate" title={track.name}>
              {track.name}
            </span>
            <small className="vsSpec shrink-0">
              {timeLabel(track.buffer.duration)}
            </small>
          </div>
          <Waveform track={track} cursor={cursor} duration={duration} />
          <fieldset
            className="flex min-w-0 flex-wrap items-center gap-4 px-4 pb-3 text-sm"
            disabled={locked}
          >
            <label className="flex items-center gap-2">
              Start (s)
              <input
                className="w-20 rounded border border-[#49503f] bg-[#191c17] px-2 py-1"
                aria-label="Music start (seconds)"
                type="number"
                min="0"
                step="0.1"
                key={track.name + "-" + track.start}
                defaultValue={track.start}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                onBlur={(e) => {
                  const entered = e.target.valueAsNumber;
                  const start = Number.isFinite(entered)
                    ? Math.max(0, entered)
                    : track.start;
                  e.target.value = String(start);
                  if (start !== track.start) onChange({ ...track, start });
                }}
              />
            </label>
            <label className="flex flex-wrap items-center gap-2">
              Volume
              <input
                className="w-24 accent-[var(--lime)]"
                type="range"
                aria-label="Music volume"
                min="0"
                max="100"
                value={Math.round(track.volume * 100)}
                onChange={(e) =>
                  onChange({ ...track, volume: Number(e.target.value) / 100 })
                }
              />
              <output className="vsSpec">
                {Math.round(track.volume * 100)}%
              </output>
            </label>
            <button
              className="vsTool"
              type="button"
              aria-label={track.muted ? "Unmute music" : "Mute music"}
              title={track.muted ? "Unmute music" : "Mute music"}
              aria-pressed={track.muted}
              onClick={() => onChange({ ...track, muted: !track.muted })}
            >
              {track.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
            <button
              className="vsTool"
              aria-label="Remove music"
              title="Remove music"
              type="button"
              onClick={() => {
                setError("");
                onChange(null);
              }}
            >
              <Trash2 size={16} />
            </button>
          </fieldset>
        </>
      )}
    </section>
  );
}
