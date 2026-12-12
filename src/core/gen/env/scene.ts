/**
 * Objects of an environment (SPEC § 5.3): which models exist (plants,
 * rocks, buildings, furniture, the interior's walls), and where each copy
 * stands. Every copy rests on the lowest ground under its foot, so nothing
 * floats; land objects never stand in water, aquatic plants only in
 * shallow water. Budgets per quality keep the scene light on a phone.
 */
import type { Rng } from '../../rng/rng.ts';
import { chooseBuilding, makeBuilding } from './grammar.ts';
import { FOOTPRINT, FURNITURE, furnish, makeFurniture, planMesh, planRooms, type Furniture } from './interior.ts';
import type { Mesh } from './mesh.ts';
import { growPlant, isAquatic, type Species } from './plants.ts';
import { makeRock } from './rocks.ts';
import { BIOME_ID, groundRange, slopeAt, type Block, type Quality, type Template } from './terrain.ts';

export type ProtoKind = 'plant' | 'rock' | 'building' | 'furniture' | 'structure';

export interface Prototype {
  name: string;
  kind: ProtoKind;
  lods: Mesh[];
  height: number;
  /** Radius under which the ground is checked (metres, before scale). */
  foot: number;
  radius: number;
  aquatic: boolean;
}

/** One copy: position (its base), rotation around y, uniform scale. */
export interface Instance {
  proto: number;
  x: number;
  y: number;
  z: number;
  rot: number;
  scale: number;
}

export interface Ground {
  template: Template;
  size: number;
  n: number;
  height: Float32Array;
  moisture: Float32Array;
  biome: Uint8Array;
  waterLevel: number | null;
  blocks: Block[];
  road: number;
}

export interface SceneSpec {
  quality: Quality;
  vegetation: number;
  buildings: number;
  rocks: number;
}

/** Most copies per quality. */
export const BUDGET: Record<Quality, number> = { low: 1500, medium: 4000, high: 10000 };
/** Building models in a city (copies reuse them). */
const BUILDING_MODELS: Record<Quality, number> = { low: 10, medium: 20, high: 32 };
/** Variants per plant species. */
const VARIANTS: Record<Quality, number> = { low: 2, medium: 3, high: 4 };
/** Distance (metres) where the mid and far levels of detail start. */
export const LOD_DISTANCES: Record<Quality, [number, number]> = { low: [25, 70], medium: [40, 120], high: [60, 200] };

/** Plants per square metre for each biome at vegetation 1, and the species mix. */
const FLORA: Partial<Record<number, { density: number; mix: Partial<Record<Species, number>> }>> = {
  [BIOME_ID.forest]: { density: 1 / 55, mix: { broadleaf: 5, conifer: 4, bush: 3 } },
  [BIOME_ID.grass]: { density: 1 / 420, mix: { broadleaf: 3, bush: 4 } },
  [BIOME_ID.dry]: { density: 1 / 500, mix: { bush: 4, deadTree: 1 } },
  [BIOME_ID.desert]: { density: 1 / 1200, mix: { cactus: 4, deadTree: 1, bush: 1 } },
  [BIOME_ID.beach]: { density: 1 / 260, mix: { palm: 3, bush: 1 } },
  [BIOME_ID.snow]: { density: 1 / 1500, mix: { conifer: 1 } },
  [BIOME_ID.rock]: { density: 1 / 1800, mix: { conifer: 1, deadTree: 1 } },
};

const TEMPLATE_MIX: Partial<Record<Template, Partial<Record<Species, number>>>> = {
  mountain: { conifer: 6, broadleaf: 1, bush: 2 },
  island: { palm: 4, broadleaf: 2, bush: 3 },
  desert: { cactus: 4, bush: 2, deadTree: 1 },
};

const ROCKS_PER_M2: Partial<Record<number, number>> = {
  [BIOME_ID.rock]: 1 / 260,
  [BIOME_ID.snow]: 1 / 700,
  [BIOME_ID.grass]: 1 / 2500,
  [BIOME_ID.forest]: 1 / 1600,
  [BIOME_ID.desert]: 1 / 2200,
  [BIOME_ID.dry]: 1 / 1500,
  [BIOME_ID.beach]: 1 / 3000,
};

export interface Scene {
  prototypes: Prototype[];
  instances: Instance[];
}

