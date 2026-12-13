import { describe, expect, it } from 'vitest';
import { Rng } from '../../rng/rng.ts';
import { atmosphere, WEATHERS } from './atmosphere.ts';
import { chooseBuilding, makeBuilding } from './grammar.ts';
import { FURNITURE, furnish, makeFurniture, planMesh, planRooms, WALL_HEIGHT } from './interior.ts';
import { expand, type LSystem } from './lsystem.ts';
import { baseRadius, bounds, checkMesh, type Mesh } from './mesh.ts';
import { growPlant, SPECIES } from './plants.ts';
import { makeRock } from './rocks.ts';

const SEEDS = [1, 7, 4242];

function valid(label: string, m: Mesh): void {
  expect(checkMesh(m), label).toEqual([]);
  expect(m.index.length, label).toBeGreaterThan(0);
}

/** Levels of detail: valid, each lighter than the previous, standing on y = 0. */
function lods(label: string, l: readonly Mesh[], height: number): void {
  l.forEach((m, i) => valid(`${label} lod ${i}`, m));
  for (let i = 1; i < l.length; i++) expect((l[i] as Mesh).index.length, `${label} lod ${i}`).toBeLessThan((l[i - 1] as Mesh).index.length);
  const b = bounds(l[0] as Mesh);
  expect(b[1], `${label} base`).toBeGreaterThanOrEqual(-0.05);
  expect(b[4], `${label} top`).toBeLessThanOrEqual(height + 0.05);
  expect(b[4], `${label} top`).toBeGreaterThan(height * 0.7);
}

describe('environment meshes', () => {
  it('grows valid plants of every species, the same for the same seed', () => {
    for (const s of SPECIES) {
      for (const seed of SEEDS) {
        const p = growPlant(s, new Rng(seed));
        lods(`${s} seed ${seed}`, p.lods, p.height);
        expect(p.foot).toBeGreaterThan(0);
        expect(baseRadius(p.lods), `${s} seed ${seed} base`).toBeLessThanOrEqual(p.foot + 2e-4);
      }
      const a = growPlant(s, new Rng(3));
      const b = growPlant(s, new Rng(3));
      expect(a.lods[0].position).toEqual(b.lods[0].position);
      expect(growPlant(s, new Rng(4)).lods[0].position).not.toEqual(a.lods[0].position);
    }
  });

  it('makes valid rocks on a flat base', () => {
    for (const seed of SEEDS) {
      const r = makeRock(new Rng(seed), 1);
      lods(`rock ${seed}`, r.lods, r.height);
      // The ground is checked under the whole base: nothing of it can hang in the air.
      expect(baseRadius(r.lods), `rock ${seed} base`).toBeLessThanOrEqual(r.foot);
    }
  });

  it('builds valid buildings of every style that stay inside their lot', () => {
    const seen = new Set<string>();
    for (let k = 0; k < 40; k++) {
      const rng = new Rng(k);
      const w = 8 + (k % 6) * 2;
      const d = 10 + (k % 3) * 2;
      const spec = chooseBuilding(rng, w, d, 1.5);
      seen.add(spec.style);
      const b = makeBuilding(rng, spec);
      lods(`building ${k} (${spec.style})`, b.lods, b.height);
      expect(baseRadius(b.lods), `building ${k} base`).toBeLessThanOrEqual(b.foot + 2e-4);
      const [x0, , z0, x1, , z1] = bounds(b.lods[0]);
      expect(Math.max(-x0, x1), `building ${k} width`).toBeLessThanOrEqual(w / 2 + 0.6);
      expect(Math.max(-z0, z1), `building ${k} depth`).toBeLessThanOrEqual(d / 2 + 0.6);
    }
    expect([...seen].toSorted()).toEqual(['apartment', 'house', 'shop', 'tower']);
  });

  it('plans closed rooms with doors, and valid furniture inside them', () => {
    for (const seed of SEEDS) {
      const rng = new Rng(seed);
      const plan = planRooms(rng, 16, 12);
      expect(plan.rooms.length).toBeGreaterThan(1);
      expect(plan.doors.length).toBeGreaterThanOrEqual(plan.rooms.length - 1);
      const walls = planMesh(plan, [230, 230, 220]);
      valid(`plan ${seed}`, walls);
      const b = bounds(walls);
      expect(b[1]).toBeGreaterThanOrEqual(-0.05);
      expect(b[4]).toBeLessThanOrEqual(WALL_HEIGHT + 0.05);
      for (const p of furnish(plan, rng, 1)) {
        expect(Math.abs(p.x)).toBeLessThan(8);
        expect(Math.abs(p.z)).toBeLessThan(6);
      }
    }
    for (const f of FURNITURE) {
      const m = makeFurniture(f, new Rng(5));
      valid(f, m);
      expect(bounds(m)[1], f).toBeGreaterThanOrEqual(-0.01);
    }
  });

  it('expands an L-system deterministically and within its size limit', () => {
    const sys: LSystem = {
      axiom: 'F',
      rules: { F: [{ to: 'F[+F]F[-F]F', weight: 1 }, { to: 'F[+F]F', weight: 1 }] },
      iterations: 6,
    };
    const a = expand(sys, new Rng(1));
    expect(expand(sys, new Rng(1))).toBe(a);
    expect(a.length).toBeLessThanOrEqual(20_000);
    expect(a.length).toBeGreaterThan(100);
  });
});

describe('atmosphere', () => {
  it('puts the sun up at noon and down at midnight, with stars only at night', () => {
    const noon = atmosphere(12, 'clear');
    const night = atmosphere(0, 'clear');
    expect(noon.sun[1]).toBeGreaterThan(0.8);
    expect(night.sun[1]).toBeLessThan(0);
    expect(night.moon[1]).toBeGreaterThan(0);
    expect(noon.stars).toBe(0);
    expect(night.stars).toBeGreaterThan(0.5);
    expect(noon.sunIntensity).toBeGreaterThan(night.sunIntensity);
    expect(atmosphere(6.5, 'clear').sun[0]).toBeGreaterThan(0); // rises in the east
  });

  it('has weather that changes clouds, fog and precipitation, with finite values', () => {
    expect(atmosphere(10, 'rain').precipitation).toBe('rain');
    expect(atmosphere(10, 'snow').precipitation).toBe('snow');
    expect(atmosphere(10, 'fog').fogDensity).toBeGreaterThan(atmosphere(10, 'clear').fogDensity * 3);
    expect(atmosphere(10, 'cloudy').clouds).toBeGreaterThan(atmosphere(10, 'clear').clouds);
    for (const w of WEATHERS) {
      for (let h = 0; h <= 24; h += 0.25) {
        const a = atmosphere(h, w);
        for (const v of [...a.sun, ...a.sunColor, ...a.skyTop, ...a.fogColor, a.fogDensity, a.sunIntensity, a.ambientIntensity]) expect(Number.isFinite(v)).toBe(true);
      }
    }
    expect(atmosphere(24, 'clear')).toEqual(atmosphere(0, 'clear'));
  });
});
