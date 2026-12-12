import { describe, expect, it } from 'vitest';
import { Pcg32 } from './pcg32.ts';
import { Rng } from './rng.ts';

/** Straightforward BigInt PCG32 used only as a test oracle. */
function referencePcg(initState: bigint, initSeq: bigint, count: number): number[] {
  const MASK = (1n << 64n) - 1n;
  const MUL = 6364136223846793005n;
  let state = 0n;
  const inc = ((initSeq << 1n) | 1n) & MASK;
  const next = (): number => {
    const old = state;
    state = (old * MUL + inc) & MASK;
    const xorshifted = Number((((old >> 18n) ^ old) >> 27n) & 0xffffffffn);
    const rot = Number(old >> 59n);
    return ((xorshifted >>> rot) | (xorshifted << ((32 - rot) & 31))) >>> 0;
  };
  next();
  state = (state + initState) & MASK;
  next();
  return Array.from({ length: count }, next);
}

const split = (v: bigint): [number, number] => [Number(v >> 32n), Number(v & 0xffffffffn)];

describe('Pcg32', () => {
  it('matches the published pcg32-demo output for srandom(42, 54)', () => {
    const pcg = new Pcg32(0, 42, 0, 54);
    const out = Array.from({ length: 6 }, () => pcg.nextU32());
    expect(out).toEqual([0xa15c02b7, 0x7b47f409, 0xba1d3330, 0x83d2f293, 0xbfa4784b, 0xcbed606e]);
  });

  it('matches a BigInt reference for many states and streams', () => {
    const cases: [bigint, bigint][] = [
      [0n, 0n],
      [0xffffffffffffffffn, 0x7fffffffffffffffn],
      [0x123456789abcdef0n, 0x0fedcba987654321n],
      [0xdeadbeefn, 0xcafef00dd15ea5en],
    ];
    for (const [state, seq] of cases) {
      const expected = referencePcg(state, seq, 1000);
      const pcg = new Pcg32(...split(state), ...split(seq));
      expect(Array.from({ length: 1000 }, () => pcg.nextU32())).toEqual(expected);
    }
  });
});

describe('Rng', () => {
  it('matches the recorded sequence for seed 42', () => {
    const rng = new Rng(42);
    expect(Array.from({ length: 4 }, () => rng.u32())).toEqual([2453494978, 2220532746, 2808196765, 2594176049]);
  });

  it('gives the same sequence for the same seed and differs otherwise', () => {
    const a = new Rng(7);
    const b = new Rng(7);
    const c = new Rng(8);
    const sa = Array.from({ length: 50 }, () => a.u32());
    expect(Array.from({ length: 50 }, () => b.u32())).toEqual(sa);
    expect(Array.from({ length: 50 }, () => c.u32())).not.toEqual(sa);
  });

  it('keeps float in [0, 1) with a sane mean', () => {
    const rng = new Rng(1);
    let sum = 0;
    for (let i = 0; i < 100_000; i++) {
      const f = rng.float();
      expect(f >= 0 && f < 1).toBe(true);
      sum += f;
    }
    expect(Math.abs(sum / 100_000 - 0.5)).toBeLessThan(0.01);
  });

  it('draws unbiased integers in range', () => {
    const rng = new Rng(2);
    const counts = Array.from({ length: 6 }, () => 0);
    for (let i = 0; i < 60_000; i++) counts[rng.int(6)]! += 1;
    for (const c of counts) expect(Math.abs(c - 10_000)).toBeLessThan(400);
    expect(() => rng.int(0)).toThrow(RangeError);
    expect(() => rng.int(1.5)).toThrow(RangeError);
  });

  it('produces a normal distribution with the right moments', () => {
    const rng = new Rng(3);
    const n = 50_000;
    const xs = Array.from({ length: n }, () => rng.normal(2, 3));
    const mean = xs.reduce((s, x) => s + x, 0) / n;
    const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / n);
    expect(Math.abs(mean - 2)).toBeLessThan(0.05);
    expect(Math.abs(sd - 3)).toBeLessThan(0.05);
  });

  it('shuffles into a permutation and picks from the list', () => {
    const rng = new Rng(4);
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    const s = rng.shuffled(items);
    expect(s.toSorted((x, y) => x - y)).toEqual(items);
    expect(items).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(items).toContain(rng.pick(items));
    expect(() => rng.pick([])).toThrow(RangeError);
  });

  it('forks independent, stable streams by label', () => {
    const rng = new Rng(99);
    expect(rng.fork('trunk').u32()).toBe(new Rng(99).fork('trunk').u32());
    expect(rng.fork('trunk').u32()).not.toBe(rng.fork('leaves').u32());
  });
});
