/**
 * Rocks (SPEC § 5.3): icospheres pushed in and out by 3D noise, squashed,
 * with a flat base resting at y = 0. Three levels of detail.
 */
import { gradientNoise3 } from '../../noise/noise.ts';
import type { Rng } from '../../rng/rng.ts';
import { baseRadius, MeshBuilder, topOf, type Mesh, type Rgb } from './mesh.ts';

export interface RockModel {
  lods: [Mesh, Mesh, Mesh];
  height: number;
  /** Radius of the flat base (measured on the mesh). */
  foot: number;
  radius: number;
}

export function makeRock(rng: Rng, size: number): RockModel {
  const noise = gradientNoise3(rng.u32());
  const sharp = gradientNoise3(rng.u32());
  const sy = 0.5 + rng.float() * 0.4;
  const lift = 0.3;
  const grey = 0.85 + rng.float() * 0.3;
  const color: Rgb = [Math.round(140 * grey), Math.round(134 * grey), Math.round(126 * grey)];
  const displace = (d: [number, number, number]): number => 1 + 0.28 * noise(d[0] * 1.4, d[1] * 1.4, d[2] * 1.4) + 0.08 * sharp(d[0] * 4, d[1] * 4, d[2] * 4);
  const build = (detail: number): Mesh => {
    const m = new MeshBuilder();
    m.slot = 'rock';
    m.color = color;
    // Centre lifted, flat cut at y = 0: the rock sits on its base.
    m.blob([0, lift * size, 0], size, detail, sy, displace, -lift * size);
    return m.build();
  };
  const lods: [Mesh, Mesh, Mesh] = [build(3), build(2), build(1)];
  return { lods, height: topOf(lods), foot: baseRadius(lods), radius: size * 1.36 };
}
