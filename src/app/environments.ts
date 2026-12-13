/**
 * Environment workshop state in the project (SPEC § 5.3): the terrain is
 * the graph node "env-terrain", the objects, light and weather the node
 * "env-scene" (its input is the terrain), and each texture layer a texture
 * node "env-layer-<layer>", chosen by template or taken from the library.
 */
import type { GraphNode } from '../core/graph/graph.ts';
import { GROUND_LAYERS } from '../core/gen/env/ground.ts';
import { TEMPLATE_DEFAULTS, TEMPLATES, type Quality, type Template } from '../core/gen/env/terrain.ts';
import { derive } from '../core/hash/fmix.ts';
import { Rng } from '../core/rng/rng.ts';
import { normalize, type JsonValue, type SettingsOf } from '../core/settings/schema.ts';
import { sceneSettings } from '../modules/environment/scene.ts';
import { terrainSettings } from '../modules/environment/terrain.ts';
import { TEXTURE_MODULES } from '../modules/texture/index.ts';
import type { Project } from '../storage/project.ts';

export const TERRAIN_NODE = 'env-terrain';
export const SCENE_NODE = 'env-scene';
const LAYER_PREFIX = 'env-layer-';

/** Texture layers: the ground's four, the water's ripples, bark and wood of objects. */
export const LAYERS = [...GROUND_LAYERS, 'water', 'bark', 'wood'] as const;
export type Layer = (typeof LAYERS)[number];

export const LAYER_LABELS: Record<Layer, string> = {
  ground: 'Sol (herbe, terre, neige)',
  sand: 'Sable',
  rock: 'Roche',
  paved: 'Rue ou parquet',
  water: 'Vagues de l’eau',
  bark: 'Écorce',
  wood: 'Bois des meubles',
};

/** Side of the layer textures: small, they repeat every few metres. */
export const LAYER_RESOLUTION = '256';

/** Texture each template gives a layer: module and preset. */
function autoLayer(template: Template, layer: Layer): [string, string | null] {
  switch (layer) {
    case 'ground':
      return template === 'desert' ? ['texture.earth', 'path'] : ['texture.earth', 'soil'];
    case 'sand':
      return template === 'desert' ? ['texture.sand', 'dune'] : ['texture.sand', 'beach'];
    case 'rock':
      return ['texture.stone', 'rock'];
    case 'paved':
      return template === 'interior' ? ['texture.wood', 'floor'] : ['texture.stone', 'cobbles'];
    case 'water':
      return template === 'island' ? ['texture.water', 'sea'] : ['texture.water', 'lake'];
    case 'bark':
      return template === 'mountain' ? ['texture.bark', 'pine'] : ['texture.bark', 'oak'];
    case 'wood':
      return ['texture.wood', 'pale'];
  }
}

export function autoLayerNode(p: Project, template: Template, layer: Layer): GraphNode {
  const [module, preset] = autoLayer(template, layer);
  const def = TEXTURE_MODULES.find((m) => m.id === module);
  const values = preset && def ? (def.presets[preset]?.values ?? {}) : {};
  return { id: LAYER_PREFIX + layer, module, seed: derive(p.seed, `env-${layer}`), settings: { ...values, resolution: LAYER_RESOLUTION } as Record<string, JsonValue>, inputs: {} };
}

export function terrainNode(p: Project): GraphNode {
  const node = p.graph.nodes[TERRAIN_NODE];
  if (node?.module === 'environment.terrain') return node;
  return { id: TERRAIN_NODE, module: 'environment.terrain', seed: derive(p.seed, 'environment'), settings: {}, inputs: {} };
}

export function sceneNode(p: Project): GraphNode {
  const node = p.graph.nodes[SCENE_NODE];
  const base = node?.module === 'environment.scene' ? node : { id: SCENE_NODE, module: 'environment.scene', seed: derive(p.seed, 'environment-scene'), settings: {}, inputs: {} };
  return { ...base, inputs: { terrain: TERRAIN_NODE } };
}

export function templateOf(p: Project): Template {
  return normalize(terrainSettings, terrainNode(p).settings).template;
}

export function layerNode(p: Project, layer: Layer): GraphNode {
  const node = p.graph.nodes[LAYER_PREFIX + layer];
  if (node && TEXTURE_MODULES.some((m) => m.id === node.module)) return node;
  return autoLayerNode(p, templateOf(p), layer);
}

/** Whether the layer was taken from the library (else: chosen by template). */
export function isCustomLayer(p: Project, layer: Layer): boolean {
  return p.graph.nodes[LAYER_PREFIX + layer]?.label !== undefined;
}

const put = (p: Project, ...nodes: GraphNode[]): Project => {
  const all = { ...p.graph.nodes };
  for (const n of nodes) all[n.id] = n;
  return { ...p, graph: { ...p.graph, nodes: all } };
};

