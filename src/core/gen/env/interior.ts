/**
 * Interior template (SPEC § 5.3, « Intérieur »): a floor plan cut into rooms
 * (binary splits), walls with doors between rooms and windows on the
 * outside, and simple furniture computed here, placed along the walls.
 * No ceiling: the camera looks in from above. Units are metres, the floor
 * is the rectangle [-w/2, w/2] × [-d/2, d/2] at y = 0.
 */
import type { Rng } from '../../rng/rng.ts';
import { MeshBuilder, type Frame, type Mesh, type Rgb } from './mesh.ts';

export const WALL_HEIGHT = 2.6;
export const WALL_THICK = 0.15;
const DOOR = 0.95;
const DOOR_TOP = 2.1;

export type RoomKind = 'living' | 'bedroom' | 'kitchen' | 'bathroom';

export interface Room {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  kind: RoomKind;
}

/** An axis-aligned wall from (x0, z0) to (x1, z1) with openings at distances along it. */
export interface Wall {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  openings: { from: number; to: number; kind: 'door' | 'window' }[];
}

export interface Plan {
  width: number;
  depth: number;
  rooms: Room[];
  walls: Wall[];
  /** Door centres (x, z), to keep free of furniture. */
  doors: [number, number][];
}

interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

const MIN_ROOM = 3;

