/**
 * Which copies are drawn, and at which level of detail: by distance to the
 * camera, skipping copies outside the view. Writes the copies' matrices
 * (column-major, as Three.js reads them) into one array per level.
 */

export interface ProtoView {
  kind: string;
  height: number;
  radius: number;
  instanceStart: number;
  instanceCount: number;
}

/** Plane: normal (a, b, c) and constant d, inside where a·x + b·y + c·z + d ≥ 0. */
export type Plane = [number, number, number, number];

export interface LodTargets {
  /** One matrix array per level, room for instanceCount copies each. */
  matrices: [Float32Array, Float32Array, Float32Array];
  counts: [number, number, number];
}

/** Farthest distance a copy of this kind is drawn, from the far level's start. */
export function drawDistance(kind: string, far: number): number {
  if (kind === 'building' || kind === 'structure' || kind === 'furniture') return far * 6;
  if (kind === 'rock') return far * 2;
  return far * 3;
}

export function assignLods(
  p: ProtoView,
  instances: Float32Array,
  stride: number,
  eye: readonly [number, number, number],
  planes: readonly Plane[],
  [near, far]: readonly [number, number],
  out: LodTargets,
): void {
  out.counts[0] = 0;
  out.counts[1] = 0;
  out.counts[2] = 0;
  const limit = drawDistance(p.kind, far);
  for (let c = p.instanceStart; c < p.instanceStart + p.instanceCount; c++) {
    const o = c * stride;
    const x = instances[o] as number;
    const y = instances[o + 1] as number;
    const z = instances[o + 2] as number;
    const rot = instances[o + 3] as number;
    const s = instances[o + 4] as number;
    // Bounding sphere around the copy's middle.
    const cy = y + p.height * s * 0.5;
    const r = Math.max(p.radius, p.height * 0.5) * s;
    const dist = Math.hypot(x - eye[0], cy - eye[1], z - eye[2]) - r;
    if (dist > limit) continue;
    let visible = true;
    for (const [a, b, cc, d] of planes) {
      if (a * x + b * cy + cc * z + d < -r) {
        visible = false;
        break;
      }
    }
    if (!visible) continue;
    const level = dist < near ? 0 : dist < far ? 1 : 2;
    const m = out.matrices[level];
    const k = out.counts[level] * 16;
    out.counts[level]++;
    const cos = Math.cos(rot) * s;
    const sin = Math.sin(rot) * s;
    // Rotation around y, uniform scale, then translation.
    m[k] = cos;
    m[k + 1] = 0;
    m[k + 2] = -sin;
    m[k + 3] = 0;
    m[k + 4] = 0;
    m[k + 5] = s;
    m[k + 6] = 0;
    m[k + 7] = 0;
    m[k + 8] = sin;
    m[k + 9] = 0;
    m[k + 10] = cos;
    m[k + 11] = 0;
    m[k + 12] = x;
    m[k + 13] = y;
    m[k + 14] = z;
    m[k + 15] = 1;
  }
}
