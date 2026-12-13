/**
 * Terrain of the six environment templates (SPEC § 5.3): base relief from
 * fractal noise, erosion, water level, moisture and biomes. World units are
 * metres; the terrain spans [-size/2, size/2] on x and z, y is up.
 * Grid cell (i, j) is at x = -size/2 + i·cell, z = -size/2 + j·cell.
 */
import { fbm2, gradientNoise2, type Noise2 } from '../../noise/noise.ts';
import type { Rng } from '../../rng/rng.ts';
import { hydraulicErosion, thermalErosion, type HeightGrid } from './erosion.ts';

export const TEMPLATES = ['forest', 'desert', 'mountain', 'island', 'city', 'interior'] as const;
export type Template = (typeof TEMPLATES)[number];

export const TEMPLATE_LABELS: Record<Template, string> = {
  forest: 'Forêt',
  desert: 'Désert',
  mountain: 'Montagne',
  island: 'Île',
  city: 'Ville',
  interior: 'Intérieur',
};

export const QUALITIES = ['low', 'medium', 'high'] as const;
export type Quality = (typeof QUALITIES)[number];

/** Biomes, in the order of their ids. */
export const BIOMES = ['water', 'beach', 'grass', 'forest', 'rock', 'snow', 'desert', 'dry', 'road', 'floor'] as const;
export type Biome = (typeof BIOMES)[number];
export const BIOME_ID = Object.fromEntries(BIOMES.map((b, i) => [b, i])) as Record<Biome, number>;

export const BIOME_LABELS: Record<Biome, string> = {
  water: 'Eau',
  beach: 'Plage',
  grass: 'Prairie',
  forest: 'Forêt',
  rock: 'Roche',
  snow: 'Neige',
  desert: 'Sable',
  dry: 'Terre sèche',
  road: 'Rue',
  floor: 'Sol intérieur',
};

/** Colours of the top view (map of biomes). */
export const BIOME_COLORS: Record<Biome, string> = {
  water: '#3a78b8',
  beach: '#e6d39a',
  grass: '#8fbf5a',
  forest: '#3f7a3a',
  rock: '#8a8580',
  snow: '#f4f6f8',
  desert: '#e3c27a',
  dry: '#b0925f',
  road: '#5b5b60',
  floor: '#b98b5e',
};

/** Settings each template starts with (the workshop applies them when the template changes). */
export const TEMPLATE_DEFAULTS: Record<Template, { water: number; humidity: number; vegetation: number; buildings: number; extent: 'small' | 'medium' | 'large' }> = {
  forest: { water: 0.25, humidity: 0.6, vegetation: 1, buildings: 0, extent: 'medium' },
  desert: { water: 0, humidity: 0.3, vegetation: 0.6, buildings: 0, extent: 'medium' },
  mountain: { water: 0.35, humidity: 0.5, vegetation: 0.8, buildings: 0, extent: 'large' },
  island: { water: 0.5, humidity: 0.6, vegetation: 1, buildings: 0, extent: 'medium' },
  city: { water: 0, humidity: 0.5, vegetation: 0.6, buildings: 1, extent: 'medium' },
  interior: { water: 0, humidity: 0.5, vegetation: 0.3, buildings: 1, extent: 'medium' },
};

export interface TerrainSpec {
  template: Template;
  /** Side in metres. */
  size: number;
  /** Vertices per side (2^k + 1). */
  n: number;
  /** 0..2, multiplies the template's relief. */
  relief: number;
  /** 0..1. */
  erosion: number;
  /** 0..1: share of the land under water (island: sea level). */
  water: number;
  /** 0..1. */
  humidity: number;
  /** Droplets at erosion 1, for this grid. */
  droplets: number;
}

/** A block of a city between streets, in metres: [x0, z0, x1, z1]. */
export type Block = [number, number, number, number];

export interface Terrain {
  spec: TerrainSpec;
  cell: number;
  height: Float32Array;
  moisture: Float32Array;
  biome: Uint8Array;
  /** Water surface height in metres, or null when there is no water. */
  waterLevel: number | null;
  /** City only: blocks between the streets, and the street width. */
  blocks: Block[];
  road: number;
}

interface TemplateBase {
  /** Relief amplitude in metres at relief 1. */
  amplitude: number;
  humidity: number;
  /** Normalised height above which snow lies (> 1: never). */
  snow: number;
}

