/**
 * Environment module (SPEC § 5.3): places plants, rocks, buildings or
 * furniture on a `heightfield` and adds light and weather. Output: an
 * `environment` resource whose geometry is shared by all copies
 * (instancing) with three levels of detail per model.
 */
import type { ModuleDef, Resource, ResourceBody } from '../../core/engine/contract.ts';
import { ModuleError, throwIfAborted } from '../../core/engine/contract.ts';
import { grassDensity } from '../../core/gen/env/grass.ts';
import { groundShading, TEXTURE_LAYERS } from '../../core/gen/env/ground.ts';
import { atmosphere, WEATHERS, WEATHER_LABELS, type Weather } from '../../core/gen/env/atmosphere.ts';
import { SLOTS, type Mesh } from '../../core/gen/env/mesh.ts';
import { buildScene, LOD_DISTANCES, type Ground, type Instance, type Prototype } from '../../core/gen/env/scene.ts';
import { TEMPLATES, type Block, type Quality, type Template } from '../../core/gen/env/terrain.ts';
import type { JsonValue, Schema } from '../../core/settings/schema.ts';
import { HEIGHTFIELD_FORMAT, QUALITY_OPTIONS } from './terrain.ts';

/** Layout version of the `environment` resource. */
export const ENVIRONMENT_FORMAT = 1;
/** Numbers per copy in `data.instances`: x, y, z, rotation around y, scale. */
export const INSTANCE_STRIDE = 5;

export const sceneSettings = {
  vegetation: { type: 'number', label: 'Végétation', default: 1, min: 0, max: 2, step: 0.05 },
  buildings: { type: 'number', label: 'Bâtiments', help: 'Ville : immeubles. Intérieur : meubles.', default: 1, min: 0, max: 2, step: 0.05 },
  rocks: { type: 'number', label: 'Rochers', default: 1, min: 0, max: 2, step: 0.05 },
  quality: { type: 'choice', label: 'Qualité', default: 'medium' as Quality, options: QUALITY_OPTIONS },
  hour: { type: 'number', label: 'Heure', default: 10, min: 0, max: 24, step: 0.25 },
  weather: {
    type: 'choice',
    label: 'Météo',
    default: 'clear' as Weather,
    options: WEATHERS.map((w) => ({ value: w, label: WEATHER_LABELS[w] })),
  },
} as const satisfies Schema;

function groundOf(t: Resource): Ground {
  if (t.kind !== 'heightfield' || t.format !== HEIGHTFIELD_FORMAT) throw new ModuleError('bad-input', 'Le terrain fourni n’est pas lisible.');
  const m = t.meta;
  const template = m['template'] as Template;
  if (!TEMPLATES.includes(template)) throw new ModuleError('bad-input', 'Modèle de terrain inconnu.');
  return {
    template,
    size: m['size'] as number,
    n: m['n'] as number,
    height: t.data['height'] as Float32Array,
    moisture: t.data['moisture'] as Float32Array,
    biome: t.data['biome'] as Uint8Array,
    waterLevel: (m['waterLevel'] as number | null) ?? null,
    blocks: (m['blocks'] as Block[] | undefined) ?? [],
    road: (m['road'] as number | undefined) ?? 0,
  };
}

