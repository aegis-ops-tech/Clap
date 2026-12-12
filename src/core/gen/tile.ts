/**
 * Tileable scalar fields for textures. A field is a square Float32Array of
 * `size × size` values, row 0 at the top. Every operation wraps around the
 * edges (the plane is a torus), so the left edge continues the right one
 * and the top continues the bottom: textures repeat without visible seams.
 */
import { derive } from '../hash/fmix.ts';
import { fbm2, gradientNoise2, valueNoise2, worley2, type Noise2, type WorleyResult } from '../noise/noise.ts';

export interface Grid {
  size: number;
  data: Float32Array;
}

/** Calls `check` every few rows: progress and cancellation. */
export type RowHook = (row: number, rows: number) => void;

/** Positive modulo. */
export const wrapIndex = (i: number, n: number): number => ((i % n) + n) % n;

export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Samples f(u, v), u and v in [0, 1), at every texel corner. */
export function sample(size: number, f: (u: number, v: number) => number, hook?: RowHook): Grid {
  const data = new Float32Array(size * size);
  const inv = 1 / size;
  for (let y = 0; y < size; y++) {
    hook?.(y, size);
    const v = y * inv;
    const row = y * size;
    for (let x = 0; x < size; x++) data[row + x] = f(x * inv, v);
  }
  return { size, data };
}

export interface FbmSpec {
  /** Number of motifs across the tile (x); integer. */
  cells: number;
  /** Number of motifs along y; integer (default: cells). */
  cellsY?: number;
  octaves: number;
  gain?: number;
  kind?: 'gradient' | 'value';
  /**
   * Texture side in texels: octaves finer than two texels are dropped (they
   * would only alias, and cost time).
   */
  size?: number;
}

/**
 * Tileable fBm in about [-1, 1], as a function of (u, v) in [0, 1).
 * Octave o has period cells·2^o, an integer, so the sum repeats exactly.
 */
export function tileFbm(seed: number, spec: FbmSpec): (u: number, v: number) => number {
  const cx = Math.max(1, Math.round(spec.cells));
  const cy = Math.max(1, Math.round(spec.cellsY ?? spec.cells));
  const make = (o: number): Noise2 => {
    const s = derive(seed, `fbm-${o}`);
    const k = 2 ** o;
    return spec.kind === 'value' ? valueNoise2(s, cx * k, cy * k) : gradientNoise2(s, cx * k, cy * k);
  };
  let octaves = spec.octaves;
  if (spec.size) octaves = Math.min(octaves, Math.max(1, Math.floor(Math.log2(spec.size / (2 * Math.max(cx, cy)))) + 1));
  const n = fbm2(make, { octaves, lacunarity: 2, gain: spec.gain ?? 0.5 });
  return (u, v) => n(u * cx, v * cy);
}

/** Tileable Worley cells: `cells` × `cellsY` feature points. */
export function tileVoronoi(seed: number, cells: number, cellsY = cells, jitter = 1): (u: number, v: number) => WorleyResult {
  const cx = Math.max(1, Math.round(cells));
  const cy = Math.max(1, Math.round(cellsY));
  const w = worley2(seed, cx, jitter, cy);
  return (u, v) => w(u * cx, v * cy);
}

/** Linear map of the values onto [0, 1] (a flat field becomes 0.5). */
export function normalize01(g: Grid): Grid {
  let min = Infinity;
  let max = -Infinity;
  for (const v of g.data) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const span = max - min;
  const out = new Float32Array(g.data.length);
  if (!(span > 1e-12)) out.fill(0.5);
  else for (let i = 0; i < out.length; i++) out[i] = ((g.data[i] as number) - min) / span;
  return { size: g.size, data: out };
}

/** Catmull–Rom weight helpers. */
function cubic(p0: number, p1: number, p2: number, p3: number, t: number): number {
  return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
}

/** Bicubic resize with wrap-around (used to enlarge simulation grids). */
export function resizeWrap(src: Grid, size: number, hook?: RowHook): Grid {
  const n = src.size;
  const s = src.data;
  if (n === size) return { size, data: new Float32Array(s) };
  const data = new Float32Array(size * size);
  const ratio = n / size;
  const at = (x: number, y: number): number => s[wrapIndex(y, n) * n + wrapIndex(x, n)] as number;
  const col = new Float32Array(4);
  for (let y = 0; y < size; y++) {
    hook?.(y, size);
    const sy = y * ratio;
    const y0 = Math.floor(sy);
    const ty = sy - y0;
    for (let x = 0; x < size; x++) {
      const sx = x * ratio;
      const x0 = Math.floor(sx);
      const tx = sx - x0;
      for (let k = 0; k < 4; k++) {
        const yy = y0 - 1 + k;
        col[k] = cubic(at(x0 - 1, yy), at(x0, yy), at(x0 + 1, yy), at(x0 + 2, yy), tx);
      }
      data[y * size + x] = cubic(col[0] as number, col[1] as number, col[2] as number, col[3] as number, ty);
    }
  }
  return { size, data };
}

/** Separable box blur with wrap-around, `passes` times (3 passes ≈ Gaussian). */
export function blurWrap(g: Grid, radius: number, passes = 2): Grid {
  const n = g.size;
  const r = Math.max(0, Math.floor(radius));
  if (r === 0) return { size: n, data: new Float32Array(g.data) };
  const a = new Float32Array(g.data);
  const b = new Float32Array(a.length);
  const w = 1 / (2 * r + 1);
  for (let p = 0; p < passes; p++) {
    // Horizontal.
    for (let y = 0; y < n; y++) {
      const row = y * n;
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += a[row + wrapIndex(k, n)] as number;
      for (let x = 0; x < n; x++) {
        b[row + x] = sum * w;
        sum += (a[row + wrapIndex(x + r + 1, n)] as number) - (a[row + wrapIndex(x - r, n)] as number);
      }
    }
    // Vertical.
    for (let x = 0; x < n; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += b[wrapIndex(k, n) * n + x] as number;
      for (let y = 0; y < n; y++) {
        a[y * n + x] = sum * w;
        sum += (b[wrapIndex(y + r + 1, n) * n + x] as number) - (b[wrapIndex(y - r, n) * n + x] as number);
      }
    }
  }
  return { size: n, data: a };
}