const cellOf = (g: Ground, x: number, z: number): number => {
  const cell = g.size / (g.n - 1);
  const i = Math.min(g.n - 1, Math.max(0, Math.round((x + g.size / 2) / cell)));
  const j = Math.min(g.n - 1, Math.max(0, Math.round((z + g.size / 2) / cell)));
  return j * g.n + i;
};

function pickWeighted<K extends string>(rng: Rng, mix: Partial<Record<K, number>>): K | null {
  let total = 0;
  for (const w of Object.values(mix) as number[]) total += w;
  if (total <= 0) return null;
  let r = rng.float() * total;
  for (const [k, w] of Object.entries(mix) as [K, number][]) {
    r -= w;
    if (r < 0) return k;
  }
  return null;
}

/** Most ground allowed above an object's base: 30 % of its height, at least 0.6 m. */
export const maxBury = (height: number): number => Math.max(0.6, 0.3 * height);

/**
 * Where a copy of radius `foot` and `height` may stand at (x, z), and its
 * base height: the lowest ground under its foot. Null if the slope would
 * bury too much of it, if it would stand in water (land objects) or out of
 * shallow water (aquatic ones).
 */
export function standAt(g: Ground, x: number, z: number, foot: number, height: number, aquatic: boolean): number | null {
  const [lo, hi] = groundRange(g.height, g.n, g.size, x, z, foot);
  if (hi - lo >= maxBury(height) * 0.98) return null;
  if (g.waterLevel === null) return aquatic ? null : lo;
  if (aquatic) return hi < g.waterLevel && lo > g.waterLevel - 0.5 ? lo : null;
  return lo > g.waterLevel + 0.05 ? lo : null;
}

