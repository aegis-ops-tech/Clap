/**
 * "Essai du moteur": runs the test noise module of the open project in a
 * worker, through the project graph and the resource cache.
 */
import { useEffect, useRef, useState } from 'react';
import { CancelledError, type Resource } from '../core/engine/contract.ts';
import { contentHash } from '../core/engine/resource.ts';
import { evaluateGraph, type GraphNode, type ResourceCache } from '../core/graph/graph.ts';

import { testNoise } from '../modules/test-noise/module.ts';
import type { Project } from '../storage/project.ts';
import type { Services } from '../storage/services.ts';
import { modulePool } from '../workers/pool.ts';
import { findModule } from '../workers/registry.ts';

export const ENGINE_NODE = 'engine-test';

export type EngineStatus = 'idle' | 'running' | 'done' | 'cancelled' | 'error';

export interface EngineState {
  status: EngineStatus;
  progress: number;
  resource: Resource | null;
  hash: string | null;
  ms: number | null;
  fromCache: boolean;
  error: string | null;
}

export function engineNode(project: Project): GraphNode {
  return (
    project.graph.nodes[ENGINE_NODE] ?? {
      id: ENGINE_NODE,
      module: testNoise.id,
      seed: project.seed,
      settings: {},
      inputs: {},
    }
  );
}

export function withEngineNode(project: Project, change: Partial<Pick<GraphNode, 'seed' | 'settings'>>): Project {
  const node = { ...engineNode(project), ...change };
  return { ...project, graph: { ...project.graph, nodes: { ...project.graph.nodes, [ENGINE_NODE]: node } } };
}

const INITIAL: EngineState = { status: 'idle', progress: 0, resource: null, hash: null, ms: null, fromCache: false, error: null };

export function useEngineTest(project: Project | null, services: Services | null): {
  state: EngineState;
  run: () => void;
  cancel: () => void;
} {
  const [state, setState] = useState<EngineState>(INITIAL);
  const controller = useRef<AbortController | null>(null);
  const [runCount, setRunCount] = useState(0);
  /** Set by "Recalculer": compute again even if the result is cached. */
  const force = useRef(false);
  const node = project ? engineNode(project) : null;
  const nodeJson = node ? JSON.stringify([node.seed, node.settings]) : '';

  useEffect(() => {
    if (!node || !services) return;
    const ac = new AbortController();
    controller.current?.abort();
    controller.current = ac;
    // Only the latest run reports a cancellation; a run replaced by a newer
    // one stays silent so the preview does not flicker.
    const stopped = (): void =>
      setState((s) => (controller.current === ac ? { ...s, status: 'cancelled', resource: null, hash: null } : s));
    // Short pause so dragging a slider does not start a job per pixel.
    const timer = setTimeout(async () => {
      if (ac.signal.aborted) return stopped();
      const bypass = force.current;
      force.current = false;
      const cache: ResourceCache = bypass ? { get: () => undefined, set: (r) => services.cache.set(r) } : services.cache;
      setState((s) => ({ ...s, status: 'running', progress: 0, error: null }));
      let hash: string | null = null;
      let ms: number | null = null;
      try {
        const { resources, computed } = await evaluateGraph(
          { nodes: { [ENGINE_NODE]: node } },
          findModule,
          async (def, n, inputs, signal) => {
            const r = await modulePool().run(def.id, n.seed, n.settings, inputs, {
              signal,
              onProgress: (progress) => setState((s) => (ac.signal.aborted ? s : { ...s, progress })),
            });
            hash = r.contentHash;
            ms = r.ms;
            return r.resource;
          },
          cache,
          { signal: ac.signal },
        );
        if (ac.signal.aborted) return stopped();
        const resource = resources.get(ENGINE_NODE) as Resource;
        const fromCache = computed.length === 0;
        if (fromCache) hash = await contentHash(resource);
        if (ac.signal.aborted) return stopped();
        setState({ status: 'done', progress: 1, resource, hash, ms, fromCache, error: null });
      } catch (e) {
        if (e instanceof CancelledError || ac.signal.aborted) return stopped();
        setState((s) => ({ ...s, status: 'error', resource: null, hash: null, error: e instanceof Error ? e.message : String(e) }));
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
    // nodeJson captures the node's content; runCount forces a new run.
    // eslint-disable-next-line react/exhaustive-deps
  }, [nodeJson, services, runCount]);

  return {
    state,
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

