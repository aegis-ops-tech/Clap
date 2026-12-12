/** Mineral materials: stone, metal, earth, sand, water. */
import type { ModuleDef } from '../../core/engine/contract.ts';
import { derive } from '../../core/hash/fmix.ts';
import { colorMap, linearFromHex, mixRgb } from '../../core/gen/maps.ts';
import { clamp01, mix, sample, smoothstep, tileFbm, tileVoronoi, type Grid } from '../../core/gen/tile.ts';
import type { Schema } from '../../core/settings/schema.ts';
import { baseFields, blobMask, finish, roughnessFrom, stage, unit } from './common.ts';

const size = (r: string): number => Number(r);

/* ---------- stone ---------- */

export const stoneSchema = {
  ...baseFields({ colorA: '#6e665c', colorB: '#b5ab9c', scale: 6, roughness: 0.8, scaleLabel: 'Nombre de pierres' }),
  pattern: {
    type: 'choice',
    label: 'Aspect',
    default: 'cobbles',
    options: [
      { value: 'cobbles', label: 'Pavés' },
      { value: 'rock', label: 'Roche' },
    ],
  },
  gap: { type: 'number', label: 'Largeur des joints', default: 0.4, min: 0, max: 1, step: 0.05 },
} as const satisfies Schema;

export const stone: ModuleDef<typeof stoneSchema> = {
  id: 'texture.stone',
  version: 1,
  label: 'Pierre',
  settings: stoneSchema,
  presets: {
    cobbles: { label: 'Pavés', values: { pattern: 'cobbles', scale: 6 } },
    rock: { label: 'Roche', values: { pattern: 'rock', scale: 3, gap: 0.2 } },
    marble: { label: 'Dalles claires', values: { pattern: 'cobbles', scale: 3, colorA: '#9d968c', colorB: '#e3ddd2', roughness: 0.45 } },
  },
  inputs: {},
  output: 'texture',
  run({ seed, settings: s }, ctx) {
    const n = size(s.resolution);
    const cells = tileVoronoi(derive(seed, 'cells'), s.scale, s.scale, 0.85);
    const fb = tileFbm(derive(seed, 'grain'), { size: n, cells: s.scale * 2, octaves: s.detail });
    const cracks = tileVoronoi(derive(seed, 'cracks'), s.scale * 3, s.scale * 3, 1);
    const tint = new Float32Array(n * n);
    const joint = new Float32Array(n * n);
    const noise = new Float32Array(n * n);
    const gapW = 0.03 + s.gap * 0.22;
    let i = 0;
    const height: Grid = sample(
      n,
      (u, v) => {
        const c = cells(u, v);
        const f = fb(u, v);
        noise[i] = f;
        tint[i] = unit(c.id);
        let h: number;
        let j: number;
        if (s.pattern === 'rock') {
          const k = cracks(u, v);
          const crack = 1 - smoothstep(0, 0.04 + s.gap * 0.08, k.f2 - k.f1);
          j = crack * 0.7;
          tint[i] = 0.5 + 0.3 * (tint[i] as number - 0.5);
          h = 0.4 + 0.3 * (1 - Math.abs(f)) + 0.2 * f - crack * 0.3;
        } else {
          const body = smoothstep(0, gapW, c.f2 - c.f1);
          j = 1 - body;
          h = body * (0.55 + 0.3 * (1 - Math.min(1, c.f1))) + 0.12 * f;
        }
        joint[i] = j;
        i++;
        return clamp01(h);
      },
      stage(ctx, 0, 0.6),
    );
    const a = linearFromHex(s.colorA);
    const b = linearFromHex(s.colorB);
    const albedo = colorMap(
      n,
      (k) => {
        const t = clamp01(0.5 + 0.45 * (noise[k] as number) + ((tint[k] as number) - 0.5) * 0.5);
        const c = mixRgb(a, b, t);
        const shade = 1 - 0.6 * (joint[k] as number);
        return [c[0] * shade, c[1] * shade, c[2] * shade];
      },
      stage(ctx, 0.6, 0.85),
    );
    const roughness = roughnessFrom(s.roughness, n, (k) => 0.1 * (noise[k] as number) + 0.15 * (joint[k] as number));
    return finish({ material: 'stone', height, albedo, roughness, metalness: 0, relief: s.relief }, ctx);
  },
};

/* ---------- metal ---------- */

