/**
 * Erosion of a height grid (SPEC § 5.3), written for Clap.
 *
 * Hydraulic: water droplets fall at random places, run downhill with some
 * inertia, pick up soil where they speed up (capacity grows with slope,
 * speed and water) and drop it where they slow down or when they carry too
 * much; they evaporate as they go. This carves valleys and leaves deposits
 * at their feet. The number of droplets is fixed by the caller (quality).
 *
 * Thermal: material slides from a cell to lower neighbours while the slope
 * is steeper than the angle of repose, which softens cliffs and fills pits.
 *
 * Heights are in metres; `cell` is the size of a grid cell in metres.
 */
import type { Rng } from '../../rng/rng.ts';

export interface HeightGrid {
  /** Cells per side. */
  n: number;
  /** Size of a cell in metres. */
  cell: number;
  /** n × n heights in metres, row by row (z then x). */
  h: Float32Array;
}

export interface DropletOptions {
  droplets: number;
  /** 0..1: how much a droplet keeps its direction. */
  inertia?: number;
  /** Sediment carried per unit of slope, speed and water. */
  capacity?: number;
  /** Share of the excess dropped per step. */
  deposit?: number;
  /** Share of the free capacity taken per step. */
  erode?: number;
  /** Water lost per step. */
  evaporate?: number;
  /** Steps a droplet lives. */
  lifetime?: number;
  /** Radius (in cells) of the brush that removes soil. */
  radius?: number;
  /** Vertical range of the terrain in metres: droplets work on heights divided by it. */
  range: number;
  /** Called every 256 droplets with (done, total). */
  hook?: (done: number, total: number) => void;
}

/** Height and gradient at a fractional cell position (bilinear). */
function heightAndGradient(g: HeightGrid, x: number, z: number): [number, number, number] {
  const { n, h } = g;
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const u = x - ix;
  const v = z - iz;
  const i = iz * n + ix;
  const h00 = h[i] as number;
  const h10 = h[i + 1] as number;
  const h01 = h[i + n] as number;
  const h11 = h[i + n + 1] as number;
  const gx = (h10 - h00) * (1 - v) + (h11 - h01) * v;
  const gz = (h01 - h00) * (1 - u) + (h11 - h10) * u;
  const height = h00 * (1 - u) * (1 - v) + h10 * u * (1 - v) + h01 * (1 - u) * v + h11 * u * v;
  return [height, gx, gz];
}

/** Precomputed brush: offsets and weights (summing to 1) within `radius` cells. */
function brush(radius: number): { dx: Int32Array; dz: Int32Array; w: Float32Array } {
  const dx: number[] = [];
  const dz: number[] = [];
  const w: number[] = [];
  const r = Math.max(1, Math.round(radius));
  let total = 0;
  for (let z = -r; z <= r; z++) {
    for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, z);
      if (d <= r) {
        const weight = 1 - d / (r + 1);
        dx.push(x);
        dz.push(z);
        w.push(weight);
        total += weight;
      }
    }
  }
  return { dx: Int32Array.from(dx), dz: Int32Array.from(dz), w: Float32Array.from(w, (x) => x / total) };
}

/**
 * Runs `droplets` droplets. Returns how much water passed over each cell
 * (normalised to [0, 1]), used for moisture and riverbeds.
 */
