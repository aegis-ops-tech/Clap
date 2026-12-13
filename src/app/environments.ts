/**
 * Environment workshop state in the project (SPEC § 5.3): the terrain is
 * the graph node "env-terrain", the objects, light and weather the node
 * "env-scene" (its input is the terrain), and each texture layer a texture
 * node "env-layer-<layer>", chosen by template or taken from the library.
 */
import type { GraphNode } from '../core/graph/graph.ts';
import { TEXTURE_LAYERS, type TextureLayer } from '../core/gen/env/ground.ts';
import { TEMPLATE_DEFAULTS, TEMPLATES, type Quality, type Template } from '../core/gen/env/terrain.ts';
import { derive } from '../core/hash/fmix.ts';
import { Rng } from '../core/rng/rng.ts';
import { normalize, type JsonValue, type SettingsOf } from '../core/settings/schema.ts';
import { sceneSettings } from '../modules/environment/scene.ts';
import { terrainSettings } from '../modules/environment/terrain.ts';
import { TEXTURE_MODULES } from '../modules/texture/index.ts';
import { cleanName, type Project } from '../storage/project.ts';

export const TERRAIN_NODE = 'env-terrain';
export const SCENE_NODE = 'env-scene';
const LAYER_PREFIX = 'env-layer-';

/** Texture layers: the ground's four, the water's ripples, bark and wood of objects. */
export const LAYERS = TEXTURE_LAYERS;
export type Layer = TextureLayer;

export const LAYER_LABELS: Record<Layer, string> = {
  ground: 'Sol (herbe, terre, neige)',
  sand: 'Sable',
  rock: 'Roche',
  paved: 'Rue ou parquet',
  water: 'Vagues de l’eau',
  bark: 'Écorce',
  wood: 'Bois des meubles',
};

/**
 * Side of the layer textures for each quality: they repeat every few metres,
 * so 512 px already gives a millimetre-sharp grain close to the camera.
 */
export const LAYER_RESOLUTION: Record<Quality, string> = { low: '256', medium: '512', high: '1024' };

const resolutionOf = (p: Project): string => LAYER_RESOLUTION[terrainValues(p).quality];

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
  return { id: LAYER_PREFIX + layer, module, seed: derive(terrainNode(p).seed, `env-${layer}`), settings: { ...values, resolution: resolutionOf(p) } as Record<string, JsonValue>, inputs: {} };
}

export function terrainNode(p: Project): GraphNode {
  const node = p.graph.nodes[TERRAIN_NODE];
  if (node?.module === 'environment.terrain') return node;
  return { id: TERRAIN_NODE, module: 'environment.terrain', seed: derive(p.seed, 'environment'), settings: {}, inputs: {} };
}

/**
 * The objects take their seed from the terrain's: the one seed shown sets
 * the whole environment (same seed, same environment).
 */
export function sceneNode(p: Project): GraphNode {
  const node = p.graph.nodes[SCENE_NODE];
  const base = node?.module === 'environment.scene' ? node : { id: SCENE_NODE, module: 'environment.scene', seed: 0, settings: {}, inputs: {} };
  return { ...base, seed: derive(terrainNode(p).seed, 'environment-scene'), inputs: { terrain: TERRAIN_NODE } };
}

export function templateOf(p: Project): Template {
  return normalize(terrainSettings, terrainNode(p).settings).template;
}

