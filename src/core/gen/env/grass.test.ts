import { describe, expect, it } from 'vitest';
import { grassDensity } from './grass.ts';

/** Weights of the four ground layers with all on one. */
const w = (l: number): number[] => [0, 1, 2, 3].map((k) => (k === l ? 255 : 0));

describe('grass', () => {
  it('grows grass on green soil only: not under water, on rock, sand, paving, snow, dry land or indoors', () => {
    // Cells: meadow, under water, rock, sand, paved, snow, dry land.
    const tint = new Uint8Array([
      40, 120, 30, 255, // meadow
      40, 120, 30, 255, // meadow under water
      40, 120, 30, 255, // rock layer
      40, 120, 30, 255, // sand layer
      40, 120, 30, 255, // paving
      230, 235, 240, 255, // snow
      150, 110, 60, 255, // dry land
      40, 120, 30, 0, // soil not tinted
      0, 0, 0, 0,
    ]);
    const weights = new Uint8Array([...w(0), ...w(0), ...w(2), ...w(1), ...w(3), ...w(0), ...w(0), ...w(0), ...w(0)]);
    const height = new Float32Array([5, -1, 5, 5, 5, 5, 5, 5, 5]);
    const d = grassDensity(height, tint, weights, 3, 0, false);
    expect(d[0]).toBeGreaterThan(200);
    for (let i = 1; i < 9; i++) expect(d[i], `cell ${i}`).toBe(0);
    expect(grassDensity(height, tint, weights, 3, 0, true).every((v) => v === 0)).toBe(true);
    // Same input, same density.
    expect(grassDensity(height, tint, weights, 3, 0, false)).toEqual(d);
  });

});