export function hydraulicErosion(g: HeightGrid, rng: Rng, o: DropletOptions): Float32Array<ArrayBuffer> {
  const { n, h } = g;
  const inertia = o.inertia ?? 0.3;
  const capacityK = o.capacity ?? 4;
  const depositK = o.deposit ?? 0.3;
  const erodeK = o.erode ?? 0.3;
  const evaporate = o.evaporate ?? 0.02;
  const lifetime = o.lifetime ?? 40;
  const minCapacity = 0.01;
  const gravity = 4;
  const b = brush(o.radius ?? 2);
  const flow = new Float32Array(n * n);
  // Heights are divided by the relief, so the same settings suit a dune
  // field and a mountain range; the cell size does not matter.
  const k = 1 / Math.max(1e-6, o.range);
  for (let d = 0; d < o.droplets; d++) {
    if ((d & 255) === 0) o.hook?.(d, o.droplets);
    let x = 1 + rng.float() * (n - 3);
    let z = 1 + rng.float() * (n - 3);
    let dirX = 0;
    let dirZ = 0;
    let speed = 1;
    let water = 1;
    let sediment = 0;
    for (let step = 0; step < lifetime; step++) {
      const ix = Math.floor(x);
      const iz = Math.floor(z);
      const u = x - ix;
      const v = z - iz;
      const [hOld, gx, gz] = heightAndGradient(g, x, z);
      dirX = dirX * inertia - gx * (1 - inertia);
      dirZ = dirZ * inertia - gz * (1 - inertia);
      const len = Math.hypot(dirX, dirZ);
      if (len < 1e-9) {
        // Flat: a random direction, so the droplet does not stall.
        const a = rng.float() * Math.PI * 2;
        dirX = Math.cos(a);
        dirZ = Math.sin(a);
      } else {
        dirX /= len;
        dirZ /= len;
      }
      x += dirX;
      z += dirZ;
      if (x < 1 || x >= n - 2 || z < 1 || z >= n - 2) break;
      flow[iz * n + ix] = (flow[iz * n + ix] as number) + water;
      const hNew = heightAndGradient(g, x, z)[0];
      const dh = (hNew - hOld) * k;
      const capacity = Math.max(-dh * speed * water * capacityK, minCapacity);
      const i = iz * n + ix;
      if (sediment > capacity || dh > 0) {
        // Uphill: fill the pit behind, at most up to the new height.
        const amount = dh > 0 ? Math.min(dh, sediment) : (sediment - capacity) * depositK;
        sediment -= amount;
        const m = amount / k;
        h[i] = (h[i] as number) + m * (1 - u) * (1 - v);
        h[i + 1] = (h[i + 1] as number) + m * u * (1 - v);
        h[i + n] = (h[i + n] as number) + m * (1 - u) * v;
        h[i + n + 1] = (h[i + n + 1] as number) + m * u * v;
      } else {
        // Never dig deeper than the drop, so no spikes or holes appear.
        const amount = Math.min((capacity - sediment) * erodeK, -dh);
        let taken = 0;
        for (let t = 0; t < b.w.length; t++) {
          const cx = ix + (b.dx[t] as number);
          const cz = iz + (b.dz[t] as number);
          if (cx < 0 || cz < 0 || cx >= n || cz >= n) continue;
          const j = cz * n + cx;
          const take = (amount * (b.w[t] as number)) / k;
          h[j] = (h[j] as number) - take;
          taken += take * k;
        }
        sediment += taken;
      }
      speed = Math.sqrt(Math.max(0, speed * speed - dh * gravity));
      water *= 1 - evaporate;
      if (water < 0.01) break;
    }
  }
  o.hook?.(o.droplets, o.droplets);
  let max = 0;
  for (const f of flow) if (f > max) max = f;
  if (max > 0) for (let i = 0; i < flow.length; i++) flow[i] = Math.sqrt((flow[i] as number) / max);
  return flow;
}

/**
 * Thermal erosion: `iterations` passes moving half of the excess over the
 * angle of repose (tangent `talus`) to the lowest of the 4 neighbours.
 */
export function thermalErosion(g: HeightGrid, iterations: number, talus: number): void {
  const { n, h, cell } = g;
  const limit = talus * cell;
  const delta = new Float32Array(n * n);
  for (let it = 0; it < iterations; it++) {
    delta.fill(0);
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const i = z * n + x;
        const hi = h[i] as number;
        let lowest = -1;
        let drop = limit;
        if (x > 0 && hi - (h[i - 1] as number) > drop) {
          drop = hi - (h[i - 1] as number);
          lowest = i - 1;
        }
        if (x < n - 1 && hi - (h[i + 1] as number) > drop) {
          drop = hi - (h[i + 1] as number);
          lowest = i + 1;
        }
        if (z > 0 && hi - (h[i - n] as number) > drop) {
          drop = hi - (h[i - n] as number);
          lowest = i - n;
        }
        if (z < n - 1 && hi - (h[i + n] as number) > drop) {
          drop = hi - (h[i + n] as number);
          lowest = i + n;
        }
        if (lowest >= 0) {
          const move = (drop - limit) * 0.25;
          delta[i] = (delta[i] as number) - move;
          delta[lowest] = (delta[lowest] as number) + move;
        }
      }
    }
    for (let i = 0; i < h.length; i++) h[i] = (h[i] as number) + (delta[i] as number);
  }
}
