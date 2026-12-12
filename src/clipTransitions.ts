export const transitionLabels = {
  cut: "Cut",
  "dip-black": "Dip to black",
  "dip-white": "Dip to white",
  "wipe-left": "Wipe left",
  shutters: "Shutters",
  iris: "Iris",
  "push-zoom": "Zoom through",
} as const;

export type TransitionKind = keyof typeof transitionLabels;
export type ClipTransition = { kind: TransitionKind; duration: number };
type Timing = { start: number; end: number; speed: number };

/** Each side of a cut uses half the requested time. Two effects on a short clip share its available time. */
export function boundaryPhase(
  clip: Timing,
  sourceTime: number,
  incoming?: ClipTransition,
  outgoing?: ClipTransition,
) {
  const duration = (clip.end - clip.start) / clip.speed;
  if (!(duration > 0)) return;
  const half = (effect?: ClipTransition) =>
    effect && effect.kind !== "cut" ? Math.max(0, effect.duration / 2) : 0;
  const head = half(incoming),
    tail = half(outgoing);
  if (!head && !tail) return;
  const fit = Math.min(1, duration / (head + tail));
  const time = Math.max(
    0,
    Math.min(duration, (sourceTime - clip.start) / clip.speed),
  );
  if (incoming && time < head * fit) {
    return {
      kind: incoming.kind,
      incoming: true,
      amount: 1 - time / (head * fit),
    };
  }
  const remaining = duration - time;
  if (outgoing && remaining < tail * fit) {
    return {
      kind: outgoing.kind,
      incoming: false,
      amount: 1 - remaining / (tail * fit),
    };
  }
}

/** Draw onto the fully composed frame, after captions and overlays. */
export function drawBoundaryTransition(
  ctx: CanvasRenderingContext2D,
  clip: Timing,
  sourceTime: number,
  incoming?: ClipTransition,
  outgoing?: ClipTransition,
) {
  const phase = boundaryPhase(clip, sourceTime, incoming, outgoing);
  if (!phase) return;
  const { width, height } = ctx.canvas;
  const t = phase.amount * phase.amount * (3 - 2 * phase.amount);
  ctx.save();
  ctx.fillStyle = phase.kind === "dip-white" ? "#fff" : "#000";
  switch (phase.kind) {
    case "wipe-left":
      ctx.fillRect(phase.incoming ? 0 : width * (1 - t), 0, width * t, height);
      break;
    case "shutters": {
      const blades = 8,
        band = height / blades;
      for (let i = 0; i < blades; i++) {
        ctx.fillRect(0, (i + (1 - t) / 2) * band, width, t * band);
      }
      break;
    }
    case "iris":
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.arc(
        width / 2,
        height / 2,
        (Math.hypot(width, height) * (1 - t)) / 2,
        0,
        Math.PI * 2,
      );
      ctx.fill("evenodd");
      break;
    case "push-zoom": {
      // A self-draw samples the canvas as it was before this drawImage call.
      const scale = 1 + 0.35 * t;
      ctx.drawImage(
        ctx.canvas,
        (width * (1 - scale)) / 2,
        (height * (1 - scale)) / 2,
        width * scale,
        height * scale,
      );
      ctx.globalAlpha = t * t;
      ctx.fillRect(0, 0, width, height);
      break;
    }
    default:
      ctx.globalAlpha = t;
      ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}
