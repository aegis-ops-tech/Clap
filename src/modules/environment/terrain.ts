/**
 * Terrain module (SPEC § 5.3): relief, erosion, water and biomes of one of
 * the six templates. Output: a `heightfield` resource.
 */
import type { ModuleDef, ResourceBody } from '../../core/engine/contract.ts';
import { throwIfAborted } from '../../core/engine/contract.ts';
import { buildTerrain, TEMPLATES, TEMPLATE_LABELS, type Quality, type Template } from '../../core/gen/env/terrain.ts';
import type { Schema } from '../../core/settings/schema.ts';

/** Layout version of the `heightfield` resource. */
export const HEIGHTFIELD_FORMAT = 1;

export const QUALITY_OPTIONS = [
  { value: 'low', label: 'Basse' },
  { value: 'medium', label: 'Moyenne' },
  { value: 'high', label: 'Haute' },
] as const satisfies readonly { value: Quality; label: string }[];

/** Grid vertices per side for each quality (outdoor templates). */
export const GRID: Record<Quality, number> = { low: 129, medium: 257, high: 513 };

/** Side in metres for each extent: outdoor templates, then the interior. */
export const EXTENT_METRES: Record<'small' | 'medium' | 'large', [number, number]> = {
  small: [256, 10],
  medium: [512, 16],
  large: [1024, 24],
};

/** Droplets for a 257 × 257 grid at erosion 1; scaled with the grid's area. */
const DROPLETS_257 = 60_000;

export const terrainSettings = {
  template: {
    type: 'choice',
    label: 'Modèle',
    default: 'forest' as Template,
    options: TEMPLATES.map((t) => ({ value: t, label: TEMPLATE_LABELS[t] })),
  },
  extent: {
    type: 'choice',
    label: 'Taille du décor',
    default: 'medium' as 'small' | 'medium' | 'large',
    options: [
      { value: 'small', label: 'Petit' },
      { value: 'medium', label: 'Moyen' },
      { value: 'large', label: 'Grand' },
    ],
  },
  quality: { type: 'choice', label: 'Qualité', help: 'Basse : plus rapide sur un téléphone ancien.', default: 'medium' as Quality, options: QUALITY_OPTIONS },
  relief: { type: 'number', label: 'Relief', default: 1, min: 0, max: 2, step: 0.05 },
  erosion: { type: 'number', label: 'Érosion', help: 'Vallées creusées par la pluie.', default: 0.6, min: 0, max: 1, step: 0.05 },
  water: { type: 'number', label: 'Eau', default: 0.25, min: 0, max: 1, step: 0.05 },
  humidity: { type: 'number', label: 'Humidité', help: 'Plus humide : plus de forêt.', default: 0.5, min: 0, max: 1, step: 0.05 },
} as const satisfies Schema;

export const terrain: ModuleDef<typeof terrainSettings> = {
  id: 'environment.terrain',
  version: 1,
  label: 'Terrain',
  settings: terrainSettings,
  presets: {
    flat: { label: 'Plaine', values: { relief: 0.4, erosion: 0.3 } },
    rugged: { label: 'Escarpé', values: { relief: 1.6, erosion: 0.9 } },
    lakes: { label: 'Lacs', values: { water: 0.6, humidity: 0.8 } },
  },
  inputs: {},
  output: 'heightfield',
  run({ settings }, ctx): ResourceBody {
    const t = settings.template;
    const interior = t === 'interior';
    const [outdoor, inside] = EXTENT_METRES[settings.extent];
    const n = interior ? 65 : (GRID[settings.quality] ?? 257);
    const size = interior ? inside : outdoor;
    const result = buildTerrain(
      ctx.rng('terrain'),
      {
        template: t,
        size,
        n,
        relief: settings.relief,
        erosion: settings.erosion,
        water: settings.water,
        humidity: settings.humidity,
        droplets: Math.round(DROPLETS_257 * ((n - 1) / 256) ** 2),
      },
      (f) => {
        throwIfAborted(ctx.signal);
        ctx.progress(f);
      },
    );
    let min = Infinity;
    let max = -Infinity;
    for (const v of result.height) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return {
      kind: 'heightfield',
      format: HEIGHTFIELD_FORMAT,
      meta: {
        template: t,
        quality: settings.quality,
        size,
        n,
        cell: result.cell,
        waterLevel: result.waterLevel,
        minHeight: min,
        maxHeight: max,
        road: result.road,
        blocks: result.blocks,
      },
      data: { height: result.height, moisture: result.moisture, biome: result.biome },
    };
  },
};
