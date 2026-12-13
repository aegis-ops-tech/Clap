import { describe, expect, it } from 'vitest';
import type { Project } from '../storage/project.ts';
import {
  envVariants,
  isCustomLayer,
  LAYERS,
  LAYER_RESOLUTION,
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
  withTerrain,
  saveEnvironment,
  savedEnvironments,
  openEnvironment,
  removeEnvironment,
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

const terrainSeed = (p: Project): number => (p.graph.nodes[TERRAIN_NODE] as { seed: number }).seed;
const same = (p: Project): Project => withTerrain(p, { seed: 7 });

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

  it('derives the objects\' seed from the one seed shown', () => {
    const a = withTemplate(project(), 'forest');
    const b = withTemplate({ ...project(), seed: 999 }, 'forest');
    expect(terrainSeed(same(a))).toBe(7);
    // Textures chosen by template follow the same seed.
    expect(layerNode(same(a), 'rock').seed).toBe(layerNode(same(b), 'rock').seed);
    expect(sceneNode(same(a)).seed).toBe(sceneNode(same(b)).seed);
    expect(sceneNode(withTerrain(a, { seed: 8 })).seed).not.toBe(sceneNode(same(a)).seed);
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
    expect(layerNode(p, 'rock').settings['resolution']).toBe(LAYER_RESOLUTION[terrainValues(p).quality]);
    expect(layerNode(withQuality(p, 'high'), 'rock').settings['resolution']).toBe('1024');
    p = withTemplate(p, 'desert');
    expect(layerNode(p, 'rock').module).toBe('texture.metal');
    p = withLayer(p, 'rock', null);
    expect(isCustomLayer(p, 'rock')).toBe(false);
    expect(layerNode(p, 'rock').module).toBe('texture.stone');
    for (const l of LAYERS) expect(layerNode(withQuality(p, 'low'), l).settings['resolution']).toBe('256');
    for (const l of LAYERS) expect(layerNode(withQuality(p, 'medium'), l).settings['resolution']).toBe('512');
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

  it('saves an environment of one\'s own and opens it again', () => {
    let p = withScene(same(withTemplate(project(), 'city')), { settings: { buildings: 1.7, hour: 18 } });
    const saved = saveEnvironment(p, 'Ma ville');
    p = saved.project;
    expect(savedEnvironments(p)).toEqual([{ id: saved.id, name: 'Ma ville 1', template: 'city', seed: 7 }]);
    p = withTerrain(withTemplate(p, 'desert'), { seed: 99 });
    p = openEnvironment(p, saved.id);
    expect(terrainValues(p).template).toBe('city');
    expect(terrainSeed(p)).toBe(7);
    expect(sceneValues(p).buildings).toBe(1.7);
    expect(sceneValues(p).hour).toBe(18);
    expect(savedEnvironments(removeEnvironment(p, saved.id))).toEqual([]);
  });

  it('never gives two saved environments the same name', () => {
    let p = project();
    for (let i = 0; i < 2; i++) p = saveEnvironment(p, 'Forêt').project;
    p = removeEnvironment(p, savedEnvironments(p)[0]!.id);
    const third = saveEnvironment(p, 'Forêt');
    expect(third.name).toBe('Forêt 1');
    expect(new Set(savedEnvironments(third.project).map((e) => e.name)).size).toBe(2);
  });

  it('keeps the textures taken from the library with a saved environment', () => {
    let p = withMaterial(withTemplate(project(), 'city'), 'texture.metal');
    const lib = saveToLibrary(p, 'Mon métal');
    p = withLayer(lib.project, 'rock', lib.id);
    const saved = saveEnvironment(p, 'Ville');
    p = withLayer(withLayer(saved.project, 'rock', null), 'wood', lib.id);
    p = openEnvironment(p, saved.id);
    expect(layerNode(p, 'rock').module).toBe('texture.metal');
    expect(isCustomLayer(p, 'wood')).toBe(false);
  });
});
