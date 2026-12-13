import { describe, expect, it } from 'vitest';
import { CancelledError, type Resource } from '../../core/engine/contract.ts';
import { Rng } from '../../core/rng/rng.ts';
import { contentHash } from '../../core/engine/resource.ts';
import { runModule } from '../../core/engine/runner.ts';
import { checkMesh, type Mesh, type MeshGroup } from '../../core/gen/env/mesh.ts';
import { BUDGET, maxBury } from '../../core/gen/env/scene.ts';
import { groundRange, heightAt, TEMPLATES, type Template } from '../../core/gen/env/terrain.ts';
import { ENVIRONMENT_REFERENCES } from './reference.ts';
import { INSTANCE_STRIDE, scene } from './scene.ts';
import { terrain } from './terrain.ts';

interface LodMeta {
  vertexStart: number;
  vertexCount: number;
  indexStart: number;
  indexCount: number;
  groups: MeshGroup[];
}
interface ProtoMeta {
  name: string;
  kind: string;
  lods: LodMeta[];
  height: number;
  foot: number;
  aquatic: boolean;
  instanceStart: number;
  instanceCount: number;
}

/** Small and low: the same rules as larger settings, quick to compute. */
const FAST = { extent: 'small', quality: 'low' };

const cache = new Map<string, Promise<[Resource, Resource]>>();
function build(template: Template, seed = 7, extra: Record<string, unknown> = {}): Promise<[Resource, Resource]> {
  const key = JSON.stringify([template, seed, extra]);
  let p = cache.get(key);
  if (!p) {
    p = (async (): Promise<[Resource, Resource]> => {
      const t = await runModule(terrain, seed, { template, ...FAST, ...extra });
      const e = await runModule(scene, seed, { quality: 'low', ...extra }, { terrain: t });
      return [t, e];
    })();
    cache.set(key, p);
  }
  return p;
}

/** One level of detail of a prototype, cut out of the shared buffers. */
function lodMesh(e: Resource, l: LodMeta): Mesh {
  const v0 = l.vertexStart;
  return {
    position: (e.data['position'] as Float32Array).slice(v0 * 3, (v0 + l.vertexCount) * 3),
    normal: (e.data['normal'] as Float32Array).slice(v0 * 3, (v0 + l.vertexCount) * 3),
    uv: (e.data['uv'] as Float32Array).slice(v0 * 2, (v0 + l.vertexCount) * 2),
    color: (e.data['color'] as Uint8Array).slice(v0 * 3, (v0 + l.vertexCount) * 3),
    index: (e.data['index'] as Uint32Array).slice(l.indexStart, l.indexStart + l.indexCount),
    groups: l.groups,
  };
}

/** Placement rules, object by object: no floating, nothing buried, water rules, budget. */
function checkPlacement(t: Resource, e: Resource, quality: 'low' | 'medium' | 'high', label0: string): void {
    const size = t.meta['size'] as number;
    const n = t.meta['n'] as number;
    const height = t.data['height'] as Float32Array;
    const water = t.meta['waterLevel'] as number | null;
    const protos = e.meta['prototypes'] as unknown as ProtoMeta[];
    const inst = e.data['instances'] as Float32Array;
    const total = inst.length / INSTANCE_STRIDE;
    expect(total).toBeLessThanOrEqual(BUDGET[quality]);
    expect(total).toBeGreaterThan(t.meta['template'] === 'interior' ? 5 : 100);
    expect(protos.reduce((s, p) => s + p.instanceCount, 0)).toBe(total);
    for (const p of protos) {
      for (let c = p.instanceStart; c < p.instanceStart + p.instanceCount; c++) {
        const [x, y, z, rot, s] = inst.subarray(c * INSTANCE_STRIDE, (c + 1) * INSTANCE_STRIDE) as unknown as number[];
        const label = `${label0} ${p.name} #${c} at ${x?.toFixed(1)}, ${z?.toFixed(1)}`;
        for (const v of [x, y, z, rot, s]) expect(Number.isFinite(v), label).toBe(true);
        expect(Math.abs(x as number), label).toBeLessThanOrEqual(size / 2);
        expect(Math.abs(z as number), label).toBeLessThanOrEqual(size / 2);
        if (t.meta['template'] === 'interior') {
          expect(y, label).toBe(0);
          continue;
        }
        const foot = p.foot * (s as number);
        const [lo, hi] = groundRange(height, n, size, x as number, z as number, foot);
        // Not floating: the base touches the lowest ground under the foot.
        expect(y as number, label).toBeCloseTo(lo, 4);
        expect(y as number, label).toBeLessThanOrEqual(heightAt(height, n, size, x as number, z as number) + 1e-4);
        // Not buried: the ground under the foot never covers much of the object.
        expect(hi - (y as number), label).toBeLessThan(maxBury(p.height * (s as number)));
        if (water !== null) {
          if (p.aquatic) {
            expect(hi, label).toBeLessThan(water);
            expect(lo, label).toBeGreaterThan(water - 0.5);
          } else {
            expect(lo, label).toBeGreaterThan(water);
          }
        } else {
          expect(p.aquatic, label).toBe(false);
        }
      }
    }
}

