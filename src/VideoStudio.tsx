import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Clapperboard,
  Download,
  CopyPlus,
  Film,
  FolderPlus,
  MonitorPlay,
  Pause,
  Play,
  Plus,
  Redo2,
  Scissors,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Volume2,
} from "lucide-react";
import {
  clipDuration,
  createClip,
  locateTime,
  outputSize,
  projectDuration,
  timeLabel,
  type VideoClip,
  type VideoAspect,
} from "./videoProject";
import {
  drawVideoFrame,
  exportVideo,
  readVideoAsset,
  videoExportFormat,
} from "./videoEngine";
import { framingAt } from "./clipFraming";
import ClipEffects from "./ClipEffects";
import MusicTrack from "./MusicTrack";
import type { Soundtrack } from "./soundtrack";
import { TextLayers } from "./TextLayers";
import { clipTextLayers } from "./timedTitles";
import { ImageLayerPanel } from "./ImageLayer";
import Timeline from "./Timeline";
import TransitionPicker from "./TransitionPicker";
import type { ClipTransition } from "./clipTransitions";
import "./video.css";

const base = import.meta.env.BASE_URL;
const EPS = 0.04;
function Range({
  name,
  value,
  min,
  max,
  step = 1,
  format,
  change,
}: {
  name: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format: string;
  change: (v: number) => void;
}) {
  return (
    <label className="control">
      <span>
        {name}
        <output>{format}</output>
      </span>
      <input
        aria-label={name}
        aria-valuetext={format}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => change(Number(e.target.value))}
      />
    </label>
  );
}
function TrimPoint({
  name,
  value,
  min,
  max,
  change,
}: {
  name: "in" | "out";
  value: number;
  min: number;
  max: number;
  change: (seconds: number) => void;
}) {
  return (
    <label>
      Trim {name} (s)
      <input
        aria-label={`Trim ${name} seconds`}
        type="number"
        step="0.01"
        min={min}
        max={max}
        defaultValue={+value.toFixed(3)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const entered = e.target.valueAsNumber;
          const seconds = Number.isFinite(entered)
            ? Math.min(max, Math.max(min, entered))
            : value;
          e.target.value = String(+seconds.toFixed(3));
          if (Math.abs(seconds - value) > 0.0005) change(seconds);
        }}
      />
    </label>
  );
}
type ProjectSnapshot = {
  clips: VideoClip[];
  music: Soundtrack | null;
  aspect: VideoAspect;
};
type Seek = { sourceTime: number; key: number };
function Player({
  clip,
  incoming,
  outgoing,
  aspectSize,
  playing,
  seek,
  active,
  onTime,
  onPlaceImage,
  onEnd,
  onError,
}: {
  clip: VideoClip;
  incoming?: ClipTransition;
  outgoing?: ClipTransition;
  aspectSize: { width: number; height: number };
  playing: boolean;
  seek: Seek;
  active: boolean;
  onTime: (time: number) => void;
  onPlaceImage?: (x: number, y: number) => void;
  onEnd: () => void;
  onError: (message: string) => void;
}) {
  const media = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ clip, incoming, outgoing, onTime, onEnd, onError, seek });
  latest.current = { clip, incoming, outgoing, onTime, onEnd, onError, seek };
  const redraw = useCallback(() => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx && media.current)
      drawVideoFrame(ctx, media.current, latest.current.clip, latest.current.incoming, latest.current.outgoing);
  }, []);
  useEffect(() => {
    const el = media.current;
    if (el) {
      el.volume = clip.volume;
      el.muted = clip.volume === 0;
      el.playbackRate = clip.speed;
    }
    redraw();
  }, [clip, incoming, outgoing, aspectSize.width, aspectSize.height, redraw]);
  useEffect(() => {
    const el = media.current!;
    function jump() {
      const c = latest.current.clip;
      el.currentTime = Math.max(
        c.start,
        Math.min(c.end, latest.current.seek.sourceTime),
      );
      redraw();
    }
    if (el.readyState >= 1) jump();
    else el.addEventListener("loadedmetadata", jump, { once: true });
    return () => el.removeEventListener("loadedmetadata", jump);
  }, [clip.id, clip.asset.url, seek.key, redraw]);
  useEffect(() => {
    const el = media.current!;
    let frame = 0,
      disposed = false,
      ended = false,
      lastUpdate = 0;
    function advance() {
      if (ended || disposed) return;
      ended = true;
      el.pause();
      latest.current.onEnd();
    }
    function tick(stamp: number) {
      if (disposed || ended) return;
      if (!el.seeking && el.readyState >= 2) {
        if (el.currentTime >= latest.current.clip.end) {
          advance();
          return;
        }
        redraw();
        if (stamp - lastUpdate > 55) {
          latest.current.onTime(el.currentTime);
          lastUpdate = stamp;
        }
      }
      frame = requestAnimationFrame(tick);
    }
    if (playing && active) {
      el.addEventListener("ended", advance);
      el.play()
        .then(() => {
          if (!disposed) frame = requestAnimationFrame(tick);
        })
        .catch((err) => {
          if (!disposed && err.name !== "AbortError")
            latest.current.onError("This clip could not be played.");
        });
    } else el.pause();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      el.removeEventListener("ended", advance);
      el.pause();
    };
  }, [active, playing, clip.id, redraw, seek.key]);
  const previewScale = Math.min(
    1,
    960 / Math.max(aspectSize.width, aspectSize.height),
  );
  const dragImage = useRef<{
    dx: number;
    dy: number;
    x: number;
    y: number;
  } | null>(null);
  function coordinates(event: React.PointerEvent<HTMLCanvasElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const scale = Math.min(
      box.width / aspectSize.width,
      box.height / aspectSize.height,
    );
    const w = aspectSize.width * scale,
      h = aspectSize.height * scale;
    return {
      x: (event.clientX - box.left - (box.width - w) / 2) / w,
      y: (event.clientY - box.top - (box.height - h) / 2) / h,
    };
  }
  return (
    <>
      <video
        ref={media}
        src={clip.asset.url}
        className="vsMedia"
        playsInline
        preload="auto"
        onSeeked={redraw}
        onLoadedData={redraw}
        aria-hidden="true"
      />
      <canvas
        ref={canvas}
        style={
          onPlaceImage ? { touchAction: "none", cursor: "move" } : undefined
        }
        onPointerDown={(e) => {
          if (!onPlaceImage || !clip.imageLayer) return;
          const point = coordinates(e),
            layer = clip.imageLayer;
          const scale = Math.min(
            (aspectSize.width * layer.width) / layer.image.naturalWidth,
            (aspectSize.height * layer.width) / layer.image.naturalHeight,
          );
          if (
            Math.abs(point.x - layer.x) >
              (scale * layer.image.naturalWidth) / aspectSize.width / 2 ||
            Math.abs(point.y - layer.y) >
              (scale * layer.image.naturalHeight) / aspectSize.height / 2
          )
            return;
          dragImage.current = {
            dx: point.x - layer.x,
            dy: point.y - layer.y,
            x: layer.x,
            y: layer.y,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = dragImage.current;
          if (!d || !clip.imageLayer) return;
          const point = coordinates(e);
          d.x = Math.max(0, Math.min(1, point.x - d.dx));
          d.y = Math.max(0, Math.min(1, point.y - d.dy));
          const ctx = canvas.current?.getContext("2d");
          if (ctx && media.current)
            drawVideoFrame(ctx, media.current, {
              ...clip,
              imageLayer: { ...clip.imageLayer, x: d.x, y: d.y },
            }, incoming, outgoing);
        }}
        onPointerUp={() => {
          const d = dragImage.current;
          dragImage.current = null;
          if (d) onPlaceImage?.(d.x, d.y);
        }}
        onPointerCancel={() => {
          dragImage.current = null;
          redraw();
        }}
        aria-label="Edited video preview"
        width={Math.max(1, Math.round(aspectSize.width * previewScale))}
        height={Math.max(1, Math.round(aspectSize.height * previewScale))}
      />
    </>
  );
}