export const metalSchema = {
  ...baseFields({ colorA: '#b9bdc3', colorB: '#8b4a24', scale: 6, roughness: 0.3, relief: 0.6, colorALabel: 'Couleur du métal', colorBLabel: 'Couleur de la rouille', scaleLabel: 'Nombre de motifs' }),
  finish: {
    type: 'choice',
    label: 'Finition',
    default: 'brushed',
    options: [
      { value: 'brushed', label: 'Brossé' },
      { value: 'hammered', label: 'Martelé' },
      { value: 'plain', label: 'Lisse' },
    ],
  },
  rust: { type: 'number', label: 'Rouille', default: 0.15, min: 0, max: 1, step: 0.05 },
} as const satisfies Schema;

export const metal: ModuleDef<typeof metalSchema> = {
  id: 'texture.metal',
  version: 1,
  label: 'Métal',
  settings: metalSchema,
  presets: {
    steel: { label: 'Acier brossé', values: { finish: 'brushed', rust: 0 } },
    copper: { label: 'Cuivre martelé', values: { finish: 'hammered', colorA: '#d08a5a', colorB: '#3f7f6a', rust: 0.2 } },
    old: { label: 'Vieux fer', values: { finish: 'plain', colorA: '#7d7f82', rust: 0.7, roughness: 0.5 } },
  },
  inputs: {},
  output: 'texture',
  run({ seed, settings: s }, ctx) {
    const n = size(s.resolution);
    const streak = tileFbm(derive(seed, 'streak'), { size: n, cells: 1, cellsY: s.scale * 24, octaves: Math.min(4, s.detail) });
    const dents = tileVoronoi(derive(seed, 'dents'), s.scale * 2, s.scale * 2, 0.9);
    const fb = tileFbm(derive(seed, 'stain'), { size: n, cells: Math.max(2, s.scale), octaves: s.detail });
    const rustGrid = Math.max(48, Math.min(160, s.scale * 16));
    const blobs = s.rust > 0 ? blobMask(ctx, 'rust', s.rust, rustGrid, n) : null;
    ctx.progress(0.2);
    const mask = new Float32Array(n * n);
    const noise = new Float32Array(n * n);
    let i = 0;
    const height = sample(
      n,
      (u, v) => {
        const f = fb(u, v);
        noise[i] = f;
        let h = 0.5;
        if (s.finish === 'brushed') h += 0.04 * streak(u, v);
        else if (s.finish === 'hammered') {
          const d = dents(u, v);
          h += 0.25 * Math.min(1, d.f1 * d.f1 * 2) + 0.02 * streak(u, v);
        } else h += 0.02 * f;
        let m = 0;
        if (blobs) {
          const level = (blobs.data[i] as number) * 0.7 + (f * 0.5 + 0.5) * 0.3;
          m = smoothstep(1 - s.rust * 0.75, 1.05 - s.rust * 0.75, level + 0.25);
          h += m * (0.08 + 0.06 * f);
        }
        mask[i] = m;
        i++;
        return clamp01(h);
      },
      stage(ctx, 0.2, 0.6),
    );
    const a = linearFromHex(s.colorA);
    const b = linearFromHex(s.colorB);
    const albedo = colorMap(
      n,
      (k) => {
        const f = noise[k] as number;
        const metalC = a.map((c) => c * (0.92 + 0.08 * f)) as [number, number, number];
        const rustC = b.map((c) => c * (0.65 + 0.35 * (f * 0.5 + 0.5))) as [number, number, number];
        return mixRgb(metalC, rustC, mask[k] as number);
      },
      stage(ctx, 0.6, 0.85),
    );
    const roughness = roughnessFrom(0, n, (k) => mix(s.roughness + 0.08 * (noise[k] as number), 0.9, mask[k] as number));
    const metalness = mask.map((m) => 1 - m);
    return finish({ material: 'metal', height, albedo, roughness, metalness, relief: s.relief }, ctx);
  },
};

/* ---------- earth ---------- */

export const earthSchema = {
  ...baseFields({ colorA: '#3f2d20', colorB: '#80603f', scale: 4, roughness: 0.9 }),
  dryness: { type: 'number', label: 'Sécheresse', help: 'Une terre sèche se craquelle.', default: 0.3, min: 0, max: 1, step: 0.05 },
  pebbles: { type: 'number', label: 'Cailloux', default: 0.3, min: 0, max: 1, step: 0.05 },
} as const satisfies Schema;

