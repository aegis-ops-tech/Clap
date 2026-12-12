/**
 * "Essai du moteur": a noise field used to test the engine end to end
 * (worker, progress, cancel, fingerprints). Not a creative module.
 */
import { derive } from '../../core/hash/fmix.ts';
import { throwIfAborted, type ModuleDef } from '../../core/engine/contract.ts';
import { fbm2, gradientNoise2, simplexNoise2, valueNoise2, worley2, type Noise2 } from '../../core/noise/noise.ts';
import type { Schema } from '../../core/settings/schema.ts';

export const testNoiseSchema = {
  kind: {
    type: 'choice',
    label: 'Type de bruit',
    default: 'gradient',
    options: [
      { value: 'value', label: 'Valeur' },
      { value: 'gradient', label: 'Gradient' },
      { value: 'simplex', label: 'Simplex' },
      { value: 'worley', label: 'Cellules (Worley)' },
    ],
  },
  size: { type: 'integer', label: 'Taille (pixels)', default: 256, min: 64, max: 2048, step: 64 },
  cells: { type: 'integer', label: 'Nombre de motifs', default: 4, min: 1, max: 32 },
  octaves: { type: 'integer', label: 'Niveaux de détail', default: 5, min: 1, max: 10 },
  gain: { type: 'number', label: 'Force des détails', default: 0.5, min: 0.1, max: 0.9, step: 0.05 },
  tileable: { type: 'boolean', label: 'Répétable (bords raccordés)', default: true },
} as const satisfies Schema;

export const testNoise: ModuleDef<typeof testNoiseSchema> = {
  id: 'test.noise',
  version: 1,
  label: 'Essai du moteur',
  settings: testNoiseSchema,
  presets: {
    fast: { label: 'Rapide', values: { size: 128, octaves: 3 } },
    heavy: { label: 'Lourd', values: { size: 1024, octaves: 8 } },
  },
  inputs: {},
  output: 'noise-field',
  run({ seed, settings }, ctx) {
    const { size, cells, octaves, gain, tileable, kind } = settings;
    const octaveNoise = (o: number): Noise2 => {
      const s = derive(seed, `octave-${o}`);
      const period = tileable && kind !== 'simplex' ? cells * 2 ** o : 0;
      switch (kind) {
        case 'value':
          return valueNoise2(s, period);
        case 'simplex':
          return simplexNoise2(s);
        case 'worley': {
          const w = worley2(s, period);
          return (x, y) => Math.min(1, w(x, y).f1 * 2 - 1);
        }
        default:
          return gradientNoise2(s, period);
      }
    };
    const field = fbm2(octaveNoise, { octaves, gain, lacunarity: 2 });
    const values = new Float32Array(size * size);
    const scale = cells / size;
    for (let y = 0; y < size; y++) {
      if ((y & 15) === 0) throwIfAborted(ctx.signal);
      for (let x = 0; x < size; x++) values[y * size + x] = field(x * scale, y * scale);
      ctx.progress((y + 1) / size);
    }
    return { kind: 'noise-field', format: 1, meta: { width: size, height: size }, data: { values } };
  },
};
