import { describe, expect, it } from 'vitest';
import { accumulate, developPhoto, halfToFloat, neutralTone, photoJitter, photoName, srgbByte } from './photo.ts';

describe('final photo', () => {
  it('spreads the offsets evenly, the same for the same seed', () => {
    const a = photoJitter(7, 64);
    expect(photoJitter(7, 64)).toEqual(a);
    expect(photoJitter(8, 64)).not.toEqual(a);
    for (const j of a) {
      expect(j.dx).toBeGreaterThanOrEqual(-0.5);
      expect(j.dx).toBeLessThan(0.5);
      expect(Math.hypot(j.lx, j.ly)).toBeLessThanOrEqual(1);
    }
    // Every quarter of the pixel gets about a quarter of the frames.
    const quarter = a.filter((j) => j.dx < 0 && j.dy < 0).length;
    expect(quarter).toBeGreaterThanOrEqual(12);
    expect(quarter).toBeLessThanOrEqual(20);
    expect(Math.abs(a.reduce((s, j) => s + j.dx, 0) / a.length)).toBeLessThan(0.05);
  });

  it('keeps dark values, compresses bright ones below white, keeps grey grey', () => {
    expect(neutralTone([0.2, 0.2, 0.2])[0]).toBeCloseTo(0.16, 5);
    const bright = neutralTone([8, 8, 8]);
    expect(bright[0]).toBeLessThan(1);
    expect(bright[0]).toBeGreaterThan(0.9);
    expect(bright[0]).toBeCloseTo(bright[2], 6);
    // Order of the channels is kept.
    const [r, g, b] = neutralTone([2, 1, 0.5]);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
  });

  it('matches the curve of three.js 0.187 (NeutralToneMapping) on reference colours', () => {
    // Computed once, apart from our code, from three/src/nodes/display/ToneMappingFunctions.js.
    const refs: [[number, number, number], [number, number, number]][] = [
      [[1, 1, 1], [0.869091, 0.869091, 0.869091]],
      [[2, 1, 0.5], [0.96, 0.534091, 0.321136]],
      [[8, 0.2, 0.1], [0.992258, 0.516837, 0.510742]],
      [[0.5, 0.3, 0.05], [0.465625, 0.265625, 0.015625]],
    ];
    for (const [input, expected] of refs) {
      const out = neutralTone(input);
      for (let c = 0; c < 3; c++) expect(out[c]).toBeCloseTo(expected[c] as number, 5);
    }
  });

  it('turns summed linear light into sRGB bytes, top row first', () => {
    expect(srgbByte(0)).toBe(0);
    expect(srgbByte(1)).toBe(255);
    expect(srgbByte(0.2158)).toBe(128);
    const sum = new Float32Array(2 * 2 * 4);
    accumulate(sum, [0, 0, 0, 1, 0, 0, 0, 1, 0.3, 0.3, 0.3, 1, 0.3, 0.3, 0.3, 1]);
    accumulate(sum, [0, 0, 0, 1, 0, 0, 0, 1, 0.3, 0.3, 0.3, 1, 0.3, 0.3, 0.3, 1]);
    const top = developPhoto(sum, 2, 2, 2);
    expect(Array.from(top.subarray(0, 3))).toEqual([0, 0, 0]);
    expect(top[6]).toBe(srgbByte(neutralTone([0.3, 0.3, 0.3])[0]));
    const flipped = developPhoto(sum, 2, 2, 2, 1, true);
    expect(flipped.subarray(0, 3)).toEqual(top.subarray(6, 9));
    expect(() => developPhoto(new Float32Array(3), 2, 2, 1)).toThrow();
  });

  it('reads half floats', () => {
    expect(halfToFloat(0x3c00)).toBe(1);
    expect(halfToFloat(0xc000)).toBe(-2);
    expect(halfToFloat(0x3555)).toBeCloseTo(0.333, 3);
    expect(halfToFloat(0)).toBe(0);
  });

  it('names the file after the template, the seed and the size', () => {
    expect(photoName('Forêt', '00000007', '1080p')).toBe('clap-foret-00000007-1080p.png');
    expect(photoName('Île', 'a1', '720p')).toBe('clap-ile-a1-720p.png');
  });
});
