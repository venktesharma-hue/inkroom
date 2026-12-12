import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import {
  AudioLines,
  BetweenHorizontalStart,
  Captions,
  Film,
  Minus,
  Plus,
  ScanLine,
} from "lucide-react";
import { clipDuration, timeLabel, type VideoClip } from "./videoProject";
import type { Soundtrack } from "./soundtrack";
import { transitionLabels } from "./clipTransitions";
import "./timeline.css";

type Props = {
  clips: VideoClip[];
  music: Soundtrack | null;
  cursor: number;
  selectedId: string;
  disabled: boolean;
  onSeek: (seconds: number) => void;
  onSelect: (index: number) => void;
  onMove: (from: number, to: number) => void;
  onLayer: (index: number, sourceTime: number, layerId: string) => void;
  onTransition: (incomingIndex: number) => void;
};

// Decode just a handful of frames per clip and let CSS stretch the strip on zoom.
function Filmstrip({ clip }: { clip: VideoClip }) {
  const [frames, setFrames] = useState<string[]>([]);
  const frameCount = Math.max(
    1,
    Math.min(6, Math.ceil((clip.end - clip.start) * 1.5)),
  );
  useEffect(() => {
    setFrames([]);
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "auto";
    const canvas = document.createElement("canvas");
    canvas.width = 90;
    canvas.height = 48;
    const ctx = canvas.getContext("2d");
    const shots: string[] = [];
    let cancelled = false;
    function next() {
      video.currentTime =
        clip.start +
        ((shots.length + 0.5) / frameCount) * (clip.end - clip.start);
    }
    function draw() {
      if (cancelled || !ctx || video.readyState < 2) return;
      const scale = Math.max(
        canvas.width / video.videoWidth,
        canvas.height / video.videoHeight,
      );
      const w = video.videoWidth * scale,
        h = video.videoHeight * scale;
      ctx.drawImage(
        video,
        (canvas.width - w) / 2,
        (canvas.height - h) / 2,
        w,
        h,
      );
      shots.push(canvas.toDataURL("image/jpeg", 0.58));
      if (shots.length < frameCount) next();
      else {
        setFrames(shots);
        release();
      }
    }
    function release() {
      cancelled = true;
      video.removeEventListener("loadedmetadata", next);
      video.removeEventListener("seeked", draw);
      video.removeAttribute("src");
      video.load();
    }
    video.addEventListener("loadedmetadata", next, { once: true });
    video.addEventListener("seeked", draw);
    video.src = clip.asset.url;
    return release;
  }, [clip.asset.url, clip.start, clip.end, frameCount]);
  const images = frames.length ? frames : [clip.asset.thumbnail];
  return (
    <span aria-hidden="true" className="tlFilm">
      {images.map((src, i) => (
        <img
          className={i === 0 ? "vsShot" : undefined}
          key={i}
          src={src}
          alt=""
          draggable={false}
        />
      ))}
    </span>
  );
}

type Cue = {
  key: string;
  layerId: string;
  text: string;
  start: number;
  end: number;
  clipIndex: number;
  sourceTime: number;
  lane: number;
};
function makeLayout(clips: VideoClip[]) {
  let duration = 0;
  const offsets = clips.map((clip) => {
    const offset = duration;
    duration += clipDuration(clip);
    return offset;
  });
  const cues: Cue[] = [];
  clips.forEach((clip, clipIndex) => {
    const layers = [...(clip.textLayers ?? [])];
    const marks = layers.map((layer) => ({
      id: layer.id,
      text: layer.text,
      start: layer.start,
      end: layer.end,
    }));
    if (clip.caption)
      marks.push({
        id: "caption",
        text: clip.caption,
        start: clip.start,
        end: clip.end,
      });
    if (clip.imageLayer)
      marks.push({
        id: "image",
        text: clip.imageLayer.name,
        start: clip.start,
        end: clip.end,
      });
    for (const mark of marks) {
      const from = Math.max(clip.start, mark.start),
        to = Math.min(clip.end, mark.end);
      if (to <= from) continue;
      cues.push({
        key: clip.id + "-" + mark.id,
        layerId: mark.id,
        text: mark.text || "Text",
        start: offsets[clipIndex] + (from - clip.start) / clip.speed,
        end: offsets[clipIndex] + (to - clip.start) / clip.speed,
        clipIndex,
        sourceTime: (from + to) / 2,
        lane: 0,
      });
    }
  });
  const laneEnds: number[] = [];
  cues.sort((a, b) => a.start - b.start);
  for (const cue of cues) {
    const available = laneEnds.findIndex((end) => end <= cue.start);
    cue.lane = available < 0 ? laneEnds.length : available;
    laneEnds[cue.lane] = cue.end;
  }
  return { offsets, duration, cues, lanes: Math.max(1, laneEnds.length) };
}

