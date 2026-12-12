/** Organic materials: wood, bark, skin, scales, fur. */
import type { ModuleDef } from '../../core/engine/contract.ts';
import { derive, hash2 } from '../../core/hash/fmix.ts';
import { colorMap, linearFromHex, mixRgb } from '../../core/gen/maps.ts';
import { clamp01, sample, smoothstep, tileFbm, tileVoronoi, wrapIndex, type Grid } from '../../core/gen/tile.ts';
import type { Schema } from '../../core/settings/schema.ts';
import { baseFields, blobMask, finish, roughnessFrom, stage, turingMask, unit, type TuringKind } from './common.ts';

const size = (r: string): number => Number(r);

const PATTERNS = [
  { value: 'none', label: 'Aucun' },
  { value: 'spots', label: 'Taches' },
  { value: 'stripes', label: 'Rayures' },
] as const;

/** A Turing mask, or null for "none". */
function pattern(ctx: Parameters<ModuleDef['run']>[1], kind: string, motifs: number, n: number): Grid | null {
  return kind === 'none' ? null : turingMask(ctx, kind as TuringKind, motifs, n, 0, 0.45);
}

/* ---------- wood ---------- */

export const woodSchema = {
  ...baseFields({ colorA: '#5e3a1d', colorB: '#b27d48', scale: 4, roughness: 0.6, relief: 0.5, scaleLabel: 'Finesse du fil' }),
  planks: { type: 'integer', label: 'Planches', help: '0 : bois brut, sans planches.', default: 4, min: 0, max: 12 },
  rings: { type: 'integer', label: 'Cernes', default: 10, min: 2, max: 40 },
  warp: { type: 'number', label: 'Ondulation des cernes', default: 0.5, min: 0, max: 1, step: 0.05 },
} as const satisfies Schema;

export const wood: ModuleDef<typeof woodSchema> = {
  id: 'texture.wood',
  version: 1,
  label: 'Bois',
  settings: woodSchema,
  presets: {
    floor: { label: 'Parquet', values: { planks: 5, rings: 8 } },
    oak: { label: 'Chêne brut', values: { planks: 0, rings: 16, warp: 0.7, colorA: '#4e3522', colorB: '#a3825c' } },
    pale: { label: 'Bois clair', values: { planks: 3, colorA: '#a7794a', colorB: '#e3c69a', roughness: 0.5 } },
  },
  inputs: {},
  output: 'texture',
  run({ seed, settings: s }, ctx) {
    const n = size(s.resolution);
    const warp = tileFbm(derive(seed, 'warp'), { size: n, cells: 2, cellsY: 3, octaves: 3 });
    const fibre = tileFbm(derive(seed, 'fibre'), { size: n, cells: s.scale, cellsY: s.scale * 24, octaves: Math.min(4, s.detail) });
    const blotch = tileFbm(derive(seed, 'blotch'), { size: n, cells: 3, octaves: s.detail });
    const planks = s.planks;
    const ringV = new Float32Array(n * n);
    const fib = new Float32Array(n * n);
    const tint = new Float32Array(n * n);
    const grooves = new Float32Array(n * n);
    let i = 0;
    const height = sample(
      n,
      (u, v) => {
        let offset = 0;
        let groove = 0;
        let plankTint = 0.5;
        if (planks > 0) {
          // Half a plank of offset: the tile's edge runs through a plank,
          // not along a joint.
          const pv = v * planks + 0.5;
          const p = Math.floor(pv);
          const pid = wrapIndex(p, planks);
          const h = hash2(seed, pid, 7);
          offset = unit(h) * 10;
          plankTint = unit(hash2(seed, pid, 11));
          const e = Math.min(pv - p, 1 - (pv - p));
          // Plank end: one joint per plank, at its own place along u.
          const joint = unit(hash2(seed, pid, 13));
          const du = Math.abs(u - joint);
          const ju = Math.min(du, 1 - du);
          groove = Math.max(1 - smoothstep(0, 0.012 * planks, e), 1 - smoothstep(0, 0.004, ju));
          if (ju < 0.004) plankTint = unit(hash2(seed, pid, 17));
        }
        const coord = v * s.rings + offset + warp(u, v) * s.warp * 3;
        const t = coord - Math.floor(coord);
        // Earlywood is light and wide, latewood dark and thin.
        const ring = smoothstep(0.55, 0.95, t) * (1 - smoothstep(0.95, 1, t));
        const f = fibre(u, v);
        ringV[i] = ring;
        fib[i] = f;
        tint[i] = plankTint + 0.2 * blotch(u, v);
        grooves[i] = groove;
        i++;
        return clamp01(0.55 + 0.08 * f - 0.06 * ring - 0.45 * groove);
      },
      stage(ctx, 0, 0.6),
    );
    const a = linearFromHex(s.colorA);
    const b = linearFromHex(s.colorB);
    const albedo = colorMap(
      n,
      (k) => {
        const c = mixRgb(b, a, clamp01(0.7 * (ringV[k] as number) + 0.25 * ((fib[k] as number) * 0.5 + 0.5)));
        const m = 0.8 + 0.35 * (tint[k] as number);
        const g = m * (1 - 0.55 * (grooves[k] as number));
        return [c[0] * g, c[1] * g, c[2] * g];
      },
      stage(ctx, 0.6, 0.85),
    );
    const roughness = roughnessFrom(s.roughness, n, (k) => 0.15 * (ringV[k] as number) + 0.05 * (fib[k] as number));
    return finish({ material: 'wood', height, albedo, roughness, metalness: 0, relief: s.relief }, ctx);
  },
};

