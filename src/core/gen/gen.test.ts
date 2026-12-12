import { describe, expect, it } from 'vitest';
import { Rng } from '../rng/rng.ts';
import { colorMap, linearFromHex, normalMap, srgbByte } from './maps.ts';
import { cellularAutomaton, reactionDiffusion, TURING, TURING_SPACING } from './simulate.ts';
import { blurWrap, normalize01, resizeWrap, sample, tileFbm, tileVoronoi, type Grid } from './tile.ts';

const near = (a: number, b: number, eps = 1e-9): boolean => Math.abs(a - b) <= eps;
const mean = (g: Grid): number => g.data.reduce((s, v) => s + v, 0) / g.data.length;
const cover = (g: Grid): number => g.data.filter((v) => v > 0.2).length / g.data.length;

describe('tileable fields', () => {
  it('fBm repeats exactly over the tile, also with different x and y counts', () => {
    for (const spec of [{ cells: 3, octaves: 5 }, { cells: 2, cellsY: 7, octaves: 4, kind: 'value' as const }]) {
      const f = tileFbm(11, spec);
      for (let k = 0; k < 50; k++) {
        const u = k / 50;
        const v = (k * 7) % 50 / 50;
        expect(near(f(u, v), f(u + 1, v), 1e-6)).toBe(true);
        expect(near(f(u, v), f(u, v + 1), 1e-6)).toBe(true);
        expect(near(f(u, v), f(u - 2, v + 3), 1e-6)).toBe(true);
      }
    }
  });

  it('caps fBm octaves below two texels', () => {
    const full = tileFbm(3, { cells: 64, octaves: 8 });
    const capped = tileFbm(3, { cells: 64, octaves: 8, size: 256 });
    // At 256 px, 64 cells allow 2 octaves (64 and 128 per tile).
    const two = tileFbm(3, { cells: 64, octaves: 2 });
    expect(capped(0.3, 0.6)).toBe(two(0.3, 0.6));
    expect(full(0.3, 0.6)).not.toBe(two(0.3, 0.6));
  });

  it('Voronoi cells repeat over the tile', () => {
    const w = tileVoronoi(9, 5, 3);
    for (let k = 0; k < 40; k++) {
      const u = k / 40;
      const v = ((k * 13) % 40) / 40;
      const a = w(u, v);
      const b = w(u + 1, v - 1);
      expect(near(a.f1, b.f1, 1e-9) && near(a.f2, b.f2, 1e-9) && a.id === b.id).toBe(true);
    }
  });

  it('resize and blur keep the field tileable and its mean', () => {
    const small: Grid = sample(32, tileFbm(4, { cells: 2, octaves: 3 }));
    const big = resizeWrap(small, 128);
    const blurred = blurWrap(big, 3, 3);
    expect(Math.abs(mean(blurred) - mean(big))).toBeLessThan(1e-4);
    // Corner texels of the enlarged grid match the small grid (same sample points).
    expect(near(big.data[0] as number, small.data[0] as number, 1e-6)).toBe(true);
    expect(near(big.data[4 * 128 + 4] as number, small.data[32 + 1] as number, 1e-6)).toBe(true);
  });

  it('normalize01 maps onto [0, 1], a flat field to 0.5', () => {
    const g = normalize01({ size: 2, data: Float32Array.from([2, 4, 6, 3]) });
    expect([...g.data]).toEqual([0, 0.5, 1, 0.25]);
    expect([...normalize01({ size: 1, data: Float32Array.from([7]) }).data]).toEqual([0.5]);
  });
});

describe('simulations', () => {
  it('reaction–diffusion: fixed steps, same seed, same pattern; stable afterwards', () => {
    const spec = { grid: 96, ...TURING.spots, iterations: 2000, spacing: TURING_SPACING };
    const a = reactionDiffusion(new Rng(3), spec);
    const b = reactionDiffusion(new Rng(3), spec);
    expect(a.data).toEqual(b.data);
    const later = reactionDiffusion(new Rng(3), { ...spec, iterations: 3000 });
    // Spots and stripes cover the tile, and 1000 more steps change little.
    expect(cover(a)).toBeGreaterThan(0.12);
    expect(Math.abs(cover(later) - cover(a))).toBeLessThan(0.05);
    const stripes = reactionDiffusion(new Rng(3), { ...spec, ...TURING.stripes });
    expect(cover(stripes)).toBeGreaterThan(0.3);
    for (const v of [...a.data, ...stripes.data]) expect(v >= 0 && v <= 1).toBe(true);
  });

  it('cellular automaton: deterministic, 0 or 1, forms blobs', () => {
    const spec = { grid: 64, fill: 0.45, steps: 5, birth: 5, survive: 4 };
    const a = cellularAutomaton(new Rng(8), spec);
    expect(a.data).toEqual(cellularAutomaton(new Rng(8), spec).data);
    expect(a.data.every((v) => v === 0 || v === 1)).toBe(true);
    // Blobs: most live cells have mostly live neighbours.
    const n = 64;
    let live = 0;
    let surrounded = 0;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (!a.data[y * n + x]) continue;
        live++;
        let k = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) k += a.data[((y + dy + n) % n) * n + ((x + dx + n) % n)] as number;
        if (k >= 3) surrounded++;
      }
    }
    expect(live).toBeGreaterThan(0);
    expect(surrounded / live).toBeGreaterThan(0.7);
  });
});

describe('maps', () => {
  it('sRGB conversions round-trip every byte', () => {
    for (let b = 0; b < 256; b++) {
      const hex = `#${b.toString(16).padStart(2, '0').repeat(3)}`;
      expect(srgbByte(linearFromHex(hex)[0])).toBe(b);
    }
  });

  it('a flat height gives normals pointing straight up; a slope tilts them', () => {
    const flat = normalMap({ size: 4, data: new Float32Array(16).fill(0.5) }, 1);
    expect(Array.from(flat.subarray(0, 4))).toEqual([128, 128, 255, 255]);
    // Height rising to the right (wrapping): normal leans left (x < 0).
    const ramp = normalMap(sample(8, (u) => Math.sin(u * Math.PI * 2) * 0.5 + 0.5), 0.1);
    expect(ramp[0] as number).toBeLessThan(128);
    // Height rising downwards in the image: v goes up, so the normal leans up (y > 0).
    const down = normalMap(sample(8, (_u, v) => Math.sin(v * Math.PI * 2) * 0.5 + 0.5), 0.1);
    expect(down[1] as number).toBeGreaterThan(128);
  });

  it('colour map writes opaque sRGB bytes', () => {
    const c = colorMap(2, () => [1, 0.5, 0]);
    expect(Array.from(c.subarray(0, 4))).toEqual([255, 188, 0, 255]);
  });
});
