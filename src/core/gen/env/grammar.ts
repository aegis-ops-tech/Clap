/**
 * Buildings from a shape grammar, written for Clap (SPEC § 5.3).
 *
 * A shape is a named box (its scope: a corner, three axes and a size).
 * Rules replace a shape by smaller shapes — extrude a lot into a mass,
 * take its faces, split a facade into floors, repeat tiles along a floor,
 * split a tile into wall and window — until terminal shapes are turned
 * into geometry. The building's generator picks the style and sizes, so
 * the same seed gives the same building.
 *
 * Local frame of a building: the lot is centred on the origin, its front
 * faces +z, y is up and the ground is at y = 0.
 */
import type { Rng } from '../../rng/rng.ts';
import { add, at, cross, MeshBuilder, scale, sub, topOf, type Frame, type Mesh, type Rgb, type Vec3 } from './mesh.ts';

export type Style = 'house' | 'apartment' | 'tower' | 'shop';

/** A box scope: corner `o`, unit axes, size along them. */
export interface Scope {
  o: Vec3;
  x: Vec3;
  y: Vec3;
  z: Vec3;
  sx: number;
  sy: number;
  sz: number;
}

export interface Shape {
  symbol: string;
  scope: Scope;
  /** Floor index, for facades. */
  floor?: number;
}

/** A part of a split: an absolute size in metres, or a weight (`~`) sharing what is left. */
export type Part = { size: number; symbol: string } | { weight: number; symbol: string };

/** Splits a scope along an axis into parts (absolute first, then weighted). */
export function split(s: Scope, axis: 'x' | 'y', parts: readonly Part[]): Scope[] {
  const total = axis === 'x' ? s.sx : s.sy;
  let fixed = 0;
  let weights = 0;
  for (const p of parts) {
    if ('size' in p) fixed += p.size;
    else weights += p.weight;
  }
  const free = Math.max(0, total - fixed);
  const k = fixed > total ? total / fixed : 1;
  const out: Scope[] = [];
  let pos = 0;
  for (const p of parts) {
    const len = 'size' in p ? p.size * k : weights > 0 ? (free * p.weight) / weights : 0;
    const dir = axis === 'x' ? s.x : s.y;
    out.push(axis === 'x' ? { ...s, o: add(s.o, scale(dir, pos)), sx: len } : { ...s, o: add(s.o, scale(dir, pos)), sy: len });
    pos += len;
  }
  return out;
}

/** Equal pieces of about `target` metres along an axis (at least one). */
export function repeat(s: Scope, axis: 'x' | 'y', target: number): Scope[] {
  const total = axis === 'x' ? s.sx : s.sy;
  const count = Math.max(1, Math.round(total / target));
  return split(
    s,
    axis,
    Array.from({ length: count }, () => ({ weight: 1, symbol: '' })),
  );
}

const neg = (v: Vec3): Vec3 => scale(v, -1);

/** The four side faces of a mass as facade scopes (x along the wall, y up, z outwards). */
export function sides(s: Scope): { name: 'front' | 'right' | 'back' | 'left'; scope: Scope }[] {
  const p = (a: number, b: number, c: number): Vec3 => add(add(add(s.o, scale(s.x, a)), scale(s.y, b)), scale(s.z, c));
  return [
    { name: 'front', scope: { o: p(0, 0, s.sz), x: s.x, y: s.y, z: s.z, sx: s.sx, sy: s.sy, sz: 0 } },
    { name: 'right', scope: { o: p(s.sx, 0, s.sz), x: neg(s.z), y: s.y, z: s.x, sx: s.sz, sy: s.sy, sz: 0 } },
    { name: 'back', scope: { o: p(s.sx, 0, 0), x: neg(s.x), y: s.y, z: neg(s.z), sx: s.sx, sy: s.sy, sz: 0 } },
    { name: 'left', scope: { o: p(0, 0, 0), x: s.z, y: s.y, z: neg(s.x), sx: s.sz, sy: s.sy, sz: 0 } },
  ];
}

interface Look {
  wall: Rgb;
  trim: Rgb;
  roof: Rgb;
  glass: Rgb;
  door: Rgb;
}

