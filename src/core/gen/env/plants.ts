/**
 * Plant species grown from L-systems (SPEC § 5.3), each in three levels of
 * detail: 0 near (round branches, detailed leaves), 1 mid (fewer sides, no
 * twigs), 2 far (trunk and one canopy volume). Same seed, same plant.
 */
import type { Rng } from '../../rng/rng.ts';
import { gradientNoise3 } from '../../noise/noise.ts';
import { expand, interpret, type LSystem, type TurtleParams } from './lsystem.ts';
import { add, MeshBuilder, normalize, perpendiculars, scale, sub, length, topOf, type Frame, type Mesh, type Rgb, type Vec3 } from './mesh.ts';

export const SPECIES = ['conifer', 'broadleaf', 'palm', 'cactus', 'bush', 'deadTree', 'reed'] as const;
export type Species = (typeof SPECIES)[number];

interface SpeciesDef {
  system: LSystem;
  turtle: TurtleParams;
  /** Leaf cluster radius at full size (metres). */
  leaf: number;
  leafColor: Rgb;
  barkColor: Rgb;
  /** How leaves are drawn. */
  leafShape: 'blob' | 'cone' | 'frond' | 'none' | 'blade';
  /** Branch depth dropped at the middle level of detail. */
  midDepth: number;
  /** Grows in shallow water. */
  aquatic?: boolean;
}

const DEFS: Record<Species, SpeciesDef> = {
  conifer: {
    system: {
      axiom: 'FA',
      rules: {
        A: [{ weight: 1, to: 'F[&&!BL]/[&&!BL]/[&&!BL]/[&&!BL]/[&&!BL]!A' }],
        B: [
          { weight: 2, to: 'FL' },
          { weight: 1, to: 'F[-L]L' },
        ],
      },
      iterations: 7,
    },
    turtle: { length: 1.5, lengthDecay: 0.86, width: 0.32, widthDecay: 0.8, yaw: 0.4, pitch: 0.55, roll: 1.26, spread: 0.15, tropism: -0.05 },
    leaf: 1.1,
    leafColor: [42, 86, 52],
    barkColor: [96, 70, 52],
    leafShape: 'cone',
    midDepth: 2,
  },
  broadleaf: {
    system: {
      axiom: 'FFA',
      rules: {
        A: [
          { weight: 2, to: '!F[&B]/////[&B]///////[&B]' },
          { weight: 1, to: '!F[&B]///////[&B]' },
        ],
        B: [
          { weight: 3, to: 'F!A' },
          { weight: 1, to: 'FL' },
        ],
      },
      iterations: 5,
    },
    turtle: { length: 2.4, lengthDecay: 0.8, width: 0.35, widthDecay: 0.68, yaw: 0.5, pitch: 0.55, roll: 0.42, spread: 0.3, tropism: 0.04 },
    leaf: 1.6,
    leafColor: [72, 128, 58],
    barkColor: [104, 82, 62],
    leafShape: 'blob',
    midDepth: 3,
  },
  palm: {
    system: { axiom: 'FFFFFFL', rules: {}, iterations: 0 },
    turtle: { length: 1.4, lengthDecay: 1, width: 0.22, widthDecay: 1, yaw: 0.2, pitch: 0.09, roll: 0.3, spread: 0.6, tropism: 0.05 },
    leaf: 3.2,
    leafColor: [70, 132, 64],
    barkColor: [132, 108, 80],
    leafShape: 'frond',
    midDepth: 1,
  },
  cactus: {
    system: {
      axiom: 'FFA',
      rules: {
        A: [
          { weight: 2, to: 'F[+&&B][-&&B]F' },
          { weight: 1, to: 'F[/&&B]FF' },
          { weight: 1, to: 'FF' },
        ],
        B: [{ weight: 1, to: '!F^^F^F' }],
      },
      iterations: 1,
    },
    turtle: { length: 1.1, lengthDecay: 0.85, width: 0.32, widthDecay: 0.75, yaw: 1.57, pitch: 0.75, roll: 1.57, spread: 0.1, tropism: 0 },
    leaf: 0,
    leafColor: [82, 128, 70],
    barkColor: [82, 128, 70],
    leafShape: 'none',
    midDepth: 2,
  },
  bush: {
    system: {
      axiom: 'A',
      rules: {
        A: [{ weight: 1, to: '[&FL!A]/////[&FL!A]///////[&FL!A]' }],
      },
      iterations: 3,
    },
    turtle: { length: 0.55, lengthDecay: 0.8, width: 0.06, widthDecay: 0.7, yaw: 0.5, pitch: 0.7, roll: 0.42, spread: 0.3, tropism: 0.05 },
    leaf: 0.55,
    leafColor: [78, 120, 56],
    barkColor: [92, 74, 58],
    leafShape: 'blob',
    midDepth: 2,
  },
  deadTree: {
    system: {
      axiom: 'FFA',
      rules: {
        A: [
          { weight: 1, to: '!F[&B]////[&B]/////[&B]' },
          { weight: 1, to: '!F[&B]//////[&B]' },
        ],
        B: [
          { weight: 2, to: 'F!A' },
          { weight: 1, to: 'F' },
        ],
      },
      iterations: 4,
    },
    turtle: { length: 1.8, lengthDecay: 0.78, width: 0.25, widthDecay: 0.65, yaw: 0.5, pitch: 0.65, roll: 0.42, spread: 0.4, tropism: -0.02 },
    leaf: 0,
    leafColor: [0, 0, 0],
    barkColor: [110, 98, 86],
    leafShape: 'none',
    midDepth: 2,
  },
  reed: {
    system: { axiom: '[FL]/[&FL]//[^FL]///[&FL]////[FL]', rules: {}, iterations: 0 },
    turtle: { length: 0.9, lengthDecay: 1, width: 0.025, widthDecay: 1, yaw: 0.2, pitch: 0.18, roll: 1.25, spread: 0.5, tropism: 0.1 },
    leaf: 0.5,
    leafColor: [98, 130, 62],
    barkColor: [110, 132, 70],
    leafShape: 'blade',
    midDepth: 3,
    aquatic: true,
  },
};