const BASE: Record<Template, TemplateBase> = {
  forest: { amplitude: 45, humidity: 0.7, snow: 2 },
  desert: { amplitude: 28, humidity: 0.05, snow: 2 },
  mountain: { amplitude: 230, humidity: 0.5, snow: 0.55 },
  island: { amplitude: 55, humidity: 0.6, snow: 2 },
  city: { amplitude: 6, humidity: 0.55, snow: 2 },
  interior: { amplitude: 0, humidity: 0.5, snow: 2 },
};

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function fbm(rng: Rng, label: string, octaves: number): Noise2 {
  const r = rng.fork(label);
  const seeds = Array.from({ length: octaves }, () => r.u32());
  return fbm2((o) => gradientNoise2(seeds[o] as number), { octaves });
}

/** Height (metres) before erosion at normalised position (u, v) in [0, 1]. */
function baseHeight(t: Template, rng: Rng, amplitude: number): (u: number, v: number) => number {
  const warpX = fbm(rng, 'warp-x', 3);
  const warpZ = fbm(rng, 'warp-z', 3);
  const warp = (u: number, v: number): [number, number] => [u + 0.08 * warpX(u * 3, v * 3), v + 0.08 * warpZ(u * 3 + 7, v * 3 + 3)];
  switch (t) {
    case 'forest': {
      const f = fbm(rng, 'hills', 6);
      return (u, v) => {
        const [a, b] = warp(u, v);
        return amplitude * (0.5 + 0.6 * f(a * 4, b * 4));
      };
    }
    case 'desert': {
      const dunes = fbm(rng, 'dunes', 3);
      const mesa = fbm(rng, 'mesa', 4);
      const angle = rng.fork('wind').float() * Math.PI;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      return (u, v) => {
        const [a, b] = warp(u, v);
        const phase = (a * dx + b * dz) * 22 + 2.5 * dunes(a * 3, b * 3);
        // Asymmetric dunes: gentle windward slope, steep lee side.
        const s = phase - Math.floor(phase);
        const ridge = s < 0.75 ? s / 0.75 : (1 - s) / 0.25;
        const plateau = smooth(0.25, 0.32, mesa(a * 2.5, b * 2.5));
        return amplitude * (0.25 * ridge * ridge + 0.15 * dunes(a * 6, b * 6) + 1.6 * plateau);
      };
    }
    case 'mountain': {
      const r = rng.fork('ridges');
      const seeds = Array.from({ length: 7 }, () => r.u32());
      const layers = seeds.map((s) => gradientNoise2(s));
      const valley = fbm(rng, 'valley', 3);
      return (u, v) => {
        const [a, b] = warp(u, v);
        let sum = 0;
        let amp = 0.5;
        let freq = 3;
        let weight = 1;
        for (const layer of layers) {
          const ridge = 1 - Math.abs(layer(a * freq, b * freq));
          const sig = ridge * ridge * weight;
          weight = Math.min(1, sig * 2);
          sum += sig * amp;
          amp *= 0.5;
          freq *= 2;
        }
        const low = 0.35 + 0.35 * valley(a * 1.5, b * 1.5);
        return amplitude * (sum * 1.1 * low + 0.15 * low);
      };
    }
    case 'island': {
      const f = fbm(rng, 'island', 6);
      const coast = fbm(rng, 'coast', 4);
      return (u, v) => {
        const [a, b] = warp(u, v);
        const d = Math.hypot(a - 0.5, b - 0.5) * 2 + 0.25 * coast(a * 3, b * 3);
        const land = 1 - smooth(0.35, 0.85, d);
        // Sea floor at -0.3 × amplitude, peak inland.
        return amplitude * (land * (0.55 + 0.6 * f(a * 4, b * 4)) - 0.3 * (1 - land));
      };
    }
    case 'city': {
      const f = fbm(rng, 'city', 3);
      return (u, v) => amplitude * (0.5 + 0.5 * f(u * 2, v * 2));
    }
    case 'interior':
      return () => 0;
  }
}

/** The height below which `share` of the cells lie. */
function quantile(h: Float32Array, share: number): number {
  const sorted = h.toSorted();
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(share * (sorted.length - 1))))] as number;
}

