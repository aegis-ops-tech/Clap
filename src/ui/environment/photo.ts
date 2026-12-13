/**
 * Final photo of the environment (SPEC § 5.3b): pure parts, tested without
 * a GPU. The path tracer (WebGPU) and the fallback (accumulated preview
 * frames) both end here: linear light in, an sRGB picture out.
 */
import { Rng } from '../../core/rng/rng.ts';

export type PhotoSize = '720p' | '1080p';
export type PhotoLevel = 'draft' | 'final';
export type PhotoMethod = 'pathtracer' | 'accumulation';

export const PHOTO_SIZES: Record<PhotoSize, [number, number]> = { '720p': [1280, 720], '1080p': [1920, 1080] };

/** Samples per pixel (path tracer) or frames averaged (fallback). */
export const PHOTO_PASSES: Record<PhotoMethod, Record<PhotoLevel, number>> = {
  pathtracer: { draft: 64, final: 512 },
  accumulation: { draft: 16, final: 64 },
};

/** Angular radius (radians) of the light for soft shadows in the fallback: a hazy sun. */
export const SUN_SPREAD = 0.025;

function halton(i: number, base: number): number {
  let f = 1;
  let r = 0;
  for (let n = i; n > 0; n = Math.floor(n / base)) {
    f /= base;
    r += f * (n % base);
  }
  return r;
}

const wrap = (v: number): number => v - Math.floor(v);

export interface PhotoJitter {
  /** Offset of the picture, in pixels, in [-0.5, 0.5). */
  dx: number;
  dy: number;
  /** Point on the disc of the light, unit disc. */
  lx: number;
  ly: number;
}

/**
 * Offsets of each frame of the fallback: Halton points (evenly spread)
 * shifted by the seed, so the same seed gives the same picture.
 */
export function photoJitter(seed: number, count: number): PhotoJitter[] {
  const rng = new Rng(seed).fork('photo');
  const s = [rng.float(), rng.float(), rng.float(), rng.float()];
  const out: PhotoJitter[] = [];
  for (let i = 1; i <= count; i++) {
    const r = Math.sqrt(wrap(halton(i, 5) + (s[2] as number)));
    const a = 2 * Math.PI * wrap(halton(i, 7) + (s[3] as number));
    out.push({
      dx: wrap(halton(i, 2) + (s[0] as number)) - 0.5,
      dy: wrap(halton(i, 3) + (s[1] as number)) - 0.5,
      lx: r * Math.cos(a),
      ly: r * Math.sin(a),
    });
  }
  return out;
}

/** Khronos PBR Neutral tone mapping, the curve of the preview (written from its specification). */
export function neutralTone(rgb: [number, number, number]): [number, number, number] {
  const start = 0.8 - 0.04;
  const desaturation = 0.15;
  let [r, g, b] = rgb;
  const x = Math.min(r, g, b);
  const offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  r -= offset;
  g -= offset;
  b -= offset;
  const peak = Math.max(r, g, b);
  if (peak < start) return [r, g, b];
  const d = 1 - start;
  const newPeak = 1 - (d * d) / (peak + d - start);
  const k = newPeak / peak;
  r *= k;
  g *= k;
  b *= k;
  const t = 1 - 1 / (desaturation * (peak - newPeak) + 1);
  return [r + (newPeak - r) * t, g + (newPeak - g) * t, b + (newPeak - b) * t];
}

export function srgbByte(v: number): number {
  const c = Math.min(1, Math.max(0, v));
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(s * 255);
}

/**
 * Linear RGBA light (summed over `passes` frames) to an sRGB RGB picture,
 * row 0 at the top. `bottomUp`: the rows come bottom first (WebGL reads).
 */
export function developPhoto(sum: Float32Array, width: number, height: number, passes: number, exposure = 1, bottomUp = false): Uint8Array {
  if (sum.length < width * height * 4) throw new Error(`developPhoto: ${sum.length} values for ${width}×${height}`);
  const out = new Uint8Array(width * height * 3);
  const k = exposure / Math.max(1, passes);
  for (let y = 0; y < height; y++) {
    const src = bottomUp ? height - 1 - y : y;
    for (let x = 0; x < width; x++) {
      const i = (src * width + x) * 4;
      const [r, g, b] = neutralTone([(sum[i] as number) * k, (sum[i + 1] as number) * k, (sum[i + 2] as number) * k]);
      const o = (y * width + x) * 3;
      out[o] = srgbByte(r);
      out[o + 1] = srgbByte(g);
      out[o + 2] = srgbByte(b);
    }
  }
  return out;
}

/** Adds one frame of linear RGBA values (any float or int array) to the sum. */
export function accumulate(sum: Float32Array, frame: ArrayLike<number>): void {
  const n = Math.min(sum.length, frame.length);
  for (let i = 0; i < n; i++) sum[i] = (sum[i] as number) + (frame[i] as number);
}

/** Half floats (IEEE 754 binary16, as GPUs return them) to numbers. */
export function halfToFloat(h: number): number {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const f = h & 0x3ff;
  if (e === 0) return s * 2 ** -14 * (f / 1024);
  if (e === 31) return f ? Number.NaN : s * Number.POSITIVE_INFINITY;
  return s * 2 ** (e - 15) * (1 + f / 1024);
}

/** File name of a photo: template, seed and size, nothing else. */
export function photoName(template: string, seed: string, size: PhotoSize): string {
  const base = template
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `clap-${base || 'decor'}-${seed}-${size}.png`;
}
