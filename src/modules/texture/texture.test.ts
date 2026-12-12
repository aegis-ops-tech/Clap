import { describe, expect, it } from 'vitest';
import { runModule } from '../../core/engine/runner.ts';
import { contentHash } from '../../core/engine/resource.ts';
import type { Resource } from '../../core/engine/contract.ts';
import { CancelledError } from '../../core/engine/contract.ts';
import { TEXTURE_MODULES } from './index.ts';
import { TEXTURE_REFERENCES } from './reference.ts';

const SIZE = 256;

/** Per-material plausible range of the mean luminance of the colour map. */
const LUMINANCE: Record<string, [number, number]> = {
  'texture.stone': [0.4, 0.7],
  'texture.wood': [0.3, 0.6],
  'texture.metal': [0.5, 0.85],
  'texture.earth': [0.18, 0.42],
  'texture.sand': [0.6, 0.85],
  'texture.water': [0.2, 0.5],
  'texture.bark': [0.2, 0.45],
  'texture.skin': [0.45, 0.75],
  'texture.scales': [0.45, 0.8],
  'texture.fur': [0.35, 0.65],
};

function luminance(r: Resource): Float32Array {
  const a = r.data['albedo'] as Uint8Array;
  const out = new Float32Array(a.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = (0.2126 * (a[i * 4] as number) + 0.7152 * (a[i * 4 + 1] as number) + 0.0722 * (a[i * 4 + 2] as number)) / 255;
  return out;
}

function stats(v: ArrayLike<number>): { mean: number; sd: number } {
  let s = 0;
  let s2 = 0;
  for (let i = 0; i < v.length; i++) {
    s += v[i] as number;
    s2 += (v[i] as number) ** 2;
  }
  const mean = s / v.length;
  return { mean, sd: Math.sqrt(Math.max(0, s2 / v.length - mean * mean)) };
}

/**
 * SPEC § 5.2: the jump across the left/right (or top/bottom) edge is no
 * bigger than between neighbouring columns (rows) inside the tile. Mean
 * absolute difference per column pair; a seam would stand out both from the
 * largest inner pair and from the pairs right next to the edge.
 */
function seam(v: ArrayLike<number>, n: number, axis: 'x' | 'y'): { edge: number; maxInner: number; near: number } {
  const at = (a: number, b: number): number => (axis === 'x' ? (v[b * n + a] as number) : (v[a * n + b] as number));
  const pair = (a: number): number => {
    let s = 0;
    for (let k = 0; k < n; k++) s += Math.abs(at((a + 1) % n, k) - at(a, k));
    return s / n;
  };
  let maxInner = 0;
  for (let a = 0; a < n - 1; a++) maxInner = Math.max(maxInner, pair(a));
  const near = (pair(n - 3) + pair(n - 2) + pair(0) + pair(1)) / 4;
  return { edge: pair(n - 1), maxInner, near };
}

describe.each(TEXTURE_MODULES.map((m) => [m.id, m] as const))('%s', (id, def) => {
  it('tiles without seams, stays in bounds and is neither flat nor black', async () => {
    const r = await runModule(def, 1234, { resolution: String(SIZE) });
    expect(r.kind).toBe('texture');
    expect(r.meta['width']).toBe(SIZE);
    const height = r.data['height'] as Float32Array;
    const normal = r.data['normal'] as Uint8Array;
    const orm = r.data['orm'] as Uint8Array;
    const albedo = r.data['albedo'] as Uint8Array;
    expect(height.length).toBe(SIZE * SIZE);
    expect(albedo.length).toBe(SIZE * SIZE * 4);

    // Bounds: no NaN, height in [0, 1], unit normals (± 1 %), opaque colour.
    let badNormals = 0;
    for (let i = 0; i < height.length; i++) {
      const h = height[i] as number;
      if (!(h >= 0 && h <= 1)) throw new Error(`${id}: height ${h} at ${i}`);
      const nx = ((normal[i * 4] as number) / 255) * 2 - 1;
      const ny = ((normal[i * 4 + 1] as number) / 255) * 2 - 1;
      const nz = ((normal[i * 4 + 2] as number) / 255) * 2 - 1;
      if (Math.abs(Math.hypot(nx, ny, nz) - 1) > 0.01 || nz <= 0) badNormals++;
      if (albedo[i * 4 + 3] !== 255 || orm[i * 4 + 3] !== 255) throw new Error(`${id}: alpha at ${i}`);
    }
    expect(badNormals).toBe(0);
    // Roughness (green of the ORM map) is a byte, so always in [0, 1].
    const lum = luminance(r);
    for (const [name, v] of [['height', height], ['luminance', lum]] as const) {
      for (const axis of ['x', 'y'] as const) {
        const s = seam(v, SIZE, axis);
        expect(s.edge, `${name} ${axis}: edge vs inner pairs`).toBeLessThanOrEqual(s.maxInner + 1e-6);
        expect(s.edge, `${name} ${axis}: edge vs its neighbours`).toBeLessThanOrEqual(s.near * 2 + 2e-3);
      }
    }
    const { mean, sd } = stats(lum);
    const [lo, hi] = LUMINANCE[id] as [number, number];
    expect(mean).toBeGreaterThanOrEqual(lo);
    expect(mean).toBeLessThanOrEqual(hi);
    expect(sd + stats(height).sd).toBeGreaterThan(0.03);
  });

  it('gives the reference fingerprint for every preset, and a new one for a new seed', async () => {
    const refs = TEXTURE_REFERENCES[id] as Record<string, string>;
    const presets: [string, Record<string, unknown>][] = [['default', {}], ...Object.entries(def.presets).map(([k, p]) => [k, p.values] as [string, Record<string, unknown>])];
    expect(Object.keys(refs).toSorted()).toEqual(presets.map(([k]) => k).toSorted());
    for (const [name, values] of presets) {
      const r = await runModule(def, 7, { ...values, resolution: String(SIZE) });
      expect(await contentHash(r), `${id} / ${name}`).toBe(refs[name]);
    }
    const other = await runModule(def, 8, { resolution: String(SIZE) });
    expect(await contentHash(other)).not.toBe(refs['default']);
  }, 30_000);
});

describe('texture modules', () => {
  it('can be cancelled', async () => {
    const ac = new AbortController();
    const def = TEXTURE_MODULES[0];
    if (!def) throw new Error('no module');
    const run = runModule(def, 1, { resolution: '1024' }, {}, { signal: ac.signal, onProgress: (f) => f > 0.1 && ac.abort() });
    await expect(run).rejects.toBeInstanceOf(CancelledError);
  });

  it('reports progress from 0 to 1', async () => {
    const def = TEXTURE_MODULES[1];
    if (!def) throw new Error('no module');
    const seen: number[] = [];
    await runModule(def, 1, { resolution: '256' }, {}, { onProgress: (f) => seen.push(f) });
    expect(seen.at(-1)).toBe(1);
    expect(seen.toSorted((a, b) => a - b)).toEqual(seen);
  });
});

describe('seam check', () => {
  it('flags a texture whose edges do not match', async () => {
    const n = 64;
    // Seamless noise, then the same noise shifted by a non-integer period.
    const { tileFbm, sample } = await import('../../core/gen/tile.ts');
    const good = sample(n, tileFbm(5, { cells: 4, octaves: 4 })).data;
    const f = tileFbm(5, { cells: 4, octaves: 4 });
    const bad = sample(n, (u, v) => f(u * 0.83, v * 0.83)).data;
    const okX = seam(good, n, 'x');
    expect(okX.edge).toBeLessThanOrEqual(okX.maxInner);
    const badX = seam(bad, n, 'x');
    const badY = seam(bad, n, 'y');
    expect(badX.edge > badX.maxInner || badX.edge > badX.near * 2 + 2e-3).toBe(true);
    expect(badY.edge > badY.maxInner || badY.edge > badY.near * 2 + 2e-3).toBe(true);
  });
});
