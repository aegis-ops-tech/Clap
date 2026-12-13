import { describe, expect, it } from 'vitest';
import { cameraPose, keyMove, slide, startOrbit, turn, zoom, type OrbitLimits } from './orbit.ts';

const hill = (x: number, z: number): number => 30 - Math.hypot(x, z) * 0.1;
const ridge = (x: number): number => (Math.abs(x - 50) < 10 ? 40 : 0);
const limits: OrbitLimits = { half: 256, minDistance: 3, maxDistance: 600, ground: hill, clearance: 2 };

describe('orbit camera', () => {
  it('never goes under the ground, even looking from below', () => {
    let o = startOrbit(false, 512);
    for (let k = 0; k < 50; k++) {
      o = turn(o, 37, -80);
      const { eye } = cameraPose(o, limits);
      expect(eye[1]).toBeGreaterThanOrEqual(hill(eye[0], eye[2]) + 2 - 1e-9);
    }
  });

  it('rises above a ridge between the camera and the point looked at', () => {
    const l: OrbitLimits = { ...limits, ground: (x) => ridge(x) };
    const o = { x: 0, z: 0, yaw: Math.PI / 2, pitch: 0.1, distance: 100 };
    const { eye, target } = cameraPose(o, l);
    for (let k = 1; k < 20; k++) {
      const t = k / 20;
      const x = target[0] + (eye[0] - target[0]) * t;
      expect(target[1] + (eye[1] - target[1]) * t).toBeGreaterThanOrEqual(ridge(x));
    }
  });

  it('keeps the distance within its limits and the target on the terrain', () => {
    let o = startOrbit(false, 512);
    for (let k = 0; k < 40; k++) o = zoom(o, 0.5, limits);
    expect(o.distance).toBe(3);
    for (let k = 0; k < 40; k++) o = zoom(o, 2, limits);
    expect(o.distance).toBe(600);
    for (let k = 0; k < 100; k++) o = slide(o, 400, 300, limits, 800);
    expect(Math.abs(o.x)).toBeLessThanOrEqual(256);
    expect(Math.abs(o.z)).toBeLessThanOrEqual(256);
  });

  it('moves away from the camera when sliding up the screen', () => {
    const o = { ...startOrbit(false, 512), distance: 100 };
    const before = cameraPose(o, limits);
    const after = slide(o, 0, 100, limits, 800);
    const dirX = before.target[0] - before.eye[0];
    const dirZ = before.target[2] - before.eye[2];
    // The target moved roughly along the view direction (on the ground).
    expect((after.x - o.x) * dirX + (after.z - o.z) * dirZ).toBeGreaterThan(0);
  });

  it('answers the keyboard and ignores other keys', () => {
    const o = startOrbit(true, 16);
    expect(keyMove(o, 'ArrowLeft', limits, 600)?.yaw).not.toBe(o.yaw);
    expect(keyMove(o, '+', limits, 600)?.distance).toBeLessThan(o.distance);
    expect(keyMove(o, 'x', limits, 600)).toBeNull();
  });
});
