/**
 * Camera that turns around a point on the ground (SPEC § 5.3: the view is
 * explored with a finger). One finger or the mouse turns, two fingers pinch
 * to come closer and slide to move, the wheel zooms, the keyboard does all
 * of it. The camera never goes under the ground or out of the terrain.
 */

export interface Orbit {
  /** Point looked at, on the ground. */
  x: number;
  z: number;
  /** Angle around the vertical (radians) and above the horizon. */
  yaw: number;
  pitch: number;
  distance: number;
}

export interface OrbitLimits {
  /** Half side of the terrain (metres). */
  half: number;
  minDistance: number;
  maxDistance: number;
  /** Ground height at (x, z). */
  ground: (x: number, z: number) => number;
  /** Lowest camera height above the ground. */
  clearance: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const MIN_PITCH = 0.05;
const MAX_PITCH = 1.45;

export function startOrbit(interior: boolean, size: number): Orbit {
  return interior
    ? { x: 0, z: 0, yaw: 0.6, pitch: 0.95, distance: size * 0.9 }
    : { x: 0, z: 0, yaw: 0.6, pitch: 0.42, distance: Math.min(260, size * 0.32) };
}

/** Where the camera stands and the point it looks at. */
export function cameraPose(o: Orbit, l: OrbitLimits): { eye: [number, number, number]; target: [number, number, number] } {
  const ty = l.ground(o.x, o.z);
  const flat = Math.cos(o.pitch) * o.distance;
  const ex = clamp(o.x + Math.sin(o.yaw) * flat, -l.half * 1.6, l.half * 1.6);
  const ez = clamp(o.z + Math.cos(o.yaw) * flat, -l.half * 1.6, l.half * 1.6);
  let ey = ty + Math.sin(o.pitch) * o.distance;
  const floor = l.ground(clamp(ex, -l.half, l.half), clamp(ez, -l.half, l.half)) + l.clearance;
  if (ey < floor) ey = floor;
  // Rises until no hill stands between the camera and the point looked at.
  const tyLook = ty + 1;
  for (let k = 1; k < 12; k++) {
    const t = k / 12;
    const px = o.x + (ex - o.x) * t;
    const pz = o.z + (ez - o.z) * t;
    const need = l.ground(clamp(px, -l.half, l.half), clamp(pz, -l.half, l.half)) + l.clearance * 0.5;
    if (tyLook + (ey - tyLook) * t < need) ey = tyLook + (need - tyLook) / t;
  }
  return { eye: [ex, ey, ez], target: [o.x, tyLook, o.z] };
}

export function turn(o: Orbit, dx: number, dy: number): Orbit {
  return { ...o, yaw: o.yaw - dx * 0.006, pitch: clamp(o.pitch + dy * 0.005, MIN_PITCH, MAX_PITCH) };
}

/** factor < 1 comes closer. */
export function zoom(o: Orbit, factor: number, l: OrbitLimits): Orbit {
  return { ...o, distance: clamp(o.distance * factor, l.minDistance, l.maxDistance) };
}

/** Slides the looked-at point by a screen movement (pixels), relative to the view. */
export function slide(o: Orbit, dx: number, dy: number, l: OrbitLimits, viewHeight: number): Orbit {
  const k = (o.distance * 1.2) / Math.max(1, viewHeight);
  const s = Math.sin(o.yaw);
  const c = Math.cos(o.yaw);
  // Screen right is (cos, -sin) on the ground; screen up is away from the camera.
  const x = o.x - dx * k * c - dy * k * s;
  const z = o.z + dx * k * s - dy * k * c;
  return { ...o, x: clamp(x, -l.half, l.half), z: clamp(z, -l.half, l.half) };
}

/** Keyboard: arrows turn, + and - zoom, W A S D move. Null for other keys. */
export function keyMove(o: Orbit, key: string, l: OrbitLimits, viewHeight: number): Orbit | null {
  switch (key) {
    case 'ArrowLeft':
      return turn(o, -40, 0);
    case 'ArrowRight':
      return turn(o, 40, 0);
    case 'ArrowUp':
      return turn(o, 0, 30);
    case 'ArrowDown':
      return turn(o, 0, -30);
    case '+':
    case '=':
      return zoom(o, 0.8, l);
    case '-':
      return zoom(o, 1.25, l);
    case 'w':
    case 'z':
      return slide(o, 0, 60, l, viewHeight);
    case 's':
      return slide(o, 0, -60, l, viewHeight);
    case 'a':
    case 'q':
      return slide(o, 60, 0, l, viewHeight);
    case 'd':
      return slide(o, -60, 0, l, viewHeight);
    default:
      return null;
  }
}