export const isAquatic = (s: Species): boolean => DEFS[s].aquatic === true;

export interface PlantModel {
  species: Species;
  /** Three levels of detail. */
  lods: [Mesh, Mesh, Mesh];
  height: number;
  /** Radius of the trunk base (the part that must touch the ground). */
  foot: number;
  /** Horizontal radius of the whole plant. */
  radius: number;
}

const tint = (c: Rgb, rng: Rng, amount: number): Rgb => {
  const k = 1 + (rng.float() * 2 - 1) * amount;
  return [Math.min(255, Math.round(c[0] * k)), Math.min(255, Math.round(c[1] * k)), Math.min(255, Math.round(c[2] * k))];
};

function segmentFrame(from: Vec3, to: Vec3): Frame {
  const d = normalize(sub(to, from));
  const [a, b] = perpendiculars(d);
  return { o: from, x: a, y: d, z: b };
}

/** Grows one plant; `rng` decides its shape. */
export function growPlant(species: Species, rng: Rng): PlantModel {
  const def = DEFS[species];
  const word = expand(def.system, rng.fork('rules'));
  const { segments, leaves } = interpret(word, def.turtle, rng.fork('turtle'));
  const leafColor = tint(def.leafColor, rng, 0.15);
  const barkColor = tint(def.barkColor, rng, 0.1);
  const leafNoise = gradientNoise3(rng.u32());
  // Every vertex is above y = 0 except the trunk base, which sits at 0.
  let top = 0;
  let radius = 0;
  for (const s of segments) {
    top = Math.max(top, s.to[1]);
    radius = Math.max(radius, Math.hypot(s.to[0], s.to[2]));
  }
  for (const l of leaves) {
    top = Math.max(top, l.at[1] + def.leaf);
    radius = Math.max(radius, Math.hypot(l.at[0], l.at[2]) + def.leaf);
  }

  const build = (lod: 0 | 1 | 2): Mesh => {
    const m = new MeshBuilder();
    m.slot = species === 'cactus' ? 'plant' : 'bark';
    m.color = barkColor;
    const sides = lod === 0 ? 7 : lod === 1 ? 5 : 3;
    for (const s of segments) {
      if (lod === 1 && s.depth >= def.midDepth) continue;
      if (lod === 2 && s.depth >= 1 && species !== 'cactus') continue;
      if (length(sub(s.to, s.from)) < 1e-4) continue;
      // Joints: each piece overlaps the next a little, so no gap shows.
      const f = segmentFrame(s.from, s.to);
      const h = length(sub(s.to, s.from)) + (lod === 0 ? s.r1 * 0.5 : 0);
      m.tube(f, Math.max(s.r0, 0.01), Math.max(s.r1, 0.008), h, sides, species === 'cactus' || s.depth > 0);
    }
    m.slot = species === 'cactus' ? 'plant' : 'leaf';
    m.color = leafColor;
    if (def.leafShape === 'none') return m.build();
    if (lod === 2 && (def.leafShape === 'blob' || def.leafShape === 'cone')) {
      // Far: one volume around all the leaves.
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (const l of leaves) {
        cx += l.at[0];
        cy += l.at[1];
        cz += l.at[2];
      }
      const k = 1 / Math.max(1, leaves.length);
      const c: Vec3 = [cx * k, cy * k, cz * k];
      const halfH = Math.max(def.leaf, (top - c[1]) * 0.9);
      const r = Math.max(def.leaf, radius * 0.85);
      if (def.leafShape === 'cone') {
        const base = Math.max(0.3, top * 0.18);
        m.tube({ o: [0, base, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, r, 0, top - base, 6, false);
        m.disc({ o: [0, base, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, r, 0, 6, -1);
      } else {
        m.blob(c, r, 0, halfH / r, () => 1, 0.05 - c[1]);
      }
      return m.build();
    }
    for (const l of leaves) {
      const size = def.leaf * (0.6 + 0.4 * Math.min(1, l.size * 1.5));
      if (def.leafShape === 'blob') {
        if (lod === 1 && l.depth > def.midDepth) continue;
        // Flattened just above the ground, never below it.
        m.blob(l.at, size, lod === 0 ? 1 : 0, 0.75, (d) => 1 + 0.25 * leafNoise(l.at[0] + d[0] * 2, l.at[1] + d[1] * 2, l.at[2] + d[2] * 2), 0.05 - l.at[1]);
      } else if (def.leafShape === 'cone') {
        // Needles: a drooping cone along the branch.
        const dir = normalize(add(l.dir, [0, -0.35, 0]));
        const [a, b] = perpendiculars(dir);
        const r = size * 0.45;
        m.tube({ o: sub(l.at, scale(dir, size * 0.4)), x: a, y: dir, z: b }, r, 0, size * 1.1, lod === 0 ? 6 : 4, false);
      } else if (def.leafShape === 'frond') {
        const count = lod === 0 ? 9 : 6;
        for (let k = 0; k < count; k++) frond(m, l.at, (k / count) * Math.PI * 2 + rng.float() * 0.3, size, lod);
      } else if (def.leafShape === 'blade') {
        const dir = l.dir;
        const [a] = perpendiculars(dir);
        const w = 0.04;
        const p0 = sub(l.at, scale(a, w));
        const p1 = add(l.at, scale(a, w));
        const tip = add(l.at, scale(dir, size));
        m.quad(p0, p1, add(tip, scale(a, w * 0.2)), sub(tip, scale(a, w * 0.2)));
        m.quad(p1, p0, sub(tip, scale(a, w * 0.2)), add(tip, scale(a, w * 0.2)));
      }
    }
    return m.build();
  };

  const trunk = segments[0];
  const lods: [Mesh, Mesh, Mesh] = [build(0), build(1), build(2)];
  return {
    species,
    lods,
    height: Math.max(top, topOf(lods)),
    foot: trunk ? trunk.r0 : 0.05,
    radius: Math.max(radius, 0.2),
  };
}

/** A palm frond: a drooping strip of quads, both sides. */
function frond(m: MeshBuilder, base: Vec3, angle: number, size: number, lod: 0 | 1 | 2): void {
  const dir: Vec3 = [Math.cos(angle), 0, Math.sin(angle)];
  const side: Vec3 = [-Math.sin(angle), 0, Math.cos(angle)];
  const steps = lod === 0 ? 5 : lod === 1 ? 3 : 2;
  let prev: [Vec3, Vec3] | null = null;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const along = scale(dir, size * t);
    const droop = 0.35 * size * t * t - 0.25 * size * t;
    const centre = add(base, [along[0], -droop, along[2]]);
    const w = size * 0.18 * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.05));
    const pair: [Vec3, Vec3] = [add(centre, scale(side, -w)), add(centre, scale(side, w))];
    if (prev) {
      m.quad(prev[0], prev[1], pair[1], pair[0]);
      m.quad(prev[1], prev[0], pair[0], pair[1]);
    }
    prev = pair;
  }
}
