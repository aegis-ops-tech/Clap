/**
 * Where grass grows (block 3c): a density per ground cell, 0 to 255, on the
 * soil layer of green biomes (meadow, forest, city parks), never under
 * water, on sand, rock, paving, snow or dry land, nor indoors. Computed with
 * the scene in its worker; the 3D view places the blades on the GPU.
 *
 * `tint` is the biome colour in linear RGB (A: share tinted), `weights` the
 * share of the four ground layers (ground, sand, rock, paved), both RGBA8.
 */
export function grassDensity(height: Float32Array, tint: Uint8Array, weights: Uint8Array, n: number, waterLevel: number | null, interior: boolean): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(n * n);
  if (interior) return out;
  for (let i = 0; i < n * n; i++) {
    const h = height[i] as number;
    if (waterLevel !== null && h < waterLevel + 0.15) continue;
    const o = i * 4;
    const r = (tint[o] as number) / 255;
    const g = (tint[o + 1] as number) / 255;
    const b = (tint[o + 2] as number) / 255;
    // Green enough: the green channel stands clearly above red and blue.
    const green = Math.min(1, Math.max(0, (g - Math.max(r, b)) / Math.max(0.02, g) - 0.12) * 2.2);
    const soil = (weights[o] as number) / 255;
    const tinted = (tint[o + 3] as number) / 255;
    out[i] = Math.round(Math.min(1, green * soil * tinted * 1.15) * 255);
  }
  return out;
}
