import { describe, expect, it } from 'vitest';
import type { Resource } from '../core/engine/contract.ts';
import { normalize, type Schema } from '../core/settings/schema.ts';
import type { Project } from '../storage/project.ts';
import { MAP_DATA, mapImage, textureFiles, type TextureMap } from './textureFiles.ts';
import {
  isUsed,
  library,
  openFromLibrary,
  removeFromLibrary,
  renameInLibrary,
  saveToLibrary,
  suggestName,
  textureModule,
  variants,
  withMaterial,
  withWorkshop,
  workshopNode,
  WORKSHOP_NODE,
} from './textures.ts';

const project = (): Project => ({
  format: 1,
  id: 'test-project',
  name: 'Test',
  createdAt: 0,
  updatedAt: 0,
  seed: 42,
  graph: { nodes: {} },
  files: {},
});

describe('texture workshop state', () => {
  it('defaults to the first material and switches keeping only the size', () => {
    const p = project();
    expect(workshopNode(p).module).toBe('texture.stone');
    const a = withWorkshop(p, { settings: { resolution: '1024', scale: 9 } });
    const b = withMaterial(a, 'texture.wood');
    expect(b.graph.nodes[WORKSHOP_NODE]?.module).toBe('texture.wood');
    expect(b.graph.nodes[WORKSHOP_NODE]?.settings).toEqual({ resolution: '1024' });
    expect(b.graph.nodes[WORKSHOP_NODE]?.seed).toBe(workshopNode(p).seed);
    expect(withMaterial(b, 'texture.wood')).toBe(b);
  });

  it('saves, renames, opens and removes library items', () => {
    let p = withWorkshop(project(), { module: 'texture.wood', seed: 5, settings: { scale: 3 } });
    const s1 = saveToLibrary(p, '  Chêne  ');
    const s2 = saveToLibrary(s1.project, 'Chêne 2');
    p = s2.project;
    expect([s1.id, s2.id]).toEqual(['tex-1', 'tex-2']);
    expect(library(p).map((i) => i.name)).toEqual(['Chêne', 'Chêne 2']);
    expect(suggestName(p, 'Chêne')).toBe('Chêne 3');
    expect(suggestName(p, 'Pierre')).toBe('Pierre');
    p = renameInLibrary(p, 'tex-1', 'Vieux chêne');
    expect(library(p)[0]?.name).toBe('Vieux chêne');
    p = withMaterial(p, 'texture.water');
    p = openFromLibrary(p, 'tex-1');
    expect(workshopNode(p)).toMatchObject({ module: 'texture.wood', seed: 5, settings: { scale: 3 } });
    p = removeFromLibrary(p, 'tex-1');
    expect(library(p).map((i) => i.id)).toEqual(['tex-2']);
    expect(saveToLibrary(p, 'x').id).toBe('tex-1');
  });

  it('refuses to remove a texture used as an input', () => {
    const { project: p, id } = saveToLibrary(project(), 'Sol');
    const used: Project = { ...p, graph: { nodes: { ...p.graph.nodes, scene: { id: 'scene', module: 'x', seed: 1, settings: {}, inputs: { floor: id } } } } };
    expect(isUsed(used, id)).toBe(true);
    expect(isUsed(p, id)).toBe(false);
    expect(removeFromLibrary(used, id)).toBe(used);
  });
});

describe('texture variants', () => {
  it('gives eight variants, the same for the same input, in bounds, size kept', () => {
    for (const id of ['texture.stone', 'texture.wood', 'texture.scales']) {
      const def = textureModule(id);
      const base = { ...(normalize(def.settings, {}) as Record<string, unknown>), resolution: '1024' } as never;
      const a = variants(def, 7, base, 0);
      expect(a).toHaveLength(8);
      expect(variants(def, 7, base, 0)).toEqual(a);
      expect(variants(def, 7, base, 1)).not.toEqual(a);
      expect(new Set(a.map((v) => v.seed)).size).toBe(8);
      for (const v of a) {
        expect(v.settings['resolution']).toBe('1024');
        expect(normalize(def.settings as Schema, v.settings)).toEqual(v.settings);
      }
      const locked = variants(def, 7, base, 0, true);
      expect(locked.every((v) => v.seed === 7)).toBe(true);
      expect(locked.map((v) => v.settings)).toEqual(a.map((v) => v.settings));
      expect(a.some((v) => JSON.stringify(v.settings) !== JSON.stringify(normalize(def.settings, base)))).toBe(true);
    }
  });
});

describe('texture export', () => {
  const w = 4;
  const h = 2;
  const n = w * h;
  const r: Resource = {
    meta: { width: w, height: h },
    data: {
      albedo: Uint8Array.from({ length: n * 4 }, (_, i) => i),
      normal: Uint8Array.from({ length: n * 4 }, (_, i) => 255 - i),
      height: Float32Array.from({ length: n }, (_, i) => (i === 0 ? -1 : i === 1 ? 2 : i / n)),
      orm: Uint8Array.from({ length: n * 4 }, (_, i) => (i % 4 === 1 ? 100 + i : 0)),
    },
  } as unknown as Resource;

  it('builds each map image with the right layout', () => {
    const c = mapImage(r, 'albedo');
    expect(c).toMatchObject({ width: 4, height: 2, color: 'rgb', depth: 8 });
    expect(Array.from(c.data.subarray(0, 6))).toEqual([0, 1, 2, 4, 5, 6]);
    const hm = mapImage(r, 'height');
    expect(hm).toMatchObject({ color: 'grey', depth: 16 });
    expect(hm.data).toBeInstanceOf(Uint16Array);
    expect([hm.data[0], hm.data[1]]).toEqual([0, 65535]);
    const rough = mapImage(r, 'roughness');
    expect([...rough.data]).toEqual(Array.from({ length: n }, (_, i) => 101 + i * 4));
  });

  it('makes each map from its own data only (the worker gets just that)', () => {
    for (const m of ['albedo', 'normal', 'height', 'roughness'] as TextureMap[]) {
      const only = { ...r, data: { [MAP_DATA[m]]: r.data[MAP_DATA[m]] } } as unknown as Resource;
      expect(mapImage(only, m)).toEqual(mapImage(r, m));
    }
  });

  it('exports one PNG or a zip of several', async () => {
    const one = await textureFiles(r, ['normal'], 'Pierre-1');
    expect(one.name).toBe('Pierre-1-normales.png');
    expect(one.type).toBe('image/png');
    expect(Array.from(one.bytes.subarray(1, 4))).toEqual([80, 78, 71]);
    const all = await textureFiles(r, ['albedo', 'normal', 'height', 'roughness'], 'Pierre-1');
    expect(all.name).toBe('Pierre-1.zip');
    expect(Array.from(all.bytes.subarray(0, 2))).toEqual([80, 75]);
  });
});
