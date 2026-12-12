/**
 * Procedural noises written for Clap: value, gradient (Perlin-style),
 * simplex, Worley (cellular) and fBm. Lattice values come from integer
 * hashes of (seed, cell), so there are no tables and any period works.
 * Outputs: value/gradient/simplex in about [-1, 1]; Worley distances >= 0.
 */
import { fmix32, hash2, hash3 } from '../hash/fmix.ts';

export type Noise2 = (x: number, y: number) => number;
export type Noise3 = (x: number, y: number, z: number) => number;

const INV_U32 = 1 / 4294967296;

/** Wraps a lattice coordinate into [0, period) when a period is set. */
function wrap(i: number, period: number): number {
  if (period <= 0 || (i >= 0 && i < period)) return i;
  const m = i % period;
  return m < 0 ? m + period : m;
}

/** The lattice index after `i0` (already wrapped). */
function nextIndex(i0: number, period: number): number {
  return period > 0 && i0 + 1 === period ? 0 : i0 + 1;
}

function checkPeriod(period: number): void {
  if (!Number.isInteger(period) || period < 0) throw new RangeError(`noise: period must be a non-negative integer, got ${period}`);
}

/** Quintic fade 6t^5 - 15t^4 + 10t^3 (C2 continuous). */
const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/* ---------- value noise ---------- */

/** `periodY` (default: `period`) lets a tile repeat a different number of times along y. */
export function valueNoise2(seed: number, period = 0, periodY = period): Noise2 {
  checkPeriod(period);
  checkPeriod(periodY);
  const s = seed >>> 0;
  const v = (i: number, j: number): number => hash2(s, i, j) * INV_U32 * 2 - 1;
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const u = fade(x - xi);
    const w = fade(y - yi);
    const x0 = wrap(xi, period);
    const y0 = wrap(yi, periodY);
    const x1 = nextIndex(x0, period);
    const y1 = nextIndex(y0, periodY);
    return lerp(lerp(v(x0, y0), v(x1, y0), u), lerp(v(x0, y1), v(x1, y1), u), w);
  };
}

/* ---------- gradient noise ---------- */

const GRAD2: readonly (readonly [number, number])[] = Array.from({ length: 16 }, (_, k) => {
  const a = (k / 16) * Math.PI * 2;
  return [Math.cos(a), Math.sin(a)] as const;
});

