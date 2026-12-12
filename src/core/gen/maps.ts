/**
 * Turns fields into the maps of a texture: colour (sRGB, RGBA8), normals
 * (tangent space, OpenGL convention: green points up, RGBA8) and the packed
 * occlusion / roughness / metalness map (R, G, B as in glTF).
 */
import { wrapIndex, type Grid, type RowHook } from './tile.ts';

export type Rgb = readonly [number, number, number];

const SRGB_TO_LINEAR = (() => {
  const t = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    t[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }
  return t;
})();

const LINEAR_STEPS = 4096;
const LINEAR_TO_SRGB = (() => {
  const t = new Uint8Array(LINEAR_STEPS + 1);
  for (let i = 0; i <= LINEAR_STEPS; i++) {
    const c = i / LINEAR_STEPS;
    const s = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
    t[i] = Math.round(Math.min(1, Math.max(0, s)) * 255);
  }
  return t;
})();

/** "#rrggbb" → linear RGB in [0, 1]. */
export function linearFromHex(hex: string): Rgb {
  const v = Number.parseInt(hex.slice(1, 7), 16) || 0;
  return [SRGB_TO_LINEAR[(v >> 16) & 255] as number, SRGB_TO_LINEAR[(v >> 8) & 255] as number, SRGB_TO_LINEAR[v & 255] as number];
}

/** Linear value → sRGB byte. */
export function srgbByte(linear: number): number {
  const i = Math.round((linear < 0 ? 0 : linear > 1 ? 1 : linear) * LINEAR_STEPS);
  return LINEAR_TO_SRGB[i] as number;
}

/** Linear mix of two linear colours. */
export function mixRgb(a: Rgb, b: Rgb, t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Builds the colour map: `shade(i)` returns a linear colour for texel i. */
export function colorMap(size: number, shade: (i: number) => readonly [number, number, number], hook?: RowHook): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    hook?.(y, size);
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const c = shade(i);
      const o = i * 4;
      out[o] = srgbByte(c[0]);
      out[o + 1] = srgbByte(c[1]);
      out[o + 2] = srgbByte(c[2]);
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * Normal map from a height field in [0, 1]. `depth` is the height of the
 * relief as a share of the tile's width, so the look does not depend on the
 * resolution. Central differences wrap around the edges.
 */
export function normalMap(height: Grid, depth: number, hook?: RowHook): Uint8Array {
  const n = height.size;
  const h = height.data;
  const out = new Uint8Array(n * n * 4);
  const k = depth * n * 0.5;
  for (let y = 0; y < n; y++) {
    hook?.(y, n);
    const up = wrapIndex(y - 1, n) * n;
    const down = wrapIndex(y + 1, n) * n;
    const row = y * n;
    for (let x = 0; x < n; x++) {
      const dx = ((h[row + wrapIndex(x + 1, n)] as number) - (h[row + wrapIndex(x - 1, n)] as number)) * k;
      // Image rows go down, v goes up: dh/dv = −dh/dy.
      const dv = ((h[up + x] as number) - (h[down + x] as number)) * k;
      let nx = -dx;
      let ny = -dv;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const o = (row + x) * 4;
      out[o] = Math.round((nx * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * Ambient occlusion from the height: a texel lower than its blurred
 * surroundings is darker. Returns values in [0, 1] (1 = fully lit).
 */
export function occlusion(height: Grid, blurred: Grid, strength: number): Float32Array {
  const out = new Float32Array(height.data.length);
  for (let i = 0; i < out.length; i++) {
    const d = (blurred.data[i] as number) - (height.data[i] as number);
    const v = 1 - Math.max(0, d) * strength * 4;
    out[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  return out;
}

const byte = (x: number): number => Math.round((x < 0 ? 0 : x > 1 ? 1 : x) * 255);

/** Packs occlusion (R), roughness (G) and metalness (B), all in [0, 1]. */
export function ormMap(ao: Float32Array, roughness: Float32Array, metalness: Float32Array | number): Uint8Array {
  const out = new Uint8Array(ao.length * 4);
  for (let i = 0; i < ao.length; i++) {
    const o = i * 4;
    out[o] = byte(ao[i] as number);
    out[o + 1] = byte(roughness[i] as number);
    out[o + 2] = byte(typeof metalness === 'number' ? metalness : (metalness[i] as number));
    out[o + 3] = 255;
  }
  return out;
}