const WALLS: Rgb[] = [
  [226, 214, 190],
  [205, 180, 150],
  [190, 120, 96],
  [230, 230, 222],
  [170, 160, 150],
  [214, 196, 150],
];
const ROOFS: Rgb[] = [
  [150, 70, 52],
  [90, 84, 82],
  [120, 60, 48],
];

export interface BuildingSpec {
  style: Style;
  /** Lot width (x) and depth (z) in metres. */
  width: number;
  depth: number;
  floors: number;
}

export interface BuildingModel {
  lods: [Mesh, Mesh, Mesh];
  height: number;
  /** Half diagonal of the footprint. */
  foot: number;
  radius: number;
}

const FLOOR = 3;
const GROUND = 3.6;

/** Chooses a building for a lot of `width` × `depth` metres. */
export function chooseBuilding(rng: Rng, width: number, depth: number, density: number): BuildingSpec {
  const r = rng.float();
  const big = Math.min(width, depth);
  let style: Style;
  if (big < 9) style = 'house';
  else if (r < 0.15 * density) style = 'tower';
  else if (r < 0.55) style = 'apartment';
  else if (r < 0.75) style = 'shop';
  else style = 'house';
  const floors = style === 'house' ? 1 + rng.int(2) : style === 'shop' ? 1 + rng.int(2) : style === 'apartment' ? 3 + rng.int(4) : 8 + rng.int(7);
  return { style, width, depth, floors };
}

/** Builds the three levels of detail of a building. */
export function makeBuilding(rng: Rng, spec: BuildingSpec): BuildingModel {
  const look: Look = {
    wall: rng.pick(WALLS),
    trim: [200, 196, 188],
    roof: rng.pick(ROOFS),
    glass: spec.style === 'tower' ? [120, 150, 175] : [70, 90, 110],
    door: [96, 66, 48],
  };
  const roofKind: 'gable' | 'hip' | 'flat' = spec.style === 'house' ? (rng.bool() ? 'gable' : 'hip') : 'flat';
  const tile = spec.style === 'tower' ? 2.2 : spec.style === 'shop' ? 4 : 3;
  const height = GROUND + (spec.floors - 1) * FLOOR;
  const roofHeight = roofKind === 'flat' ? 1 : Math.min(spec.width, spec.depth) * 0.35;
  const mass: Scope = { o: [-spec.width / 2, 0, -spec.depth / 2], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], sx: spec.width, sy: height, sz: spec.depth };
  const build = (lod: 0 | 1 | 2): Mesh => {
    const m = new MeshBuilder();
    if (lod === 2) {
      m.slot = 'wall';
      m.color = look.wall;
      m.box(frameOf(mass), spec.width / 2, height, spec.depth / 2);
    } else {
      for (const face of sides(mass)) facade(m, face.scope, face.name === 'front', spec, tile, look, lod);
      m.slot = 'roof';
      m.color = look.roof;
      // Ceiling of the top floor, so the box is closed under a pitched roof.
      m.quad(at(frameOf(mass), -spec.width / 2, height, spec.depth / 2), at(frameOf(mass), spec.width / 2, height, spec.depth / 2), at(frameOf(mass), spec.width / 2, height, -spec.depth / 2), at(frameOf(mass), -spec.width / 2, height, -spec.depth / 2));
    }
    roof(m, mass, roofKind, roofHeight, look, lod);
    return m.build();
  };
  const lods: [Mesh, Mesh, Mesh] = [build(0), build(1), build(2)];
  return {
    lods,
    height: Math.max(height + roofHeight, topOf(lods)),
    foot: Math.hypot(spec.width, spec.depth) / 2,
    radius: Math.hypot(spec.width, spec.depth) / 2 + 0.5,
  };
}

const frameOf = (s: Scope): Frame => ({ o: add(add(s.o, scale(s.x, s.sx / 2)), scale(s.z, s.sz / 2)), x: s.x, y: s.y, z: s.z });

