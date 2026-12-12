export type TextLayer = {
  id: string;
  origin?: "speech";
  text: string;
  start: number;
  end: number;
  color: string;
  /** Font size as a percentage of the shorter side of the frame. */
  size: number;
  /** Position in the available space, from 0 to 100. */
  x: number;
  y: number;
};

export function clipTextLayers(
  layers: TextLayer[] | undefined,
  start: number,
  end: number,
) {
  return layers
    ?.filter((layer) => layer.start < end && layer.end > start)
    .map((layer) => ({
      ...layer,
      start: Math.max(start, layer.start),
      end: Math.min(end, layer.end),
    }));
}

function layoutLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
) {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      const candidate = line ? line + " " + word : word;
      if (line && ctx.measureText(candidate).width > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Preview and video recorder both call this with the decoded source frame time. */
export function drawTextLayers(
  ctx: CanvasRenderingContext2D,
  layers: TextLayer[] | undefined,
  time: number,
) {
  if (!layers?.length) return;
  const { width, height } = ctx.canvas;
  const short = Math.min(width, height),
    margin = short * 0.035;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  for (const layer of layers) {
    if (time < layer.start || time >= layer.end || !layer.text.trim()) continue;
    let size = (short * layer.size) / 100;
    ctx.font = `700 ${size}px sans-serif`;
    const maxWidth = width - margin * 2;
    const lines = layoutLines(ctx, layer.text, maxWidth);
    // Scale a very tall title as a block so even explicit line breaks fit.
    size = Math.min(size, (height - margin * 2) / (lines.length * 1.22));
    ctx.font = `700 ${size}px sans-serif`;
    const lineHeight = size * 1.22;
    const boxWidth = Math.min(
      maxWidth,
      Math.max(...lines.map((line) => ctx.measureText(line).width)),
    );
    const x = margin + boxWidth / 2 + ((maxWidth - boxWidth) * layer.x) / 100;
    const freeHeight = height - 2 * margin - lines.length * lineHeight;
    let y = margin + (freeHeight * layer.y) / 100 + lineHeight / 2;
    ctx.lineWidth = size * 0.085;
    ctx.strokeStyle = "rgba(12, 15, 11, .84)";
    ctx.fillStyle = layer.color;
    for (const line of lines) {
      ctx.strokeText(line, x, y, maxWidth);
      ctx.fillText(line, x, y, maxWidth);
      y += lineHeight;
    }
  }
  ctx.restore();
}
