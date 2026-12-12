/** The texture materials (SPEC § 5.2), in the order shown to the user. */
import type { ModuleDef } from '../../core/engine/contract.ts';
import type { Schema } from '../../core/settings/schema.ts';
import { earth, metal, sand, stone, water } from './mineral.ts';
import { bark, fur, scales, skin, wood } from './organic.ts';

export const TEXTURE_MODULES: readonly ModuleDef<Schema>[] = [stone, wood, metal, earth, sand, water, bark, skin, scales, fur] as unknown as readonly ModuleDef<Schema>[];

export { bark, earth, fur, metal, sand, scales, skin, stone, water, wood };