/** City streets: blocks of 40 to 70 m between 8 m streets, over the whole terrain. */
function cityBlocks(rng: Rng, size: number, road: number): Block[] {
  const half = size / 2;
  const cuts = (r: Rng): number[] => {
    const out = [-half + 4];
    while (out[out.length - 1]! < half - 50) out.push(out[out.length - 1]! + road + r.range(40, 70));
    out[out.length - 1] = half - 4;
    return out;
  };
  const xs = cuts(rng.fork('streets-x'));
  const zs = cuts(rng.fork('streets-z'));
  const blocks: Block[] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    for (let j = 0; j + 1 < zs.length; j++) {
      const x0 = (xs[i] as number) + road / 2;
      const x1 = (xs[i + 1] as number) - road / 2;
      const z0 = (zs[j] as number) + road / 2;
      const z1 = (zs[j + 1] as number) - road / 2;
      if (x1 - x0 > 10 && z1 - z0 > 10) blocks.push([round2(x0), round2(z0), round2(x1), round2(z1)]);
    }
  }
  return blocks;
}

const round2 = (x: number): number => Math.round(x * 100) / 100;

const inBlock = (blocks: readonly Block[], x: number, z: number): boolean => blocks.some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);

/** Slope (tangent) at grid cell (i, j). */
export function slopeAt(h: Float32Array, n: number, cell: number, i: number, j: number): number {
  const l = h[j * n + Math.max(0, i - 1)] as number;
  const r = h[j * n + Math.min(n - 1, i + 1)] as number;
  const d = h[Math.max(0, j - 1) * n + i] as number;
  const u = h[Math.min(n - 1, j + 1) * n + i] as number;
  const span = 2 * cell;
  return Math.hypot((r - l) / span, (u - d) / span);
}

/** Builds the terrain. `hook(fraction)` reports progress. */
export function buildTerrain(rng: Rng, spec: TerrainSpec, hook: (fraction: number) => void = () => {}): Terrain {
  const { template, size, n } = spec;
  const cell = size / (n - 1);
  const base = BASE[template];
  const amplitude = base.amplitude * spec.relief;
  const f = baseHeight(template, rng.fork('shape'), amplitude);
  const height = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) height[j * n + i] = f(i / (n - 1), j / (n - 1));
  }
  hook(0.1);

  let flow = new Float32Array(n * n);
  const grid: HeightGrid = { n, cell, h: height };
  if (template !== 'interior' && template !== 'city' && spec.erosion > 0 && amplitude > 0) {
    const droplets = Math.round(spec.droplets * spec.erosion);
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of height) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    // Droplets step one cell at a time: on a finer grid they live longer and
    // dig wider (in cells), so the valleys keep their size in metres.
    const g = (n - 1) / 256;
    flow = hydraulicErosion(grid, rng.fork('erosion'), { droplets, range: hi - lo, lifetime: Math.round(40 * g), radius: 2 * g, hook: (d, total) => hook(0.1 + 0.7 * (d / Math.max(1, total))) });
    thermalErosion(grid, Math.round(2 + 6 * spec.erosion), template === 'desert' ? 0.6 : 0.9);
  }
  hook(0.8);

  let waterLevel: number | null = null;
  // Island: the sea always surrounds it; elsewhere the setting floods the lowest cells.
  if (template === 'island') waterLevel = quantile(height, 0.3 + 0.35 * spec.water);
  else if (template !== 'interior' && spec.water >= 0.02) waterLevel = quantile(height, spec.water * 0.35);

  const road = 8;
  const blocks = template === 'city' ? cityBlocks(rng.fork('city'), size, road) : [];

  // Moisture: template and setting, a slow noise, water flow, closeness to water.
  const wet = fbm(rng, 'moisture', 4);
  const humidity = Math.min(1, Math.max(0, base.humidity + (spec.humidity - 0.5)));
  const moisture = new Float32Array(n * n);
  const biome = new Uint8Array(n * n);
  let min = Infinity;
  let max = -Infinity;
  for (const v of height) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const floor = waterLevel ?? min;
  const span = Math.max(1e-6, max - floor);
  const shore = waterLevel === null ? null : nearWater(height, n, waterLevel, Math.ceil(12 / cell));
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const h = height[k] as number;
      const above = h - (waterLevel ?? -Infinity);
      const near = waterLevel === null ? 0 : Math.max(0, 1 - above / 6);
      const m = Math.min(1, Math.max(0, humidity + 0.3 * wet(i / (n - 1) * 4, j / (n - 1) * 4) + 0.5 * (flow[k] as number) * humidity + 0.4 * near));
      moisture[k] = m;
      const x = -size / 2 + i * cell;
      const z = -size / 2 + j * cell;
      biome[k] = classify(template, h, (h - floor) / span, slopeAt(height, n, cell, i, j), m, waterLevel, shore?.[k] === 1, base.snow, template === 'city' && !inBlock(blocks, x, z));
    }
  }
  hook(1);
  return { spec, cell, height, moisture, biome, waterLevel, blocks, road };
}

