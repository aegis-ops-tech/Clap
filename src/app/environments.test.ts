import { describe, expect, it } from 'vitest';
import type { Project } from '../storage/project.ts';
import {
  envVariants,
  isCustomLayer,
  LAYERS,
  layerNode,
  previewSceneNode,
  SCENE_NODE,
  sceneNode,
  sceneValues,
  TERRAIN_NODE,
  terrainValues,
  withLayer,
  withQuality,
  withScene,
  withTemplate,
} from './environments.ts';
import { saveToLibrary, withMaterial } from './textures.ts';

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

describe('environment workshop state', () => {
  it('links the scene to the terrain and gives each template its defaults', () => {
    const p = withTemplate(project(), 'island');
    expect(p.graph.nodes[SCENE_NODE]?.inputs).toEqual({ terrain: TERRAIN_NODE });
    expect(terrainValues(p).template).toBe('island');
    expect(terrainValues(p).water).toBe(0.5);
    const city = withTemplate(p, 'city');
    expect(sceneValues(city).buildings).toBe(1);
    expect(terrainValues(city).water).toBe(0);
    // Layers follow the template: wooden floor indoors, cobbles in town.
    expect(layerNode(withTemplate(p, 'interior'), 'paved').module).toBe('texture.wood');
    expect(layerNode(city, 'paved').module).toBe('texture.stone');
  });

  it('keeps quality, hour and weather when the template changes', () => {
    let p = withQuality(withTemplate(project(), 'forest'), 'low');
    p = withScene(p, { settings: { ...sceneNode(p).settings, hour: 19, weather: 'rain' } });
    p = withTemplate(p, 'mountain');
    expect(terrainValues(p).quality).toBe('low');
    expect(sceneValues(p).quality).toBe('low');
    expect(sceneValues(p).hour).toBe(19);
    expect(sceneValues(p).weather).toBe('rain');
  });

  it('computes the preview without hour and weather, so they apply live', () => {
    const p = withScene(withTemplate(project(), 'forest'), { settings: { hour: 22, weather: 'snow', vegetation: 1.5 } });
    const n = previewSceneNode(p);
    expect(n.settings).toEqual({ vegetation: 1.5 });
    expect(previewSceneNode(withScene(p, { settings: { hour: 3, vegetation: 1.5 } }))).toEqual(n);
  });

  it('takes a layer texture from the library, keeps it across templates, and goes back to automatic', () => {
    let p = withMaterial(withTemplate(project(), 'forest'), 'texture.metal');
    const saved = saveToLibrary(p, 'Mon métal');
    p = withLayer(saved.project, 'rock', saved.id);
    expect(isCustomLayer(p, 'rock')).toBe(true);
    expect(layerNode(p, 'rock').module).toBe('texture.metal');
    expect(layerNode(p, 'rock').settings['resolution']).toBe('256');
    p = withTemplate(p, 'desert');
    expect(layerNode(p, 'rock').module).toBe('texture.metal');
    p = withLayer(p, 'rock', null);
    expect(isCustomLayer(p, 'rock')).toBe(false);
    expect(layerNode(p, 'rock').module).toBe('texture.stone');
    for (const l of LAYERS) expect(layerNode(p, l).settings['resolution']).toBe('256');
  });

  it('proposes eight variants: deterministic, same template and size, seed kept when locked', () => {
    const p = withTemplate(project(), 'mountain');
    const a = envVariants(p, 0);
    expect(a).toHaveLength(8);
    expect(envVariants(p, 0)).toEqual(a);
    expect(envVariants(p, 1)).not.toEqual(a);
    for (const v of a) {
      expect(v.settings['template']).toBe('mountain');
      expect(v.settings['extent']).toBe('large');
    }
    const seed = (p.graph.nodes[TERRAIN_NODE] as { seed: number }).seed;
    for (const v of envVariants(p, 0, true)) expect(v.seed).toBe(seed);
  });
});
