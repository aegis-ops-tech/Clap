import type { ModuleDef } from '../../core/engine/contract.ts';
import type { Schema } from '../../core/settings/schema.ts';
import { scene } from './scene.ts';
import { terrain } from './terrain.ts';

/** The environment modules, for the worker registry. */
export const ENVIRONMENT_MODULES: readonly ModuleDef<Schema>[] = [terrain as unknown as ModuleDef<Schema>, scene as unknown as ModuleDef<Schema>];