/* ---------- bark ---------- */

export const barkSchema = {
  ...baseFields({ colorA: '#3a2b20', colorB: '#6f5c4a', scale: 8, roughness: 0.9, relief: 1.3, scaleLabel: 'Nombre de sillons' }),
  depth: { type: 'number', label: 'Profondeur des sillons', default: 0.6, min: 0, max: 1, step: 0.05 },
  moss: { type: 'number', label: 'Mousse', default: 0.25, min: 0, max: 1, step: 0.05 },
  mossColor: { type: 'color', label: 'Couleur de la mousse', default: '#4d6a28' },
} as const satisfies Schema;

export const bark: ModuleDef<typeof barkSchema> = {
  id: 'texture.bark',
  version: 1,
  label: 'Écorce',
  settings: barkSchema,
  presets: {
    oak: { label: 'Chêne', values: { scale: 8, depth: 0.7, moss: 0.3 } },
    pine: { label: 'Pin', values: { scale: 5, depth: 0.5, moss: 0.05, colorA: '#4a2a1c', colorB: '#8c5a3c' } },
    birch: { label: 'Bouleau', values: { scale: 12, depth: 0.2, moss: 0, colorA: '#2b2622', colorB: '#d9d4c8', roughness: 0.7 } },
  },
  inputs: {},
  output: 'texture',
  run({ seed, settings: s }, ctx) {
    const n = size(s.resolution);
    // Plates elongated along the trunk (v).
    const plates = tileVoronoi(derive(seed, 'plates'), s.scale, Math.max(1, Math.round(s.scale / 3)), 0.9);
    const fibre = tileFbm(derive(seed, 'fibre'), { size: n, cells: s.scale * 6, cellsY: Math.max(1, s.scale), octaves: s.detail });
    const fb = tileFbm(derive(seed, 'bumps'), { size: n, cells: s.scale, octaves: s.detail });
    const blobs = s.moss > 0 ? blobMask(ctx, 'moss', s.moss, 96, n) : null;
    ctx.progress(0.2);
    const furrow = new Float32Array(n * n);
    const noise = new Float32Array(n * n);
    let i = 0;
    const height = sample(
      n,
      (u, v) => {
        const p = plates(u, v);
        const edge = p.f2 - p.f1;
        const fu = 1 - smoothstep(0, 0.1 + 0.25 * s.depth, edge);
        const f = fibre(u, v);
        furrow[i] = fu;
        noise[i] = f;
        i++;
        return clamp01(0.6 - fu * (0.2 + 0.4 * s.depth) + 0.12 * f + 0.1 * fb(u, v));
      },
      stage(ctx, 0.2, 0.6),
    );
    const a = linearFromHex(s.colorA);
    const b = linearFromHex(s.colorB);
    const m = linearFromHex(s.mossColor);
    const mossAt = new Float32Array(n * n);
    if (blobs) {
      for (let k = 0; k < mossAt.length; k++) {
        // Moss grows first in the furrows.
        const level = (blobs.data[k] as number) * 0.7 + (furrow[k] as number) * 0.4;
        mossAt[k] = smoothstep(0.95 - s.moss * 0.6, 1.1 - s.moss * 0.6, level);
      }
    }
    const albedo = colorMap(
      n,
      (k) => {
        const c = mixRgb(b, a, clamp01((furrow[k] as number) * 0.8 + 0.2 * (noise[k] as number) + 0.1));
        return mixRgb(c, m, mossAt[k] as number);
      },
      stage(ctx, 0.6, 0.85),
    );
    const roughness = roughnessFrom(s.roughness, n, (k) => 0.05 * (noise[k] as number) + 0.05 * (mossAt[k] as number));
    return finish({ material: 'bark', height, albedo, roughness, metalness: 0, relief: s.relief }, ctx);
  },
};

