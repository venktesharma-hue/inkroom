import type { Controls } from "./styles";

type RGB = readonly number[];
type Shader = (x: number, y: number, p: number) => RGB;
const unit = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
function random(x: number, y: number) {
  let n = Math.imul(x + 377, 374761393) + Math.imul(y + 19, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
// Precompute the pigment ramps so interpolation costs stay independent of image size.
function palette(hex: string) {
  const stops = hex
    .split(" ")
    .map((s) => [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)));
  const colors = Array.from({ length: 256 }, (_, i) => {
    const t = (i * (stops.length - 1)) / 255,
      j = Math.floor(t);
    return stops[j].map((v, c) =>
      mix(v, stops[Math.min(j + 1, stops.length - 1)][c], t - j),
    );
  });
  return (t: number) => colors[Math.round(unit(t) * 255)];
}
const neon = palette("090619 28145b 672185 e72499 52eaff");
const panes = palette("13284e 1a6085 1d9797 75b7aa f3bb56 d45d2b ffdd8b");
const paper = palette(
  "1f424b 32596b 50758a 738ca1 b17b81 de785b f1a66e fbd394",
);
const wood = palette("1c2d3e 2b4250 4a6369 9b9a83 cd9f71 b7593d f0d4a1");
const thermal = palette("060221 2c0673 8c0f95 e03346 ff9012 ffe03e ffffe8");
const clay = palette("2d344a 4b5972 85929e be9886 ffac70");
const blue = palette("071f49 0d4179 2973a4 92c1cf ecefd5");
const atlas = palette("376154 7d9d73 b8bf91 dbc897 eddbb8");
const embroidery = palette("1b2734 465a68 898a8c b47758 efa56f");
const night = palette("070d1f 111f41 223050");
const arcade =
  "101530 20233f 323050 484462 505b72 757e8f 9b9997 b9ac9b e4c8a8 fce5b5 7f454d a74e49 ce5c43 ec7e45 f89f53 ffc272"
    .split(" ")
    .map((s) => [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)));

