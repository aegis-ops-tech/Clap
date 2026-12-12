/**
 * Shared parts of the texture materials (SPEC § 5.2): common settings,
 * progress stages and the final packing into a `texture` resource.
 */
import { throwIfAborted, type ResourceBody, type RunContext } from '../../core/engine/contract.ts';
import { cellularAutomaton, reactionDiffusion, TURING, TURING_SPACING } from '../../core/gen/simulate.ts';
import { blurWrap, normalize01, resizeWrap, smoothstep, type Grid, type RowHook } from '../../core/gen/tile.ts';
import { normalMap, occlusion, ormMap } from '../../core/gen/maps.ts';
import type { Schema } from '../../core/settings/schema.ts';

/** Layout version of the `texture` resource. */
export const TEXTURE_FORMAT = 1;

export const RESOLUTIONS = [
  { value: '256', label: '256 px' },
  { value: '512', label: '512 px' },
  { value: '1024', label: '1024 px' },
  { value: '2048', label: '2048 px' },
] as const;

export type Resolution = (typeof RESOLUTIONS)[number]['value'];

interface BaseDefaults {
  colorA: string;
  colorB: string;
  scale: number;
  roughness: number;
  relief?: number;
  colorALabel?: string;
  colorBLabel?: string;
  scaleLabel?: string;
}

/** Settings every material has; defaults differ per material. */
export function baseFields(d: BaseDefaults) {
  return {
    resolution: {
      type: 'choice',
      label: 'Taille (pixels)',
      help: 'Plus grand : plus net, mais plus long à calculer.',
      default: '512' as Resolution,
      options: RESOLUTIONS,
    },
    scale: { type: 'integer', label: d.scaleLabel ?? 'Nombre de motifs', default: d.scale, min: 1, max: 16 },
    detail: { type: 'integer', label: 'Finesse des détails', default: 5, min: 1, max: 8 },
    relief: { type: 'number', label: 'Relief', default: d.relief ?? 1, min: 0, max: 2, step: 0.05 },
    roughness: { type: 'number', label: 'Rugosité', help: '0 : brillant, 1 : mat.', default: d.roughness, min: 0, max: 1, step: 0.05 },
    colorA: { type: 'color', label: d.colorALabel ?? 'Couleur sombre', default: d.colorA },
    colorB: { type: 'color', label: d.colorBLabel ?? 'Couleur claire', default: d.colorB },
  } as const satisfies Schema;
}

/**
 * Progress over a share [from, to] of the job; also checks cancellation
 * every 8 rows (or steps).
 */
export function stage(ctx: RunContext, from: number, to: number): RowHook {
  return (row, rows) => {
    if ((row & 7) === 0) {
      throwIfAborted(ctx.signal);
      ctx.progress(from + ((to - from) * row) / rows);
    }
  };
}

export interface TextureParts {
  material: string;
  height: Grid;
  albedo: Uint8Array;
  /** Per-texel roughness in [0, 1]. */
  roughness: Float32Array;
  /** Per-texel metalness in [0, 1], or one value for the whole texture. */
  metalness: Float32Array | number;
  /** Relief setting (0 to 2). */
  relief: number;
}

/** Normals, occlusion and packing; the last 15 % of the progress. */
export function finish(parts: TextureParts, ctx: RunContext): ResourceBody {
  const { height, material } = parts;
  const size = height.size;
  // Relief 1 = bumps about 4 % of the tile's width.
  const normal = normalMap(height, parts.relief * 0.04, stage(ctx, 0.85, 0.95));
  throwIfAborted(ctx.signal);
  const blurred = blurWrap(height, Math.max(1, Math.round(size / 128)), 2);
  const ao = occlusion(height, blurred, 0.5 + parts.relief);
  const orm = ormMap(ao, parts.roughness, parts.metalness);
  ctx.progress(1);
  return {
    kind: 'texture',
    format: TEXTURE_FORMAT,
    meta: { width: size, height: size, material, tileable: true, normal: 'opengl', orm: 'occlusion-roughness-metalness' },
    data: { albedo: parts.albedo, normal, height: height.data, orm },
  };
}

/** Clamped per-texel roughness: base ± variation. */
export function roughnessFrom(base: number, size: number, vary: (i: number) => number): Float32Array {
  const out = new Float32Array(size * size);
  for (let i = 0; i < out.length; i++) {
    const r = base + vary(i);
    out[i] = r < 0 ? 0 : r > 1 ? 1 : r;
  }
  return out;
}

/** Hash of an integer to [0, 1). */
export function unit(h: number): number {
  return (h >>> 0) / 4294967296;
}

export type TuringKind = 'spots' | 'stripes';

/** Fixed number of reaction–diffusion steps (SPEC § 5.2: fixed, stable). */
export const TURING_STEPS = 2000;

/**
 * Turing pattern mask in [0, 1] at `size`: simulated on a small torus
 * (about 16 cells per motif, at most 192) then enlarged smoothly.
 */
export function turingMask(ctx: RunContext, kind: TuringKind, motifs: number, size: number, from: number, to: number): Grid {
  const grid = Math.max(64, Math.min(192, Math.round(motifs * 16)));
  const params = kind === 'spots' ? TURING.spots : TURING.stripes;
  const mid = from + (to - from) * 0.8;
  const sim = reactionDiffusion(
    ctx.rng('turing'),
    { grid, feed: params.feed, kill: params.kill, iterations: TURING_STEPS, spacing: TURING_SPACING },
    // Called every 64 steps: report and check cancellation each time.
    (step, steps) => {
      throwIfAborted(ctx.signal);
      ctx.progress(from + ((mid - from) * step) / steps);
    },
  );
  const big = resizeWrap(normalize01(sim), size, stage(ctx, mid, to));
  for (let i = 0; i < big.data.length; i++) big.data[i] = smoothstep(0.35, 0.65, big.data[i] as number);
  return big;
}

/**
 * Blobs from a cellular automaton (moss, rust, stains) in [0, 1] at `size`:
 * `amount` sets how much of the surface they cover.
 */
export function blobMask(ctx: RunContext, label: string, amount: number, grid: number, size: number): Grid {
  const ca = cellularAutomaton(ctx.rng(label), { grid, fill: 0.4 + 0.15 * amount, steps: 5, birth: 5, survive: 4 });
  const big = resizeWrap(blurWrap(ca, 1, 2), size);
  return blurWrap(big, Math.max(1, Math.round(size / 256)), 2);
}
