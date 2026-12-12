import { derive, fmix32 } from '../hash/fmix.ts';
import { Pcg32 } from './pcg32.ts';

const TWO_32 = 4294967296;

/**
 * Seeded random generator given to every module. Same seed, same sequence.
 * Generators must use this, never Math.random.
 */
export class Rng {
  private readonly pcg: Pcg32;
  readonly seed: number;

  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.pcg = new Pcg32(fmix32(this.seed ^ 0x6a09e667), this.seed, 0, 0xda3e39cb);
  }

  /** A generator for a named sub-seed (see derive). */
  fork(label: string): Rng {
    return new Rng(derive(this.seed, label));
  }

  /** Unsigned 32-bit integer. */
  u32(): number {
    return this.pcg.nextU32();
  }

  /** Float in [0, 1). */
  float(): number {
    return this.pcg.nextU32() / TWO_32;
  }

  /** Float in [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.float();
  }

  /** Integer in [0, n), without modulo bias. */
  int(n: number): number {
    if (!Number.isInteger(n) || n <= 0 || n > TWO_32) throw new RangeError(`Rng.int: invalid bound ${n}`);
    const threshold = (TWO_32 - n) % n;
    for (;;) {
      const r = this.pcg.nextU32();
      if (r >= threshold) return r % n;
    }
  }

  bool(probability = 0.5): boolean {
    return this.float() < probability;
  }

  /** Normally distributed value (Box–Muller). */
  normal(mean = 0, sd = 1): number {
    const u = 1 - this.float(); // (0, 1]
    const v = this.float();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new RangeError('Rng.pick: empty list');
    return items[this.int(items.length)] as T;
  }

  /** Shuffled copy (Fisher–Yates). */
  shuffled<T>(items: readonly T[]): T[] {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      const t = out[i] as T;
      out[i] = out[j] as T;
      out[j] = t;
    }
    return out;
  }
}