const GRAD3: readonly (readonly [number, number, number])[] = [
  [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
  [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
  [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
  [1, 1, 0], [-1, 1, 0], [0, -1, 1], [0, -1, -1],
];

/** Perlin-style gradient noise, about [-1, 1], zero on lattice points. */
export function gradientNoise2(seed: number, period = 0, periodY = period): Noise2 {
  checkPeriod(period);
  checkPeriod(periodY);
  const s = seed >>> 0;
  const dot = (i: number, j: number, dx: number, dy: number): number => {
    const g = GRAD2[hash2(s, i, j) & 15] as readonly [number, number];
    return g[0] * dx + g[1] * dy;
  };
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const u = fade(fx);
    const w = fade(fy);
    const x0 = wrap(xi, period);
    const y0 = wrap(yi, periodY);
    const x1 = nextIndex(x0, period);
    const y1 = nextIndex(y0, periodY);
    const n = lerp(
      lerp(dot(x0, y0, fx, fy), dot(x1, y0, fx - 1, fy), u),
      lerp(dot(x0, y1, fx, fy - 1), dot(x1, y1, fx - 1, fy - 1), u),
      w,
    );
    return n * Math.SQRT2;
  };
}

export function gradientNoise3(seed: number, period = 0): Noise3 {
  checkPeriod(period);
  const s = seed >>> 0;
  const dot = (i: number, j: number, k: number, dx: number, dy: number, dz: number): number => {
    const g = GRAD3[hash3(s, wrap(i, period), wrap(j, period), wrap(k, period)) & 15] as readonly [number, number, number];
    return g[0] * dx + g[1] * dy + g[2] * dz;
  };
  return (x, y, z) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const fx = x - xi;
    const fy = y - yi;
    const fz = z - zi;
    const u = fade(fx);
    const v = fade(fy);
    const w = fade(fz);
    const x00 = lerp(dot(xi, yi, zi, fx, fy, fz), dot(xi + 1, yi, zi, fx - 1, fy, fz), u);
    const x10 = lerp(dot(xi, yi + 1, zi, fx, fy - 1, fz), dot(xi + 1, yi + 1, zi, fx - 1, fy - 1, fz), u);
    const x01 = lerp(dot(xi, yi, zi + 1, fx, fy, fz - 1), dot(xi + 1, yi, zi + 1, fx - 1, fy, fz - 1), u);
    const x11 = lerp(dot(xi, yi + 1, zi + 1, fx, fy - 1, fz - 1), dot(xi + 1, yi + 1, zi + 1, fx - 1, fy - 1, fz - 1), u);
    return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
  };
}

/* ---------- simplex noise ---------- */

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;

/** 2D simplex noise, about [-1, 1]. Not tileable (use gradient noise for that). */
export function simplexNoise2(seed: number): Noise2 {
  const s = seed >>> 0;
  const corner = (i: number, j: number, x: number, y: number): number => {
    const t = 0.5 - x * x - y * y;
    if (t <= 0) return 0;
    const g = GRAD2[hash2(s, i, j) & 15] as readonly [number, number];
    const t2 = t * t;
    return t2 * t2 * (g[0] * x + g[1] * y);
  };
  return (x, y) => {
    const sk = (x + y) * F2;
    const i = Math.floor(x + sk);
    const j = Math.floor(y + sk);
    const t = (i + j) * G2;
    const x0 = x - (i - t);
    const y0 = y - (j - t);
    const i1 = x0 > y0 ? 1 : 0;
    const j1 = 1 - i1;
    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;
    return 99.2 * (corner(i, j, x0, y0) + corner(i + i1, j + j1, x1, y1) + corner(i + 1, j + 1, x2, y2));
  };
}

const F3 = 1 / 3;
const G3 = 1 / 6;

/** 3D simplex noise, about [-1, 1]. */
export function simplexNoise3(seed: number): Noise3 {
  const s = seed >>> 0;
  const corner = (i: number, j: number, k: number, x: number, y: number, z: number): number => {
    const t = 0.6 - x * x - y * y - z * z;
    if (t <= 0) return 0;
    const g = GRAD3[hash3(s, i, j, k) & 15] as readonly [number, number, number];
    const t2 = t * t;
    return t2 * t2 * (g[0] * x + g[1] * y + g[2] * z);
  };
  return (x, y, z) => {
    const sk = (x + y + z) * F3;
    const i = Math.floor(x + sk);
    const j = Math.floor(y + sk);
    const k = Math.floor(z + sk);
    const t = (i + j + k) * G3;
    const x0 = x - (i - t);
    const y0 = y - (j - t);
    const z0 = z - (k - t);
    let i1: number, j1: number, k1: number, i2: number, j2: number, k2: number;
    if (x0 >= y0) {
      if (y0 >= z0) [i1, j1, k1, i2, j2, k2] = [1, 0, 0, 1, 1, 0];
      else if (x0 >= z0) [i1, j1, k1, i2, j2, k2] = [1, 0, 0, 1, 0, 1];
      else [i1, j1, k1, i2, j2, k2] = [0, 0, 1, 1, 0, 1];
    } else if (y0 < z0) [i1, j1, k1, i2, j2, k2] = [0, 0, 1, 0, 1, 1];
    else if (x0 < z0) [i1, j1, k1, i2, j2, k2] = [0, 1, 0, 0, 1, 1];
    else [i1, j1, k1, i2, j2, k2] = [0, 1, 0, 1, 1, 0];
    const n =
      corner(i, j, k, x0, y0, z0) +
      corner(i + i1, j + j1, k + k1, x0 - i1 + G3, y0 - j1 + G3, z0 - k1 + G3) +
      corner(i + i2, j + j2, k + k2, x0 - i2 + 2 * G3, y0 - j2 + 2 * G3, z0 - k2 + 2 * G3) +
      corner(i + 1, j + 1, k + 1, x0 - 1 + 3 * G3, y0 - 1 + 3 * G3, z0 - 1 + 3 * G3);
    return 32 * n;
  };
}

/* ---------- Worley (cellular) noise ---------- */

export interface WorleyResult {
  /** Distance to the nearest feature point. */
  f1: number;
  /** Distance to the second nearest feature point. */
  f2: number;
  /** Stable id of the nearest cell (for flat-colour cells). */
  id: number;
}

/** One jittered feature point per cell; `jitter` in [0, 1]. */
export function worley2(seed: number, period = 0, jitter = 1, periodY = period): (x: number, y: number) => WorleyResult {
  checkPeriod(period);
  checkPeriod(periodY);
  const s = seed >>> 0;
  const j = Math.min(1, Math.max(0, jitter));
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let d1 = Infinity;
    let d2 = Infinity;
    let id = 0;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const cx = xi + ox;
        const cy = yi + oy;
        const h = hash2(s, wrap(cx, period), wrap(cy, periodY));
        const px = cx + 0.5 + (((h & 0xffff) / 0xffff) - 0.5) * j;
        const py = cy + 0.5 + (((h >>> 16) / 0xffff) - 0.5) * j;
        const dx = px - x;
        const dy = py - y;
        const d = dx * dx + dy * dy;
        if (d < d1) {
          d2 = d1;
          d1 = d;
          id = fmix32(h ^ 0x5bd1e995);
        } else if (d < d2) d2 = d;
      }
    }
    return { f1: Math.sqrt(d1), f2: Math.sqrt(d2), id };
  };
}

/* ---------- fractal sums ---------- */

export interface FbmOptions {
  octaves: number;
  lacunarity?: number;
  gain?: number;
}

/**
 * Fractal Brownian motion: sum of octaves, normalised by the total amplitude
 * so the range matches the base noise. `make(octave)` builds the noise of
 * each octave (use a derived seed per octave). For tileable fBm, give each
 * octave the period base * lacunarity^octave with an integer lacunarity.
 */
export function fbm2(make: (octave: number) => Noise2, options: FbmOptions): Noise2 {
  const octaves = Math.max(1, Math.min(16, Math.floor(options.octaves)));
  const lacunarity = options.lacunarity ?? 2;
  const gain = options.gain ?? 0.5;
  const layers = Array.from({ length: octaves }, (_, o) => make(o));
  let total = 0;
  for (let o = 0, a = 1; o < octaves; o++, a *= gain) total += a;
  return (x, y) => {
    let sum = 0;
    let amp = 1;
    let freq = 1;
    for (const layer of layers) {
      sum += amp * layer(x * freq, y * freq);
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / total;
  };
}
