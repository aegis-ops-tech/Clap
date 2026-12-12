import type { ModuleDef } from '../core/engine/contract.ts';
import type { Schema } from '../core/settings/schema.ts';
import { testNoise } from '../modules/test-noise/module.ts';

/** Every module the workers can run. */
const MODULES: readonly ModuleDef<Schema>[] = [testNoise as unknown as ModuleDef<Schema>];

const byId = new Map(MODULES.map((m) => [m.id, m]));

export function findModule(id: string): ModuleDef<Schema> | undefined {
  return byId.get(id);
}
