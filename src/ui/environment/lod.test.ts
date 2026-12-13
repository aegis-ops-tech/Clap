import { Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { assignLods, type LodTargets, type ProtoView } from './lod.ts';

function targets(n: number): LodTargets {
  return { matrices: [new Float32Array(n * 16), new Float32Array(n * 16), new Float32Array(n * 16)], counts: [0, 0, 0] };
}

const tree: ProtoView = { kind: 'plant', height: 10, radius: 3, instanceStart: 0, instanceCount: 4 };

describe('levels of detail', () => {
  it('chooses the level by distance and drops far copies', () => {
    // Copies at 10, 60, 150 and 1000 m along x.
    const inst = new Float32Array([10, 0, 0, 0, 1, 60, 0, 0, 0, 1, 150, 0, 0, 0, 1, 1000, 0, 0, 0, 1]);
    const out = targets(4);
    assignLods(tree, inst, 5, [0, 5, 0], [], [40, 120], out);
    expect(out.counts).toEqual([1, 1, 1]);
  });

  it('skips copies behind a view plane', () => {
    const inst = new Float32Array([10, 0, 0, 0, 1, -10, 0, 0, 0, 1, 0, 0, 0, 0, 1, -50, 0, 0, 0, 1]);
    const out = targets(4);
    // Keep x ≥ 0 (with the copy's radius as margin).
    assignLods(tree, inst, 5, [0, 5, 0], [[1, 0, 0, 0]], [40, 120], out);
    expect(out.counts[0]).toBe(2); // x = 10 and x = 0; -10 and -50 lie beyond their 5 m radius
  });

  it('writes the same matrix as Three.js would', () => {
    const inst = new Float32Array([3, 4, 5, 0.7, 1.5]);
    const out = targets(1);
    assignLods({ ...tree, instanceCount: 1 }, inst, 5, [0, 0, 0], [], [40, 120], out);
    const m = new Matrix4().compose(new Vector3(3, 4, 5), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.7), new Vector3(1.5, 1.5, 1.5));
    const got = Array.from(out.matrices[0].subarray(0, 16));
    m.elements.forEach((v, i) => expect(got[i]).toBeCloseTo(v, 5));
  });
});
