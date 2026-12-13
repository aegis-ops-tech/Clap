/**
 * Natural rendering (block 3c): what each quality draws, where grass grows,
 * and how the shadow map follows the camera without shimmering. Pure
 * functions, tested without a GPU.
 */
import type { Quality } from '../../core/gen/env/terrain.ts';

export interface RenderFeatures {
  /** Side of the shadow map in texels (0: no shadows). */
  shadowMap: number;
  /** Largest half side of the square around the view that receives shadows (m); it shrinks as the camera comes closer, for sharper shadows. */
  shadowRange: number;
  /** Ground textures drawn without visible repetition (hex-tiling) and steep slopes without stretching (triplanar). */
  naturalTiling: boolean;
  /** Fine relief of the ground from the layers' normal maps. */
  detailNormals: boolean;
  /** That relief also drawn without repetition and without stretching (twice the texture reads). */
  tiledNormals: boolean;
  /** Light and reflections taken from the sky itself (image-based lighting). */
  skyLight: boolean;
  /** Grass blades around the view (0: none) and the radius they cover (m). */
  grassBlades: number;
  grassRadius: number;
  /** The ground itself casts shadows (dunes, ridges): a large mesh to draw twice, so not on the phone. */
  groundShadows: boolean;
  /** Ambient occlusion (darkened creases), as a screen pass. */
  ambientOcclusion: boolean;
}

export const RENDER: Record<Quality, RenderFeatures> = {
  low: { shadowMap: 0, shadowRange: 0, naturalTiling: false, detailNormals: false, tiledNormals: false, skyLight: false, grassBlades: 0, grassRadius: 0, groundShadows: false, ambientOcclusion: false },
  medium: { shadowMap: 1024, shadowRange: 150, naturalTiling: true, detailNormals: true, tiledNormals: false, skyLight: true, grassBlades: 16_000, grassRadius: 20, groundShadows: false, ambientOcclusion: false },
  high: { shadowMap: 2048, shadowRange: 260, naturalTiling: true, detailNormals: true, tiledNormals: true, skyLight: true, grassBlades: 90_000, grassRadius: 38, groundShadows: true, ambientOcclusion: true },
};


type V3 = [number, number, number];

const norm = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Centre of the shadow map: the point looked at, moved onto the grid of
 * shadow texels as the light sees it. When the camera moves, the shadows
 * then step by whole texels and do not shimmer.
 */
export function shadowCentre(target: V3, lightDir: V3, range: number, mapSize: number): V3 {
  const d = norm(lightDir);
  const helper: V3 = Math.abs(d[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0];
  const right = norm(cross(helper, d));
  const up = cross(d, right);
  const texel = (2 * range) / mapSize;
  const x = Math.round(dot(target, right) / texel) * texel;
  const y = Math.round(dot(target, up) / texel) * texel;
  const z = dot(target, d);
  return [right[0] * x + up[0] * y + d[0] * z, right[1] * x + up[1] * y + d[1] * z, right[2] * x + up[2] * y + d[2] * z];
}

/**
 * Half side of the shadowed square for a camera standing `distance` metres
 * from the point looked at: about what the view covers, between 20 m and
 * the quality's largest range (close up: sharp; from afar: wide).
 */
export function shadowRangeFor(distance: number, max: number): number {
  if (max <= 0) return 0;
  // Steps of 10 %: the map does not change size at every frame of a zoom.
  const r = Math.max(20, distance * 1.1);
  const stepped = Math.round(Math.exp(Math.round(Math.log(r) / Math.log(1.1)) * Math.log(1.1)) * 10) / 10;
  return Math.min(max, Math.max(20, stepped));
}