/** Facade rules: floors, then tiles, then wall / window / door. */
function facade(m: MeshBuilder, f: Scope, front: boolean, spec: BuildingSpec, tile: number, look: Look, lod: 0 | 1): void {
  const floors: Part[] = [{ size: GROUND, symbol: 'ground' }];
  for (let k = 1; k < spec.floors; k++) floors.push({ size: FLOOR, symbol: 'floor' });
  const rows = split(f, 'y', floors);
  rows.forEach((row, k) => {
    const tiles = repeat(row, 'x', tile);
    const door = front && k === 0 ? Math.floor(tiles.length / 2) : -1;
    tiles.forEach((t, i) => {
      if (i === door) doorTile(m, t, look, lod);
      else if (k === 0 && spec.style === 'shop') windowTile(m, t, look, lod, 0.4, 2.6, 0.3);
      else if (k === 0 && spec.style !== 'house' && front) windowTile(m, t, look, lod, 0.9, 1.6, 0.5);
      else windowTile(m, t, look, lod, k === 0 ? 1 : 0.9, spec.style === 'tower' ? 2.2 : 1.4, spec.style === 'tower' ? 0.2 : 0.8);
    });
  });
}

/** Flat wall over a scope. */
function wall(m: MeshBuilder, s: Scope, color: Rgb): void {
  if (s.sx <= 1e-3 || s.sy <= 1e-3) return;
  m.slot = 'wall';
  m.color = color;
  const p = (a: number, b: number): Vec3 => add(add(s.o, scale(s.x, a)), scale(s.y, b));
  m.quad(p(0, 0), p(s.sx, 0), p(s.sx, s.sy), p(0, s.sy));
}

/** An opening set back by `depth`: reveal quads around and a pane at the back. */
function opening(m: MeshBuilder, s: Scope, depth: number, pane: 'window' | 'door', paneColor: Rgb, wallColor: Rgb, lod: 0 | 1): void {
  const p = (a: number, b: number, c: number): Vec3 => add(add(add(s.o, scale(s.x, a)), scale(s.y, b)), scale(s.z, -c));
  if (lod === 0) {
    m.slot = 'wall';
    m.color = wallColor;
    m.quad(p(0, 0, 0), p(0, 0, depth), p(0, s.sy, depth), p(0, s.sy, 0)); // left reveal
    m.quad(p(s.sx, 0, depth), p(s.sx, 0, 0), p(s.sx, s.sy, 0), p(s.sx, s.sy, depth)); // right reveal
    m.quad(p(0, s.sy, 0), p(0, s.sy, depth), p(s.sx, s.sy, depth), p(s.sx, s.sy, 0)); // top
    m.quad(p(0, 0, depth), p(0, 0, 0), p(s.sx, 0, 0), p(s.sx, 0, depth)); // sill
  }
  m.slot = pane;
  m.color = paneColor;
  const d = lod === 0 ? depth : 0.02;
  m.quad(p(0, 0, d), p(s.sx, 0, d), p(s.sx, s.sy, d), p(0, s.sy, d));
}

function windowTile(m: MeshBuilder, t: Scope, look: Look, lod: 0 | 1, sill: number, height: number, margin: number): void {
  const [left, mid, right] = split(t, 'x', [{ weight: 1, symbol: 'wall' }, { size: Math.max(0.6, t.sx - 2 * margin), symbol: 'win' }, { weight: 1, symbol: 'wall' }]) as [Scope, Scope, Scope];
  const [below, win, above] = split(mid, 'y', [{ size: sill, symbol: 'wall' }, { size: Math.min(height, t.sy - sill - 0.3), symbol: 'win' }, { weight: 1, symbol: 'wall' }]) as [Scope, Scope, Scope];
  wall(m, left, look.wall);
  wall(m, right, look.wall);
  wall(m, below, look.wall);
  wall(m, above, look.wall);
  opening(m, win, 0.18, 'window', look.glass, look.trim, lod);
}

function doorTile(m: MeshBuilder, t: Scope, look: Look, lod: 0 | 1): void {
  const [left, mid, right] = split(t, 'x', [{ weight: 1, symbol: 'wall' }, { size: 1.2, symbol: 'door' }, { weight: 1, symbol: 'wall' }]) as [Scope, Scope, Scope];
  const [door, above] = split(mid, 'y', [{ size: 2.3, symbol: 'door' }, { weight: 1, symbol: 'wall' }]) as [Scope, Scope];
  wall(m, left, look.wall);
  wall(m, right, look.wall);
  wall(m, above, look.wall);
  opening(m, door, 0.12, 'door', look.door, look.trim, lod);
}