export function buildScene(rng: Rng, g: Ground, spec: SceneSpec, hook: (f: number) => void = () => {}): Scene {
  const prototypes: Prototype[] = [];
  const instances: Instance[] = [];
  const budget = BUDGET[spec.quality];
  const add = (p: Prototype): number => prototypes.push(p) - 1;

  if (g.template === 'interior') {
    const wallColor = rng.pick([
      [236, 232, 222],
      [222, 228, 232],
      [232, 222, 206],
    ] as [number, number, number][]);
    const plan = planRooms(rng.fork('plan'), g.size, g.size * 0.75);
    const walls = planMesh(plan, wallColor);
    const w = add({ name: 'walls', kind: 'structure', lods: [walls, walls, walls], height: 2.6, foot: 0, radius: g.size, aquatic: false });
    instances.push({ proto: w, x: 0, y: 0, z: 0, rot: 0, scale: 1 });
    const kinds = new Map<Furniture, number>();
    const furnRng = rng.fork('furniture');
    for (const f of FURNITURE) {
      const mesh = makeFurniture(f, furnRng.fork(f));
      const [fw, fd] = FOOTPRINT[f];
      kinds.set(f, add({ name: f, kind: 'furniture', lods: [mesh, mesh, mesh], height: 2, foot: 0, radius: Math.hypot(fw, fd) / 2, aquatic: false }));
    }
    for (const p of furnish(plan, rng.fork('place'), spec.buildings)) {
      instances.push({ proto: kinds.get(p.kind) as number, x: p.x, y: 0, z: p.z, rot: p.rot, scale: 1 });
    }
    hook(1);
    return { prototypes, instances };
  }

  // Plant models: a few variants of every species the template may use.
  const speciesUsed = new Set<Species>();
  const mixFor = (biome: number): Partial<Record<Species, number>> | undefined => {
    const f = FLORA[biome];
    if (!f) return undefined;
    const t = TEMPLATE_MIX[g.template];
    if (!t || biome === BIOME_ID.snow || biome === BIOME_ID.rock) return f.mix;
    return biome === BIOME_ID.beach && g.template !== 'island' ? { bush: 1 } : t;
  };
  for (const b of Object.keys(FLORA)) for (const s of Object.keys(mixFor(Number(b)) ?? {})) speciesUsed.add(s as Species);
  if (g.waterLevel !== null) speciesUsed.add('reed');
  const plantProtos = new Map<Species, number[]>();
  const plantRng = rng.fork('plants');
  for (const s of [...speciesUsed].toSorted()) {
    const list: number[] = [];
    for (let v = 0; v < VARIANTS[spec.quality]; v++) {
      const model = growPlant(s, plantRng.fork(`${s}-${v}`));
      list.push(add({ name: `${s}-${v}`, kind: 'plant', lods: model.lods, height: model.height, foot: model.foot, radius: model.radius, aquatic: isAquatic(s) }));
    }
    plantProtos.set(s, list);
  }
  hook(0.3);
  const rockProtos: number[] = [];
  const rockRng = rng.fork('rocks');
  for (let v = 0; v < 4; v++) {
    const r = makeRock(rockRng.fork(`rock-${v}`), 1);
    rockProtos.push(add({ name: `rock-${v}`, kind: 'rock', lods: r.lods, height: r.height, foot: r.foot, radius: r.radius, aquatic: false }));
  }

  // Buildings first (city), then plants and rocks in what is left.
  const taken: [number, number, number][] = [];
  const free = (x: number, z: number, r: number): boolean => !taken.some(([tx, tz, tr]) => (tx - x) ** 2 + (tz - z) ** 2 < (tr + r) ** 2);
  if (g.template === 'city') {
    const city = rng.fork('city');
    // A catalogue of models in a few lot sizes; every lot takes one that fits.
    const catalogue: { proto: number; w: number; d: number }[] = [];
    const models = city.fork('models');
    for (let k = 0; k < BUILDING_MODELS[spec.quality]; k++) {
      const w = 8 + 2 * (k % 6);
      const d = 10 + 2 * (Math.floor(k / 6) % 3);
      const model = makeBuilding(models.fork(`b-${k}`), chooseBuilding(models, w, d, spec.buildings));
      const proto = add({ name: `building-${k}`, kind: 'building', lods: model.lods, height: model.height, foot: model.foot, radius: model.radius, aquatic: false });
      catalogue.push({ proto, w, d });
    }
    for (const [x0, z0, x1, z1] of g.blocks) {
      if (instances.length >= budget) break;
      if (city.bool(0.12)) continue; // a park
      for (const lot of lots(city, x0, z0, x1, z1)) {
        if (!city.bool(Math.min(1, 0.35 + 0.5 * spec.buildings))) continue;
        const fits = catalogue.filter((c) => c.w <= lot.w && c.d <= lot.d && c.w >= lot.w - 5);
        if (fits.length === 0) continue;
        const c = city.pick(fits);
        const p = prototypes[c.proto] as Prototype;
        // Front against the street: move the model towards the lot's front edge.
        const push = (lot.d - c.d) / 2;
        const x = lot.x + Math.sin(lot.rot) * push;
        const z = lot.z + Math.cos(lot.rot) * push;
        const base = standAt(g, x, z, p.foot, p.height, false);
        if (base === null) continue;
        instances.push({ proto: c.proto, x, y: base, z, rot: lot.rot, scale: 1 });
        taken.push([x, z, p.foot]);
      }
    }
  }
  hook(0.5);

  // Plants and rocks: a jittered grid, each cell keeps a point with the biome's probability.
  // Candidates are gathered over the whole ground, then thinned evenly to the budget.
  const scatter = (label: string, step: number, chance: (biome: number, k: number) => number, place: (r: Rng, x: number, z: number, biome: number) => Instance | null): Instance[] => {
    const r = rng.fork(label);
    const half = g.size / 2;
    const out: Instance[] = [];
    for (let z = -half + step / 2; z < half; z += step) {
      for (let x = -half + step / 2; x < half; x += step) {
        const px = x + (r.float() - 0.5) * step;
        const pz = z + (r.float() - 0.5) * step;
        const k = cellOf(g, px, pz);
        const biome = g.biome[k] as number;
        if (r.float() < chance(biome, k)) {
          const c = place(r, px, pz, biome);
          if (c) out.push(c);
        }
      }
    }
    return out;
  };
  const thin = (label: string, list: Instance[], max: number): Instance[] =>
    list.length <= max ? list : rng.fork(label).shuffled(list).slice(0, Math.max(0, Math.floor(max)));
  const cell = g.size / (g.n - 1);
  const slope = (x: number, z: number): number => {
    const k = cellOf(g, x, z);
    return slopeAt(g.height, g.n, cell, k % g.n, Math.floor(k / g.n));
  };
  const plantStep = 5;
  const flora = scatter(
    'flora',
    plantStep,
    (biome, k) => ((FLORA[biome]?.density ?? 0) * spec.vegetation * plantStep * plantStep * (0.6 + 0.8 * (g.moisture[k] as number))),
    (r, x, z, biome) => {
      const s = pickWeighted(r, mixFor(biome) ?? {});
      if (!s || slope(x, z) > (s === 'bush' ? 0.9 : 0.65)) return null;
      const variants = plantProtos.get(s);
      if (!variants) return null;
      const proto = variants[r.int(variants.length)] as number;
      const p = prototypes[proto] as Prototype;
      const scale = 0.75 + r.float() * 0.5;
      if (!free(x, z, p.foot * scale + 0.3)) return null;
      const base = standAt(g, x, z, p.foot * scale, p.height * scale, false);
      return base === null ? null : { proto, x, y: base, z, rot: r.float() * Math.PI * 2, scale };
    },
  );
  // Reeds in shallow water along the shores.
  const reeds = plantProtos.get('reed');
  let shore: Instance[] = [];
  if (reeds && g.waterLevel !== null) {
    shore = scatter(
      'reeds',
      3,
      (biome, k) => (biome === BIOME_ID.water && (g.height[k] as number) > (g.waterLevel as number) - 0.5 ? 0.35 * spec.vegetation : 0),
      (r, x, z) => {
        const proto = reeds[r.int(reeds.length)] as number;
        const scale = 0.8 + r.float() * 0.5;
        const reed = prototypes[proto] as Prototype;
        const base = standAt(g, x, z, reed.foot * scale, reed.height * scale, true);
        return base === null ? null : { proto, x, y: base, z, rot: r.float() * Math.PI * 2, scale };
      },
    );
  }
  hook(0.8);
  const rockStep = 8;
  const stones = scatter(
    'stones',
    rockStep,
    (biome) => (ROCKS_PER_M2[biome] ?? 0) * spec.rocks * rockStep * rockStep,
    (r, x, z) => {
      const proto = rockProtos[r.int(rockProtos.length)] as number;
      const p = prototypes[proto] as Prototype;
      const scale = 0.4 + r.float() * r.float() * 2.6;
      if (!free(x, z, p.foot * scale)) return null;
      const base = standAt(g, x, z, p.foot * scale, p.height * scale, false);
      return base === null ? null : { proto, x, y: base, z, rot: r.float() * Math.PI * 2, scale };
    },
  );
  // Share of what is left: rocks up to 15 %, reeds up to 10 %, plants the rest.
  const left = Math.max(0, budget - instances.length);
  const keptStones = thin('thin-stones', stones, left * 0.15);
  const keptShore = thin('thin-shore', shore, left * 0.1);
  instances.push(...thin('thin-flora', flora, left - keptStones.length - keptShore.length), ...keptShore, ...keptStones);
  hook(1);
  return { prototypes, instances };
}

