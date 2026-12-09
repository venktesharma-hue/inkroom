import { exposureScale } from "./exposure";

export const defaultPhotoSettings = {
  exposure: 0,
  blackPoint: 0,
  toneContrast: 0,
  highlights: 0,
  shadows: 0,
  warmth: 0,
  tint: 0,
  vibrance: 0,
  saturation: 0,
  clarity: 0,
  noiseReduction: 0,
};
export type PhotoSettings = typeof defaultPhotoSettings;
const linear = Float64Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});
const encoded = Uint8ClampedArray.from({ length: 16385 }, (_, i) => {
  const v = i / 16384;
  return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
});
const unit = (v: number) => Math.min(1, Math.max(0, v));
const encode = (v: number) => encoded[Math.round(unit(v) * 16384)];

// Range-weighted RGB neighborhoods preserve high-contrast edges and ignore hidden pixels.
export function reduceNoise(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  amount: number,
) {
  if (amount <= 0) return src;
  const output = src.slice(),
    sigma = 7 + amount * 0.3,
    strength = amount / 100;
  const weights = Float32Array.from({ length: 256 }, (_, d) =>
    Math.exp(-(d * d) / (2 * sigma * sigma)),
  );
  const radius = amount >= 60 ? 2 : 1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = 4 * (y * w + x);
      if (!src[p + 3]) continue;
      let rs = 0,
        gs = 0,
        bs = 0,
        total = 0;
      for (
        let j = Math.max(0, y - radius);
        j <= Math.min(h - 1, y + radius);
        j++
      ) {
        for (
          let i = Math.max(0, x - radius);
          i <= Math.min(w - 1, x + radius);
          i++
        ) {
          const q = 4 * (j * w + i);
          const dist = Math.max(
            Math.abs(src[p] - src[q]),
            Math.abs(src[p + 1] - src[q + 1]),
            Math.abs(src[p + 2] - src[q + 2]),
          );
          const weight =
            (weights[dist] * src[q + 3]) / (1 + (i - x) ** 2 + (j - y) ** 2);
          total += weight;
          rs += src[q] * weight;
          gs += src[q + 1] * weight;
          bs += src[q + 2] * weight;
        }
      }
      output[p] += strength * (rs / total - src[p]);
      output[p + 1] += strength * (gs / total - src[p + 1]);
      output[p + 2] += strength * (bs / total - src[p + 2]);
    }
  return output;
}

export function adjustPhoto(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  s: PhotoSettings,
) {
  if (Object.values(s).every((v) => v === 0)) return src;
  const clean = reduceNoise(src, w, h, s.noiseReduction);
  if (Object.entries(s).every(([k, v]) => k === "noiseReduction" || v === 0))
    return clean;
  const black = s.blackPoint * 0.00022;
  const out = clean.slice(),
    exposure = exposureScale(s.exposure, black);
  const red = exposure * 2 ** (s.warmth * 0.004 + s.tint * 0.0015);
  const green = exposure * 2 ** (-s.tint * 0.003);
  const blue = exposure * 2 ** (-s.warmth * 0.004 + s.tint * 0.0015);
  const light = (p: number) =>
    0.2126 * clean[p] + 0.7152 * clean[p + 1] + 0.0722 * clean[p + 2];
  const radius = Math.max(2, Math.min(12, Math.round(Math.min(w, h) / 150)));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = 4 * (y * w + x);
      if (!clean[p + 3]) continue;
      const r = Math.max(0, linear[clean[p]] - black) * red,
        g = Math.max(0, linear[clean[p + 1]] - black) * green,
        b = Math.max(0, linear[clean[p + 2]] - black) * blue;
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b,
        tone = unit(Math.sqrt(l));
      let ev =
        ((1.6 * s.shadows) / 100) * (1 - tone) ** 3 +
        ((1.3 * s.highlights) / 100) * tone ** 3;
      if (s.clarity) {
        let sum = 0,
          total = 0;
        for (let dy = -radius; dy <= radius; dy += radius)
          for (let dx = -radius; dx <= radius; dx += radius) {
            const q =
              4 *
              (Math.min(h - 1, Math.max(0, y + dy)) * w +
                Math.min(w - 1, Math.max(0, x + dx)));
            sum += light(q) * clean[q + 3];
            total += clean[q + 3];
          }
        ev += ((light(p) - sum / total) / 125) * (s.clarity / 100);
      }
      const contrast =
        s.toneContrast === 0
          ? 1
          : (Math.max(0.002, l) / 0.18) ** (s.toneContrast * 0.004);
      const gain = 2 ** ev * contrast,
        maximum = Math.max(r, g, b);
      const muted = maximum ? Math.min(r, g, b) / maximum : 0;
      const sat =
        (1 + s.saturation / 100) * (1 + ((0.95 * s.vibrance) / 100) * muted);
      out[p] = encode((l + (r - l) * sat) * gain);
      out[p + 1] = encode((l + (g - l) * sat) * gain);
      out[p + 2] = encode((l + (b - l) * sat) * gain);
    }
  return out;
}

export function photoHistogram(pixels: Uint8ClampedArray) {
  const bins = new Uint32Array(64);
  const stride = Math.max(1, Math.ceil(pixels.length / (4 * 65536)));
  for (let p = 0; p < pixels.length; p += 4 * stride) {
    if (pixels[p + 3] === 0) continue;
    const luminance =
      0.2126 * pixels[p] + 0.7152 * pixels[p + 1] + 0.0722 * pixels[p + 2];
    bins[Math.min(63, Math.floor(luminance / 4))]++;
  }
  return Array.from(bins);
}
