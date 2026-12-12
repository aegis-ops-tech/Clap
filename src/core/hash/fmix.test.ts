import { describe, expect, it } from 'vitest';
import { crc32 } from './crc32.ts';
import { derive, fmix32, fnv1a32, hash2 } from './fmix.ts';

describe('integer hashes', () => {
  it('fmix32 matches MurmurHash3 reference values', () => {
    expect(fmix32(0)).toBe(0);
    expect(fmix32(1)).toBe(0x514e28b7);
  });

  it('fnv1a32 matches the published test vectors', () => {
    expect(fnv1a32('')).toBe(0x811c9dc5);
    expect(fnv1a32('a')).toBe(0xe40c292c);
    expect(fnv1a32('foobar')).toBe(0xbf9cf968);
  });

  it('derive is stable, label-sensitive and seed-sensitive', () => {
    expect(derive(1, 'a')).toBe(derive(1, 'a'));
    expect(derive(1, 'a')).not.toBe(derive(1, 'b'));
    expect(derive(1, 'a')).not.toBe(derive(2, 'a'));
    expect(derive(42, 'tronc')).toBe(444106957);
    expect(derive(42, 'feuilles')).toBe(1867311756);
    const seen = new Set<number>();
    for (let s = 0; s < 1000; s++) seen.add(derive(s, 'x'));
    expect(seen.size).toBe(1000);
  });

  it('two labels give different sub-seeds over 100 000 seeds', () => {
    for (let s = 0; s < 100_000; s++) {
      if (derive(s, 'tronc') === derive(s, 'feuilles')) throw new Error(`collision for seed ${s}`);
    }
  });

  it('hash2 spreads neighbouring cells', () => {
    expect(hash2(0, 0, 1)).not.toBe(hash2(0, 1, 0));
    expect(hash2(5, -3, 7)).toBe(hash2(5, -3, 7));
  });

  it('crc32 matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    const all = new TextEncoder().encode('hello world');
    expect(crc32(all.subarray(6), crc32(all.subarray(0, 6)))).toBe(crc32(all));
  });
});