export function withTerrain(p: Project, change: Partial<Pick<GraphNode, 'seed' | 'settings'>>): Project {
  return put(p, { ...terrainNode(p), ...change, id: TERRAIN_NODE }, sceneNode(p));
}

export function withScene(p: Project, change: Partial<Pick<GraphNode, 'seed' | 'settings'>>): Project {
  return put(p, terrainNode(p), { ...sceneNode(p), ...change, id: SCENE_NODE, inputs: { terrain: TERRAIN_NODE } });
}

/** Both nodes share the quality: the grid and the number of objects go together. */
export function withQuality(p: Project, quality: Quality): Project {
  return put(
    p,
    { ...terrainNode(p), settings: { ...terrainNode(p).settings, quality } },
    { ...sceneNode(p), settings: { ...sceneNode(p).settings, quality } },
  );
}

const keep = (v: JsonValue | undefined): Record<string, JsonValue> => (v === undefined ? {} : { quality: v });

/**
 * A new template starts from its own defaults (water, humidity, size,
 * densities); quality, hour and weather stay. Layers chosen by template
 * follow it; layers taken from the library stay.
 */
export function withTemplate(p: Project, template: Template): Project {
  if (!TEMPLATES.includes(template)) return p;
  const d = TEMPLATE_DEFAULTS[template];
  const t = terrainNode(p);
  const s = sceneNode(p);
  const quality = t.settings['quality'] ?? s.settings['quality'];
  const nodes: GraphNode[] = [
    { ...t, settings: { ...keep(quality), template, water: d.water, humidity: d.humidity, extent: d.extent } },
    {
      ...s,
      settings: {
        ...keep(quality),
        ...(s.settings['hour'] === undefined ? {} : { hour: s.settings['hour'] }),
        ...(s.settings['weather'] === undefined ? {} : { weather: s.settings['weather'] }),
        vegetation: d.vegetation,
        buildings: d.buildings,
      },
    },
  ];
  for (const layer of LAYERS) if (!isCustomLayer(p, layer)) nodes.push(autoLayerNode(p, template, layer));
  return put(p, ...nodes);
}

/** Takes a library texture for a layer, or (null) goes back to the template's choice. */
export function withLayer(p: Project, layer: Layer, libraryId: string | null): Project {
  if (libraryId === null) return put(p, autoLayerNode(p, templateOf(p), layer));
  const src = p.graph.nodes[libraryId];
  if (!src || !TEXTURE_MODULES.some((m) => m.id === src.module)) return p;
  return put(p, {
    id: LAYER_PREFIX + layer,
    module: src.module,
    seed: src.seed,
    settings: { ...src.settings, resolution: LAYER_RESOLUTION },
    inputs: {},
    label: src.label ?? libraryId,
  });
}

/** Settings shown live in the preview, without computing the objects again. */
const LIVE = ['hour', 'weather'] as const;

/** The scene node the preview computes: the same, minus the live settings. */
export function previewSceneNode(p: Project): GraphNode {
  const n = sceneNode(p);
  const settings = { ...n.settings };
  for (const k of LIVE) delete settings[k];
  return { ...n, settings };
}

/* ---------- variants ---------- */

/** Terrain settings a variant may nudge (never the template, size or quality). */
const NUDGED = ['relief', 'erosion', 'water', 'humidity'] as const;

export interface EnvVariant {
  seed: number;
  settings: Record<string, JsonValue>;
}

/**
 * Eight variants of the terrain: a new seed (unless locked) and a few
 * settings nudged. Same seed, settings and round, same variants.
 */
export function envVariants(p: Project, round: number, keepSeed = false, count = 8): EnvVariant[] {
  const t = terrainNode(p);
  const base = normalize(terrainSettings, t.settings) as Record<string, JsonValue>;
  return Array.from({ length: count }, (_, i) => {
    const rng = new Rng(derive(t.seed, `env-variant-${round}-${i}`));
    const out: Record<string, JsonValue> = { ...base };
    for (const key of NUDGED) {
      const f = terrainSettings[key];
      if (rng.bool(0.6)) out[key] = (base[key] as number) + rng.normal(0, (f.max - f.min) * 0.15);
    }
    const next = rng.u32();
    return { seed: keepSeed ? t.seed : next, settings: normalize(terrainSettings, out) as Record<string, JsonValue> };
  });
}

/** The preview of a variant: the same terrain at low quality, computed quickly. */
export function variantNode(v: EnvVariant): GraphNode {
  return { id: TERRAIN_NODE, module: 'environment.terrain', seed: v.seed, settings: { ...v.settings, quality: 'low' }, inputs: {} };
}

/** Scene settings, normalised. */
export function sceneValues(p: Project): SettingsOf<typeof sceneSettings> {
  return normalize(sceneSettings, sceneNode(p).settings);
}

export function terrainValues(p: Project): SettingsOf<typeof terrainSettings> {
  return normalize(terrainSettings, terrainNode(p).settings);
}