/** Concatenates every level of detail of every model into shared buffers. */
export function pack(prototypes: Prototype[], instances: Instance[]): { meta: JsonValue[]; data: Record<string, Float32Array | Uint8Array | Uint32Array> } {
  const order = instances.toSorted((a, b) => a.proto - b.proto);
  let vertices = 0;
  let indices = 0;
  for (const p of prototypes) for (const l of p.lods) {
    vertices += l.position.length / 3;
    indices += l.index.length;
  }
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const uv = new Float32Array(vertices * 2);
  const color = new Uint8Array(vertices * 3);
  const index = new Uint32Array(indices);
  const inst = new Float32Array(order.length * INSTANCE_STRIDE);
  let v = 0;
  let i = 0;
  const meta: JsonValue[] = [];
  let next = 0;
  prototypes.forEach((p, id) => {
    const lods = p.lods.map((l: Mesh) => {
      const vc = l.position.length / 3;
      position.set(l.position, v * 3);
      normal.set(l.normal, v * 3);
      uv.set(l.uv, v * 2);
      color.set(l.color, v * 3);
      index.set(l.index, i);
      const entry = {
        vertexStart: v,
        vertexCount: vc,
        indexStart: i,
        indexCount: l.index.length,
        groups: l.groups.map((g) => ({ slot: g.slot, start: g.start, count: g.count })),
      };
      v += vc;
      i += l.index.length;
      return entry;
    });
    const start = next;
    while (next < order.length && (order[next] as Instance).proto === id) {
      const c = order[next] as Instance;
      inst.set([c.x, c.y, c.z, c.rot, c.scale], next * INSTANCE_STRIDE);
      next++;
    }
    meta.push({
      name: p.name,
      kind: p.kind,
      lods,
      height: p.height,
      foot: p.foot,
      radius: p.radius,
      aquatic: p.aquatic,
      instanceStart: start,
      instanceCount: next - start,
    });
  });
  return { meta, data: { position, normal, uv, color, index, instances: inst } };
}

export const scene: ModuleDef<typeof sceneSettings> = {
  id: 'environment.scene',
  version: 2,
  label: 'Décor',
  settings: sceneSettings,
  presets: {
    sparse: { label: 'Dépouillé', values: { vegetation: 0.4, buildings: 0.5, rocks: 0.5 } },
    lush: { label: 'Luxuriant', values: { vegetation: 1.8, rocks: 1.2 } },
    dusk: { label: 'Crépuscule', values: { hour: 19.5 } },
  },
  // The texture layers are optional inputs: the output names those given,
  // so a later step (camera, export) draws the same textures.
  inputs: {
    terrain: { kind: 'heightfield', label: 'Terrain' },
    ...Object.fromEntries(TEXTURE_LAYERS.map((l) => [`layer-${l}`, { kind: 'texture', label: `Texture : ${l}`, optional: true }])),
  },
  output: 'environment',
  run({ settings: s, inputs }, ctx): ResourceBody {
    const t = inputs['terrain'];
    if (!t) throw new ModuleError('missing-input', 'Il manque le terrain.');
    const g = groundOf(t);
    const { prototypes, instances } = buildScene(ctx.rng('scene'), g, { quality: s.quality, vegetation: s.vegetation, buildings: s.buildings, rocks: s.rocks }, (f) => {
      throwIfAborted(ctx.signal);
      ctx.progress(f * 0.9);
    });
    const packed = pack(prototypes, instances);
    const ground = groundShading(g.height, g.biome, g.n, g.size);
    const grass = grassDensity(g.height, ground.tint, ground.weights, g.n, g.waterLevel, g.template === 'interior');
    const counts: Record<string, number> = {};
    for (const c of instances) {
      const kind = (prototypes[c.proto] as Prototype).kind;
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
    return {
      kind: 'environment',
      format: ENVIRONMENT_FORMAT,
      meta: {
        template: g.template,
        size: g.size,
        waterLevel: g.waterLevel,
        quality: s.quality,
        slots: [...SLOTS],
        lodDistances: LOD_DISTANCES[s.quality],
        atmosphere: atmosphere(s.hour, s.weather) as unknown as JsonValue,
        counts,
        layers: Object.fromEntries(TEXTURE_LAYERS.flatMap((l) => {
          const r = inputs[`layer-${l}`];
          return r ? [[l, r.key]] : [];
        })),
        prototypes: packed.meta,
        grass: grass.some((v) => v > 0),
      },
      data: { ...packed.data, groundNormal: ground.normal, groundTint: ground.tint, groundWeights: ground.weights, groundGrass: grass },
    };
  },
};