export function renderGallery(
  src: Uint8ClampedArray,
  gray: Uint8Array,
  out: Uint8ClampedArray,
  w: number,
  h: number,
  controls: Controls,
) {
  const style = controls.style;
  const texture = unit((controls.texture ?? 0) / 100);
  if (["pencil", "manga", "pastel", "crayon", "ink", "water"].includes(style))
    return;
  const scale = Math.max(0.65, Math.min(w, h) / 380);
  const detail = controls.detail / 100,
    size = scale * (1.4 - 0.68 * detail);
  const at = (x: number, y: number) =>
    Math.min(h - 1, Math.max(0, Math.round(y))) * w +
    Math.min(w - 1, Math.max(0, Math.round(x)));
  const histogram = new Uint32Array(256);
  for (const value of gray) histogram[value]++;
  function percentile(q: number) {
    let sum = 0;
    for (let i = 0; i < 255; i++) {
      sum += histogram[i];
      if (sum >= q * gray.length) return i;
    }
    return 255;
  }
  const lo = percentile(0.01),
    hi = percentile(0.997);
  const lookup = Array.from({ length: 256 }, (_, i) => {
    const base = hi - lo > 16 ? (i - lo) / (hi - lo) : i / 255;
    return unit((base - 0.5) * (0.66 + (controls.contrast / 100) * 0.9) + 0.5);
  });
  const T = (p: number) => lookup[gray[p]];
  // A small blur stabilizes relief, paper contours and cell assignment.
  const smooth = new Uint8Array(gray.length),
    edges = new Uint8Array(gray.length);
  const r = Math.max(1, Math.round(size * 1.7)),
    row = new Uint8Array(gray.length);
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let dx = -r; dx <= r; dx++) sum += gray[at(dx, y)];
    for (let x = 0; x < w; x++) {
      row[y * w + x] = sum / (2 * r + 1);
      sum += gray[at(x + r + 1, y)] - gray[at(x - r, y)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let dy = -r; dy <= r; dy++) sum += row[at(x, dy)];
    for (let y = 0; y < h; y++) {
      smooth[y * w + x] = sum / (2 * r + 1);
      sum += row[at(x, y + r + 1)] - row[at(x, y - r)];
    }
  }
  const S = (x: number, y: number) => lookup[smooth[at(x, y)]];
  const step = Math.max(1, Math.round(size));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = T(at(x + step, y)) - T(at(x - step, y)),
        dy = T(at(x, y + step)) - T(at(x, y - step));
      edges[y * w + x] = 255 * unit(Math.hypot(dx, dy) * 2.5);
    }
  function cellShader(): Shader {
    const glass = style === "glass";
    const pitch = glass
      ? Math.max(
          3,
          Math.round((Math.min(w, h) / 800) * (4 + 14 * (1 - detail) ** 1.3)),
        )
      : Math.max(5, Math.round(21 * size));
    const leadWidth = Math.max(0.65, pitch * 0.12),
      cols = Math.ceil(w / pitch),
      rows = Math.ceil(h / pitch);
    const seeds = Array.from({ length: cols * rows }, (_, k) => {
      const cx = k % cols,
        cy = Math.floor(k / cols);
      const x = Math.min(w - 1, (cx + 0.18 + random(cx, cy) * 0.64) * pitch);
      const y = Math.min(
        h - 1,
        (cy + 0.18 + random(cy, cx + 90) * 0.64) * pitch,
      );
      const p = at(x, y);
      return {
        x,
        y,
        p,
        t: glass ? T(p) : S(x, y),
        jitter: (random(cx + 77, cy) - 0.5) * 0.13,
      };
    });
    return (x, y, p) => {
      const cx = Math.floor(x / pitch),
        cy = Math.floor(y / pitch),
        t = glass ? T(p) : lookup[smooth[p]];
      let first = Infinity,
        second = Infinity,
        seed = seeds[cy * cols + cx];
      for (let j = Math.max(0, cy - 2); j <= Math.min(rows - 1, cy + 2); j++)
        for (
          let i = Math.max(0, cx - 2);
          i <= Math.min(cols - 1, cx + 2);
          i++
        ) {
          const s = seeds[j * cols + i];
          let dist =
            (x - s.x) ** 2 + (y - s.y) ** 2 + ((s.t - t) * pitch * 3.4) ** 2;
          if (glass) {
            // Keep boundaries between different hues even when they share a luminance.
            const colorScale = pitch / 255;
            const dr = (src[4 * p] - src[4 * s.p]) * colorScale;
            const db = (src[4 * p + 2] - src[4 * s.p + 2]) * colorScale;
            dist += dr * dr + db * db;
          }
          if (dist < first) {
            second = first;
            first = dist;
            seed = s;
          } else if (dist < second) second = dist;
        }
      const boundary = Math.sqrt(second) - Math.sqrt(first);
      if (glass) {
        // Pigment follows local contrast so a feature narrower than one pane survives.
        const deviation = Math.abs(t - seed.t);
        const localWeight = 0.25 + 0.7 * unit(deviation * 5);
        const col = panes(mix(seed.t, t, localWeight) + seed.jitter * 0.4);
        const lead = unit(boundary / leadWidth);
        return col.map((v, c) => {
          const pigment = mix(src[4 * seed.p + c], src[4 * p + c], localWeight);
          const fill = mix(v, pigment, 0.45) + (t - seed.t) * 44;
          return mix(24 + 4 * c, fill, 0.22 + 0.78 * lead);
        });
      }
      const rim = boundary / size;
      const shade =
        (Math.min(1, rim / 5) - 0.5) * 18 +
        ((seed.y - y + seed.x - x) / pitch) * 12;
      return clay(0.75 * t + 0.25 * T(p)).map(
        (v) => v + shade + 2 * Math.sin((Math.hypot(x, y) * 1.2) / size),
      );
    };
  }
  function retroShader(): Shader {
    const block = Math.max(2, Math.round(5 * size)),
      cols = Math.ceil(w / block),
      rows = Math.ceil(h / block);
    const pixels = Array.from({ length: cols * rows }, (_, k) => {
      const left = (k % cols) * block,
        top = Math.floor(k / cols) * block,
        rgb = [0, 0, 0];
      let count = 0;
      for (let y = top; y < Math.min(top + block, h); y++)
        for (let x = left; x < Math.min(left + block, w); x++) {
          const i = (y * w + x) * 4;
          for (let c = 0; c < 3; c++) rgb[c] += src[i + c];
          count++;
        }
      const bias =
        (((k % cols) + Math.floor(k / cols)) % 2 ? 1 : -1) * 5 * texture;
      for (let c = 0; c < 3; c++)
        rgb[c] = 255 * lookup[Math.round(rgb[c] / count)] + bias;
      let best = arcade[0],
        min = Infinity;
      for (const col of arcade) {
        const dist = col.reduce((sum, v, c) => sum + (rgb[c] - v) ** 2, 0);
        if (dist < min) {
          min = dist;
          best = col;
        }
      }
      return best;
    });
    return (x, y) =>
      pixels[Math.floor(y / block) * cols + Math.floor(x / block)];
  }
  function getShader(): Shader {
    switch (style) {
      case "clay":
      case "glass":
        return cellShader();
      case "retro":
        return retroShader();
      case "neon":
        return (x, y, p) => {
          const col = neon(T(p)),
            pink = edges[at(x - step, y)] / 255,
            cyan = edges[at(x + step, y)] / 255;
          return [
            col[0] + 155 * pink,
            col[1] + 205 * cyan,
            col[2] + 165 * Math.max(pink, cyan),
          ];
        };
      case "riso":
        return (x, y, p) => {
          const dot = (angle: number) =>
            0.5 +
            0.25 *
              (Math.cos(
                ((x * Math.cos(angle) + y * Math.sin(angle)) * 1.6) / size,
              ) +
                Math.cos(
                  ((-x * Math.sin(angle) + y * Math.cos(angle)) * 1.6) / size,
                ));
          const px = at(x - 3 * size, y + 2 * size) * 4;
          const a = mix(
            unit((1 - T(at(x + 2 * size, y))) * 0.9),
            unit(((1 - T(at(x + 2 * size, y))) * 0.9 - dot(0.48)) * 6 + 0.47),
            texture,
          );
          const b = mix(
            unit(((src[px] - src[px + 2]) / 255) * 2.1 + 0.22 * T(p)),
            unit(
              (((src[px] - src[px + 2]) / 255) * 2.1 +
                0.22 * T(p) -
                dot(-0.42)) *
                6 +
                0.47,
            ),
            texture,
          );
          const c = mix(
            unit((0.53 - T(p)) * 1.65),
            unit(((0.53 - T(p)) * 1.65 - dot(1)) * 6 + 0.47),
            texture,
          );
          const grain = (random(x, y) - 0.5) * texture * 6;
          return [
            255 * (1 - 0.78 * a) * (1 - 0.8 * c) + grain,
            237 * (1 - 0.33 * a) * (1 - 0.64 * b) * (1 - 0.77 * c) + grain,
            201 * (1 - 0.32 * a) * (1 - 0.63 * b) * (1 - 0.57 * c) + grain,
          ];
        };
      case "paper":
        return (x, y, p) => {
          const band = (v: number) => Math.round(unit(v) * 7);
          const z = band(
            lookup[smooth[p]] + (random(x, y) - 0.5) * texture * 0.012,
          );
          const behind = band(S(x - 3 * size, y - 4 * size)) < z;
          const rim = band(S(x - size, y - size)) > z;
          return paper(z / 7).map(
            (v) =>
              v * (behind ? 0.76 : 1) +
              (rim ? 13 : 0) +
              (random(x, y) - 0.5) * texture * 5,
          );
        };
      case "stars":
        return (x, y, p) =>
          random(x, y) > 1 - (texture * 0.003) / (size * size)
            ? [135, 151, 178]
            : night(T(p));
      case "wood":
        return (x, y, p) => {
          const t = lookup[smooth[p]],
            col = wood(Math.round(t * 6) / 6);
          const cut =
            Math.sin(
              (0.84 * y) / size +
                2.4 * Math.sin(x / (48 * size) + y / (31 * size)),
            ) > 0.94 &&
            random(x, y) > 0.38 &&
            t < 0.6;
          return col.map(
            (v, c) =>
              mix(v, [230, 203, 157][c], cut ? 0.48 * texture : 0) -
              edges[p] * 0.09,
          );
        };
      case "thermal":
        return (_, __, p) => thermal(mix(T(p), lookup[smooth[p]], 1 - detail));
      case "thread":
        return (x, y, p) => {
          const dx = S(x + step, y) - S(x - step, y),
            dy = S(x, y + step) - S(x, y - step);
          const theta =
            Math.abs(dx) + Math.abs(dy) > 0.018
              ? Math.atan2(dy, dx) + Math.PI / 2
              : 0.24 + 0.22 * Math.sin(x / (70 * size));
          const u = (x * Math.cos(theta) + y * Math.sin(theta)) / size,
            v = (y * Math.cos(theta) - x * Math.sin(theta)) / size;
          const stitch =
            Math.sin(v * 2 + 0.5 * Math.sin(u * 0.65)) * 15 +
            Math.cos(u * 0.95) * 5;
          const border = Math.min(x, y, w - 1 - x, h - 1 - y) / size;
          return border < 5
            ? [183 + stitch, 148 + stitch, 102 + stitch]
            : embroidery(T(p)).map((c) => c + stitch);
        };
      case "scratch":
        return (x, y, p) => {
          const hatch =
            Math.sin(
              (0.92 * x - 1.6 * y) / size + 1.4 * Math.sin(x / (31 * size)),
            ) > 0.69;
          const v = Math.max(
            unit(edges[p] / 105 - 0.12),
            hatch ? unit((T(p) - 0.42) * 1.4) : 0,
          );
          return [15 + 220 * v, 19 + 214 * v, 21 + 193 * v];
        };
      case "vhs":
        return (x, y) => {
          const shift =
            y / h > 0.89 && y / h < 0.92
              ? (6 + 5 * Math.sin(y / size)) * size
              : 0;
          const scan = Math.floor(y / size) % 3 === 0 ? 1 - 0.19 * texture : 1,
            grain = (random(x, y) - 0.5) * texture * 9;
          return [2, 0, -3].map((off, c) => {
            const sx = x + shift + off * size;
            const value =
              (src[4 * at(sx, y) + c] * 2 +
                src[4 * at(sx - 2 * size, y) + c] +
                src[4 * at(sx + 2 * size, y) + c]) /
              4;
            return (
              (unit(
                (value / 255 - 0.5) * (0.8 + controls.contrast / 150) + 0.5,
              ) *
                236 +
                8) *
                scan +
              grain
            );
          });
        };
      case "atlas":
        return (x, y, p) => {
          const bands = 10 + detail * 19,
            z = lookup[smooth[p]] * bands;
          const slope = Math.max(
            0.025,
            Math.hypot(
              S(x + step, y) - S(x - step, y),
              S(x, y + step) - S(x, y - step),
            ) *
              bands *
              0.46,
          );
          const contour = unit(
            1 - Math.abs(z - Math.round(z)) / Math.min(0.48, slope),
          );
          return atlas(Math.floor(z) / bands).map(
            (v) => v * (1 - 0.55 * contour),
          );
        };
      case "cyan":
        return (x, y, p) => {
          const m = Math.min(x, y, w - 1 - x, h - 1 - y) / size;
          const bleed = unit(
            (m -
              5 -
              2 * Math.sin(x / (9 * size)) -
              3 * Math.sin(y / (17 * size))) /
              4,
          );
          return blue(T(p) ** 0.84).map(
            (v, c) =>
              mix([236, 229, 203][c], v, bleed) +
              (random(x, y) - 0.5) * texture * 4,
          );
        };
      case "light":
        return (x, y, p) => {
          const lights = [0, 0, 0];
          for (let c = 0; c < 3; c++)
            for (let k = 1; k <= 16; k++) {
              const q = at(
                x - k * 3.8 * size,
                y -
                  (20 * size * Math.sin(k / 8 + x / (71 * size) + c) * k) / 16,
              );
              lights[c] +=
                Math.max(0, edges[q] / 255 - 0.12) * T(q) * (1 - k / 23);
            }
          return lights.map(
            (v, c) => src[p * 4 + c] * 0.72 + 205 * Math.tanh(v * 0.53),
          );
        };
      default:
        throw Error("Unknown gallery preset");
    }
  }
  const shade = getShader();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x,
        color = shade(x, y, p);
      for (let c = 0; c < 3; c++) out[4 * p + c] = color[c];
      out[4 * p + 3] = 255;
    }
  if (style === "stars") drawConstellation(out, edges, w, h, size);
  return out;
}