/** 1 where a cell under water lies within `r` cells (a square window), else 0. */
function nearWater(height: Float32Array, n: number, level: number, r: number): Uint8Array {
  // Summed-area table of the cells under water.
  const sat = new Int32Array((n + 1) * (n + 1));
  for (let j = 0; j < n; j++) {
    let row = 0;
    for (let i = 0; i < n; i++) {
      row += (height[j * n + i] as number) < level ? 1 : 0;
      sat[(j + 1) * (n + 1) + i + 1] = (sat[j * (n + 1) + i + 1] as number) + row;
    }
  }
  const out = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) {
    const j0 = Math.max(0, j - r);
    const j1 = Math.min(n, j + r + 1);
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - r);
      const i1 = Math.min(n, i + r + 1);
      const count = (sat[j1 * (n + 1) + i1] as number) - (sat[j0 * (n + 1) + i1] as number) - (sat[j1 * (n + 1) + i0] as number) + (sat[j0 * (n + 1) + i0] as number);
      out[j * n + i] = count > 0 ? 1 : 0;
    }
  }
  return out;
}

function classify(t: Template, h: number, alt: number, slope: number, m: number, water: number | null, shore: boolean, snow: number, road: boolean): number {
  if (t === 'interior') return BIOME_ID.floor;
  if (water !== null && h < water) return BIOME_ID.water;
  if (road) return BIOME_ID.road;
  // City blocks are gardens and courtyards.
  if (t === 'city') return BIOME_ID.grass;
  if (water !== null && shore && h < water + 1.2 && slope < 0.35) return BIOME_ID.beach;
  if (alt > snow && slope < 1.1) return BIOME_ID.snow;
  if (slope > 0.75 || alt > snow - 0.12) return BIOME_ID.rock;
  if (t === 'desert') return m > 0.55 ? BIOME_ID.grass : m > 0.3 ? BIOME_ID.dry : BIOME_ID.desert;
  if (m < 0.22) return BIOME_ID.desert;
  if (m < 0.38) return BIOME_ID.dry;
  if (m > 0.62) return BIOME_ID.forest;
  return BIOME_ID.grass;
}

/** Height at world (x, z), bilinear; outside the terrain, the nearest edge. */
export function heightAt(height: ArrayLike<number>, n: number, size: number, x: number, z: number): number {
  const cell = size / (n - 1);
  const fx = Math.min(n - 1, Math.max(0, (x + size / 2) / cell));
  const fz = Math.min(n - 1, Math.max(0, (z + size / 2) / cell));
  const i = Math.min(n - 2, Math.floor(fx));
  const j = Math.min(n - 2, Math.floor(fz));
  const u = fx - i;
  const v = fz - j;
  const k = j * n + i;
  return (
    (height[k] as number) * (1 - u) * (1 - v) +
    (height[k + 1] as number) * u * (1 - v) +
    (height[k + n] as number) * (1 - u) * v +
    (height[k + n + 1] as number) * u * v
  );
}

/** Lowest and highest ground under a disc of `radius` at (x, z) (centre, 8 points on the rim and 8 halfway). */
export function groundRange(height: ArrayLike<number>, n: number, size: number, x: number, z: number, radius: number): [number, number] {
  let lo = heightAt(height, n, size, x, z);
  let hi = lo;
  for (const r of [radius * 0.5, radius]) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const g = heightAt(height, n, size, x + Math.cos(a) * r, z + Math.sin(a) * r);
      if (g < lo) lo = g;
      if (g > hi) hi = g;
    }
  }
  return [lo, hi];
}