export const earth: ModuleDef<typeof earthSchema> = {
  id: 'texture.earth',
  version: 1,
  label: 'Terre',
  settings: earthSchema,
  presets: {
    soil: { label: 'Terre humide', values: { dryness: 0.1, pebbles: 0.2 } },
    mud: { label: 'Boue craquelée', values: { dryness: 0.9, pebbles: 0, colorA: '#5a4430', colorB: '#a3835c' } },
    path: { label: 'Chemin', values: { dryness: 0.4, pebbles: 0.8, colorB: '#9a7d5a' } },
  },
  inputs: {},
  output: 'texture',
  run({ seed, settings: s }, ctx) {
    const n = size(s.resolution);
    const fb = tileFbm(derive(seed, 'soil'), { size: n, cells: s.scale, octaves: s.detail });
    const clods = tileVoronoi(derive(seed, 'clods'), s.scale * 4, s.scale * 4, 1);
    const cracks = tileVoronoi(derive(seed, 'cracks'), s.scale * 2, s.scale * 2, 0.9);
    const stones = tileVoronoi(derive(seed, 'pebbles'), s.scale * 5, s.scale * 5, 0.8);
    const noise = new Float32Array(n * n);
    const pebble = new Float32Array(n * n);
    const crack = new Float32Array(n * n);
    let i = 0;
    const height = sample(
      n,
      (u, v) => {
        const f = fb(u, v);
        const c = clods(u, v);
        const k = cracks(u, v);
        const p = stones(u, v);
        const cr = s.dryness > 0.05 ? (1 - smoothstep(0, 0.02 + 0.05 * s.dryness, k.f2 - k.f1)) * smoothstep(0.05, 0.4, s.dryness) : 0;
        const isPebble = unit(p.id) < s.pebbles * 0.35 ? 1 - smoothstep(0.2 + 0.15 * unit(p.id * 7), 0.3 + 0.15 * unit(p.id * 7), p.f1) : 0;
        noise[i] = f;
        crack[i] = cr;
        pebble[i] = isPebble;
        i++;
        return clamp01(0.45 + 0.25 * f + 0.12 * (1 - Math.min(1, c.f1)) - 0.4 * cr + 0.3 * isPebble);
      },
      stage(ctx, 0, 0.6),
    );
    const a = linearFromHex(s.colorA);
    const b = linearFromHex(s.colorB);
    const grey: [number, number, number] = [0.32, 0.3, 0.28];
    const albedo = colorMap(
      n,
      (k) => {
        const t = clamp01(0.25 + s.dryness * 0.5 + 0.35 * (noise[k] as number));
        const soil = mixRgb(a, b, t);
        const shaded = soil.map((c) => c * (1 - 0.6 * (crack[k] as number))) as [number, number, number];
        return mixRgb(shaded, grey, (pebble[k] as number) * 0.8);
      },
      stage(ctx, 0.6, 0.85),
    );
    const roughness = roughnessFrom(s.roughness, n, (k) => 0.05 * (noise[k] as number) - 0.2 * (pebble[k] as number) - (1 - s.dryness) * 0.15);
    return finish({ material: 'earth', height, albedo, roughness, metalness: 0, relief: s.relief }, ctx);
  },
};

/* ---------- sand ---------- */

export const sandSchema = {
  ...baseFields({ colorA: '#b88f55', colorB: '#ead5a4', scale: 3, roughness: 0.95, relief: 0.8 }),
  ripples: { type: 'integer', label: 'Rides', default: 10, min: 0, max: 40 },
  wind: { type: 'number', label: 'Déformation par le vent', default: 0.4, min: 0, max: 1, step: 0.05 },
} as const satisfies Schema;

export const sand: ModuleDef<typeof sandSchema> = {
  id: 'texture.sand',
  version: 1,
  label: 'Sable',
  settings: sandSchema,
  presets: {
    dune: { label: 'Dune', values: { ripples: 12, wind: 0.5 } },
    beach: { label: 'Plage', values: { ripples: 4, wind: 0.2, colorA: '#a89070', colorB: '#d9c7a3' } },
    flat: { label: 'Sable lisse', values: { ripples: 0 } },
  },
  inputs: {},
  output: 'texture',
  run({ seed, settings: s }, ctx) {
    const n = size(s.resolution);
    const warp = tileFbm(derive(seed, 'wind'), { size: n, cells: 2, octaves: 3 });
    const large = tileFbm(derive(seed, 'dunes'), { size: n, cells: s.scale, octaves: Math.min(4, s.detail) });
    const grain = tileFbm(derive(seed, 'grain'), { size: n, cells: 96, octaves: 2, kind: 'value' });
    const ripple = new Float32Array(n * n);
    const fine = new Float32Array(n * n);
    let i = 0;
    const height = sample(
      n,
      (u, v) => {
        let r = 0;
        if (s.ripples > 0) {
          const coord = v * s.ripples + warp(u, v) * s.wind * 2.5;
          const t = coord - Math.floor(coord);
          // Asymmetric ripple: gentle windward slope, steep lee side.
          r = t < 0.75 ? t / 0.75 : (1 - t) / 0.25;
          r = r * r * (3 - 2 * r);
        }
        const g = grain(u, v);
        ripple[i] = r;
        fine[i] = g;
        i++;
        return clamp01(0.3 + 0.35 * r + 0.2 * large(u, v) + 0.04 * g);
      },
      stage(ctx, 0, 0.6),
    );
    const a = linearFromHex(s.colorA);
    const b = linearFromHex(s.colorB);
    const albedo = colorMap(
      n,
      (k) => mixRgb(a, b, clamp01(0.45 + 0.3 * (ripple[k] as number) + 0.35 * (fine[k] as number))),
      stage(ctx, 0.6, 0.85),
    );
    const roughness = roughnessFrom(s.roughness, n, (k) => 0.04 * (fine[k] as number));
    return finish({ material: 'sand', height, albedo, roughness, metalness: 0, relief: s.relief }, ctx);
  },
};

