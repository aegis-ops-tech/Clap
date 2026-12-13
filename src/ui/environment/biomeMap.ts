/**
 * Top view of a terrain (SPEC § 5.3, computer): each biome in its colour,
 * shaded by the relief as if lit from the north-west.
 */
import type { Resource } from '../../core/engine/contract.ts';
import { BIOMES, BIOME_COLORS } from '../../core/gen/env/terrain.ts';

const RGB: [number, number, number][] = BIOMES.map((b) => {
  const v = Number.parseInt(BIOME_COLORS[b].slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
});

/** RGBA pixels, `side` × `side`, north (−z) at the top. */
export function biomeImage(t: Resource, side: number): Uint8ClampedArray<ArrayBuffer> {
  const n = Number(t.meta['n']);
  const size = Number(t.meta['size']);
  const h = t.data['height'] as Float32Array;
  const b = t.data['biome'] as Uint8Array;
  const cell = size / (n - 1);
  const out = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++) {
    const j = Math.min(n - 1, Math.round((y / Math.max(1, side - 1)) * (n - 1)));
    for (let x = 0; x < side; x++) {
      const i = Math.min(n - 1, Math.round((x / Math.max(1, side - 1)) * (n - 1)));
      const k = j * n + i;
      const dx = ((h[j * n + Math.min(n - 1, i + 1)] as number) - (h[j * n + Math.max(0, i - 1)] as number)) / (2 * cell);
      const dz = ((h[Math.min(n - 1, j + 1) * n + i] as number) - (h[Math.max(0, j - 1) * n + i] as number)) / (2 * cell);
      // Light from the north-west, a little above.
      const shade = Math.min(1.25, Math.max(0.45, 0.9 + (dx + dz) * -0.55));
      const c = RGB[b[k] as number] ?? [0, 0, 0];
      const o = (y * side + x) * 4;
      out[o] = c[0] * shade;
      out[o + 1] = c[1] * shade;
      out[o + 2] = c[2] * shade;
      out[o + 3] = 255;
    }
  }
  return out;
}
