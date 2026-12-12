import type { TextLayer } from "./timedTitles";
import type { ClipEffectSettings } from "./clipFraming";
import type { ClipTransition } from "./clipTransitions";
import type { ImageLayer } from "./ImageLayer";

export type VideoAsset = {
  url: string;
  name: string;
  duration: number;
  width: number;
  height: number;
  thumbnail: string;
};

export type VideoClip = {
  id: string;
  asset: VideoAsset;
  start: number;
  end: number;
  speed: number;
  volume: number;
  brightness: number;
  saturation: number;
  caption: string;
  textLayers?: TextLayer[];
  effects?: ClipEffectSettings;
  /** Effect at the cut leading into this clip. */
  transition?: ClipTransition;
  imageLayer?: ImageLayer;
};

export type VideoAspect = "original" | "16:9" | "9:16" | "1:1";

export function createClip(asset: VideoAsset): VideoClip {
  return {
    id: crypto.randomUUID(),
    asset,
    start: 0,
    end: asset.duration,
    speed: 1,
    volume: 1,
    brightness: 1,
    saturation: 1,
    caption: "",
  };
}

export function clipDuration(clip: VideoClip) {
  return (clip.end - clip.start) / clip.speed;
}

export function projectDuration(clips: VideoClip[]) {
  return clips.reduce((sum, clip) => sum + clipDuration(clip), 0);
}

export function locateTime(clips: VideoClip[], seconds: number) {
  let remaining = Math.max(0, seconds);
  for (const [index, clip] of clips.entries()) {
    const duration = clipDuration(clip);
    if (remaining < duration || index === clips.length - 1) {
      return {
        index,
        sourceTime: Math.min(clip.end, clip.start + remaining * clip.speed),
      };
    }
    remaining -= duration;
  }
  return { index: -1, sourceTime: 0 };
}

export function timeLabel(seconds: number) {
  const tenths = Math.round(Math.max(0, seconds) * 10);
  const mins = Math.floor(tenths / 600);
  const secs = String(Math.floor(tenths / 10) % 60).padStart(2, "0");
  return `${mins}:${secs}.${tenths % 10}`;
}

export function outputSize(asset: VideoAsset, aspect: VideoAspect) {
  // Even dimensions also work with encoders using chroma subsampling.
  const even = (size: number) => Math.max(2, Math.round(size / 2) * 2);
  const short = Math.min(asset.width, asset.height);
  const long = Math.max(asset.width, asset.height);
  if (aspect === "original")
    return { width: even(asset.width), height: even(asset.height) };
  if (aspect === "1:1") return { width: even(short), height: even(short) };
  const wide = even(Math.min(long, (short * 16) / 9));
  const high = even((wide * 9) / 16);
  return aspect === "16:9"
    ? { width: wide, height: high }
    : { width: high, height: wide };
}
