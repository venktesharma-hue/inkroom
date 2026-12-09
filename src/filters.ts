import { reduceNoise } from "./photo";
import type { Controls } from "./styles";
import { renderGallery } from "./gallery";

const clamp = (n: number, max = 255) => Math.max(0, Math.min(max, n));
const luma = (r: number, g: number, b: number) =>
  0.2126 * r + 0.7152 * g + 0.0722 * b;
function noise(x: number, y: number) {
  let n = Math.imul(x + 1777, 374761393) + Math.imul(y + 101, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function gaussian(gray: Uint8Array, w: number, h: number, sigma: number) {
  const r = Math.ceil(3 * sigma),
    kernel = Array.from({ length: 2 * r + 1 }, (_, i) =>
      Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)),
    );
  const total = kernel.reduce((a, b) => a + b, 0);
  const tmp = new Float32Array(gray.length),
    result = new Float32Array(gray.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++)
        sum += kernel[k + r] * gray[y * w + clamp(x + k, w - 1)];
      tmp[y * w + x] = sum / total;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++)
        sum += kernel[k + r] * tmp[clamp(y + k, h - 1) * w + x];
      result[y * w + x] = sum / total;
    }
  return result;
}
// Smooth small tonal fluctuations before color dodge amplifies them.
// High-contrast boundaries contribute little to their neighbors' averages.
function smoothPencilTones(gray: Uint8Array, w: number, h: number) {
  const source = gray.slice();
  const weights = Array.from({ length: 256 }, (_, delta) =>
    Math.exp(-(delta * delta) / (2 * 12 * 12)),
  );
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x,
        center = source[p];
      let sum = 0,
        total = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const row = clamp(y + dy, h - 1) * w;
        for (let dx = -1; dx <= 1; dx++) {
          const value = source[row + clamp(x + dx, w - 1)];
          const weight =
            (dy === 0 ? 2 : 1) *
            (dx === 0 ? 2 : 1) *
            weights[Math.abs(value - center)];
          sum += value * weight;
          total += weight;
        }
      }
      gray[p] = Math.round(sum / total);
    }
  }
}
// Rolling column sums of R, G, B, luminance and squared luminance.
// Upper and lower bands overlap on the center row as in the Kuwahara filter.
function kuwahara(src: Uint8ClampedArray, w: number, h: number, r: number) {
  const out = new Uint8ClampedArray(src.length);
  const bands = [new Float64Array(w * 5), new Float64Array(w * 5)];
  function addRow(band: Float64Array, y: number, sign: number) {
    const row = clamp(y, h - 1) * w;
    for (let x = 0; x < w; x++) {
      const i = (row + x) * 4,
        j = x * 5,
        L = luma(src[i], src[i + 1], src[i + 2]);
      for (let c = 0; c < 3; c++) band[j + c] += sign * src[i + c];
      band[j + 3] += sign * L;
      band[j + 4] += sign * L * L;
    }
  }
  const area = (r + 1) ** 2;
  for (let k = 0; k <= r; k++) {
    addRow(bands[0], k - r, 1);
    addRow(bands[1], k, 1);
  }
  for (let y = 0; y < h; y++) {
    const boxes = Array.from({ length: 4 }, () => new Float64Array(5));
    function addCol(q: number, x: number, sign: number) {
      const band = bands[q >> 1],
        j = clamp(x, w - 1) * 5;
      for (let c = 0; c < 5; c++) boxes[q][c] += sign * band[j + c];
    }
    for (let q = 0; q < 4; q++)
      for (let k = 0; k <= r; k++) addCol(q, k - (q & 1 ? 0 : r), 1);
    for (let x = 0; x < w; x++) {
      let min = Infinity,
        best = boxes[0];
      for (const box of boxes) {
        const variance = box[4] / area - (box[3] / area) ** 2;
        if (variance < min) {
          min = variance;
          best = box;
        }
      }
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) out[i + c] = best[c] / area;
      out[i + 3] = 255;
      for (let q = 0; q < 4; q++) {
        const left = x - (q & 1 ? 0 : r);
        addCol(q, left, -1);
        addCol(q, left + r + 1, 1);
      }
    }
    addRow(bands[0], y - r, -1);
    addRow(bands[0], y + 1, 1);
    addRow(bands[1], y, -1);
    addRow(bands[1], y + r + 1, 1);
  }
  return out;
}
const wax = [
  [235, 65, 61],
  [253, 154, 45],
  [251, 216, 68],
  [71, 180, 94],
  [54, 159, 213],
  [78, 81, 185],
  [180, 76, 172],
  [56, 48, 54],
];
export function renderStyle(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  controls: Controls,
  mask?: Uint8ClampedArray,
) {
  const { style } = controls,
    d = controls.detail / 100,
    strength = 0.65 + controls.contrast / 90;
  const count = w * h,
    gray = new Uint8Array(count),
    out = new Uint8ClampedArray(src.length);
  const texture = Math.max(0, Math.min(1, (controls.texture ?? 0) / 100));
  if (style === "crayon" || style === "pencil") {
    src = reduceNoise(src, w, h, 78 * (1 - texture));
  }
  // Composite before shading. Keep the original mask for speed lines.
  for (let p = 0; p < count; p++) {
    const i = p * 4,
      a = (src[i + 3] / 255) * (mask ? mask[p] / 255 : 1);
    for (let c = 0; c < 3; c++) src[i + c] = 255 + (src[i + c] - 255) * a;
    src[i + 3] = 255;
    gray[p] = luma(src[i], src[i + 1], src[i + 2]);
  }
  const gallery = renderGallery(src, gray, out, w, h, controls);
  if (gallery) return gallery;
  if (style === "pencil") smoothPencilTones(gray, w, h);
  const scale = Math.max(0.8, Math.min(w, h) / 750);
  const blurred =
    style === "pencil" || style === "manga"
      ? gaussian(gray, w, h, Math.min(6, (1.4 + 2.5 * d) * scale))
      : undefined;
  const smooth =
    style === "pastel" || style === "water"
      ? kuwahara(
          src,
          w,
          h,
          Math.max(1, Math.min(16, Math.round((2 + 5 * (1 - d)) * scale))),
        )
      : src;
  const gain = (v: number) => clamp((v - 128) * strength + 128);
  const period = Math.max(4, Math.round((9 - 4 * d) * scale));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x,
        i = p * 4,
        v = gray[p],
        u = Math.max(0, y - 1) * w,
        b = Math.min(h - 1, y + 1) * w;
      const l = Math.max(0, x - 1),
        r = Math.min(w - 1, x + 1),
        m = y * w;
      const gx =
        gray[u + r] +
        2 * gray[m + r] +
        gray[b + r] -
        gray[u + l] -
        2 * gray[m + l] -
        gray[b + l];
      const gy =
        gray[b + l] +
        2 * gray[b + x] +
        gray[b + r] -
        gray[u + l] -
        2 * gray[u + x] -
        gray[u + r];
      const edge = Math.min(255, Math.hypot(gx, gy) / 3),
        grain = texture > 0 && style !== "pencil" ? noise(x, y) : 0,
        tone = gain(v);
      let R = 255,
        G = 255,
        B = 255;
      if (style === "pencil") {
        // Blur(255-gray) = 255-blur(gray). Dodge denominator is blur(gray).
        const local = blurred![p];
        const tolerance = (1 - texture) * (1.5 + (255 - v) / 90);
        const dodge =
          v === 0 ? 0 : clamp((255 * (v + tolerance)) / Math.max(0.01, local));
        const hatch =
          (x + 2 * y) % period === 0 ? (1 - tone / 255) * 21 * d : 0;
        R =
          G =
          B =
            clamp(
              255 -
                (255 - dodge) * strength * (1.5 + 2 * d) -
                (255 - tone) * 0.16 -
                hatch * texture -
                edge * d * 0.3,
            );
      } else if (style === "manga") {
        const radius = period * Math.sqrt((255 - tone) / 255) * 0.55;
        const dot =
          Math.hypot(
            ((x + ((Math.floor(y / period) % 2) * period) / 2) % period) -
              period / 2,
            (y % period) - period / 2,
          ) < radius;
        const black =
          tone < 15 || v < blurred![p] - (18 - 10 * d) || edge > 75 - 43 * d;
        if (black) {
          R = 23;
          G = 20;
          B = 36;
        } else {
          // Cel shading keeps the photograph's hues on a stepped lightness scale.
          // Indigo shadows and amber highlights also tint monochrome inputs.
          const cel = Math.round(tone / 32) * 30 + 13;
          const tint = Math.sin((Math.PI * tone) / 255);
          const warmth = (tone / 255 - 0.46) * tint * 72;
          const screen = tone < 211 && dot ? 1 - 0.38 * texture : 1;
          R = (cel + 1.35 * (src[i] - v) + warmth) * screen;
          G = (cel + 1.35 * (src[i + 1] - v) - 5 * tint) * screen;
          B = (cel + 1.35 * (src[i + 2] - v) - warmth + 9 * tint) * screen;
        }
        const dx = (x - w * 0.5) / w,
          dy = (y - h * 0.5) / h,
          dist = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx) + Math.PI,
          ray = Math.floor(angle * 110);
        if (
          (mask ? mask[p] < 12 : dist > 0.48) &&
          dist > 0.32 + noise(ray, 2) * 0.21 &&
          angle * 110 - ray < 0.13
        )
          R = G = B = 34;
      } else if (style === "ink") {
        const level = 1 - tone / 255;
        const line =
          (x + y) % period === 0 ||
          (level > 0.38 && (x - y) % period === 0) ||
          (level > 0.67 && (x + 2 * y) % period === 0);
        const ink = edge > 65 - 45 * d || (level > 0.12 && line);
        R = ink ? 31 : 249 - grain * 5 * texture;
        G = ink ? 33 : R - 1;
        B = ink ? 36 : R - 7;
      } else if (style === "crayon") {
        let nearest = wax[0],
          min = Infinity;
        for (const color of wax) {
          const distance =
            (gain(src[i]) - color[0]) ** 2 +
            (gain(src[i + 1]) - color[1]) ** 2 +
            (gain(src[i + 2]) - color[2]) ** 2;
          if (distance < min) {
            min = distance;
            nearest = color;
          }
        }
        const waxAmount = tone > 244 ? 0 : 0.84 - texture * grain * 0.17;
        [R, G, B] = nearest.map((c) => 251 + (c - 251) * waxAmount);
      } else {
        const L = luma(smooth[i], smooth[i + 1], smooth[i + 2]);
        const grainValue =
          texture * (grain - 0.5) * (style === "pastel" ? 23 : 8);
        const pigment = (c: number) => {
          const base = gain(
            L + (smooth[i + c] - L) * (style === "pastel" ? 1.35 : 1.12),
          );
          return style === "pastel"
            ? base + grainValue + texture * 4 * Math.sin((x + 2 * y) / scale)
            : 255 - (255 - base) * 0.72 - edge * d * 0.22 + grainValue;
        };
        R = pigment(0);
        G = pigment(1);
        B = pigment(2);
      }
      out[i] = R;
      out[i + 1] = G;
      out[i + 2] = B;
      out[i + 3] = 255;
    }
  if (style === "crayon") {
    // Move adjacent contour samples together so the wobbly outlines stay continuous.
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (
          Math.abs(gray[p - 1] - gray[p + 1]) +
            Math.abs(gray[p - w] - gray[p + w]) <
          95 - 55 * d
        )
          continue;
        const wobble = (2 + 2 * d) * scale;
        const X = clamp(
          x + Math.round(wobble * Math.sin(y / (12 * scale))),
          w - 1,
        );
        const Y = clamp(
            y + Math.round(wobble * Math.cos(x / (16 * scale))),
            h - 1,
          ),
          i = (Y * w + X) * 4;
        for (let c = 0; c < 3; c++) out[i + c] = out[i + c] * 0.27 + 28;
      }
  }
  return out;
}
