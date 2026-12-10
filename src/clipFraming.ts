export type ClipEffectSettings = {
  zoom: number;
  positionX: number;
  positionY: number;
  endFrame?: { zoom: number; positionX: number; positionY: number };
  fadeIn: number;
  fadeOut: number;
};

export const defaultClipEffects: ClipEffectSettings = {
  zoom: 100,
  positionX: 0,
  positionY: 0,
  fadeIn: 0,
  fadeOut: 0,
};

export function framingAt(
  effects: ClipEffectSettings | undefined,
  progress: number,
) {
  const start = effects ?? defaultClipEffects,
    end = start.endFrame;
  if (!end)
    return {
      zoom: start.zoom,
      positionX: start.positionX,
      positionY: start.positionY,
    };
  const t = Math.max(0, Math.min(1, progress));
  const lerp = (a: number, b: number) => a + (b - a) * t;
  return {
    zoom: lerp(start.zoom, end.zoom),
    positionX: lerp(start.positionX, end.positionX),
    positionY: lerp(start.positionY, end.positionY),
  };
}

export function framePlacement(
  frameWidth: number,
  frameHeight: number,
  sourceWidth: number,
  sourceHeight: number,
  effects: Pick<
    ClipEffectSettings,
    "zoom" | "positionX" | "positionY"
  > = defaultClipEffects,
) {
  const fit = Math.min(frameWidth / sourceWidth, frameHeight / sourceHeight);
  const scale = fit * (effects.zoom / 100);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  return {
    left: (frameWidth - width) / 2 + (effects.positionX / 100) * frameWidth,
    top: (frameHeight - height) / 2 + (effects.positionY / 100) * frameHeight,
    width,
    height,
  };
}

type ClipTiming = {
  start: number;
  end: number;
  speed: number;
  effects?: ClipEffectSettings;
};

// Durations use timeline seconds so changing speed keeps a one-second fade one second long.
export function fadeOpacity(clip: ClipTiming, sourceTime: number) {
  const effects = clip.effects;
  if (!effects || (!effects.fadeIn && !effects.fadeOut)) return 0;
  const duration = (clip.end - clip.start) / clip.speed;
  if (duration <= 0) return 0;
  const elapsed = Math.max(
    0,
    Math.min(duration, (sourceTime - clip.start) / clip.speed),
  );
  // Short trims proportionally shorten overlapping fades, leaving one fully exposed frame.
  const fit = Math.min(1, duration / (effects.fadeIn + effects.fadeOut));
  const incoming = effects.fadeIn ? 1 - elapsed / (effects.fadeIn * fit) : 0;
  const outgoing = effects.fadeOut
    ? 1 - (duration - elapsed) / (effects.fadeOut * fit)
    : 0;
  return Math.max(0, incoming, outgoing);
}

export function drawClipFade(
  ctx: CanvasRenderingContext2D,
  clip: ClipTiming,
  sourceTime: number,
) {
  const opacity = fadeOpacity(clip, sourceTime);
  if (!opacity) return;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}