/** Roof on top of the mass. */
function roof(m: MeshBuilder, mass: Scope, kind: 'gable' | 'hip' | 'flat', h: number, look: Look, lod: 0 | 1 | 2): void {
  const y = mass.sy;
  const x0 = mass.o[0];
  const x1 = mass.o[0] + mass.sx;
  const z0 = mass.o[2];
  const z1 = mass.o[2] + mass.sz;
  const over = 0.4;
  m.slot = 'roof';
  m.color = look.roof;
  if (kind === 'flat') {
    // Parapet: a low rim around the roof.
    const f = frameOf(mass);
    const rim = 0.3;
    const top: Frame = { ...f, o: [f.o[0], y, f.o[2]] };
    m.slot = 'wall';
    m.color = look.trim;
    if (lod === 2) {
      m.box(top, mass.sx / 2, 0.01, mass.sz / 2);
      return;
    }
    m.box({ ...top, o: [top.o[0], y, z1 - rim / 2] }, mass.sx / 2, h, rim / 2);
    m.box({ ...top, o: [top.o[0], y, z0 + rim / 2] }, mass.sx / 2, h, rim / 2);
    m.box({ ...top, o: [x0 + rim / 2, y, top.o[2]] }, rim / 2, h, mass.sz / 2 - rim);
    m.box({ ...top, o: [x1 - rim / 2, y, top.o[2]] }, rim / 2, h, mass.sz / 2 - rim);
    m.slot = 'roof';
    m.color = look.roof;
    m.quad([x0 + rim, y + 0.05, z1 - rim], [x1 - rim, y + 0.05, z1 - rim], [x1 - rim, y + 0.05, z0 + rim], [x0 + rim, y + 0.05, z0 + rim]);
    return;
  }
  const a: Vec3 = [x0 - over, y - over * 0.5, z1 + over];
  const b: Vec3 = [x1 + over, y - over * 0.5, z1 + over];
  const c: Vec3 = [x1 + over, y - over * 0.5, z0 - over];
  const d: Vec3 = [x0 - over, y - over * 0.5, z0 - over];
  const zm = (z0 + z1) / 2;
  if (kind === 'gable') {
    // Ridge along x.
    const r0: Vec3 = [x0 - over, y + h, zm];
    const r1: Vec3 = [x1 + over, y + h, zm];
    m.quad(a, b, r1, r0);
    m.quad(c, d, r0, r1);
    // Gable ends, in the wall colour.
    m.slot = 'wall';
    m.color = look.wall;
    triangle(m, [x0, y, z1], [x0, y + h, zm], [x0, y, z0]);
    triangle(m, [x1, y, z0], [x1, y + h, zm], [x1, y, z1]);
  } else {
    // Hip: ridge shorter than the building, four sloped faces.
    const inset = Math.min((x1 - x0) / 2, (z1 - z0) / 2);
    const r0: Vec3 = [x0 + inset, y + h, zm];
    const r1: Vec3 = [x1 - inset, y + h, zm];
    if (x1 - x0 - 2 * inset > 0.05) {
      m.quad(a, b, r1, r0);
      m.quad(c, d, r0, r1);
    } else {
      triangle(m, a, b, r1);
      triangle(m, c, d, r0);
    }
    triangle(m, b, c, r1);
    triangle(m, d, a, r0);
  }
}

/** One triangle with its face normal (counter-clockwise from the front). */
function triangle(m: MeshBuilder, a: Vec3, b: Vec3, c: Vec3): void {
  const n = cross(sub(b, a), sub(c, a));
  const i = m.vertex(a, n, a[0] + a[2], a[1]);
  m.vertex(b, n, b[0] + b[2], b[1]);
  m.vertex(c, n, c[0] + c[2], c[1]);
  m.triangle(i, i + 1, i + 2);
}