/** Cuts the floor into rooms and puts doors through every cut. */
export function planRooms(rng: Rng, width: number, depth: number): Plan {
  const rooms: Rect[] = [];
  const inner: Wall[] = [];
  const doors: [number, number][] = [];
  const leafAt = (x: number, z: number): Rect | undefined => rooms.find((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
  const cuts: { axis: 'x' | 'z'; at: number; from: number; to: number }[] = [];
  const divide = (r: Rect, level: number): void => {
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    const area = w * d;
    if (level >= 4 || area < 14 || (level >= 2 && rng.bool(0.25)) || (w < 2 * MIN_ROOM && d < 2 * MIN_ROOM)) {
      rooms.push(r);
      return;
    }
    const axis: 'x' | 'z' = w < 2 * MIN_ROOM ? 'z' : d < 2 * MIN_ROOM ? 'x' : w >= d ? 'x' : 'z';
    const lo = axis === 'x' ? r.x0 : r.z0;
    const hi = axis === 'x' ? r.x1 : r.z1;
    const at = Math.round((lo + MIN_ROOM + rng.float() * (hi - lo - 2 * MIN_ROOM)) * 10) / 10;
    cuts.push(axis === 'x' ? { axis, at, from: r.z0, to: r.z1 } : { axis, at, from: r.x0, to: r.x1 });
    if (axis === 'x') {
      divide({ ...r, x1: at }, level + 1);
      divide({ ...r, x0: at }, level + 1);
    } else {
      divide({ ...r, z1: at }, level + 1);
      divide({ ...r, z0: at }, level + 1);
    }
  };
  divide({ x0: -width / 2, z0: -depth / 2, x1: width / 2, z1: depth / 2 }, 0);

  // One door through each cut, where a room lies on both sides.
  for (const c of cuts) {
    const options: number[] = [];
    for (let t = c.from + 0.8; t <= c.to - 0.8; t += 0.1) {
      const a = c.axis === 'x' ? leafAt(c.at - 0.2, t) : leafAt(t, c.at - 0.2);
      const b = c.axis === 'x' ? leafAt(c.at + 0.2, t) : leafAt(t, c.at + 0.2);
      // The door must fit inside one wall piece on each side.
      const fits = (r: Rect | undefined): boolean => r !== undefined && (c.axis === 'x' ? t - DOOR / 2 > r.z0 + 0.2 && t + DOOR / 2 < r.z1 - 0.2 : t - DOOR / 2 > r.x0 + 0.2 && t + DOOR / 2 < r.x1 - 0.2);
      if (fits(a) && fits(b)) options.push(Math.round(t * 10) / 10);
    }
    const doorAt = options.length > 0 ? (options[rng.int(options.length)] as number) : (c.from + c.to) / 2;
    const along = doorAt - c.from;
    inner.push(
      c.axis === 'x'
        ? { x0: c.at, z0: c.from, x1: c.at, z1: c.to, openings: [{ from: along - DOOR / 2, to: along + DOOR / 2, kind: 'door' }] }
        : { x0: c.from, z0: c.at, x1: c.to, z1: c.at, openings: [{ from: along - DOOR / 2, to: along + DOOR / 2, kind: 'door' }] },
    );
    doors.push(c.axis === 'x' ? [c.at, doorAt] : [doorAt, c.at]);
  }

  // Outer walls: windows every few metres, a front door on the +z side.
  const hw = width / 2;
  const hd = depth / 2;
  const outer: Wall[] = [
    { x0: -hw, z0: hd, x1: hw, z1: hd, openings: [] },
    { x0: hw, z0: -hd, x1: hw, z1: hd, openings: [] },
    { x0: -hw, z0: -hd, x1: hw, z1: -hd, openings: [] },
    { x0: -hw, z0: -hd, x1: -hw, z1: hd, openings: [] },
  ];
  for (const w of outer) {
    const len = Math.hypot(w.x1 - w.x0, w.z1 - w.z0);
    const count = Math.max(1, Math.floor(len / 3.2));
    for (let k = 0; k < count; k++) {
      const c = ((k + 0.5) / count) * len;
      // Keep windows away from inner walls meeting this one.
      const meets = inner.some((iw) => (w.z0 === w.z1 ? Math.abs(iw.x0 - (w.x0 + c)) < 0.9 && iw.x0 === iw.x1 : Math.abs(iw.z0 - (w.z0 + c)) < 0.9 && iw.z0 === iw.z1));
      if (!meets) w.openings.push({ from: c - 0.6, to: c + 0.6, kind: 'window' });
    }
  }
  const front = outer[0] as Wall;
  const mid = width / 2;
  front.openings = front.openings.filter((o) => o.to < mid - DOOR || o.from > mid + DOOR);
  front.openings.push({ from: mid - DOOR / 2, to: mid + DOOR / 2, kind: 'door' });
  front.openings.sort((a, b) => a.from - b.from);
  doors.push([0, hd]);

  // Room kinds: the largest is the living room, then kitchen, bedrooms, small ones are bathrooms.
  const byArea = rooms.map((r, i) => ({ i, area: (r.x1 - r.x0) * (r.z1 - r.z0) })).toSorted((a, b) => b.area - a.area);
  const kinds: RoomKind[] = Array.from({ length: rooms.length }, (): RoomKind => 'bedroom');
  byArea.forEach(({ i, area }, rank) => {
    kinds[i] = rank === 0 ? 'living' : rank === 1 && rooms.length > 2 ? 'kitchen' : area < 9 ? 'bathroom' : 'bedroom';
  });
  return { width, depth, rooms: rooms.map((r, i) => ({ ...r, kind: kinds[i] as RoomKind })), walls: [...outer, ...inner], doors };
}

const FLOORS: Record<RoomKind, Rgb> = {
  living: [178, 132, 92],
  bedroom: [190, 150, 110],
  kitchen: [200, 196, 186],
  bathroom: [176, 196, 204],
};

/** Walls and floors of the plan, as one mesh. */
export function planMesh(plan: Plan, wallColor: Rgb): Mesh {
  const m = new MeshBuilder();
  for (const r of plan.rooms) {
    m.slot = 'floor';
    m.color = FLOORS[r.kind];
    const y = 0.02;
    m.quad([r.x0, y, r.z1], [r.x1, y, r.z1], [r.x1, y, r.z0], [r.x0, y, r.z0]);
  }
  for (const w of plan.walls) {
    const len = Math.hypot(w.x1 - w.x0, w.z1 - w.z0);
    const dx = (w.x1 - w.x0) / len;
    const dz = (w.z1 - w.z0) / len;
    // Frame: x along the wall, z across it.
    const piece = (from: number, to: number, y0: number, y1: number, slot: 'wall' | 'window', color: Rgb, thick = WALL_THICK): void => {
      if (to - from < 1e-3 || y1 - y0 < 1e-3) return;
      const c = (from + to) / 2;
      const f: Frame = { o: [w.x0 + dx * c, y0, w.z0 + dz * c], x: [dx, 0, dz], y: [0, 1, 0], z: [-dz, 0, dx] };
      m.slot = slot;
      m.color = color;
      m.box(f, (to - from) / 2 + (slot === 'wall' ? thick / 2 : 0), y1 - y0, thick / 2);
    };
    let pos = 0;
    for (const o of w.openings) {
      piece(pos, o.from, 0, WALL_HEIGHT, 'wall', wallColor);
      if (o.kind === 'door') {
        piece(o.from, o.to, DOOR_TOP, WALL_HEIGHT, 'wall', wallColor);
      } else {
        piece(o.from, o.to, 0, 0.9, 'wall', wallColor);
        piece(o.from, o.to, DOOR_TOP, WALL_HEIGHT, 'wall', wallColor);
        piece(o.from, o.to, 0.9, DOOR_TOP, 'window', [150, 190, 210], 0.03);
      }
      pos = o.to;
    }
    piece(pos, len, 0, WALL_HEIGHT, 'wall', wallColor);
  }
  return m.build();
}

/* ---------- furniture ---------- */

export const FURNITURE = ['bed', 'wardrobe', 'table', 'chair', 'sofa', 'shelf', 'counter', 'lamp', 'rug', 'pot'] as const;
export type Furniture = (typeof FURNITURE)[number];

/** Footprint (width along x, depth along z) of each piece; its back is at -z. */
export const FOOTPRINT: Record<Furniture, [number, number]> = {
  bed: [1.6, 2.1],
  wardrobe: [1.2, 0.6],
  table: [1.4, 0.9],
  chair: [0.5, 0.5],
  sofa: [2, 0.9],
  shelf: [1, 0.35],
  counter: [2.4, 0.65],
  lamp: [0.4, 0.4],
  rug: [2, 1.4],
  pot: [0.5, 0.5],
};

const BASE: Frame = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const placed = (x: number, y: number, z: number): Frame => ({ ...BASE, o: [x, y, z] });

/** One piece of furniture, centred on the origin, standing on y = 0. */
export function makeFurniture(kind: Furniture, rng: Rng): Mesh {
  const m = new MeshBuilder();
  const [w, d] = FOOTPRINT[kind];
  const wood: Rgb = [146 + rng.int(30), 104 + rng.int(20), 70];
  const cloth: Rgb = rng.pick([
    [120, 140, 170],
    [170, 110, 100],
    [130, 150, 110],
    [200, 190, 170],
  ] as Rgb[]);
  const legs = (h: number, inset: number, r: number): void => {
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      m.box(placed(sx * (w / 2 - inset), 0, sz * (d / 2 - inset)), r, h, r);
    }
  };
  m.slot = 'wood';
  m.color = wood;
  switch (kind) {
    case 'table':
      legs(0.72, 0.08, 0.035);
      m.box(placed(0, 0.72, 0), w / 2, 0.04, d / 2, true);
      break;
    case 'chair':
      legs(0.45, 0.04, 0.02);
      m.box(placed(0, 0.45, 0), w / 2, 0.04, d / 2, true);
      m.box(placed(0, 0.49, -d / 2 + 0.03), w / 2, 0.45, 0.025, true);
      break;
    case 'bed':
      m.box(placed(0, 0, 0), w / 2, 0.3, d / 2);
      m.box(placed(0, 0, -d / 2 + 0.04), w / 2, 0.85, 0.04);
      m.slot = 'fabric';
      m.color = [232, 230, 224];
      m.box(placed(0, 0.3, 0.05), w / 2 - 0.05, 0.18, d / 2 - 0.1);
      m.color = cloth;
      m.box(placed(0, 0.48, 0.35), w / 2 - 0.03, 0.05, d / 2 - 0.42);
      m.color = [245, 245, 240];
      m.box(placed(0, 0.48, -d / 2 + 0.3), w / 2 - 0.25, 0.1, 0.18);
      break;
    case 'wardrobe':
      m.box(placed(0, 0, 0), w / 2, 2, d / 2);
      m.slot = 'metal';
      m.color = [90, 90, 92];
      m.box(placed(-0.08, 0.95, d / 2), 0.015, 0.25, 0.02);
      m.box(placed(0.08, 0.95, d / 2), 0.015, 0.25, 0.02);
      break;
    case 'sofa':
      m.slot = 'fabric';
      m.color = cloth;
      m.box(placed(0, 0.05, 0.05), w / 2 - 0.15, 0.4, d / 2 - 0.05);
      m.box(placed(0, 0.05, -d / 2 + 0.12), w / 2, 0.85, 0.12);
      m.box(placed(-w / 2 + 0.12, 0.05, 0.05), 0.12, 0.6, d / 2 - 0.05);
      m.box(placed(w / 2 - 0.12, 0.05, 0.05), 0.12, 0.6, d / 2 - 0.05);
      m.slot = 'wood';
      m.color = wood;
      m.box(placed(0, 0, 0), w / 2, 0.05, d / 2);
      break;
    case 'shelf':
      m.box(placed(-w / 2 + 0.02, 0, 0), 0.02, 1.8, d / 2);
      m.box(placed(w / 2 - 0.02, 0, 0), 0.02, 1.8, d / 2);
      for (let k = 0; k < 5; k++) m.box(placed(0, 0.05 + k * 0.42, 0), w / 2 - 0.04, 0.025, d / 2, true);
      m.slot = 'fabric';
      for (let k = 0; k < 4; k++) {
        let x = -w / 2 + 0.1;
        while (x < w / 2 - 0.15) {
          const bw = 0.04 + rng.float() * 0.05;
          const bh = 0.22 + rng.float() * 0.12;
          m.color = rng.pick([
            [160, 60, 50],
            [50, 90, 140],
            [200, 170, 80],
            [70, 120, 80],
          ] as Rgb[]);
          m.box(placed(x + bw / 2, 0.075 + k * 0.42, 0), bw / 2, bh, d / 2 - 0.05, true);
          x += bw + 0.005 + rng.float() * 0.05;
        }
      }
      break;
    case 'counter':
      m.box(placed(0, 0, 0), w / 2, 0.88, d / 2);
      m.slot = 'rock';
      m.color = [210, 208, 202];
      m.box(placed(0, 0.88, 0.02), w / 2 + 0.02, 0.04, d / 2 + 0.02, true);
      break;
    case 'lamp':
      m.slot = 'metal';
      m.color = [60, 60, 64];
      m.tube(placed(0, 0, 0), 0.15, 0.12, 0.04, 10);
      m.tube(placed(0, 0.04, 0), 0.015, 0.015, 1.4, 6);
      m.slot = 'fabric';
      m.color = [240, 228, 200];
      m.tube(placed(0, 1.3, 0), 0.2, 0.12, 0.3, 12);
      break;
    case 'rug':
      m.slot = 'fabric';
      m.color = cloth;
      m.box(placed(0, 0, 0), w / 2, 0.012, d / 2);
      break;
    case 'pot':
      m.slot = 'rock';
      m.color = [176, 100, 70];
      m.tube(placed(0, 0, 0), 0.16, 0.22, 0.4, 10);
      m.slot = 'leaf';
      m.color = [70, 120, 60];
      m.blob([0, 0.75, 0], 0.3, 1, 1.2, () => 1, -0.33);
      break;
  }
  return m.build();
}

export interface Placement {
  kind: Furniture;
  x: number;
  z: number;
  /** Rotation around y, in radians (0: back towards -z). */
  rot: number;
}

const WANTS: Record<RoomKind, Furniture[]> = {
  living: ['sofa', 'shelf', 'lamp', 'pot', 'shelf'],
  bedroom: ['bed', 'wardrobe', 'lamp', 'pot'],
  kitchen: ['counter', 'shelf', 'pot'],
  bathroom: ['shelf', 'pot'],
};

/** Places furniture along the walls of each room, away from doors; tables in the middle. */
export function furnish(plan: Plan, rng: Rng, density: number): Placement[] {
  const out: Placement[] = [];
  const boxes: [number, number, number, number][] = [];
  const clear = (x0: number, z0: number, x1: number, z1: number): boolean =>
    !boxes.some((b) => x0 < b[2] && x1 > b[0] && z0 < b[3] && z1 > b[1]) && !plan.doors.some(([dx, dz]) => dx > x0 - 0.9 && dx < x1 + 0.9 && dz > z0 - 0.9 && dz < z1 + 0.9);
  const put = (kind: Furniture, x: number, z: number, rot: number): boolean => {
    const [w, d] = FOOTPRINT[kind];
    const turned = Math.abs(Math.sin(rot)) > 0.5;
    const hx = (turned ? d : w) / 2;
    const hz = (turned ? w : d) / 2;
    if (kind !== 'rug' && !clear(x - hx, z - hz, x + hx, z + hz)) return false;
    if (kind !== 'rug') boxes.push([x - hx, z - hz, x + hx, z + hz]);
    out.push({ kind, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, rot });
    return true;
  };
  const gap = WALL_THICK / 2 + 0.02;
  for (const room of plan.rooms) {
    const want = WANTS[room.kind].slice(0, Math.max(1, Math.round(WANTS[room.kind].length * Math.min(1, density + 0.3))));
    // Centre furniture first.
    const cx = (room.x0 + room.x1) / 2;
    const cz = (room.z0 + room.z1) / 2;
    if (room.kind === 'living' || room.kind === 'kitchen') {
      if (room.kind === 'living') put('rug', cx, cz, 0);
      if (put('table', cx, cz, 0)) {
        put('chair', cx - 0.35, cz + 0.65, Math.PI);
        put('chair', cx + 0.35, cz + 0.65, Math.PI);
        put('chair', cx - 0.35, cz - 0.65, 0);
        put('chair', cx + 0.35, cz - 0.65, 0);
      }
    }
    for (const kind of want) {
      const [w, d] = FOOTPRINT[kind];
      // Try each wall: back against it, facing into the room.
      const spots: [number, number, number][] = [];
      for (let t = 0.1; t <= 0.9; t += 0.2) {
        spots.push([room.x0 + (room.x1 - room.x0) * t, room.z0 + gap + d / 2, 0]);
        spots.push([room.x0 + (room.x1 - room.x0) * t, room.z1 - gap - d / 2, Math.PI]);
        spots.push([room.x0 + gap + d / 2, room.z0 + (room.z1 - room.z0) * t, Math.PI / 2]);
        spots.push([room.x1 - gap - d / 2, room.z0 + (room.z1 - room.z0) * t, -Math.PI / 2]);
      }
      const order = rng.shuffled(spots);
      for (const [x, z, rot] of order) {
        const turned = Math.abs(Math.sin(rot)) > 0.5;
        const hx = (turned ? d : w) / 2;
        const hz = (turned ? w : d) / 2;
        if (x - hx < room.x0 + gap || x + hx > room.x1 - gap || z - hz < room.z0 + gap || z + hz > room.z1 - gap) continue;
        if (put(kind, x, z, rot)) break;
      }
    }
  }
  return out;
}
