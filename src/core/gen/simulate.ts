/**
 * Pattern simulations on a torus (edges wrap, so results tile):
 * - Gray–Scott reaction–diffusion (Turing patterns: spots, stripes, mazes);
 * - cellular automata (cave-like blobs for moss, rust, stains).
 * Iteration counts are fixed by the caller, never by the device, so the
 * same seed gives the same pattern everywhere.
 */
import type { Rng } from '../rng/rng.ts';
import type { Grid, RowHook } from './tile.ts';

function neighbours(n: number): { prev: Int32Array; next: Int32Array } {
  const prev = new Int32Array(n);
  const next = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    prev[i] = (i - 1 + n) % n;
    next[i] = (i + 1) % n;
  }
  return { prev, next };
}

export interface ReactionDiffusionSpec {
  /** Side of the simulation grid (cells). */
  grid: number;
  /** Feed rate f. */
  feed: number;
  /** Kill rate k. */
  kill: number;
  /** Number of steps (fixed: same steps, same pattern). */
  iterations: number;
  /** Distance between the initial drops of the second chemical (cells). */
  spacing: number;
}

/**
 * Feed and kill rates measured for Clap (see the tests): from drops 20 cells
 * apart, spots and stripes cover the tile within 2000 steps. Drops closer
 * than that collide and wipe each other out.
 */
export const TURING = {
  spots: { feed: 0.03, kill: 0.062 },
  stripes: { feed: 0.029, kill: 0.057 },
} as const;

export const TURING_SPACING = 20;

/**
 * Gray–Scott model with Da = 1, Db = 0.5, dt = 1 and a 3×3 Laplacian
 * (centre −1, sides 0.2, corners 0.05). Returns the concentration of B.
 * `hook(step, steps)` is called every 64 steps.
 */
export function reactionDiffusion(rng: Rng, spec: ReactionDiffusionSpec, hook?: RowHook): Grid {
  const n = Math.max(8, Math.floor(spec.grid));
  const cells = n * n;
  let a = new Float32Array(cells).fill(1);
  let b = new Float32Array(cells);
  let a2 = new Float32Array(cells);
  let b2 = new Float32Array(cells);
  // One drop per cell of a jittered grid: drops never merge, so the
  // pattern fills the tile quickly and evenly.
  const per = Math.max(1, Math.floor(n / Math.max(3, spec.spacing)));
  const cell = n / per;
  for (let d = 0; d < per * per; d++) {
    const cx = Math.floor((d % per) * cell + rng.float() * (cell - 5)) % n;
    const cy = Math.floor(Math.floor(d / per) * cell + rng.float() * (cell - 5)) % n;
    for (let oy = -2; oy <= 2; oy++) {
      for (let ox = -2; ox <= 2; ox++) {
        const i = ((cy + oy + n) % n) * n + ((cx + ox + n) % n);
        b[i] = 1;
        a[i] = 0.5;
      }
    }
  }
  const { prev, next } = neighbours(n);
  const f = spec.feed;
  const kf = spec.kill + spec.feed;
  for (let step = 0; step < spec.iterations; step++) {
    if ((step & 63) === 0) hook?.(step, spec.iterations);
    for (let y = 0; y < n; y++) {
      const r = y * n;
      const ru = (prev[y] as number) * n;
      const rd = (next[y] as number) * n;
      for (let x = 0; x < n; x++) {
        const xl = prev[x] as number;
        const xr = next[x] as number;
        const i = r + x;
        const av = a[i] as number;
        const bv = b[i] as number;
        const lapA =
          0.2 * ((a[r + xl] as number) + (a[r + xr] as number) + (a[ru + x] as number) + (a[rd + x] as number)) +
          0.05 * ((a[ru + xl] as number) + (a[ru + xr] as number) + (a[rd + xl] as number) + (a[rd + xr] as number)) -
          av;
        const lapB =
          0.2 * ((b[r + xl] as number) + (b[r + xr] as number) + (b[ru + x] as number) + (b[rd + x] as number)) +
          0.05 * ((b[ru + xl] as number) + (b[ru + xr] as number) + (b[rd + xl] as number) + (b[rd + xr] as number)) -
          bv;
        const abb = av * bv * bv;
        const na = av + lapA - abb + f * (1 - av);
        const nb = bv + 0.5 * lapB + abb - kf * bv;
        a2[i] = na < 0 ? 0 : na > 1 ? 1 : na;
        b2[i] = nb < 0 ? 0 : nb > 1 ? 1 : nb;
      }
    }
    [a, a2] = [a2, a];
    [b, b2] = [b2, b];
  }
  return { size: n, data: b };
}

export interface CellularSpec {
  grid: number;
  /** Initial share of live cells, in [0, 1]. */
  fill: number;
  steps: number;
  /** A dead cell comes alive with at least this many live neighbours (of 8). */
  birth: number;
  /** A live cell stays alive with at least this many live neighbours. */
  survive: number;
}

/** Moore-neighbourhood automaton on a torus; returns 0 or 1 per cell. */
export function cellularAutomaton(rng: Rng, spec: CellularSpec): Grid {
  const n = Math.max(4, Math.floor(spec.grid));
  let cur = new Uint8Array(n * n);
  let nxt = new Uint8Array(n * n);
  for (let i = 0; i < cur.length; i++) cur[i] = rng.float() < spec.fill ? 1 : 0;
  const { prev, next } = neighbours(n);
  for (let s = 0; s < spec.steps; s++) {
    for (let y = 0; y < n; y++) {
      const r = y * n;
      const ru = (prev[y] as number) * n;
      const rd = (next[y] as number) * n;
      for (let x = 0; x < n; x++) {
        const xl = prev[x] as number;
        const xr = next[x] as number;
        const live =
          (cur[ru + xl] as number) + (cur[ru + x] as number) + (cur[ru + xr] as number) +
          (cur[r + xl] as number) + (cur[r + xr] as number) +
          (cur[rd + xl] as number) + (cur[rd + x] as number) + (cur[rd + xr] as number);
        nxt[r + x] = cur[r + x] ? (live >= spec.survive ? 1 : 0) : live >= spec.birth ? 1 : 0;
      }
    }
    [cur, nxt] = [nxt, cur];
  }
  return { size: n, data: Float32Array.from(cur) };
}
