/**
 * Per-vertex shading data of the ground, computed with the scene in a
 * worker: which of the four texture layers covers each vertex (blended over
 * the neighbouring cells, steep slopes turn to rock), the biome colour that
 * tints the layers without a colour of their own, and the normals.
 */
import { BIOMES, BIOME_COLORS, BIOME_ID, type Biome } from './terrain.ts';

/** Texture layers of the ground. */
export const GROUND_LAYERS = ['ground', 'sand', 'rock', 'paved'] as const;
export type GroundLayer = (typeof GROUND_LAYERS)[number];

/** Every texture layer of an environment: the ground's four, the water's ripples, bark and wood of objects. */
export const TEXTURE_LAYERS = [...GROUND_LAYERS, 'water', 'bark', 'wood'] as const;
export type TextureLayer = (typeof TEXTURE_LAYERS)[number];

/** Layer of each biome, and whether the biome colour tints it. */
const LAYER_OF: Record<Biome, [number, boolean]> = {
  water: [1, false],
  beach: [1, false],
  grass: [0, true],
  forest: [0, true],
  rock: [2, false],
  snow: [0, true],
  desert: [1, false],
  dry: [0, true],
  road: [3, false],
  floor: [3, false],
};

const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const LINEAR: [number, number, number][] = BIOMES.map((b) => {
  const hex = BIOME_COLORS[b];
  return [1, 3, 5].map((k) => toLinear(Number.parseInt(hex.slice(k, k + 2), 16) / 255)) as [number, number, number];
});

export interface GroundShading {
  /** Unit normals, 3 per vertex. */
  normal: Float32Array;
  /** Linear biome tint (RGB) and how much it applies (A), 0..255. */
  tint: Uint8Array;
  /** Weights of the four layers, summing to 255. */
  weights: Uint8Array;
}

export function groundShading(height: Float32Array, biome: Uint8Array, n: number, size: number): GroundShading {
  const cell = size / (n - 1);
  const normal = new Float32Array(n * n * 3);
  const tint = new Uint8Array(n * n * 4);
  const weights = new Uint8Array(n * n * 4);
  const w = [0, 0, 0, 0];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const l = height[j * n + Math.max(0, i - 1)] as number;
      const r = height[j * n + Math.min(n - 1, i + 1)] as number;
      const d = height[Math.max(0, j - 1) * n + i] as number;
      const u = height[Math.min(n - 1, j + 1) * n + i] as number;
      const dx = (r - l) / ((Math.min(n - 1, i + 1) - Math.max(0, i - 1)) * cell);
      const dz = (u - d) / ((Math.min(n - 1, j + 1) - Math.max(0, j - 1)) * cell);
      const len = Math.hypot(dx, 1, dz);
      normal[k * 3] = -dx / len;
      normal[k * 3 + 1] = 1 / len;
      normal[k * 3 + 2] = -dz / len;
      // Layers and tint over the 3 × 3 neighbourhood.
      w.fill(0);
      let tr = 0;
      let tg = 0;
      let tb = 0;
      let tinted = 0;
      let count = 0;
      for (let b = Math.max(0, j - 1); b <= Math.min(n - 1, j + 1); b++) {
        for (let a = Math.max(0, i - 1); a <= Math.min(n - 1, i + 1); a++) {
          const id = biome[b * n + a] as number;
          const [layer, tints] = LAYER_OF[BIOMES[id] as Biome];
          w[layer] = (w[layer] as number) + 1;
          if (tints) {
            const c = LINEAR[id] as [number, number, number];
            tr += c[0];
            tg += c[1];
            tb += c[2];
            tinted++;
          }
          count++;
        }
      }
      // Steep ground shows rock, whatever its biome (not roads or floors).
      const slope = Math.hypot(dx, dz);
      const own = biome[k] as number;
      // Dunes and beaches stay sand even where steep.
      if (own !== BIOME_ID.road && own !== BIOME_ID.floor && own !== BIOME_ID.water && own !== BIOME_ID.desert && own !== BIOME_ID.beach) {
        const steep = Math.min(1, Math.max(0, (slope - 0.55) / 0.45));
        const moved = steep * count;
        for (let q = 0; q < 4; q++) if (q !== 2) w[q] = (w[q] as number) * (1 - steep);
        w[2] = (w[2] as number) * (1 - steep) + moved;
      }
      const total = (w[0] as number) + (w[1] as number) + (w[2] as number) + (w[3] as number);
      let given = 0;
      for (let q = 0; q < 3; q++) {
        const v = Math.round(((w[q] as number) / total) * 255);
        weights[k * 4 + q] = v;
        given += v;
      }
      weights[k * 4 + 3] = Math.max(0, 255 - given);
      const t = tinted > 0 ? 1 / tinted : 0;
      tint[k * 4] = Math.round(tr * t * 255);
      tint[k * 4 + 1] = Math.round(tg * t * 255);
      tint[k * 4 + 2] = Math.round(tb * t * 255);
      tint[k * 4 + 3] = Math.round((tinted / count) * 255);
    }
  }
  return { normal, tint, weights };
}
