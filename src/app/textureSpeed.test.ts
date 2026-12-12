import { describe, expect, it } from 'vitest';
import { runModule } from '../core/engine/runner.ts';
import { TEXTURE_MODULES } from '../modules/texture/index.ts';

// Outside src/modules: the generators themselves may not read the clock.
describe('texture speed (SPEC § 5.2 and § 6)', () => {
  it('computes a 1024 px texture of every material in less than 3 s', async () => {
    const times: string[] = [];
    for (const def of TEXTURE_MODULES) {
      const t0 = performance.now();
      await runModule(def, 99, { resolution: '1024' });
      const ms = performance.now() - t0;
      times.push(`${def.label} ${Math.round(ms)} ms`);
      expect(ms, def.id).toBeLessThan(3000);
    }
    console.warn(`Textures 1024 px : ${times.join(', ')}`);
  }, 60_000);
});
