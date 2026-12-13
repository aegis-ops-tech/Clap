/**
 * Triangle meshes built by the environment generators (SPEC § 5.3): plants,
 * rocks, buildings, furniture. Each mesh has positions, normals, UVs (in
 * metres, so textures keep their scale), vertex colours and triangles
 * grouped by material slot. `checkMesh` finds degenerate triangles and NaN.
 */

/** Material slots the renderer maps to textures (bloc 2) and tints. */
export type Slot = 'bark' | 'leaf' | 'rock' | 'wall' | 'roof' | 'window' | 'door' | 'wood' | 'fabric' | 'metal' | 'floor' | 'plant';

export const SLOTS: readonly Slot[] = ['bark', 'leaf', 'rock', 'wall', 'roof', 'window', 'door', 'wood', 'fabric', 'metal', 'floor', 'plant'];

export type Vec3 = [number, number, number];
export type Rgb = [number, number, number];

/** A local frame: origin and three axes (columns of a rotation-scale). */
export interface Frame {
  o: Vec3;
  x: Vec3;
  y: Vec3;
  z: Vec3;
}

export const IDENTITY: Frame = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export function normalize(a: Vec3): Vec3 {
  const l = length(a);
  return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
}

/** Point of the frame at local coordinates (a, b, c). */
export const at = (f: Frame, a: number, b: number, c: number): Vec3 => [
  f.o[0] + f.x[0] * a + f.y[0] * b + f.z[0] * c,
  f.o[1] + f.x[1] * a + f.y[1] * b + f.z[1] * c,
  f.o[2] + f.x[2] * a + f.y[2] * b + f.z[2] * c,
];

/** Rotation of `v` around unit axis `k` by `angle` (Rodrigues). */
export function rotate(v: Vec3, k: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const kv = cross(k, v);
  const d = dot(k, v) * (1 - c);
  return [v[0] * c + kv[0] * s + k[0] * d, v[1] * c + kv[1] * s + k[1] * d, v[2] * c + kv[2] * s + k[2] * d];
}

/** Two unit vectors perpendicular to `d` (and to each other). */
export function perpendiculars(d: Vec3): [Vec3, Vec3] {
  const ref: Vec3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const a = normalize(cross(ref, d));
  return [a, cross(d, a)];
}

export interface MeshGroup {
  slot: Slot;
  start: number;
  count: number;
}

/** A finished mesh: flat typed arrays, triangles sorted by slot. */
export interface Mesh {
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  /** RGB, 3 bytes per vertex. */
  color: Uint8Array;
  index: Uint32Array;
  groups: MeshGroup[];
}

/** Collects triangles per slot; positions are welded only inside a primitive. */
export class MeshBuilder {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uvs: number[] = [];
  private readonly col: number[] = [];
  private readonly tris = new Map<Slot, number[]>();
  slot: Slot = 'wall';
  color: Rgb = [255, 255, 255];

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  vertex(p: Vec3, n: Vec3, u: number, v: number): number {
    this.pos.push(p[0], p[1], p[2]);
    const m = normalize(n);
    this.nor.push(m[0], m[1], m[2]);
    this.uvs.push(u, v);
    this.col.push(this.color[0], this.color[1], this.color[2]);
    return this.vertexCount - 1;
  }

  triangle(a: number, b: number, c: number): void {
    let list = this.tris.get(this.slot);
    if (!list) {
      list = [];
      this.tris.set(this.slot, list);
    }
    list.push(a, b, c);
  }

  /** A flat quad a-b-c-d (counter-clockwise seen from the front), UVs in metres. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, uvScale = 1): void {
    const n = normalize(cross(sub(b, a), sub(d, a)));
    const w = length(sub(b, a)) * uvScale;
    const h = length(sub(d, a)) * uvScale;
    const i = this.vertex(a, n, 0, 0);
    this.vertex(b, n, w, 0);
    this.vertex(c, n, w, h);
    this.vertex(d, n, 0, h);
    this.triangle(i, i + 1, i + 2);
    this.triangle(i, i + 2, i + 3);
  }

  /** A box given by a frame (centre of the bottom face) and half sizes; `bottom` false skips the hidden face. */
  box(f: Frame, hx: number, height: number, hz: number, bottom = false): void {
    const p = (a: number, b: number, c: number): Vec3 => at(f, a, b, c);
    const [a0, a1, a2, a3] = [p(-hx, 0, -hz), p(hx, 0, -hz), p(hx, 0, hz), p(-hx, 0, hz)];
    const [b0, b1, b2, b3] = [p(-hx, height, -hz), p(hx, height, -hz), p(hx, height, hz), p(-hx, height, hz)];
    this.quad(a3, a2, b2, b3); // +z
    this.quad(a1, a0, b0, b1); // -z
    this.quad(a2, a1, b1, b2); // +x
    this.quad(a0, a3, b3, b0); // -x
    this.quad(b3, b2, b1, b0); // top
    if (bottom) this.quad(a0, a1, a2, a3);
  }