/* ---------- skin ---------- */

export const skinSchema = {
  ...baseFields({ colorA: '#8d4f3a', colorB: '#d19a76', scale: 4, roughness: 0.5, relief: 0.4, colorALabel: 'Couleur des taches', colorBLabel: 'Couleur de la peau' }),
  pores: { type: 'number', label: 'Pores', default: 0.5, min: 0, max: 1, step: 0.05 },
  wrinkles: { type: 'number', label: 'Rides', default: 0.3, min: 0, max: 1, step: 0.05 },
  pattern: { type: 'choice', label: 'Motif (réaction-diffusion)', default: 'none', options: PATTERNS },
  freckles: { type: 'number', label: 'Taches de rousseur', default: 0.2, min: 0, max: 1, step: 0.05 },
} as const satisfies Schema;

export const skin: ModuleDef<typeof skinSchema> = {
  id: 'texture.skin',
  version: 1,
  label: 'Peau',
  settings: skinSchema,
  presets: {
    human: { label: 'Peau humaine', values: { pattern: 'none', freckles: 0.2 } },
    frog: { label: 'Grenouille', values: { pattern: 'spots', colorA: '#1f3a1a', colorB: '#6fae3c', roughness: 0.25, pores: 0.2, freckles: 0 } },
    old: { label: 'Peau ridée', values: { wrinkles: 0.9, pores: 0.7, colorB: '#b98a6b' } },
  },
  inputs: {},
  output: 'texture',
  run({ seed, settings: s }, ctx) {
    const n = size(s.resolution);
    const mask = pattern(ctx, s.pattern, s.scale * 3, n);
    const pores = tileVoronoi(derive(seed, 'pores'), s.scale * 24, s.scale * 24, 1);
    const freckles = tileVoronoi(derive(seed, 'freckles'), s.scale * 10, s.scale * 10, 1);
    const wrinkles = tileFbm(derive(seed, 'wrinkles'), { size: n, cells: s.scale * 2, cellsY: s.scale * 6, octaves: s.detail });
    const blotch = tileFbm(derive(seed, 'blotch'), { size: n, cells: 2, octaves: s.detail });
    const tone = new Float32Array(n * n);
    const spot = new Float32Array(n * n);
    let i = 0;
    const height = sample(
      n,
      (u, v) => {
        const pore = 1 - smoothstep(0.05, 0.3, pores(u, v).f1);
        const w = 1 - Math.abs(wrinkles(u, v));
        const fr = freckles(u, v);
        const freck = unit(fr.id) < s.freckles * 0.6 ? 1 - smoothstep(0.1, 0.3, fr.f1) : 0;
        const m = mask ? (mask.data[i] as number) : 0;
        tone[i] = blotch(u, v);
        spot[i] = Math.max(m, freck * 0.7);
        i++;
        return clamp01(0.55 - pore * 0.25 * s.pores - smoothstep(0.85, 1, w) * 0.3 * s.wrinkles + 0.05 * m);
      },
      stage(ctx, 0.45, 0.7),
    );
    const a = linearFromHex(s.colorA);
    const b = linearFromHex(s.colorB);
    const albedo = colorMap(
      n,
      (k) => {
        const base = b.map((c) => c * (0.9 + 0.15 * (tone[k] as number))) as [number, number, number];
        return mixRgb(base, a, spot[k] as number);
      },
      stage(ctx, 0.7, 0.85),
    );
    const roughness = roughnessFrom(s.roughness, n, (k) => 0.15 * (0.55 - (height.data[k] as number)));
    return finish({ material: 'skin', height, albedo, roughness, metalness: 0, relief: s.relief }, ctx);
  },
};

