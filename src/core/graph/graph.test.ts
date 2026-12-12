import { describe, expect, it } from 'vitest';
import type { ModuleDef } from '../engine/contract.ts';
import { runModule } from '../engine/runner.ts';
import type { Schema } from '../settings/schema.ts';
import { descendants, evaluateGraph, MemoryCache, topoOrder, type Executor, type ProjectGraph } from './graph.ts';

const source: ModuleDef<Schema> = {
  id: 'test.source',
  version: 1,
  label: 'Source',
  settings: { level: { type: 'number', label: 'Niveau', default: 1, min: 0, max: 10, step: 1 } },
  presets: {},
  inputs: {},
  output: 'noise-field',
  run: ({ seed, settings }) => ({
    kind: 'noise-field',
    format: 1,
    meta: {},
    data: { v: Float32Array.of(seed, settings['level'] as number) },
  }),
};

const add: ModuleDef<Schema> = {
  id: 'test.add',
  version: 1,
  label: 'Somme',
  settings: { offset: { type: 'number', label: 'Décalage', default: 0, min: 0, max: 10, step: 1 } },
  presets: {},
  inputs: { a: { kind: 'noise-field', label: 'A' }, b: { kind: 'noise-field', label: 'B', optional: true } },
  output: 'noise-field',
  run: ({ settings, inputs }) => {
    const a = inputs['a']?.data['v'] as Float32Array;
    const b = inputs['b']?.data['v'] as Float32Array | undefined;
    return {
      kind: 'noise-field',
      format: 1,
      meta: {},
      data: { v: a.map((x, i) => x + (b?.[i] ?? 0) + (settings['offset'] as number)) },
    };
  },
};

const registry = (id: string): ModuleDef<Schema> | undefined => ({ 'test.source': source, 'test.add': add })[id];
const execute: Executor = (def, node, inputs, signal) => runModule(def, node.seed, node.settings, inputs, { signal });

// a → c → e ; b → c ; d alone
const graph = (): ProjectGraph => ({
  nodes: {
    a: { id: 'a', module: 'test.source', seed: 1, settings: {}, inputs: {} },
    b: { id: 'b', module: 'test.source', seed: 2, settings: {}, inputs: {} },
    c: { id: 'c', module: 'test.add', seed: 0, settings: {}, inputs: { a: 'a', b: 'b' } },
    d: { id: 'd', module: 'test.source', seed: 3, settings: {}, inputs: {} },
    e: { id: 'e', module: 'test.add', seed: 0, settings: { offset: 1 }, inputs: { a: 'c' } },
  },
});

describe('project graph', () => {
  it('orders inputs first and finds descendants', () => {
    const order = topoOrder(graph()).map((n) => n.id);
    expect(order.indexOf('a')).toBeLessThan(order.indexOf('c'));
    expect(order.indexOf('c')).toBeLessThan(order.indexOf('e'));
    expect([...descendants(graph(), 'b')].toSorted()).toEqual(['b', 'c', 'e']);
  });

  it('rejects cycles and missing nodes with French messages', () => {
    const g = graph();
    (g.nodes['a'] as { inputs: Record<string, string> }).inputs = { x: 'e' };
    expect(() => topoOrder(g)).toThrow(/Boucle/);
    const h = graph();
    (h.nodes['c'] as { inputs: Record<string, string> }).inputs = { a: 'zz' };
    expect(() => topoOrder(h)).toThrow(/introuvable/);
  });

  it('recomputes only the descendants of a changed setting', async () => {
    const cache = new MemoryCache();
    const g = graph();
    const first = await evaluateGraph(g, registry, execute, cache);
    expect(first.computed.toSorted()).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(Array.from(first.resources.get('e')?.data['v'] ?? [])).toEqual([1 + 2 + 1, 2 + 1]);

    const again = await evaluateGraph(g, registry, execute, cache);
    expect(again.computed).toEqual([]);

    (g.nodes['b'] as { settings: Record<string, number> }).settings = { level: 5 };
    const third = await evaluateGraph(g, registry, execute, cache);
    expect(third.computed.toSorted()).toEqual([...descendants(g, 'b')].toSorted());
    expect(Array.from(third.resources.get('e')?.data['v'] ?? [])).toEqual([4, 7]);
  });

  it('reports unconnected required inputs', async () => {
    const g = graph();
    (g.nodes['e'] as { inputs: Record<string, string> }).inputs = {};
    await expect(evaluateGraph(g, registry, execute, new MemoryCache())).rejects.toThrow(/n'est pas reliée/);
  });

  it('leaves nothing in the cache when cancelled, and stops between nodes', async () => {
    const cache = new MemoryCache();
    const controller = new AbortController();
    const cancelling: Executor = async (def, node, inputs, signal) => {
      const r = await execute(def, node, inputs, signal);
      if (node.id === 'b') controller.abort();
      return r;
    };
    await expect(evaluateGraph(graph(), registry, cancelling, cache, { signal: controller.signal })).rejects.toThrow('Calcul annulé');
    // a and b finished before the cancel; nothing after them was computed or stored.
    expect(cache.map.size).toBe(2);
    for (const r of cache.map.values()) expect(r.data['v']).toBeInstanceOf(Float32Array);
  });

  it('checks inputs inside runModule too (e.g. in a worker), in French', async () => {
    const a = await runModule(source, 1, {});
    await expect(runModule(add, 0, {}, {})).rejects.toThrow(/n'est pas reliée/);
    await expect(runModule(add, 0, {}, { a, zz: a })).rejects.toThrow(/n'a pas d'entrée « zz »/);
    const wrong = { ...a, kind: 'audio' as const };
    await expect(runModule(add, 0, {}, { a: wrong })).rejects.toThrow(/attend « noise-field »/);
  });
});