function tickSpacing(pixelsPerSecond: number) {
  const target = 75 / pixelsPerSecond;
  const base = 10 ** Math.floor(Math.log10(target));
  return ([1, 2, 5, 10].find((n) => n * base >= target) ?? 10) * base;
}

export default function Timeline({
  clips,
  music,
  cursor,
  selectedId,
  disabled,
  onSeek,
  onSelect,
  onMove,
  onLayer,
  onTransition,
}: Props) {
  const { duration, offsets, cues, lanes } = useMemo(
    () => makeLayout(clips),
    [clips],
  );
  const host = useRef<HTMLDivElement>(null),
    content = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState(650),
    [zoom, setZoom] = useState(1);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const observer = new ResizeObserver(() =>
      setViewport(Math.max(1, el.clientWidth)),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const span = duration || 5,
    width = Math.max(viewport, Math.round(viewport * zoom)),
    pps = width / span;
  const spacing = tickSpacing(pps);
  const ticks = Array.from(
    { length: Math.floor(span / spacing) + 1 },
    (_, i) => i * spacing,
  );
  const pct = (time: number) => (100 * time) / span + "%";
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const x = cursor * pps;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth)
      el.scrollLeft = Math.max(0, x - el.clientWidth * 0.3);
  }, [cursor, pps]);
  function seekAt(event: PointerEvent<HTMLElement>) {
    if (!content.current || !duration || disabled) return;
    const rect = content.current.getBoundingClientRect();
    onSeek(
      Math.max(
        0,
        Math.min(
          duration,
          (duration * (event.clientX - rect.left)) / rect.width,
        ),
      ),
    );
  }
  const scrub = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (disabled || !duration || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      seekAt(e);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) seekAt(e);
    },
  };
  return (
    <div className="tlEditor">
      <div className="tlTop">
        <span className="tlTime">
          {timeLabel(cursor)} <span>/ {timeLabel(duration)}</span>
        </span>
        <div className="tlZoom" role="group" aria-label="Timeline zoom">
          <button
            title="Zoom out"
            aria-label="Zoom timeline out"
            disabled={zoom <= 1}
            onClick={() => setZoom((z) => Math.max(1, z / 2))}
          >
            <Minus size={15} />
          </button>
          <button
            title="Fit timeline"
            aria-label="Fit whole timeline"
            onClick={() => setZoom(1)}
          >
            {zoom}×
          </button>
          <button
            title="Zoom in"
            aria-label="Zoom timeline in"
            disabled={zoom >= 16 || !duration}
            onClick={() => setZoom((z) => Math.min(16, z * 2))}
          >
            <Plus size={15} />
          </button>
        </div>
      </div>
      <div className="tlBody">
        <div className="tlLabels" aria-hidden="true">
          <div className="tlRulerLabel">
            <ScanLine size={14} />
          </div>
          <div className="tlVideoLabel">
            <Film size={15} />
            Video
          </div>
          <div style={{ height: lanes * 25 + 8 }}>
            <Captions size={15} />
            Layers
          </div>
          <div className="tlAudioLabel">
            <AudioLines size={15} />
            Music
          </div>
        </div>
        <div className="tlScroll" ref={host}>
          <div className="tlContent" ref={content} style={{ width }}>
            <div
              className="tlRuler"
              {...scrub}
              role="slider"
              tabIndex={disabled || !duration ? -1 : 0}
              aria-label="Timeline ruler"
              aria-valuemin={0}
              aria-valuemax={duration}
              aria-valuenow={Math.min(cursor, duration)}
              aria-valuetext={timeLabel(cursor)}
              aria-disabled={disabled || !duration}
              onKeyDown={(e) => {
                if (disabled || !duration) return;
                const step = e.shiftKey ? 1 : 1 / 30;
                const target =
                  e.key === "Home"
                    ? 0
                    : e.key === "End"
                      ? duration
                      : e.key === "ArrowLeft"
                        ? cursor - step
                        : e.key === "ArrowRight"
                          ? cursor + step
                          : undefined;
                if (target !== undefined) {
                  e.preventDefault();
                  onSeek(Math.max(0, Math.min(duration, target)));
                }
              }}
              style={{ backgroundSize: (pps * spacing) / 5 + "px 5px" }}
            >
              {ticks
                .filter((t) => t === 0 || t * pps < width - 34)
                .map((t) => (
                  <span key={t} style={{ left: pct(t) }}>
                    {spacing < 0.1 ? t.toFixed(2) + "s" : timeLabel(t)}
                  </span>
                ))}
            </div>
            <div className="tlClips vsTrack" aria-label="Video timeline">
              {clips.map((clip, index) => (
                <button
                  key={clip.id}
                  draggable={!disabled}
                  aria-label={
                    "Select clip " + (index + 1) + ": " + clip.asset.name
                  }
                  aria-pressed={clip.id === selectedId}
                  disabled={disabled}
                  title={
                    clip.asset.name + " · " + timeLabel(clipDuration(clip))
                  }
                  style={{
                    left: pct(offsets[index]),
                    width: pct(clipDuration(clip)),
                  }}
                  onClick={() => onSelect(index)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      "application/x-inkroom-clip",
                      clip.id,
                    );
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(e) => {
                    if (
                      e.dataTransfer.types.includes(
                        "application/x-inkroom-clip",
                      )
                    )
                      e.preventDefault();
                  }}
                  onDrop={(e) => {
                    if (
                      disabled ||
                      !e.dataTransfer.types.includes(
                        "application/x-inkroom-clip",
                      )
                    )
                      return;
                    e.preventDefault();
                    e.stopPropagation();
                    const from = clips.findIndex(
                      (c) =>
                        c.id ===
                        e.dataTransfer.getData("application/x-inkroom-clip"),
                    );
                    if (from >= 0 && from !== index) onMove(from, index);
                  }}
                >
                  <span className="tlClipName">{clip.asset.name}</span>
                  <Filmstrip clip={clip} />
                </button>
              ))}
              {!clips.length && (
                <span className="tlHint">
                  Import a video to start the timeline.
                </span>
              )}
            </div>
            <div className="tlCuts">
              {clips.slice(1).map((clip, index) => {
                const kind = clip.transition?.kind ?? "cut";
                return (
                  <button
                    key={clip.id}
                    disabled={disabled}
                    data-kind={kind}
                    title={transitionLabels[kind] + " into " + clip.asset.name}
                    aria-label={
                      "Transition between clips " +
                      (index + 1) +
                      " and " +
                      (index + 2)
                    }
                    aria-description={transitionLabels[kind]}
                    style={{ left: pct(offsets[index + 1]) }}
                    onClick={() => onTransition(index + 1)}
                  >
                    <BetweenHorizontalStart size={13} />
                  </button>
                );
              })}
            </div>
            <div
              className="tlCues"
              style={{ height: lanes * 25 + 8 }}
              {...scrub}
            >
              {cues.map((cue) => (
                <button
                  key={cue.key}
                  disabled={disabled}
                  title={cue.text}
                  aria-label={"Edit layer " + cue.text}
                  style={{
                    left: pct(cue.start),
                    width: pct(cue.end - cue.start),
                    top: 4 + 25 * cue.lane,
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() =>
                    onLayer(cue.clipIndex, cue.sourceTime, cue.layerId)
                  }
                >
                  {cue.text}
                </button>
              ))}
            </div>
            <div className="tlAudio" {...scrub}>
              {music && duration > music.start && (
                <div
                  style={{
                    left: pct(music.start),
                    width: pct(
                      Math.min(duration - music.start, music.buffer.duration),
                    ),
                    opacity: music.muted ? 0.5 : 1,
                  }}
                >
                  <svg
                    aria-hidden="true"
                    preserveAspectRatio="none"
                    viewBox={
                      "0 0 " +
                      music.peaks.length *
                        Math.min(
                          1,
                          (duration - music.start) / music.buffer.duration,
                        ) +
                      " 2"
                    }
                  >
                    <path
                      fill="none"
                      stroke="currentColor"
                      strokeWidth=".78"
                      d={music.peaks
                        .map(
                          (a, i) =>
                            "M" + (i + 0.4) + " " + (1 - a) + "v" + 2 * a,
                        )
                        .join(" ")}
                    />
                  </svg>
                  <span>{music.name}</span>
                </div>
              )}
            </div>
            {!!duration && (
              <div
                className="tlNeedle"
                style={{ left: `clamp(1px, ${pct(cursor)}, calc(100% - 1px))` }}
              >
                <div aria-hidden="true" {...scrub} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
