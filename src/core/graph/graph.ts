/**
 * Project graph (SPEC § 3.6): a DAG of module nodes. Each node's resource
 * key depends on its inputs' keys, so a settings change only invalidates
 * the node and its descendants; everything else is served from the cache.
 */
import { ModuleError, throwIfAborted, type ModuleDef, type Resource } from '../engine/contract.ts';
import { checkInputs } from '../engine/runner.ts';
import { resourceKey } from '../engine/resource.ts';
import { normalize, type JsonValue, type Schema } from '../settings/schema.ts';

export interface GraphNode {
  id: string;
  module: string;
  seed: number;
  settings: Record<string, JsonValue>;
  /** Input port name → id of the node feeding it. */
  inputs: Record<string, string>;
  /** Name given by the user (library items); not used to compute. */
  label?: string;
}

export interface ProjectGraph {
  nodes: Record<string, GraphNode>;
}

/** Nodes ordered so that inputs come first. Throws on cycles or missing nodes. */
export function topoOrder(graph: ProjectGraph, targets?: readonly string[]): GraphNode[] {
  const order: GraphNode[] = [];
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (id: string, from: string | null): void => {
    const node = graph.nodes[id];
    if (!node) throw new ModuleError('missing-node', `Le nœud « ${id} » est introuvable${from ? ` (entrée de « ${from} »)` : ''}.`);
    const s = state.get(id);
    if (s === 'done') return;
    if (s === 'visiting') throw new ModuleError('cycle', `Boucle détectée autour du nœud « ${id} ».`);
    state.set(id, 'visiting');
    for (const port of Object.keys(node.inputs).toSorted()) visit(node.inputs[port] as string, id);
    state.set(id, 'done');
    order.push(node);
  };
  for (const id of targets ?? Object.keys(graph.nodes).toSorted()) visit(id, null);
  return order;
}

/** Ids of the node and of every node that depends on it. */
export function descendants(graph: ProjectGraph, id: string): Set<string> {
  const out = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const node of Object.values(graph.nodes)) {
      if (!out.has(node.id) && Object.values(node.inputs).some((src) => out.has(src))) {
        out.add(node.id);
        grew = true;
      }
    }
  }
  return out;
}

export interface ResourceCache {
  get(key: string): Promise<Resource | undefined> | Resource | undefined;
  set(resource: Resource): Promise<void> | void;
}

export class MemoryCache implements ResourceCache {
  readonly map = new Map<string, Resource>();
  get(key: string): Resource | undefined {
    return this.map.get(key);
  }
  set(resource: Resource): void {
    this.map.set(resource.key, resource);
  }
}

export type ModuleRegistry = (id: string) => ModuleDef<Schema> | undefined;

/** Runs one node; normally a worker pool call. Must return a resource whose key is `expectedKey`. */
export type Executor = (
  def: ModuleDef<Schema>,
  node: GraphNode,
  inputs: Record<string, Resource>,
  signal: AbortSignal,
) => Promise<Resource>;

/** Computes the key a node will have, without running anything. */
export async function nodeKey(
  def: ModuleDef<Schema>,
  node: GraphNode,
  inputKeys: Record<string, string>,
): Promise<string> {
  const settings = normalize(def.settings, node.settings) as Record<string, JsonValue>;
  return resourceKey(def.id, def.version, node.seed, settings, inputKeys);
}

export interface EvaluateResult {
  resources: Map<string, Resource>;
  /** Ids of the nodes that were actually computed (cache misses). */
  computed: string[];
}

export async function evaluateGraph(
  graph: ProjectGraph,
  registry: ModuleRegistry,
  execute: Executor,
  cache: ResourceCache,
  options: { targets?: readonly string[]; signal?: AbortSignal } = {},
): Promise<EvaluateResult> {
  const signal = options.signal ?? new AbortController().signal;
  const resources = new Map<string, Resource>();
  const computed: string[] = [];
  for (const node of topoOrder(graph, options.targets)) {
    const def = registry(node.module);
    if (!def) throw new ModuleError('unknown-module', `Module inconnu : « ${node.module} ».`);
    throwIfAborted(signal);
    const inputs: Record<string, Resource> = {};
    const inputKeys: Record<string, string> = {};
    for (const [port, src] of Object.entries(node.inputs)) {
      const res = resources.get(src) as Resource;
      inputs[port] = res;
      inputKeys[port] = res.key;
    }
    try {
      checkInputs(def, inputs);
    } catch (e) {
      if (e instanceof ModuleError) throw new ModuleError(e.code, `Nœud « ${node.id} » : ${e.message}`);
      throw e;
    }
    const key = await nodeKey(def, node, inputKeys);
    let res = await cache.get(key);
    if (!res) {
      res = await execute(def, node, inputs, signal);
      if (res.key !== key) throw new ModuleError('key-mismatch', `Le résultat du nœud « ${node.id} » ne correspond pas à ses réglages.`);
      await cache.set(res);
      computed.push(node.id);
    }
    resources.set(node.id, res);
  }
  return { resources, computed };
}