  /**
   * A tapered tube along the frame's y axis, from radius r0 at the base to
   * r1 at `height`; `sides` around. Ends closed unless the radius is 0.
   */
  tube(f: Frame, r0: number, r1: number, height: number, sides: number, capTop = true): void {
    const base = this.vertexCount;
    const slant = (r0 - r1) / Math.max(height, 1e-6);
    for (let ring = 0; ring < 2; ring++) {
      const r = ring === 0 ? r0 : r1;
      const y = ring === 0 ? 0 : height;
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const cx = Math.cos(a);
        const cz = Math.sin(a);
        const n = add(add(scale(f.x, cx), scale(f.z, cz)), scale(f.y, slant));
        this.vertex(at(f, cx * r, y, cz * r), n, (s / sides) * Math.PI * 2 * Math.max(r0, 0.05), y);
      }
    }
    const row = sides + 1;
    for (let s = 0; s < sides; s++) {
      const a = base + s;
      const b = base + s + 1;
      if (r1 > 1e-6) {
        this.triangle(a, b + row, b);
        this.triangle(a, a + row, b + row);
      } else {
        this.triangle(a, a + row, b);
      }
    }
    if (capTop && r1 > 1e-6) this.disc(f, r1, height, sides, 1);
  }

  /** A flat disc of radius r at height y, facing +y (dir 1) or -y (dir -1). */
  disc(f: Frame, r: number, y: number, sides: number, dir: 1 | -1): void {
    const n = scale(f.y, dir);
    const c = this.vertex(at(f, 0, y, 0), n, 0, 0);
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      this.vertex(at(f, Math.cos(a) * r, y, Math.sin(a) * r), n, Math.cos(a) * r, Math.sin(a) * r);
    }
    for (let s = 0; s < sides; s++) {
      const a = c + 1 + s;
      const b = c + 1 + ((s + 1) % sides);
      if (dir === 1) this.triangle(c, b, a);
      else this.triangle(c, a, b);
    }
  }

  /**
   * A closed blob: an icosphere of `detail` subdivisions, each vertex moved
   * by `displace(unit direction)` (a radius factor), squashed by `sy`.
   */
  blob(centre: Vec3, radius: number, detail: number, sy: number, displace: (d: Vec3) => number, flatBelow = -Infinity): void {
    const { vertices, faces } = icosphere(detail);
    const base = this.vertexCount;
    const pts: Vec3[] = vertices.map((d) => {
      const r = radius * displace(d);
      const y = Math.max(d[1] * r * sy, flatBelow);
      return [centre[0] + d[0] * r, centre[1] + y, centre[2] + d[2] * r];
    });
    const normals: Vec3[] = pts.map(() => [0, 0, 0]);
    for (const [a, b, c] of faces) {
      const n = cross(sub(pts[b] as Vec3, pts[a] as Vec3), sub(pts[c] as Vec3, pts[a] as Vec3));
      for (const i of [a, b, c]) normals[i] = add(normals[i] as Vec3, n);
    }
    pts.forEach((p, i) => this.vertex(p, normals[i] as Vec3, p[0] - centre[0] + p[2] - centre[2], p[1] - centre[1]));
    for (const [a, b, c] of faces) this.triangle(base + a, base + b, base + c);
  }

  /** Removes triangles of (almost) no area and returns the typed mesh. */
  build(): Mesh {
    const position = new Float32Array(this.pos);
    const index: number[] = [];
    const groups: MeshGroup[] = [];
    for (const slot of SLOTS) {
      const list = this.tris.get(slot);
      if (!list) continue;
      const start = index.length;
      for (let t = 0; t < list.length; t += 3) {
        const a = list[t] as number;
        const b = list[t + 1] as number;
        const c = list[t + 2] as number;
        if (triangleArea(position, a, b, c) > MIN_AREA) index.push(a, b, c);
      }
      if (index.length > start) groups.push({ slot, start, count: index.length - start });
    }
    return {
      position,
      normal: new Float32Array(this.nor),
      uv: new Float32Array(this.uvs),
      color: new Uint8Array(this.col),
      index: new Uint32Array(index),
      groups,
    };
  }
}

/** Smallest triangle kept, in square metres. */
export const MIN_AREA = 1e-7;

export function triangleArea(p: ArrayLike<number>, a: number, b: number, c: number): number {
  const ax = p[a * 3] as number;
  const ay = p[a * 3 + 1] as number;
  const az = p[a * 3 + 2] as number;
  const u: Vec3 = [(p[b * 3] as number) - ax, (p[b * 3 + 1] as number) - ay, (p[b * 3 + 2] as number) - az];
  const v: Vec3 = [(p[c * 3] as number) - ax, (p[c * 3 + 1] as number) - ay, (p[c * 3 + 2] as number) - az];
  return length(cross(u, v)) / 2;
}

