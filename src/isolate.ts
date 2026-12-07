/** Sample all four sides at several depths. Alpha composites against the sketchpad. */
export function shouldIsolate(image: ImageData, sensitivity: number): boolean {
  const { data, width, height } = image;
  const amount = Math.min(1, Math.max(0, sensitivity / 100));
  let samples = 0;
  let darkness = 0;
  let texture = 0;
  let comparisons = 0;
  for (const side of ["top", "right", "bottom", "left"]) {
    const horizontal = side === "top" || side === "bottom";
    const length = horizontal ? width : height;
    const depth = horizontal ? height : width;
    const count = Math.min(160, length);
    for (const fraction of [0, 0.0125, 0.035]) {
      const inset = Math.round((depth - 1) * fraction);
      let last: number[] | undefined;
      for (let i = 0; i < count; i++) {
        const along = Math.round((i * (length - 1)) / Math.max(1, count - 1));
        const x = horizontal
          ? along
          : side === "left"
            ? inset
            : width - inset - 1;
        const y = horizontal
          ? side === "top"
            ? inset
            : height - inset - 1
          : along;
        const p = 4 * (y * width + x);
        const alpha = data[p + 3] / 255;
        const rgb = [data[p], data[p + 1], data[p + 2]].map(
          (v) => 255 + alpha * (v - 255),
        );
        const luma = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
        darkness += luma < 38 + 106 * amount ? 1 : 0;
        if (last) {
          const delta =
            (Math.abs(rgb[0] - last[0]) +
              Math.abs(rgb[1] - last[1]) +
              Math.abs(rgb[2] - last[2])) /
            3;
          texture += delta > 50 - 34 * amount ? 1 : 0;
          comparisons++;
        }
        last = rgb;
        samples++;
      }
    }
  }
  return (
    darkness / samples > 0.68 - 0.39 * amount ||
    texture / Math.max(1, comparisons) > 0.42 - 0.26 * amount
  );
}

/** Cache in-flight and completed masks without retaining photographs after replacement. */
const masks = new WeakMap<ImageData, Promise<Uint8ClampedArray>>();

export function isolateSubject(image: ImageData): Promise<Uint8ClampedArray> {
  const cached = masks.get(image);
  if (cached) return cached;
  const result = inferMask(image).catch((error: unknown) => {
    masks.delete(image);
    throw error;
  });
  masks.set(image, result);
  return result;
}

async function inferMask(image: ImageData): Promise<Uint8ClampedArray> {
  const { segmentForeground } = await import("@imgly/background-removal");
  const assets = new URL(import.meta.env.BASE_URL + "model/", document.baseURI);
  // The raw RGBA input blob is an immutable snapshot. IMG.LY may modify its decoded input.
  const snapshot = new Blob([new Uint8Array(image.data)], {
    type: `image/x-rgba8;width=${image.width};height=${image.height}`,
  });
  const blob = await segmentForeground(snapshot, {
    publicPath: assets.href,
    device: "cpu",
    model: "isnet_quint8",
    proxyToWorker: false,
    rescale: true,
    output: { format: "image/x-rgba8", quality: 1 },
  });
  if (blob.size !== image.data.length)
    throw new Error("The subject mask dimensions do not match the photograph.");
  const rgba = new Uint8Array(await blob.arrayBuffer());
  const alpha = new Uint8ClampedArray(image.width * image.height);
  for (let p = 0; p < alpha.length; p++) alpha[p] = rgba[4 * p + 3];
  return alpha;
}
