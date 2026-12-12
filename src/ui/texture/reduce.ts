/**
 * A texture map reduced to the size it is shown at, computed a band of rows
 * per step so that large maps never block the interface for long.
 */
import type { Resource } from '../../core/engine/contract.ts';

export type MapView = 'albedo' | 'normal' | 'height' | 'roughness' | 'lit' | 'tiled';

/** Value of texel i for the view, as RGB (0–255). */
function texel(r: Resource, view: MapView, i: number, out: number[]): void {
  const o = i * 4;
  if (view === 'albedo' || view === 'tiled' || view === 'normal') {
    const src = r.data[view === 'normal' ? 'normal' : 'albedo'] as Uint8Array;
    out[0] = src[o] as number;
    out[1] = src[o + 1] as number;
    out[2] = src[o + 2] as number;
    return;
  }
  if (view === 'height' || view === 'roughness') {
    const v = view === 'height' ? Math.round(((r.data['height'] as Float32Array)[i] as number) * 255) : ((r.data['orm'] as Uint8Array)[o + 1] as number);
    out[0] = v;
    out[1] = v;
    out[2] = v;
    return;
  }
  // Lit: colour × (ambient + light from the upper left, using the normals).
  const albedo = r.data['albedo'] as Uint8Array;
  const nor = r.data['normal'] as Uint8Array;
  const d = ((nor[o] as number) / 127.5 - 1) * -0.45 + ((nor[o + 1] as number) / 127.5 - 1) * 0.55 + ((nor[o + 2] as number) / 127.5 - 1) * 0.7;
  const k = 0.45 + 0.75 * Math.max(0, d);
  out[0] = (albedo[o] as number) * k;
  out[1] = (albedo[o + 1] as number) * k;
  out[2] = (albedo[o + 2] as number) * k;
}

/** Source texels read per step, so one step stays short even on a phone. */
const STEP_TEXELS = 1 << 16;

/**
 * The view at `side` px (box filter when the texture is larger), computed a
 * band of rows per step: each `yield` is a good place to give the interface
 * back. The finished pixels are the generator's return value.
 */
export function* viewSteps(r: Resource, view: MapView, side: number): Generator<void, Uint8ClampedArray<ArrayBuffer>> {
  const n = Number(r.meta['width']);
  const f = Math.max(1, Math.round(n / side));
  const out = new Uint8ClampedArray(side * side * 4);
  const px = [0, 0, 0];
  const area = f * f;
  const band = Math.max(1, Math.floor(STEP_TEXELS / (side * area)));
  for (let y = 0; y < side; y++) {
    if (y > 0 && y % band === 0) yield;
    for (let x = 0; x < side; x++) {
      let r0 = 0;
      let g0 = 0;
      let b0 = 0;
      for (let dy = 0; dy < f; dy++) {
        const row = (y * f + dy) * n;
        for (let dx = 0; dx < f; dx++) {
          texel(r, view, row + x * f + dx, px);
          r0 += px[0] as number;
          g0 += px[1] as number;
          b0 += px[2] as number;
        }
      }
      const o = (y * side + x) * 4;
      out[o] = r0 / area;
      out[o + 1] = g0 / area;
      out[o + 2] = b0 / area;
      out[o + 3] = 255;
    }
  }
  return out;
}

/** Runs a stepped computation to the end (tests, small images). */
export function finish<T>(steps: Generator<void, T>): T {
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}

