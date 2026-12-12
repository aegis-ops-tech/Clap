import { describe, expect, it } from 'vitest';
import { derive } from '../hash/fmix.ts';
import { Rng } from '../rng/rng.ts';
import {
  fbm2,
  gradientNoise2,
  gradientNoise3,
  simplexNoise2,
  simplexNoise3,
  valueNoise2,
  worley2,
  type Noise2,
} from './noise.ts';

const samples = (count: number, scale: number): [number, number, number][] => {
  const rng = new Rng(1234);
  return Array.from({ length: count }, () => [rng.range(-scale, scale), rng.range(-scale, scale), rng.range(-scale, scale)]);
};

const noises2: [string, (seed: number) => Noise2][] = [
  ['value', (s) => valueNoise2(s)],
  ['gradient', (s) => gradientNoise2(s)],
  ['simplex', (s) => simplexNoise2(s)],
  ['gradient3 (z=0.37)', (s) => { const n = gradientNoise3(s); return (x, y) => n(x, y, 0.37); }],
  ['simplex3 (z=0.37)', (s) => { const n = simplexNoise3(s); return (x, y) => n(x, y, 0.37); }],
];

describe.each(noises2)('%s noise', (_name, make) => {
  it('is deterministic and seed-dependent', () => {
    const a = make(1);
    const b = make(1);
    const c = make(2);
    let diff = 0;
    for (const [x, y] of samples(200, 50)) {
      expect(a(x, y)).toBe(b(x, y));
      diff += Math.abs(a(x, y) - c(x, y));
    }
    expect(diff).toBeGreaterThan(10);
  });

  it('stays within [-1, 1], centred, and uses most of the range', () => {
    const n = make(7);
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    const pts = samples(20_000, 200);
    for (const [x, y] of pts) {
      const v = n(x, y);
      min = Math.min(min, v);
      max = Math.max(max, v);
      sum += v;
    }
    expect(min).toBeGreaterThanOrEqual(-1);
    expect(max).toBeLessThanOrEqual(1);
    expect(max - min).toBeGreaterThan(1);
    expect(Math.abs(sum / pts.length)).toBeLessThan(0.05);
  });

  it('is continuous', () => {
    const n = make(3);
    for (const [x, y] of samples(500, 30)) {
      expect(Math.abs(n(x + 1e-4, y) - n(x, y))).toBeLessThan(0.01);
      expect(Math.abs(n(x, y + 1e-4) - n(x, y))).toBeLessThan(0.01);
    }
  });
});

describe('tileable noises', () => {
  it('repeat exactly with their period', () => {
    const p = 8;
    const tiles: Noise2[] = [valueNoise2(5, p), gradientNoise2(5, p), (x, y) => worley2(5, p)(x, y).f1];
    for (const n of tiles) {
      for (const [x, y] of samples(200, 20)) {
        expect(n(x + p, y)).toBeCloseTo(n(x, y), 9);
        expect(n(x, y - 3 * p)).toBeCloseTo(n(x, y), 9);
      }
    }
    const g3 = gradientNoise3(5, 4);
    expect(g3(0.3 + 4, 1.7, 2.2 - 8)).toBeCloseTo(g3(0.3, 1.7, 2.2), 9);
  });

  it('rejects an invalid period', () => {
    expect(() => valueNoise2(1, -1)).toThrow(RangeError);
    expect(() => gradientNoise2(1, 2.5)).toThrow(RangeError);
  });

  it('gradient noise is zero on lattice points', () => {
    const n = gradientNoise2(9);
    expect(n(3, -4)).toBeCloseTo(0, 12);
  });
});

describe('worley', () => {
  it('orders F1 <= F2 and keeps F1 small', () => {
    const w = worley2(11);
    for (const [x, y] of samples(2000, 40)) {
      const r = w(x, y);
      expect(r.f1).toBeLessThanOrEqual(r.f2);
      expect(r.f1).toBeLessThan(1.5);
      expect(Number.isInteger(r.id) && r.id >= 0).toBe(true);
    }
  });

  it('gives a regular grid with no jitter', () => {
    const w = worley2(11, 0, 0);
    expect(w(2.5, 7.5).f1).toBeCloseTo(0, 12);
    expect(w(2.5, 7.5).f2).toBeCloseTo(1, 12);
  });
});

const base = (o: number): Noise2 => gradientNoise2(derive(42, `octave${o}`));

describe('fbm', () => {
  it('keeps the base range and adds detail', () => {
    const one = fbm2(base, { octaves: 1 });
    const five = fbm2(base, { octaves: 5 });
    expect(one(1.3, 2.7)).toBe(base(0)(1.3, 2.7));
    let roughOne = 0;
    let roughFive = 0;
    for (const [x, y] of samples(2000, 20)) {
      const v = five(x, y);
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
      roughOne += Math.abs(one(x + 0.01, y) - one(x, y));
      roughFive += Math.abs(five(x + 0.01, y) - five(x, y));
    }
    expect(roughFive).toBeGreaterThan(roughOne);
  });

  it('is tileable when each octave is', () => {
    const n = fbm2((o) => gradientNoise2(derive(1, `o${o}`), 4 * 2 ** o), { octaves: 4 });
    expect(n(0.2 + 4, 3.1)).toBeCloseTo(n(0.2, 3.1), 9);
  });
});

describe('reference values (seed 42, point (1.25, -3.5, 0.75))', () => {
  it('match the recorded outputs', () => {
    expect(valueNoise2(42)(1.25, -3.5)).toBeCloseTo(0.4115309535095548, 12);
    expect(gradientNoise2(42)(1.25, -3.5)).toBeCloseTo(0.15080972597378048, 12);
    expect(gradientNoise3(42)(1.25, -3.5, 0.75)).toBeCloseTo(-0.10313940048217773, 12);
    expect(simplexNoise2(42)(1.25, -3.5)).toBeCloseTo(-0.4049118355225582, 12);
    expect(simplexNoise3(42)(1.25, -3.5, 0.75)).toBeCloseTo(0.3389093749999997, 12);
    const w = worley2(42)(1.25, -3.5);
    expect(w.f1).toBeCloseTo(0.2110740601608943, 12);
    expect(w.f2).toBeCloseTo(0.5905335668774806, 12);
    expect(w.id).toBe(1104220528);
  });
});