/** A layer taken from the library, or else the template's choice (seeded by the environment's seed). */
export function layerNode(p: Project, layer: Layer): GraphNode {
  const node = p.graph.nodes[LAYER_PREFIX + layer];
  if (node?.label !== undefined && TEXTURE_MODULES.some((m) => m.id === node.module)) return { ...node, settings: { ...node.settings, resolution: resolutionOf(p) } };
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

/** The scene's seed always follows the terrain's: only its settings change here. */
export function withScene(p: Project, change: Pick<GraphNode, 'settings'>): Project {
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
 * follow it (they are not stored); layers taken from the library stay.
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
  return put(p, ...nodes);
}

/** Takes a library texture for a layer, or (null) goes back to the template's choice. */
export function withLayer(p: Project, layer: Layer, libraryId: string | null): Project {
  if (libraryId === null) {
    const nodes = { ...p.graph.nodes };
    delete nodes[LAYER_PREFIX + layer];
    return { ...p, graph: { ...p.graph, nodes } };
  }
  const src = p.graph.nodes[libraryId];
  if (!src || !TEXTURE_MODULES.some((m) => m.id === src.module)) return p;
  return put(p, {
    id: LAYER_PREFIX + layer,
    module: src.module,
    seed: src.seed,
    settings: { ...src.settings },
    inputs: {},
    label: src.label ?? libraryId,
  });
}

/**
 * The full scene node, its texture layers wired as inputs: what a later
 * step (camera, export) computes, so the resource names its textures.
 */
export function renderSceneNodes(p: Project): GraphNode[] {
  const layers = LAYERS.map((l) => layerNode(p, l));
  const scene = sceneNode(p);
  return [terrainNode(p), ...layers, { ...scene, inputs: { ...scene.inputs, ...Object.fromEntries(LAYERS.map((l) => [`layer-${l}`, layerNode(p, l).id])) } }];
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

/* ---------- saved environments ---------- */

const SAVED_PREFIX = 'env-saved-';

export interface SavedEnvironment {
  id: string;
  name: string;
  template: string;
  seed: number;
}

/**
 * The person's own environments: a node per save, holding the terrain and
 * scene settings and the seed (SPEC § 2.3: "l'utilisateur enregistre les siens").
 * Only the terrain module is named: the node is never computed as such.
 */
export function savedEnvironments(p: Project): SavedEnvironment[] {
  return Object.values(p.graph.nodes)
    .filter((n) => n.id.startsWith(SAVED_PREFIX) && n.module === 'environment.terrain')
    .map((n) => ({ id: n.id, name: n.label ?? n.id, template: String(n.settings['template'] ?? ''), seed: n.seed }))
    .toSorted((a, b) => Number(a.id.slice(SAVED_PREFIX.length)) - Number(b.id.slice(SAVED_PREFIX.length)));
}

/** The first free name "<base> k" (k from 1), so no two saved environments share one. */
function freeName(p: Project, base: string): string {
  const names = new Set(savedEnvironments(p).map((e) => e.name));
  let k = 1;
  while (names.has(`${base} ${k}`)) k++;
  return `${base} ${k}`;
}

const isRecord = (v: JsonValue | undefined): v is Record<string, JsonValue> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Saves terrain, scene settings, seed and the textures taken from the
 * library (layers chosen by template follow the template on reopening).
 * The name is chosen here, on the project actually updated.
 */
export function saveEnvironment(p: Project, base: string): { project: Project; id: string; name: string } {
  let k = 1;
  while (p.graph.nodes[`${SAVED_PREFIX}${k}`]) k++;
  const id = `${SAVED_PREFIX}${k}`;
  const name = cleanName(freeName(p, base));
  const t = terrainNode(p);
  const layers: Record<string, JsonValue> = {};
  for (const l of LAYERS) {
    if (!isCustomLayer(p, l)) continue;
    const n = layerNode(p, l);
    layers[l] = { module: n.module, seed: n.seed, settings: n.settings, label: n.label ?? '' };
  }
  const settings: Record<string, JsonValue> = { ...t.settings, scene: { ...sceneNode(p).settings }, layers };
  return { project: put(p, { id, module: 'environment.terrain', seed: t.seed, settings, inputs: {}, label: name }), id, name };
}

export function openEnvironment(p: Project, id: string): Project {
  const n = p.graph.nodes[id];
  if (!n?.id.startsWith(SAVED_PREFIX)) return p;
  const { scene, layers, ...terrain } = n.settings;
  let out = withScene(withTerrain(p, { seed: n.seed, settings: terrain }), { settings: isRecord(scene) ? scene : {} });
  const saved = isRecord(layers) ? layers : {};
  for (const l of LAYERS) {
    const v = saved[l];
    out = withLayer(out, l, null);
    if (isRecord(v) && typeof v['module'] === 'string' && TEXTURE_MODULES.some((m) => m.id === v['module'])) {
      out = put(out, {
        id: LAYER_PREFIX + l,
        module: v['module'],
        seed: typeof v['seed'] === 'number' ? v['seed'] : 0,
        settings: isRecord(v['settings']) ? v['settings'] : {},
        inputs: {},
        label: typeof v['label'] === 'string' && v['label'] !== '' ? v['label'] : l,
      });
    }
  }
  return out;
}

export function removeEnvironment(p: Project, id: string): Project {
  if (!id.startsWith(SAVED_PREFIX)) return p;
  const nodes = { ...p.graph.nodes };
  delete nodes[id];
  return { ...p, graph: { ...p.graph, nodes } };
}
