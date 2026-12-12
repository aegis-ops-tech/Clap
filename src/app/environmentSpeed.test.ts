import { describe, expect, it } from 'vitest';
import { runModule } from '../core/engine/runner.ts';
import { TEMPLATES } from '../core/gen/env/terrain.ts';
import { scene } from '../modules/environment/scene.ts';
import { terrain } from '../modules/environment/terrain.ts';

// Outside src/modules: the generators themselves may not read the clock.
describe('environment speed (SPEC § 5.3)', () => {
  it('computes every template at medium quality in less than 3 s', async () => {
    const times: string[] = [];
    for (const template of TEMPLATES) {
      const t0 = performance.now();
      const t = await runModule(terrain, 5, { template, quality: 'medium' });
      await runModule(scene, 5, { quality: 'medium' }, { terrain: t });
      const ms = performance.now() - t0;
      times.push(`${template} ${Math.round(ms)} ms`);
      expect(ms, template).toBeLessThan(3000);
    }
    console.warn(`Décors (qualité moyenne) : ${times.join(', ')}`);
  }, 60_000);
});
