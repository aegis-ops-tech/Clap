import { derive } from '../hash/fmix.ts';
import { Rng } from '../rng/rng.ts';
import { normalize, type JsonValue, type Schema } from '../settings/schema.ts';
import { ModuleError, throwIfAborted, type ModuleDef, type Resource, type RunContext } from './contract.ts';
import { resourceKey } from './resource.ts';

export interface RunOptions {
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
}

/** Checks inputs against the module's ports; throws a French ModuleError. */
export function checkInputs<S extends Schema>(def: ModuleDef<S>, inputs: Readonly<Record<string, Resource>>): void {
  for (const [port, res] of Object.entries(inputs)) {
    const spec = def.inputs[port];
    if (!spec) throw new ModuleError('unknown-port', `Le module « ${def.label} » n'a pas d'entrée « ${port} ».`);
    if (res?.kind !== spec.kind) {
      throw new ModuleError('wrong-kind', `L'entrée « ${spec.label} » attend « ${spec.kind} », reçu « ${res?.kind ?? 'rien'} ».`);
    }
  }
  for (const [port, spec] of Object.entries(def.inputs)) {
    if (!spec.optional && !inputs[port]) {
      throw new ModuleError('missing-input', `L'entrée « ${spec.label} » du module « ${def.label} » n'est pas reliée.`);
    }
  }
}

/**
 * Runs a module in the current thread: normalises settings, builds the
 * context, computes the key. The worker uses exactly this function, so a
 * job gives the same bytes in a worker and on the main thread.
 */
export async function runModule<S extends Schema>(
  def: ModuleDef<S>,
  seed: number,
  rawSettings: Readonly<Record<string, unknown>>,
  inputs: Record<string, Resource> = {},
  options: RunOptions = {},
): Promise<Resource> {
  const signal = options.signal ?? new AbortController().signal;
  const settings = normalize(def.settings, rawSettings);
  const s = seed >>> 0;
  let last = -1;
  const ctx: RunContext = {
    rng: (label) => new Rng(derive(s, label)),
    progress: (fraction) => {
      const f = Math.min(1, Math.max(0, fraction));
      // At most ~100 updates per job.
      if (f === 1 || f - last >= 0.01) {
        last = f;
        options.onProgress?.(f);
      }
    },
    signal,
  };
  throwIfAborted(signal);
  checkInputs(def, inputs);
  const inputKeys: Record<string, string> = {};
  for (const name of Object.keys(inputs)) inputKeys[name] = (inputs[name] as Resource).key;
  const [body, key] = await Promise.all([
    def.run({ seed: s, settings, inputs }, ctx),
    resourceKey(def.id, def.version, s, settings as Record<string, JsonValue>, inputKeys),
  ]);
  throwIfAborted(signal);
  if (body.kind !== def.output) {
    throw new ModuleError('wrong-output', `Le module « ${def.label} » a produit « ${body.kind} » au lieu de « ${def.output} ».`);
  }
  return { ...body, key };
}
