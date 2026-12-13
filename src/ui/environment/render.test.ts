import { describe, expect, it } from 'vitest';
import { QUALITIES } from '../../core/gen/env/terrain.ts';
import { RENDER, shadowCentre, shadowRangeFor } from './render.ts';

describe('natural rendering', () => {
  it('adds features from low to high quality, never removes one', () => {
    const order = QUALITIES;
    for (let i = 1; i < order.length; i++) {
      const a = RENDER[order[i - 1] as keyof typeof RENDER];
      const b = RENDER[order[i] as keyof typeof RENDER];
      expect(b.shadowMap).toBeGreaterThanOrEqual(a.shadowMap);
      expect(b.grassBlades).toBeGreaterThanOrEqual(a.grassBlades);
      for (const k of ['naturalTiling', 'detailNormals', 'tiledNormals', 'skyLight', 'groundShadows', 'ambientOcclusion'] as const) if (a[k]) expect(b[k]).toBe(true);
    }
    expect(RENDER.low.shadowMap).toBe(0);
    expect(RENDER.medium.shadowMap).toBeGreaterThan(0);
  });

  it('moves the shadow map by whole texels, so shadows do not shimmer', () => {
    const light: [number, number, number] = [0.4, 0.8, 0.3];
    const range = 55;
    const size = 1024;
    const texel = (2 * range) / size;
    const l = Math.hypot(...light);
    const dir = light.map((v) => v / l) as [number, number, number];
    // Distance between two centres as the light sees it (along the light does not matter).
    const across2 = (p: number[], q: number[]): number => {
      const d = [p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!];
      const al = d[0]! * dir[0] + d[1]! * dir[1] + d[2]! * dir[2];
      return Math.hypot(d[0]! - al * dir[0], d[1]! - al * dir[1], d[2]! - al * dir[2]);
    };
    const a = shadowCentre([10, 2, -4], light, range, size);
    // From a centre on the grid, a move much smaller than a texel keeps it.
    const b = shadowCentre([a[0] + texel * 0.1, a[1], a[2] - texel * 0.1], light, range, size);
    expect(across2(a, b)).toBeLessThan(1e-6);
    // A larger move steps by whole texels.
    const c = shadowCentre([a[0] + texel * 7.2, a[1], a[2]], light, range, size);
    expect(across2(a, c) / texel).toBeGreaterThan(5);
    // ... and by whole texels only, along each axis of the map (as the light sees it).
    const rl = Math.hypot(dir[2], dir[0]);
    const right = [dir[2] / rl, 0, -dir[0] / rl];
    const up = [dir[1] * right[2]! - dir[2] * right[1]!, dir[2] * right[0]! - dir[0] * right[2]!, dir[0] * right[1]! - dir[1] * right[0]!];
    const delta = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    for (const axis of [right, up]) {
      const steps = (delta[0]! * axis[0]! + delta[1]! * axis[1]! + delta[2]! * axis[2]!) / texel;
      expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6);
    }
    // The centre stays close to the point looked at (within a texel across, any distance along the light).
    expect(across2(a, [10, 2, -4])).toBeLessThanOrEqual(texel);
    // Vertical light: still defined.
    expect(shadowCentre([3, 0, 3], [0, 1, 0], range, size).every(Number.isFinite)).toBe(true);
  });

  it('widens the shadowed square with the camera distance, by steps, within the quality\'s range', () => {
    expect(shadowRangeFor(5, 150)).toBeGreaterThanOrEqual(20);
    expect(shadowRangeFor(5, 150)).toBeLessThan(23);
    expect(shadowRangeFor(1000, 150)).toBe(150);
    expect(shadowRangeFor(80, 150)).toBeGreaterThan(shadowRangeFor(40, 150));
    // Small zoom moves keep the same range.
    expect(shadowRangeFor(60, 150)).toBe(shadowRangeFor(60.5, 150));
    expect(shadowRangeFor(50, 0)).toBe(0);
  });
});
