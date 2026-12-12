import { writeFileSync } from 'node:fs';
import { runModule } from '../src/core/engine/runner.ts';
import { contentHash } from '../src/core/engine/resource.ts';
import { TEMPLATES } from '../src/core/gen/env/terrain.ts';
import { scene } from '../src/modules/environment/scene.ts';
import { terrain } from '../src/modules/environment/terrain.ts';
let out = `/**
 * Reference fingerprints (SPEC § 5.3): seed 7, small, low quality, default
 * settings. If one changes, the output changed: increase the module's
 * \`version\`, then regenerate this file (scripts/env-references.ts).
 */
export const ENVIRONMENT_REFERENCES: Record<string, { terrain: string; scene: string }> = {
`;
for (const t of TEMPLATES) {
  const h = await runModule(terrain, 7, { template: t, extent: 'small', quality: 'low' });
  const e = await runModule(scene, 7, { quality: 'low' }, { terrain: h });
  out += `  ${t}: {\n    terrain: '${await contentHash(h)}',\n    scene: '${await contentHash(e)}',\n  },\n`;
}
out += '};\n';
writeFileSync('src/modules/environment/reference.ts', out);
