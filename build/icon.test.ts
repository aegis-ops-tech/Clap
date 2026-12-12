import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { renderIcon, shade } from './icon.ts';

const sha = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

describe('app icon', () => {
  it('is deterministic: same size, same bytes', () => {
    expect(sha(renderIcon(64, { maskable: false }))).toBe(sha(renderIcon(64, { maskable: false })));
  });

  it('has transparent rounded corners, except the maskable variant', () => {
    const any = renderIcon(64, { maskable: false });
    const mask = renderIcon(64, { maskable: true });
    expect(any[3]).toBe(0); // top-left pixel alpha
    expect(mask[3]).toBe(255);
  });

  it('keeps the drawing inside the maskable safe zone (central 80% circle)', () => {
    // Outside the safe circle, the maskable icon shows only the background gradient.
    for (let i = 0; i < 400; i++) {
      const a = (i / 400) * 2 * Math.PI;
      const x = 0.5 + 0.41 * Math.cos(a);
      const y = 0.5 + 0.41 * Math.sin(a);
      const c = shade(x, y, { maskable: true });
      // Background is dark violet: blue channel dominates red, and it is dark.
      expect(c[0] + c[1] + c[2]).toBeLessThan(250);
    }
  });

  it('draws a light clapperboard in the centre', () => {
    const c = shade(0.6, 0.75, { maskable: false });
    expect(c[0] + c[1] + c[2]).toBeGreaterThan(600);
  });
});