/* ---------- water ---------- */

export const waterSchema = {
  ...baseFields({ colorA: '#0b3346', colorB: '#2c8a96', scale: 4, roughness: 0.05, relief: 0.5, colorALabel: 'Eau profonde', colorBLabel: 'Eau claire', scaleLabel: 'Taille des vagues' }),
  choppy: { type: 'number', label: 'Agitation', default: 0.3, min: 0, max: 1, step: 0.05 },
  foam: { type: 'number', label: 'Écume', default: 0.2, min: 0, max: 1, step: 0.05 },
} as const satisfies Schema;

export const water: ModuleDef<typeof waterSchema> = {
  id: 'texture.water',
  version: 1,
  label: 'Eau',
  settings: waterSchema,
  presets: {
    lake: { label: 'Lac calme', values: { choppy: 0.05, foam: 0, scale: 3 } },
    sea: { label: 'Mer', values: { choppy: 0.5, foam: 0.3 } },
    river: { label: 'Rivière', values: { choppy: 0.3, foam: 0.1, colorA: '#24453b', colorB: '#5d8c74' } },
  },
  inputs: {},
  output: 'texture',
  run({ seed, settings: s }, ctx) {
    const n = size(s.resolution);
    const rng = ctx.rng('waves');
    // Waves with integer wave numbers so they repeat exactly on the tile.
    const waves = Array.from({ length: 7 }, (_, w) => {
      const radius = s.scale * (1 + w * 0.45);
      const angle = rng.range(0, Math.PI * 2);
      const kx = Math.round(Math.cos(angle) * radius);
      const ky = Math.round(Math.sin(angle) * radius) || 1;
      return { kx, ky, phase: rng.range(0, Math.PI * 2), amp: 1 / (1 + w * 0.6) };
    });
    const total = waves.reduce((t, w) => t + w.amp, 0);
    const ripples = tileFbm(derive(seed, 'ripples'), { size: n, cells: s.scale * 4, octaves: s.detail });
    const crest = new Float32Array(n * n);
    let i = 0;
    const height = sample(
      n,
      (u, v) => {
        let h = 0;
        for (const w of waves) {
          const x = Math.sin(Math.PI * 2 * (w.kx * u + w.ky * v) + w.phase);
          // Choppy waves: sharp crests, wide troughs.
          const sharp = 1 - 2 * Math.abs(Math.cos((Math.asin(x) + Math.PI / 2) / 2));
          h += w.amp * mix(x, sharp, s.choppy);
        }
        const val = clamp01(0.5 + 0.35 * (h / total) + 0.08 * ripples(u, v));
        crest[i++] = val;
        return val;
      },
      stage(ctx, 0, 0.6),
    );
    const a = linearFromHex(s.colorA);
    const b = linearFromHex(s.colorB);
    const white: [number, number, number] = [0.85, 0.88, 0.9];
    const foamAt = (k: number): number => (s.foam > 0 ? smoothstep(0.85 - s.foam * 0.3, 0.95 - s.foam * 0.3, crest[k] as number) * s.foam : 0);
    const albedo = colorMap(n, (k) => mixRgb(mixRgb(a, b, crest[k] as number), white, foamAt(k)), stage(ctx, 0.6, 0.85));
    const roughness = roughnessFrom(s.roughness, n, (k) => 0.6 * foamAt(k));
    return finish({ material: 'water', height, albedo, roughness, metalness: 0, relief: s.relief }, ctx);
  },
};
