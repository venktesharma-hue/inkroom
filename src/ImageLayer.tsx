import { useEffect, useRef, useState } from "react";

export type ImageLayer = {
  image: HTMLImageElement;
  name: string;
  x: number;
  y: number;
  width: number;
  opacity: number;
};

export function drawImageLayer(
  ctx: CanvasRenderingContext2D,
  layer?: ImageLayer,
) {
  if (!layer) return;
  const { width, height } = ctx.canvas;
  const scale = Math.min(
    (width * layer.width) / layer.image.naturalWidth,
    (height * layer.width) / layer.image.naturalHeight,
  );
  const w = layer.image.naturalWidth * scale,
    h = layer.image.naturalHeight * scale;
  ctx.save();
  ctx.globalAlpha = layer.opacity;
  ctx.drawImage(
    layer.image,
    width * layer.x - w / 2,
    height * layer.y - h / 2,
    w,
    h,
  );
  ctx.restore();
}

export function ImageLayerPanel({
  layer,
  change,
  disabled,
}: {
  layer?: ImageLayer;
  change: (value: ImageLayer | undefined) => void;
  disabled: boolean;
}) {
  const picker = useRef<HTMLInputElement>(null),
    ticket = useRef(0);
  const [error, setError] = useState(""),
    [opening, setOpening] = useState(false);
  useEffect(
    () => () => {
      ticket.current++;
    },
    [],
  );
  async function load(file: File) {
    const serial = ++ticket.current,
      url = URL.createObjectURL(file);
    setError("");
    setOpening(true);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      if (serial === ticket.current)
        change({
          image: img,
          name: file.name,
          x: 0.5,
          y: 0.5,
          width: 0.35,
          opacity: 1,
        });
    } catch {
      if (serial === ticket.current)
        setError("Choose an image your browser can open.");
    } finally {
      URL.revokeObjectURL(url);
      if (serial === ticket.current) setOpening(false);
    }
  }
  return (
    <div className="layerPanel">
      <button
        className="vsAction"
        disabled={disabled || opening}
        onClick={() => picker.current?.click()}
      >
        {opening
          ? "Opening image…"
          : layer
            ? "Replace image"
            : "Add image overlay"}
      </button>
      <input
        ref={picker}
        hidden
        aria-label="Import overlay image"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void load(f);
        }}
      />
      {error && <p role="alert">{error}</p>}
      {layer && (
        <>
          <p className="vsHint">
            {layer.name} · Drag the image in the preview to position it.
          </p>
          {(["width", "opacity", "x", "y"] as const).map((key, i) => (
            <label className="control" key={key}>
              <span>
                {
                  [
                    "Image size",
                    "Image opacity",
                    "Horizontal position",
                    "Vertical position",
                  ][i]
                }
                <output>{Math.round(layer[key] * 100)}%</output>
              </span>
              <input
                aria-label={
                  [
                    "Image size",
                    "Image opacity",
                    "Horizontal position",
                    "Vertical position",
                  ][i]
                }
                type="range"
                min={key === "width" ? 5 : 0}
                max={100}
                value={Math.round(layer[key] * 100)}
                onChange={(e) =>
                  change({ ...layer, [key]: Number(e.target.value) / 100 })
                }
              />
            </label>
          ))}
          <button className="vsAction" onClick={() => change(undefined)}>
            Remove image overlay
          </button>
        </>
      )}
    </div>
  );
}