/* ---------- scales ---------- */

export const scalesSchema = {
  ...baseFields({ colorA: '#24492e', colorB: '#9cc05a', scale: 4, roughness: 0.35, relief: 1.2, colorALabel: 'Couleur du bord', colorBLabel: 'Couleur du centre', scaleLabel: 'Taille des motifs' }),
  rows: { type: 'integer', label: 'Rangées d’écailles', default: 12, min: 2, max: 40, step: 2 },
  pattern: { type: 'choice', label: 'Motif (réaction-diffusion)', default: 'none', options: PATTERNS },
  patternColor: { type: 'color', label: 'Couleur du motif', default: '#1d1d14' },
} as const satisfies Schema;

/** Fish-like scales: row r overlaps row r + 1; returns the visible scale. */
function scaleAt(x: number, y: number, rows: number): { row: number; col: number; d: number; dy: number } {
  const r0 = Math.floor(y);
  const none = { row: 0, col: 0, d: 2, dy: 0 };
  // The upper rows lie on top: the first row (from the top) that covers wins.
  for (let r = r0 - 1; r <= r0 + 1; r++) {
    const off = wrapIndex(r, rows) % 2 === 1 ? 0.5 : 0;
    const c0 = Math.floor(x - off);
    let hit: typeof none | null = null;
    for (let c = c0 - 1; c <= c0 + 1; c++) {
      const cx = c + off + 0.5;
      const dx = x - cx;
      const dy = y - r;
      const d = Math.hypot(dx, dy) / 0.72;
      if (d < 1 && (!hit || d < hit.d)) hit = { row: r, col: c, d, dy };
    }
    if (hit) return hit;
  }
  return none;
}

export const scales: ModuleDef<typeof scalesSchema> = {
  id: 'texture.scales',
  version: 1,
  label: 'Écailles',
  settings: scalesSchema,
  presets: {
    lizard: { label: 'Lézard', values: { rows: 12, pattern: 'none' } },
    snake: { label: 'Serpent', values: { rows: 20, pattern: 'spots', colorA: '#4a3b1d', colorB: '#c2a45c' } },
    fish: { label: 'Poisson', values: { rows: 16, pattern: 'stripes', colorA: '#2b4f73', colorB: '#c9dbe8', roughness: 0.15, patternColor: '#12263a' } },
  },
  inputs: {},
  output: 'texture',
  run({ seed, settings: s }, ctx) {
    const n = size(s.resolution);
    const rows = s.rows;
    const mask = pattern(ctx, s.pattern, s.scale * 2, n);
    const fb = tileFbm(derive(seed, 'speckle'), { size: n, cells: rows * 2, octaves: s.detail });
    const rim = new Float32Array(n * n);
    const tint = new Float32Array(n * n);
    let i = 0;
    const height = sample(
      n,
      (u, v) => {
        const sc = scaleAt(u * rows, v * rows, rows);
        const h = hash2(seed, wrapIndex(sc.col, rows), wrapIndex(sc.row, rows));
        const dome = Math.sqrt(Math.max(0, 1 - sc.d * sc.d));
        const edge = smoothstep(0.6, 1, sc.d);
        rim[i] = edge;
        tint[i] = unit(h) + 0.15 * fb(u, v);
        i++;
        // Each scale rises towards its free (lower) edge.
        return clamp01(0.25 + 0.45 * dome + 0.25 * clamp01(sc.dy + 0.5) - 0.2 * edge);
      },
      stage(ctx, 0.45, 0.7),
    );
    const a = linearFromHex(s.colorA);
    const b = linearFromHex(s.colorB);
    const p = linearFromHex(s.patternColor);
    const albedo = colorMap(
      n,
      (k) => {
        const c = mixRgb(b, a, clamp01((rim[k] as number) * 0.8 + ((tint[k] as number) - 0.5) * 0.3));
        return mask ? mixRgb(c, p, (mask.data[k] as number) * 0.85) : c;
      },
      stage(ctx, 0.7, 0.85),
    );
    const roughness = roughnessFrom(s.roughness, n, (k) => 0.25 * (rim[k] as number));
    return finish({ material: 'scales', height, albedo, roughness, metalness: 0, relief: s.relief }, ctx);
  },
};