export default function VideoStudio({ active }: { active: boolean }) {
  const [clips, setClips] = useState<VideoClip[]>([]),
    [selected, select] = useState(""),
    [aspect, setAspect] = useState<VideoAspect>("original");
  const [playing, setPlaying] = useState(false),
    [sourceTime, setSourceTime] = useState(0),
    [seek, setSeek] = useState<Seek>({ sourceTime: 0, key: 0 });
  const [importing, setImporting] = useState(false),
    [progress, setProgress] = useState<number | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [panel, setPanel] = useState<"Clip" | "Layers" | "Motion" | "Transition">("Clip");
  const [music, setMusic] = useState<Soundtrack | null>(null),
    [musicBusy, setMusicBusy] = useState(false);
  const [layerRequest, setLayerRequest] = useState({ id: "", key: 0 });
  const [captionProgress, setCaptionProgress] = useState("");
  const [captionMessage, setCaptionMessage] = useState({ clipId: "", text: "" });
  const [drag, setDrag] = useState(false);
  const past = useRef<ProjectSnapshot[]>([]),
    future = useRef<ProjectSnapshot[]>([]),
    owned = useRef(new Set<string>()),
    alive = useRef(true),
    busyImport = useRef(false);
  const input = useRef<HTMLInputElement>(null),
    controller = useRef<AbortController | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      controller.current?.abort();
      for (const url of owned.current) URL.revokeObjectURL(url);
    };
  }, []);
  useEffect(() => {
    if (!active) {
      setPlaying(false);
      setDrag(false);
      controller.current?.abort();
    }
  }, [active]);
  // Release imported sources once their final visible or undoable edit is discarded.
  useEffect(() => {
    const kept = new Set(
      [
        clips,
        ...[...past.current, ...future.current].map((project) => project.clips),
      ]
        .flat()
        .map((c) => c.asset.url),
    );
    for (const url of owned.current)
      if (!kept.has(url)) {
        URL.revokeObjectURL(url);
        owned.current.delete(url);
      }
  }, [clips, music, aspect]);
  const index = Math.max(
      0,
      clips.findIndex((c) => c.id === selected),
    ),
    clip = clips[index];
  const duration = projectDuration(clips),
    offset = projectDuration(clips.slice(0, index));
  const cursor = clip
    ? Math.max(
        offset,
        Math.min(duration, offset + (sourceTime - clip.start) / clip.speed),
      )
    : 0;
  const size = clips.length
    ? outputSize(clips[0].asset, aspect)
    : { width: 640, height: 360 };
  const format = videoExportFormat(),
    locked = progress !== null || importing || musicBusy || Boolean(captionProgress);
  function go(item: VideoClip, time = item.start) {
    select(item.id);
    setSourceTime(time);
    setSeek((s) => ({ sourceTime: time, key: s.key + 1 }));
  }
  function edit(next: VideoClip[], nextMusic = music, nextAspect = aspect) {
    past.current = [...past.current.slice(-29), { clips, music, aspect }];
    future.current = [];
    setClips(next);
    setMusic(nextMusic);
    setAspect(nextAspect);
    setNotice("");
  }
  function patch(changes: Partial<VideoClip>) {
    if (!clip) return;
    setPlaying(false);
    const next = { ...clip, ...changes };
    edit(clips.map((c) => (c.id === clip.id ? next : c)));
    if (sourceTime < next.start || sourceTime > next.end)
      go(next, Math.max(next.start, Math.min(next.end, sourceTime)));
  }
  async function generateCaptions() {
    if (!clip || locked || controller.current) return;
    const job = new AbortController();
    controller.current = job;
    setPlaying(false);
    setCaptionProgress("Opening audio...");
    setCaptionMessage({ clipId: clip.id, text: "" });
    try {
      const { transcribeClip } = await import("./speechCaptions");
      const cues = await transcribeClip(clip, job.signal, setCaptionProgress);
      if (job.signal.aborted) return;
      if (cues.length) {
        patch({ textLayers: [...(clip.textLayers ?? []).filter(layer => layer.origin !== "speech"), ...cues] });
        setLayerRequest(r => ({ id: cues[0].id, key: r.key + 1 }));
      }
      setCaptionMessage({ clipId: clip.id, text: cues.length
        ? `${cues.length} caption${cues.length === 1 ? "" : "s"} added. Select a caption on the timeline to edit it.`
        : "No English speech was detected in this part of the clip." });
    } catch (err) {
      if (!job.signal.aborted && alive.current)
        setCaptionMessage({ clipId: clip.id, text: err instanceof Error ? err.message : "Could not read the speech in this clip." });
    } finally {
      controller.current = null;
      if (alive.current) setCaptionProgress("");
    }
  }
  function history(undo: boolean) {
    const from = undo ? past : future,
      to = undo ? future : past;
    const next = from.current.pop();
    if (!next) return;
    to.current.push({ clips, music, aspect });
    setClips(next.clips);
    setMusic(next.music);
    setAspect(next.aspect);
    setPlaying(false);
    setNotice("");
    if (next.clips.length) {
      const focus =
        next.clips.find((c) => c.id === selected) ??
        next.clips[Math.min(index, next.clips.length - 1)];
      go(focus);
    }
  }
  async function addFiles(files: File[] | (() => Promise<File[]>)) {
    if (busyImport.current || controller.current) return;
    busyImport.current = true;
    setImporting(true);
    setError("");
    setNotice("");
    setPlaying(false);
    try {
      const items = typeof files === "function" ? await files() : files;
      const added: VideoClip[] = [],
        failures: string[] = [];
      for (const file of items) {
        try {
          const asset = await readVideoAsset(file);
          if (!alive.current) {
            URL.revokeObjectURL(asset.url);
            return;
          }
          owned.current.add(asset.url);
          added.push(createClip(asset));
        } catch {
          failures.push(file.name);
        }
      }
      if (!alive.current) return;
      if (added.length) {
        edit([...clips, ...added]);
        go(added[0]);
      }
      if (failures.length)
        setError(
          "Could not open " +
            failures.join(", ") +
            ". Try a video this browser can play.",
        );
    } catch (e) {
      if (alive.current)
        setError(e instanceof Error ? e.message : "Could not load clips.");
    } finally {
      busyImport.current = false;
      if (alive.current) setImporting(false);
    }
  }
  function samples() {
    void addFiles(() =>
      Promise.all(
        ["wide", "detail"].map(async (shot) => {
          const r = await fetch(base + "video/alpine-" + shot + ".mp4");
          if (!r.ok) throw Error("Could not open sample clips.");
          return new File([await r.blob()], "Alpine " + shot + ".mp4", {
            type: "video/mp4",
          });
        }),
      ),
    );
  }
  function split() {
    if (!clip || sourceTime - clip.start < EPS || clip.end - sourceTime < EPS)
      return;
    const midpoint = framingAt(
      clip.effects,
      (sourceTime - clip.start) / (clip.end - clip.start),
    );
    const after = {
      ...clip,
      id: crypto.randomUUID(),
      start: sourceTime,
      transition: undefined,
      textLayers: clipTextLayers(clip.textLayers, sourceTime, clip.end),
      effects: clip.effects && { ...clip.effects, ...midpoint, fadeIn: 0 },
    };
    const next = clips.slice();
    next.splice(
      index,
      1,
      {
        ...clip,
        end: sourceTime,
        textLayers: clipTextLayers(clip.textLayers, clip.start, sourceTime),
        effects: clip.effects && {
          ...clip.effects,
          endFrame: clip.effects.endFrame ? midpoint : undefined,
          fadeOut: 0,
        },
      },
      after,
    );
    edit(next);
    setPlaying(false);
    go(after);
  }
  function move(from: number, target: number) {
    if (from < 0 || target < 0 || target >= clips.length || from === target)
      return;
    const next = clips.slice();
    const [moved] = next.splice(from, 1);
    next.splice(target, 0, moved);
    edit(next);
    setPlaying(false);
    go(moved);
  }
  function duplicate() {
    if (!clip) return;
    const copy = { ...clip, id: crypto.randomUUID(), transition: undefined };
    const next = clips.slice();
    next.splice(index + 1, 0, copy);
    edit(next);
    setPlaying(false);
    go(copy);
  }
  function remove() {
    const next = clips.filter((c) => c !== clip);
    edit(next);
    setPlaying(false);
    if (next.length) go(next[Math.min(index, next.length - 1)]);
  }
  function scrub(time: number) {
    const loc = locateTime(clips, time);
    if (loc.index < 0) return;
    setPlaying(false);
    go(clips[loc.index], loc.sourceTime);
  }
  function ended() {
    if (index + 1 < clips.length) go(clips[index + 1]);
    else {
      setSourceTime(clip.end);
      setPlaying(false);
    }
  }
  async function save() {
    if (!format || locked || !clips.length) return;
    setPlaying(false);
    setError("");
    setNotice("");
    const action = new AbortController();
    controller.current = action;
    setProgress(0);
    try {
      const blob = await exportVideo(
        clips,
        aspect,
        action.signal,
        setProgress,
        music,
      );
      if (!alive.current || action.signal.aborted) return;
      const url = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.href = url;
      a.download = "inkroom-edit." + format.extension;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setNotice("Export complete");
    } catch (err) {
      if (alive.current && !action.signal.aborted)
        setError(
          err instanceof Error ? err.message : "Could not export video.",
        );
    } finally {
      controller.current = null;
      if (alive.current) setProgress(null);
    }
  }
  useEffect(() => {
    if (!active || locked || !clip) return;
    function key(event: KeyboardEvent) {
      const el = event.target as HTMLElement;
      if (
        event.defaultPrevented ||
        el.closest("input,textarea,select,[contenteditable=true]") ||
        event.altKey
      )
        return;
      const k = event.key.toLowerCase(),
        mod = event.ctrlKey || event.metaKey;
      if (mod && k === "z") {
        event.preventDefault();
        history(!event.shiftKey);
      } else if (mod && k === "y") {
        event.preventDefault();
        history(false);
      } else if (!mod && k === "s") {
        event.preventDefault();
        split();
      } else if (!mod && k === " " && !el.closest("button,a,summary")) {
        event.preventDefault();
        if (!playing && cursor >= duration - 0.002) go(clips[0]);
        setPlaying(!playing);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const button = (
    action: () => void,
    description: string,
    icon: React.ReactNode,
    disabled = false,
  ) => (
    <button
      type="button"
      className="vsTool"
      title={description}
      aria-label={description}
      onClick={action}
      disabled={disabled || locked}
    >
      {icon}
    </button>
  );
  return (
    <main
      className="shell videoStudio"
      hidden={!active}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDrag(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (!locked) void addFiles(Array.from(e.dataTransfer.files));
      }}
    >
      {drag && (
        <div className="drop">
          <Film /> Drop video clips
        </div>
      )}
      <div className="intro">
        <div>
          <h1>
            Video editor<span>.</span>
          </h1>
          <p>
            Cut clips together, layer titles and images, and mix a soundtrack.
          </p>
        </div>
        <button
          className="upload"
          disabled={locked}
          onClick={() => input.current?.click()}
        >
          <FolderPlus size={17} />
          Import clips
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept="video/*,.mp4,.m4v,.mov,.webm,.ogv"
        aria-label="Import video files"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void addFiles(files);
        }}
      />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="vsWorkspace">
        <section className="panel vsViewer">
          <div className="panelHead">
            <h2>
              <MonitorPlay />
              Preview
            </h2>
            {clip && (
              <span className="vsSpec">
                {size.width} × {size.height}
              </span>
            )}
          </div>
          <div className={"vsStage" + (!clip ? " vsEmpty" : "")}>
            {clip ? (
              <Player
                clip={clip}
                incoming={index > 0 ? clip.transition : undefined}
                outgoing={clips[index + 1]?.transition}
                aspectSize={size}
                active={active}
                playing={playing}
                seek={seek}
                onTime={setSourceTime}
                onPlaceImage={
                  !locked && !playing && panel === "Layers" && clip.imageLayer
                    ? (x, y) =>
                        patch({ imageLayer: { ...clip.imageLayer!, x, y } })
                    : undefined
                }
                onEnd={ended}
                onError={(msg) => {
                  setPlaying(false);
                  setError(msg);
                }}
              />
            ) : (
              <div className="vsStarter">
                <Clapperboard size={38} />
                <h3>Start a sequence</h3>
                <p>Drop video clips here or try two Alpine sample shots.</p>
                <button onClick={samples} disabled={locked}>
                  <Play size={15} />
                  Try sample clips
                </button>
              </div>
            )}
          </div>
          <div className="vsTransport">
            <button
              className="vsPlay"
              aria-label={playing ? "Pause timeline" : "Play timeline"}
              disabled={!clip || locked}
              onClick={() => {
                if (!playing && cursor >= duration - 0.002) go(clips[0]);
                setPlaying(!playing);
              }}
            >
              {playing ? <Pause size={17} /> : <Play size={17} />}
            </button>
            <input
              aria-label="Timeline playhead"
              type="range"
              step="0.01"
              min="0"
              max={duration || 1}
              value={cursor}
              disabled={!clip || locked}
              onChange={(e) => scrub(Number(e.target.value))}
            />
            <span className="vsTime">
              {timeLabel(cursor)} / {timeLabel(duration)}
            </span>
          </div>
        </section>
        <aside className="panel vsInspector">
          <div className="panelHead">
            <h2>
              <SlidersHorizontal />
              Clip settings
            </h2>
          </div>
          {clip ? (
            <>
              <div
                className="vsInspectorNav"
                role="group"
                aria-label="Clip tools"
              >
                {(["Clip", "Layers", "Motion", "Transition"] as const).map((p) => (
                  <button
                    key={p}
                    disabled={locked}
                    aria-pressed={panel === p}
                    onClick={() => setPanel(p)}
                  >
                    {p}
                  </button>
                ))}
              </div>
              {panel === "Layers" && (
                <div className="vsSpeech">
                  <h3>Auto captions</h3>
                  <p>English speech. 41 MB on first use. Audio stays on your device.</p>
                  {captionProgress ? (
                    <button className="vsAction" onClick={() => controller.current?.abort()}>Cancel captions</button>
                  ) : (
                    <button className="vsAction" disabled={locked} onClick={generateCaptions}>
                      {clip.textLayers?.some(layer => layer.origin === "speech") ? "Regenerate captions" : "Generate captions"}
                    </button>
                  )}
                  <span role="status">{captionProgress || (captionMessage.clipId === clip.id && captionMessage.text)}</span>
                </div>
              )}
              <fieldset disabled={locked}>
                <div className="vsName" title={clip.asset.name}>
                  <Film size={14} />
                  {clip.asset.name}
                </div>
                {panel === "Layers" ? (
                  <div className="vsExtras">
                    <TextLayers
                      key={clip.id + layerRequest.key}
                      initialSelection={layerRequest.id}
                      layers={clip.textLayers ?? []}
                      start={clip.start}
                      end={clip.end}
                      sourceTime={sourceTime}
                      onChange={(textLayers) => patch({ textLayers })}
                    />
                    <ImageLayerPanel
                      key={clip.id + "image"}
                      layer={clip.imageLayer}
                      disabled={locked}
                      change={(imageLayer) => patch({ imageLayer })}
                    />
                  </div>
                ) : panel === "Transition" ? (
                  index > 0 ? <TransitionPicker value={clip.transition} onChange={transition => patch({ transition })} /> :
                    <p className="vsHint">Select the join between two clips on the timeline to add a transition.</p>
                ) : panel === "Motion" ? (
                  <div className="vsExtras">
                    <ClipEffects
                      value={clip.effects}
                      duration={clipDuration(clip)}
                      onChange={(effects) => patch({ effects })}
                    />
                  </div>
                ) : (
                  <>
                    <div className="vsTrim">
                      <TrimPoint
                        key={clip.id + "in" + clip.start}
                        name="in"
                        value={clip.start}
                        min={0}
                        max={Math.max(0, clip.end - EPS)}
                        change={(start) => patch({ start })}
                      />
                      <TrimPoint
                        key={clip.id + "out" + clip.end}
                        name="out"
                        value={clip.end}
                        min={Math.min(clip.asset.duration, clip.start + EPS)}
                        max={clip.asset.duration}
                        change={(end) => patch({ end })}
                      />
                    </div>
                    <label className="vsLine">
                      Playback speed
                      <select
                        aria-label="Playback speed"
                        value={clip.speed}
                        onChange={(e) =>
                          patch({ speed: Number(e.target.value) })
                        }
                      >
                        {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].map((v) => (
                          <option key={v} value={v}>
                            {v}×
                          </option>
                        ))}
                      </select>
                    </label>
                    <Range
                      name="Clip volume"
                      value={Math.round(clip.volume * 100)}
                      min={0}
                      max={100}
                      format={Math.round(clip.volume * 100) + "%"}
                      change={(v) => patch({ volume: v / 100 })}
                    />
                    <Range
                      name="Brightness"
                      value={Math.round(clip.brightness * 100)}
                      min={25}
                      max={175}
                      format={Math.round(clip.brightness * 100) + "%"}
                      change={(v) => patch({ brightness: v / 100 })}
                    />
                    <Range
                      name="Saturation"
                      value={Math.round(clip.saturation * 100)}
                      min={0}
                      max={200}
                      format={Math.round(clip.saturation * 100) + "%"}
                      change={(v) => patch({ saturation: v / 100 })}
                    />
                    <label className="vsCaption">
                      Caption
                      <input
                        aria-label="Clip caption"
                        maxLength={100}
                        value={clip.caption}
                        placeholder="Add text to this clip"
                        onChange={(e) => patch({ caption: e.target.value })}
                      />
                    </label>
                  </>
                )}
              </fieldset>
            </>
          ) : (
            <p className="vsHint">
              Select a clip to trim it and change its picture or sound.
            </p>
          )}
        </aside>
      </div>
      <section className="panel vsTimeline">
        <div className="panelHead">
          <h2>
            <Film />
            Timeline{" "}
            <small>
              {clips.length} {clips.length === 1 ? "clip" : "clips"}
            </small>
          </h2>
          <div className="vsTools">
            {button(
              () => history(true),
              "Undo",
              <Undo2 size={16} />,
              !past.current.length,
            )}
            {button(
              () => history(false),
              "Redo",
              <Redo2 size={16} />,
              !future.current.length,
            )}
            <button
              className="vsAction"
              disabled={locked}
              onClick={() => input.current?.click()}
            >
              <Plus size={16} />
              Add clips
            </button>
          </div>
        </div>
        <Timeline
          clips={clips} music={music} cursor={cursor} selectedId={clip?.id ?? ""}
          disabled={locked} onSeek={scrub} onMove={move}
          onSelect={i => { setPlaying(false); go(clips[i]); }}
          onLayer={(i, time, id) => {
            setPlaying(false);
            go(clips[i], time);
            setPanel(id === "caption" ? "Clip" : "Layers");
            setLayerRequest(r => ({ id, key: r.key + 1 }));
          }}
          onTransition={i => { setPlaying(false); go(clips[i]); setPanel("Transition"); }}
        />
        <div className="vsTools vsEditTools">
          <button
            className="vsAction"
            disabled={
              locked ||
              !clip ||
              sourceTime - clip.start < EPS ||
              clip.end - sourceTime < EPS
            }
            onClick={split}
          >
            <Scissors size={15} />
            Split at playhead
          </button>
          {button(
            () => move(index, index - 1),
            "Move clip earlier",
            <ArrowLeft size={15} />,
            !clip || index === 0,
          )}
          {button(
            () => move(index, index + 1),
            "Move clip later",
            <ArrowRight size={15} />,
            !clip || index === clips.length - 1,
          )}
          {button(duplicate, "Duplicate clip", <CopyPlus size={15} />, !clip)}
          {button(remove, "Remove selected clip", <Trash2 size={15} />, !clip)}
          {button(
            () => patch({ volume: clip.volume ? 0 : 1 }),
            clip?.volume === 0 ? "Unmute clip" : "Mute clip",
            <Volume2 size={15} />,
            !clip,
          )}
        </div>
      </section>
      <MusicTrack
        track={music}
        onChange={(value) => {
          edit(clips, value);
          setPlaying(false);
        }}
        cursor={cursor}
        playing={playing && active && !locked}
        duration={duration}
        disabled={progress !== null || importing || Boolean(captionProgress)}
        onLoadingChange={setMusicBusy}
      />
      <section className="panel vsOutput">
        <label>
          Frame
          <select
            aria-label="Output frame"
            value={aspect}
            disabled={locked}
            onChange={(e) => edit(clips, music, e.target.value as VideoAspect)}
          >
            {(["original", "16:9", "9:16", "1:1"] as const).map((v) => (
              <option key={v} value={v}>
                {v === "original" ? "Match first clip" : v}
              </option>
            ))}
          </select>
        </label>
        <div role="status" className="vsStatus">
          {importing
            ? "Opening clips…"
            : progress !== null
              ? "Exporting " +
                Math.round(progress * 100) +
                "% · Keep this tab visible"
              : !format
                ? "Video export is unavailable in this browser."
                : notice ||
                  (clips.length
                    ? timeLabel(duration) +
                      " · " +
                      size.width +
                      " × " +
                      size.height
                    : "")}
        </div>
        {progress !== null ? (
          <button
            className="upload"
            onClick={() => controller.current?.abort()}
          >
            Cancel export
          </button>
        ) : (
          <button
            className="vsExport"
            disabled={!clips.length || locked || !format}
            onClick={save}
          >
            <Download size={16} />
            Export {format?.extension.toUpperCase() ?? "video"}
          </button>
        )}
      </section>
      <footer>
        <span>
          <MonitorPlay size={14} />
          Videos stay on this device
        </span>
        <a href={base + "SAMPLE.txt"}>Sample credits</a>
      </footer>
    </main>
  );
}