function drawConstellation(
  out: Uint8ClampedArray,
  edges: Uint8Array,
  w: number,
  h: number,
  size: number,
) {
  const pitch = Math.max(6, Math.round(13 * size)),
    cols = Math.ceil(w / pitch);
  const nodes = new Int32Array(cols * Math.ceil(h / pitch)).fill(-1);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = Math.floor(y / pitch) * cols + Math.floor(x / pitch),
        p = y * w + x;
      if (edges[p] > 50 && (nodes[k] < 0 || edges[p] > edges[nodes[k]]))
        nodes[k] = p;
    }
  const paint = (x: number, y: number, col: RGB) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) out[i + c] = col[c];
  };
  for (let k = 0; k < nodes.length; k++) {
    const p = nodes[k];
    if (p < 0) continue;
    const x = p % w,
      y = Math.floor(p / w);
    for (const j of [k + 1, k + cols - 1, k + cols, k + cols + 1]) {
      if (
        j <= k ||
        j >= nodes.length ||
        nodes[j] < 0 ||
        Math.abs((j % cols) - (k % cols)) > 1
      )
        continue;
      const q = nodes[j],
        dx = (q % w) - x,
        dy = Math.floor(q / w) - y,
        n = Math.ceil(Math.hypot(dx, dy));
      if (n > pitch * 1.7) continue;
      for (let s = 1; s < n; s++)
        paint(
          Math.round(x + (dx * s) / n),
          Math.round(y + (dy * s) / n),
          [96, 136, 172],
        );
    }
  }
  for (const p of nodes)
    if (p >= 0) {
      const x = p % w,
        y = Math.floor(p / w),
        r = Math.max(1, Math.round(size * (random(x, y) > 0.86 ? 2 : 1)));
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++)
          if (dx * dx + dy * dy <= r * r)
            paint(x + dx, y + dy, [233, 224, 191]);
    }
}