/* ---------- fur ---------- */

export const furSchema = {
  ...baseFields({ colorA: '#c98d3f', colorB: '#f0dcb4', scale: 4, roughness: 0.85, relief: 0.9, colorALabel: 'Couleur du pelage', colorBLabel: 'Couleur des pointes', scaleLabel: 'Taille des motifs' }),
  length: { type: 'number', label: 'Longueur des poils', default: 0.5, min: 0, max: 1, step: 0.05 },
  pattern: { type: 'choice', label: 'Motif (réaction-diffusion)', default: 'spots', options: PATTERNS },
  patternColor: { type: 'color', label: 'Couleur du motif', default: '#2a1b10' },
} as const satisfies Schema;

export const fur: ModuleDef<typeof furSchema> = {
  id: 'texture.fur',
  version: 1,
  label: 'Pelage',
  settings: furSchema,
  presets: {
    leopard: { label: 'Taches', values: { pattern: 'spots', colorA: '#c98d3f' } },
    tiger: { label: 'Rayures', values: { pattern: 'stripes', colorA: '#d07a2a', patternColor: '#1a120c' } },
    plain: { label: 'Uni', values: { pattern: 'none', colorA: '#6b5a4a', colorB: '#a8957f' } },
  },
  inputs: {},
  output: 'texture',
  run({ seed, settings: s }, ctx) {
    const n = size(s.resolution);
    const mask = pattern(ctx, s.pattern, s.scale * 2, n);
    // Strands run along v: many motifs across, few along.
    const across = s.scale * 24;
    const along = Math.max(1, Math.round(across * (0.06 + 0.3 * (1 - s.length))));
    const strands = tileFbm(derive(seed, 'strands'), { size: n, cells: across, cellsY: along, octaves: Math.min(4, s.detail) });
    const flow = tileFbm(derive(seed, 'flow'), { size: n, cells: 3, octaves: 3 });
    const clumps = tileVoronoi(derive(seed, 'clumps'), s.scale * 4, s.scale * 4, 1);
    const strand = new Float32Array(n * n);
    let i = 0;
    const height = sample(
      n,
      (u, v) => {
        const w = flow(u, v) * 0.03;
        const st = strands(u + w, v) * 0.5 + 0.5;
        const c = clumps(u, v);
        strand[i] = st;
        i++;
        return clamp01(0.2 + 0.5 * st + 0.25 * (1 - Math.min(1, c.f1)));
      },
      stage(ctx, 0.45, 0.7),
    );
    const a = linearFromHex(s.colorA);
    const b = linearFromHex(s.colorB);
    const p = linearFromHex(s.patternColor);
    const albedo = colorMap(
      n,
      (k) => {
        const st = strand[k] as number;
        const c = mixRgb(a, b, clamp01((st - 0.55) * 1.6));
        const shade = 0.65 + 0.45 * st;
        const base: [number, number, number] = [c[0] * shade, c[1] * shade, c[2] * shade];
        // Strand noise frays the edges of the pattern, like real fur.
        const m = mask ? smoothstep(0.3, 0.7, (mask.data[k] as number) + (st - 0.5) * 0.5) : 0;
        return mixRgb(base, p, m * 0.9);
      },
      stage(ctx, 0.7, 0.85),
    );
    const roughness = roughnessFrom(s.roughness, n, (k) => 0.1 * (0.5 - (strand[k] as number)));
    return finish({ material: 'fur', height, albedo, roughness, metalness: 0, relief: s.relief }, ctx);
  },
};
