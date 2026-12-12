/**
 * Texture workshop state in the project (SPEC § 5.2): the texture being
 * edited is the graph node "texture"; saved textures are nodes "tex-<n>"
 * with a label (the library). Variants mutate the settings with a seeded
 * generator, so the same seed and round always propose the same eight.
 */
import type { ModuleDef } from '../core/engine/contract.ts';
import type { GraphNode } from '../core/graph/graph.ts';
import { derive } from '../core/hash/fmix.ts';
import { Rng } from '../core/rng/rng.ts';
import { normalize, type Field, type JsonValue, type Schema } from '../core/settings/schema.ts';
import { TEXTURE_MODULES } from '../modules/texture/index.ts';
import { cleanName, type Project } from '../storage/project.ts';

export const WORKSHOP_NODE = 'texture';
const LIBRARY_PREFIX = 'tex-';

export function textureModule(id: string): ModuleDef<Schema> {
  return TEXTURE_MODULES.find((m) => m.id === id) ?? (TEXTURE_MODULES[0] as ModuleDef<Schema>);
}

export function workshopNode(p: Project): GraphNode {
  const node = p.graph.nodes[WORKSHOP_NODE];
  if (node && TEXTURE_MODULES.some((m) => m.id === node.module)) return node;
  return { id: WORKSHOP_NODE, module: (TEXTURE_MODULES[0] as ModuleDef<Schema>).id, seed: derive(p.seed, 'texture'), settings: {}, inputs: {} };
}

export function withWorkshop(p: Project, change: Partial<Pick<GraphNode, 'module' | 'seed' | 'settings'>>): Project {
  const node: GraphNode = { ...workshopNode(p), ...change, id: WORKSHOP_NODE };
  return { ...p, graph: { ...p.graph, nodes: { ...p.graph.nodes, [WORKSHOP_NODE]: node } } };
}

/** Switching material keeps the size, the seed and nothing else. */
export function withMaterial(p: Project, moduleId: string): Project {
  const node = workshopNode(p);
  if (node.module === moduleId) return p;
  const resolution = node.settings['resolution'];
  return withWorkshop(p, { module: moduleId, settings: resolution === undefined ? {} : { resolution } });
}

export interface LibraryItem {
  id: string;
  name: string;
  node: GraphNode;
}

export function library(p: Project): LibraryItem[] {
  return Object.values(p.graph.nodes)
    .filter((n) => n.id.startsWith(LIBRARY_PREFIX) && TEXTURE_MODULES.some((m) => m.id === n.module))
    .map((n) => ({ id: n.id, name: n.label ?? n.id, node: n }))
    .toSorted((a, b) => Number(a.id.slice(LIBRARY_PREFIX.length)) - Number(b.id.slice(LIBRARY_PREFIX.length)));
}

/** Saves the workshop texture under a name; returns the project and the new id. */
export function saveToLibrary(p: Project, name: string): { project: Project; id: string } {
  const used = new Set(Object.keys(p.graph.nodes));
  let k = 1;
  while (used.has(`${LIBRARY_PREFIX}${k}`)) k++;
  const id = `${LIBRARY_PREFIX}${k}`;
  const w = workshopNode(p);
  const node: GraphNode = { id, module: w.module, seed: w.seed, settings: { ...w.settings }, inputs: {}, label: cleanName(name) };
  return { project: { ...p, graph: { ...p.graph, nodes: { ...p.graph.nodes, [id]: node } } }, id };
}

export function openFromLibrary(p: Project, id: string): Project {
  const n = p.graph.nodes[id];
  if (!n) return p;
  return withWorkshop(p, { module: n.module, seed: n.seed, settings: { ...n.settings } });
}

export function renameInLibrary(p: Project, id: string, name: string): Project {
  const n = p.graph.nodes[id];
  if (!n) return p;
  return { ...p, graph: { ...p.graph, nodes: { ...p.graph.nodes, [id]: { ...n, label: cleanName(name) } } } };
}

/** Whether another node uses this saved texture as an input. */
export function isUsed(p: Project, id: string): boolean {
  return Object.values(p.graph.nodes).some((n) => Object.values(n.inputs).includes(id));
}

/** Removes a saved texture, unless another node uses it as an input. */
export function removeFromLibrary(p: Project, id: string): Project {
  if (isUsed(p, id)) return p;
  const nodes = { ...p.graph.nodes };
  delete nodes[id];
  return { ...p, graph: { ...p.graph, nodes } };
}

/** Default name for a new library item: "Pierre 2" if "Pierre" exists. */
export function suggestName(p: Project, label: string): string {
  const names = new Set(library(p).map((i) => i.name));
  if (!names.has(label)) return label;
  let k = 2;
  while (names.has(`${label} ${k}`)) k++;
  return `${label} ${k}`;
}

/* ---------- variants ---------- */

export interface Variant {
  seed: number;
  settings: Record<string, JsonValue>;
}

function hexToRgb(hex: string): [number, number, number] {
  const v = Number.parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

const hexByte = (x: number): string => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, '0');

function rgbToHex([r, g, b]: [number, number, number]): string {
  const c = hexByte;
  return `#${c(r)}${c(g)}${c(b)}`;
}

function mutateField(field: Field, value: JsonValue, rng: Rng, strength: number): JsonValue {
  switch (field.type) {
    case 'number':
    case 'integer': {
      if (!rng.bool(0.6)) return value;
      const span = field.max - field.min;
      return (value as number) + rng.normal(0, span * 0.18 * strength);
    }
    case 'color': {
      const [r, g, b] = hexToRgb(value as string);
      const shift = rng.normal(0, 22 * strength);
      return rgbToHex([r + shift + rng.normal(0, 10 * strength), g + shift + rng.normal(0, 10 * strength), b + shift + rng.normal(0, 10 * strength)]);
    }
    case 'choice':
      return rng.bool(0.15 * strength) ? rng.pick(field.options).value : value;
    case 'boolean':
      return rng.bool(0.1 * strength) ? !(value as boolean) : value;
    default:
      return value;
  }
}

/**
 * Eight variants of the current settings: each gets a new seed and a few
 * settings nudged (never the size). Same seed, settings and round, same
 * variants. Settings come back normalised (in bounds, on their step).
 * With `keepSeed` (the seed is locked), every variant keeps `seed`.
 */
export function variants(def: ModuleDef<Schema>, seed: number, settings: Record<string, JsonValue>, round: number, keepSeed = false, count = 8): Variant[] {
  const base = normalize(def.settings, settings) as Record<string, JsonValue>;
  return Array.from({ length: count }, (_, i) => {
    const rng = new Rng(derive(seed, `variant-${round}-${i}`));
    const out: Record<string, JsonValue> = {};
    for (const [key, field] of Object.entries(def.settings)) {
      const v = base[key] as JsonValue;
      out[key] = key === 'resolution' ? v : mutateField(field, v, rng, 1);
    }
    const next = rng.u32();
    return { seed: keepSeed ? seed : next, settings: normalize(def.settings, out) as Record<string, JsonValue> };
  });
}
