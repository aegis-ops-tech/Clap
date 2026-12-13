/**
 * Computes one graph node in the worker pool, through the resource cache:
 * waits briefly after a change (sliders), cancels the previous run, reports
 * progress, time and fingerprint. Used by the engine test and the textures.
 */
import { useEffect, useRef, useState } from 'react';
import { CancelledError, type Resource } from '../core/engine/contract.ts';
import { contentHash } from '../core/engine/resource.ts';
import { evaluateGraph, topoOrder, type GraphNode, type ProjectGraph, type ResourceCache } from '../core/graph/graph.ts';
import type { Services } from '../storage/services.ts';
import { modulePool } from '../workers/pool.ts';
import { findModule } from '../workers/registry.ts';

/** Fingerprints the workers computed, kept with their resources. */
const knownHashes = new WeakMap<Resource, string>();

export type ComputeStatus = 'idle' | 'running' | 'done' | 'cancelled' | 'error';

export interface ComputeState {
  status: ComputeStatus;
  progress: number;
  resource: Resource | null;
  hash: string | null;
  ms: number | null;
  fromCache: boolean;
  error: string | null;
  /** The node (as JSON) this state was computed for. */
  forNode: string;
  /** Every resource of the evaluated graph (the node and its dependencies), by node id. */
  related: Readonly<Record<string, Resource>>;
}

export const IDLE: ComputeState = { status: 'idle', progress: 0, resource: null, hash: null, ms: null, fromCache: false, error: null, forNode: '', related: {} };

export interface ComputeApi {
  state: ComputeState;
  /**
   * True when `state` belongs to the node as it is now; false during the
   * short pause after a change, while `state` still shows the old result.
   */
  current: boolean;
  /** Computes again, even if the result is cached. */
  run: () => void;
  cancel: () => void;
}

export interface ComputeOptions {
  /** Pause after a change before computing (ms). */
  delayMs?: number;
  /** Where results are kept; default: the project's persistent cache. */
  cache?: ResourceCache;
  /** Nodes the node takes as inputs (computed first, through the cache). */
  deps?: readonly GraphNode[];
}

export function useComputed(node: GraphNode | null, services: Services | null, options: ComputeOptions = {}): ComputeApi {
  const delayMs = options.delayMs ?? 250;
  const cacheRef = useRef(options.cache);
  cacheRef.current = options.cache;
  const [state, setState] = useState<ComputeState>(IDLE);
  const controller = useRef<AbortController | null>(null);
  const [runCount, setRunCount] = useState(0);
  const force = useRef(false);
  const deps = options.deps ?? [];
  const nodeJson = node ? JSON.stringify([node.id, node.module, node.seed, node.settings, node.inputs, deps.map((d) => [d.id, d.module, d.seed, d.settings, d.inputs])]) : '';
  const depsRef = useRef(deps);
  depsRef.current = deps;
  const nodeRef = useRef(node);
  nodeRef.current = node;

  useEffect(() => {
    const current = nodeRef.current;
    if (!current || !services) return;
    const ac = new AbortController();
    controller.current?.abort();
    controller.current = ac;
    // Only the latest run reports a cancellation; a run replaced by a newer
    // one stays silent so the preview does not flicker.
    const stopped = (): void =>
      setState((s) => (controller.current === ac ? { ...s, status: 'cancelled', resource: null, hash: null } : s));
    const timer = setTimeout(async () => {
      if (ac.signal.aborted) return stopped();
      const bypass = force.current;
      force.current = false;
      const store = cacheRef.current ?? services.cache;
      const cache: ResourceCache = bypass ? { get: () => undefined, set: (r) => store.set(r) } : store;
      setState((s) => ({ ...s, status: 'running', progress: 0, error: null, forNode: nodeJson }));
      let hash: string | null = null;
      let ms: number | null = null;
      try {
        const graph: ProjectGraph = { nodes: { ...Object.fromEntries(depsRef.current.map((d) => [d.id, d])), [current.id]: current } };
        // One bar for the whole chain: each node fills its share.
        const order = topoOrder(graph, [current.id]).map((g) => g.id);
        const { resources, computed } = await evaluateGraph(
          graph,
          findModule,
          async (def, n, inputs, signal) => {
            const r = await modulePool().run(def.id, n.seed, n.settings, inputs, {
              signal,
              onProgress: (f) => {
                const progress = (Math.max(0, order.indexOf(n.id)) + f) / order.length;
                setState((s) => (ac.signal.aborted ? s : { ...s, progress }));
              },
            });
            knownHashes.set(r.resource, r.contentHash);
            if (n.id === current.id) {
              hash = r.contentHash;
              ms = r.ms;
            }
            return r.resource;
          },
          cache,
          { signal: ac.signal },
        );
        if (ac.signal.aborted) return stopped();
        const resource = resources.get(current.id) as Resource;
        const fromCache = !computed.includes(current.id);
        // The worker's fingerprint is kept with the resource; hashing again
        // here would read every byte (64 MB at 2048 px) on this thread.
        if (fromCache) hash = knownHashes.get(resource) ?? (await contentHash(resource));
        if (ac.signal.aborted) return stopped();
        setState({ status: 'done', progress: 1, resource, hash, ms, fromCache, error: null, forNode: nodeJson, related: Object.fromEntries(resources) });
      } catch (e) {
        if (e instanceof CancelledError || ac.signal.aborted) return stopped();
        setState((s) => ({ ...s, status: 'error', resource: null, hash: null, error: e instanceof Error ? e.message : String(e) }));
      }
    }, delayMs);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
    // nodeJson captures the node's content; runCount forces a new run.
    // eslint-disable-next-line react/exhaustive-deps
  }, [nodeJson, services, runCount, delayMs]);

  return {
    state,
    current: state.forNode === nodeJson,
    run: () => {
      force.current = true;
      setRunCount((n) => n + 1);
    },
    cancel: () => {
      controller.current?.abort();
      setState((s) => ({ ...s, status: 'cancelled', resource: null, hash: null }));
    },
  };
}