describe.each(TEMPLATES)('environment: %s', (template) => {
  it('gives the same terrain and scene for the same seed, and others for another seed', async () => {
    const [t, e] = await build(template);
    const t2 = await runModule(terrain, 7, { template, ...FAST });
    const e2 = await runModule(scene, 7, { quality: 'low' }, { terrain: t2 });
    expect(await contentHash(t2)).toBe(await contentHash(t));
    expect(await contentHash(e2)).toBe(await contentHash(e));
    const [t3, e3] = await build(template, 8);
    if (template !== 'interior') expect(await contentHash(t3)).not.toBe(await contentHash(t));
    expect(await contentHash(e3)).not.toBe(await contentHash(e));
  }, 30_000);

  it('matches its reference fingerprints', async () => {
    const [t, e] = await build(template);
    const ref = ENVIRONMENT_REFERENCES[template];
    expect({ terrain: await contentHash(t), scene: await contentHash(e) }).toEqual(ref);
  }, 30_000);

  it('has a finite terrain and valid meshes for every model', async () => {
    const [t, e] = await build(template);
    for (const v of t.data['height'] as Float32Array) expect(Number.isFinite(v)).toBe(true);
    const protos = e.meta['prototypes'] as unknown as ProtoMeta[];
    expect(protos.length).toBeGreaterThan(0);
    for (const p of protos) {
      expect(p.lods).toHaveLength(3);
      p.lods.forEach((l, i) => expect(checkMesh(lodMesh(e, l)), `${p.name} lod ${i}`).toEqual([]));
    }
  }, 30_000);

  it('puts nothing in the air, under the ground or under water (except reeds), within budget', async () => {
    const [t, e] = await build(template);
    checkPlacement(t, e, 'low', `${template} seed 7`);
  }, 30_000);

  it('keeps the placement rules on twelve more seeds', async () => {
    const seeds = new Rng(2024);
    for (let k = 0; k < 12; k++) {
      const seed = seeds.u32();
      const t = await runModule(terrain, seed, { template, ...FAST });
      const e = await runModule(scene, seed, { quality: 'low' }, { terrain: t });
      checkPlacement(t, e, 'low', `${template} seed ${seed}`);
    }
  }, 60_000);
});

describe('environment module', () => {
  it('keeps the placement rules at medium quality, and in a city with water', async () => {
    const t = await runModule(terrain, 11, { template: 'forest', extent: 'small', quality: 'medium' });
    checkPlacement(t, await runModule(scene, 11, { quality: 'medium', vegetation: 1.5 }, { terrain: t }), 'medium', 'forest medium');
    const c = await runModule(terrain, 12, { template: 'city', ...FAST, water: 0.6 });
    expect(c.meta['waterLevel']).not.toBeNull();
    checkPlacement(c, await runModule(scene, 12, { quality: 'low' }, { terrain: c }), 'low', 'city with water');
  }, 60_000);

  it('names the texture layers it was given', async () => {
    const [t] = await build('forest');
    // A texture resource as the cache would give it (modules never import each other).
    const rock: Resource = { kind: 'texture', format: 1, key: 'texture-key', meta: {}, data: {} };
    const e = await runModule(scene, 7, { quality: 'low' }, { terrain: t, 'layer-rock': rock });
    expect(e.meta['layers']).toEqual({ rock: rock.key });
    const [, plain] = await build('forest');
    expect(plain.meta['layers']).toEqual({});
  }, 30_000);

  it('keeps every quality within its budget', async () => {
    for (const quality of ['medium', 'high'] as const) {
      const t = await runModule(terrain, 3, { template: 'forest', extent: 'small', quality: 'low' });
      const e = await runModule(scene, 3, { quality, vegetation: 2, rocks: 2 }, { terrain: t });
      expect((e.data['instances'] as Float32Array).length / INSTANCE_STRIDE).toBeLessThanOrEqual(BUDGET[quality]);
    }
  }, 30_000);

  it('follows the density settings', async () => {
    const [t] = await build('forest');
    const count = async (v: number): Promise<number> =>
      ((await runModule(scene, 7, { quality: 'low', vegetation: v, rocks: 0 }, { terrain: t })).meta['counts'] as Record<string, number>)['plant'] ?? 0;
    const none = await count(0);
    const some = await count(0.3);
    const more = await count(0.8);
    expect(none).toBe(0);
    expect(more).toBeGreaterThan(some * 1.5);
  }, 30_000);

  it('builds a city of buildings along the streets, and an interior of furnished rooms', async () => {
    const [, city] = await build('city');
    expect((city.meta['counts'] as Record<string, number>)['building']).toBeGreaterThan(30);
    const [, home] = await build('interior');
    const counts = home.meta['counts'] as Record<string, number>;
    expect(counts['structure']).toBe(1);
    expect(counts['furniture']).toBeGreaterThan(5);
  }, 30_000);

  it('describes light and weather from the hour', async () => {
    const [t] = await build('island');
    const night = await runModule(scene, 7, { quality: 'low', hour: 23, weather: 'snow' }, { terrain: t });
    const a = night.meta['atmosphere'] as { sun: number[]; precipitation: string; stars: number };
    expect(a.sun[1]).toBeLessThan(0);
    expect(a.precipitation).toBe('snow');
    expect(night.meta['lodDistances']).toEqual([25, 70]);
  }, 30_000);

  it('reports progress and can be cancelled', async () => {
    const ac = new AbortController();
    const run = runModule(terrain, 1, { template: 'mountain', quality: 'high' }, {}, { signal: ac.signal, onProgress: (f) => f > 0.15 && ac.abort() });
    await expect(run).rejects.toBeInstanceOf(CancelledError);
    const seen: number[] = [];
    await runModule(terrain, 1, { template: 'desert', ...FAST }, {}, { onProgress: (f) => seen.push(f) });
    expect(seen.at(-1)).toBe(1);
    expect(seen.toSorted((a, b) => a - b)).toEqual(seen);
  }, 30_000);

  it('refuses a missing terrain', async () => {
    await expect(runModule(scene, 1, {}, {})).rejects.toThrow();
  });
});