const ICO_CACHE = new Map<number, { vertices: Vec3[]; faces: [number, number, number][] }>();

/** Unit icosphere (12 vertices, subdivided `detail` times). */
export function icosphere(detail: number): { vertices: Vec3[]; faces: [number, number, number][] } {
  const cached = ICO_CACHE.get(detail);
  if (cached) return cached;
  const t = (1 + Math.sqrt(5)) / 2;
  let vertices: Vec3[] = (
    [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ] as Vec3[]
  ).map(normalize);
  let faces: [number, number, number][] = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  for (let d = 0; d < detail; d++) {
    const mid = new Map<string, number>();
    const next: [number, number, number][] = [];
    const midpoint = (a: number, b: number): number => {
      const k = a < b ? `${a},${b}` : `${b},${a}`;
      const found = mid.get(k);
      if (found !== undefined) return found;
      vertices = [...vertices, normalize(add(vertices[a] as Vec3, vertices[b] as Vec3))];
      mid.set(k, vertices.length - 1);
      return vertices.length - 1;
    };
    for (const [a, b, c] of faces) {
      const ab = midpoint(a, b);
      const bc = midpoint(b, c);
      const ca = midpoint(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = next;
  }
  const out = { vertices, faces };
  ICO_CACHE.set(detail, out);
  return out;
}

export interface MeshProblem {
  kind: 'nan' | 'index' | 'degenerate' | 'normal' | 'group' | 'length';
  at: number;
}

/** Checks a mesh: finite values, indices in range, no degenerate triangle, unit normals, groups covering the index. */
export function checkMesh(m: Mesh): MeshProblem[] {
  const problems: MeshProblem[] = [];
  const vcount = m.position.length / 3;
  // One normal, one uv and one RGB colour per vertex.
  if (!Number.isInteger(vcount) || m.normal.length !== vcount * 3 || m.uv.length !== vcount * 2 || m.color.length !== vcount * 3) problems.push({ kind: 'length', at: 0 });
  for (let i = 0; i < m.position.length; i++) if (!Number.isFinite(m.position[i])) problems.push({ kind: 'nan', at: i });
  for (let i = 0; i < m.uv.length; i++) if (!Number.isFinite(m.uv[i])) problems.push({ kind: 'nan', at: i });
  for (let v = 0; v < vcount; v++) {
    const l = Math.hypot(m.normal[v * 3] as number, m.normal[v * 3 + 1] as number, m.normal[v * 3 + 2] as number);
    if (!(Math.abs(l - 1) < 1e-3)) problems.push({ kind: 'normal', at: v });
  }
  for (let t = 0; t < m.index.length; t += 3) {
    const a = m.index[t] as number;
    const b = m.index[t + 1] as number;
    const c = m.index[t + 2] as number;
    if (a >= vcount || b >= vcount || c >= vcount) problems.push({ kind: 'index', at: t });
    else if (!(triangleArea(m.position, a, b, c) > MIN_AREA)) problems.push({ kind: 'degenerate', at: t });
  }
  let next = 0;
  for (const g of m.groups) {
    if (g.start !== next || g.count % 3 !== 0 || g.count <= 0) problems.push({ kind: 'group', at: g.start });
    next = g.start + g.count;
  }
  if (next !== m.index.length) problems.push({ kind: 'group', at: next });
  return problems;
}

/** Axis-aligned bounds of a mesh: [minX, minY, minZ, maxX, maxY, maxZ]. */
export function bounds(m: Mesh): [number, number, number, number, number, number] {
  const b: [number, number, number, number, number, number] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.position.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = m.position[i + k] as number;
      if (v < b[k]!) b[k] = v;
      if (v > b[k + 3]!) b[k + 3] = v;
    }
  }
  return b;
}

/** Number of triangles. */
export const triangles = (m: Mesh): number => m.index.length / 3;

/** Highest point over several levels of detail (the model's true height). */
export function topOf(lods: readonly Mesh[]): number {
  let top = 0;
  for (const m of lods) top = Math.max(top, bounds(m)[4]);
  return Math.round(top * 1e4) / 1e4;
}

/** Widest horizontal distance from the axis of the vertices on the ground (y ≤ 1 cm). */
export function baseRadius(lods: readonly Mesh[]): number {
  let r = 0;
  for (const m of lods) {
    for (let i = 0; i < m.position.length; i += 3) {
      if ((m.position[i + 1] as number) <= 0.01) r = Math.max(r, Math.hypot(m.position[i] as number, m.position[i + 2] as number));
    }
  }
  return Math.ceil(r * 1e4) / 1e4;
}
