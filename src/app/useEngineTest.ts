/**
 * "Essai du moteur": runs the test noise module of the open project in a
 * worker, through the project graph and the resource cache.
 */
import type { GraphNode } from '../core/graph/graph.ts';

import { testNoise } from '../modules/test-noise/module.ts';
import type { Project } from '../storage/project.ts';
import type { Services } from '../storage/services.ts';
import { useComputed, type ComputeApi, type ComputeState } from './useComputed.ts';

export const ENGINE_NODE = 'engine-test';

export type EngineState = ComputeState;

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

export function useEngineTest(project: Project | null, services: Services | null): ComputeApi {
  return useComputed(project ? engineNode(project) : null, services);
}
