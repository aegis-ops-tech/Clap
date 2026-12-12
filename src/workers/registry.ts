import type { ModuleDef } from '../core/engine/contract.ts';
import type { Schema } from '../core/settings/schema.ts';
import { testNoise } from '../modules/test-noise/module.ts';
import { ENVIRONMENT_MODULES } from '../modules/environment/index.ts';
import { TEXTURE_MODULES } from '../modules/texture/index.ts';

/** Every module the workers can run. */
const MODULES: readonly ModuleDef<Schema>[] = [testNoise as unknown as ModuleDef<Schema>, ...TEXTURE_MODULES, ...ENVIRONMENT_MODULES];

const byId = new Map(MODULES.map((m) => [m.id, m]));

export function findModule(id: string): ModuleDef<Schema> | undefined {
  return byId.get(id);
}