/** Lots along the edges of a block, each facing its street. */
function lots(rng: Rng, x0: number, z0: number, x1: number, z1: number): { x: number; z: number; w: number; d: number; rot: number }[] {
  const out: { x: number; z: number; w: number; d: number; rot: number }[] = [];
  const bw = x1 - x0;
  const bd = z1 - z0;
  const depth = Math.min(16, bd / 2 - 1, bw / 2 - 1);
  if (depth < 6) return out;
  const margin = 1.5;
  // Front along each side: (start, end) along the side, rotation so the front faces out.
  const sides: [number, number, (t: number) => [number, number], number][] = [
    [x0 + depth, x1 - depth, (t) => [t, z1 - margin - depth / 2], 0], // south side, faces +z
    [x0 + depth, x1 - depth, (t) => [t, z0 + margin + depth / 2], Math.PI], // north, faces -z
    [z0, z1, (t) => [x1 - margin - depth / 2, t], Math.PI / 2], // east, faces +x
    [z0, z1, (t) => [x0 + margin + depth / 2, t], -Math.PI / 2], // west, faces -x
  ];
  for (const [from, to, pos, rot] of sides) {
    let t = from + 1;
    while (t < to - 8) {
      const w = Math.min(to - 1 - t, 9 + rng.float() * 11);
      if (w < 8) break;
      const [x, z] = pos(t + w / 2);
      out.push({ x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, w: w - 1.5, d: depth - 1, rot });
      t += w;
    }
  }
  return out;
}
