/**
 * L-systems (Lindenmayer) for plants, written for Clap (SPEC § 5.3).
 *
 * A word of symbols is rewritten `iterations` times with stochastic rules
 * (the seeded generator picks a right-hand side by weight); a 3D turtle then
 * reads the word:
 *   F  segment forward (a branch piece)     L  leaf cluster
 *   +  -  turn (yaw)    &  ^  pitch down / up    /  \  roll
 *   [  ]  push / pop the turtle             !  thinner branches from here
 * Every other symbol only drives the rewriting.
 */
import type { Rng } from '../../rng/rng.ts';
import { add, cross, normalize, rotate, scale, type Vec3 } from './mesh.ts';

export interface Rule {
  weight: number;
  to: string;
}

export interface LSystem {
  axiom: string;
  rules: Record<string, Rule[]>;
  iterations: number;
}

/** Longest word produced; rewriting stops before going over it. */
export const MAX_WORD = 20_000;

export function expand(system: LSystem, rng: Rng): string {
  let word = system.axiom;
  for (let it = 0; it < system.iterations; it++) {
    let next = '';
    for (const ch of word) {
      const options = system.rules[ch];
      if (!options) {
        next += ch;
        continue;
      }
      let total = 0;
      for (const o of options) total += o.weight;
      let r = rng.float() * total;
      let chosen = options[options.length - 1] as Rule;
      for (const o of options) {
        r -= o.weight;
        if (r < 0) {
          chosen = o;
          break;
        }
      }
      next += chosen.to;
    }
    if (next.length > MAX_WORD) break;
    word = next;
  }
  return word;
}

export interface TurtleParams {
  /** Length of the first segment (metres); each `!` multiplies it by `lengthDecay`. */
  length: number;
  lengthDecay: number;
  /** Radius of the trunk base; each `!` multiplies it by `widthDecay`. */
  width: number;
  widthDecay: number;
  /** Turn angles in radians, with a random spread. */
  yaw: number;
  pitch: number;
  roll: number;
  spread: number;
  /** Bend towards the ground (negative) or the sky (positive) per segment. */
  tropism: number;
}

export interface Segment {
  from: Vec3;
  to: Vec3;
  r0: number;
  r1: number;
  /** Nesting depth (0: trunk). */
  depth: number;
}

export interface Leaf {
  at: Vec3;
  /** Direction of the branch carrying it. */
  dir: Vec3;
  depth: number;
  /** Size factor from the branch level. */
  size: number;
}

interface Turtle {
  pos: Vec3;
  h: Vec3;
  l: Vec3;
  u: Vec3;
  length: number;
  width: number;
  depth: number;
}

/** Reads the word: branch segments and leaves, the base at the origin, growing along +y. */
export function interpret(word: string, p: TurtleParams, rng: Rng): { segments: Segment[]; leaves: Leaf[] } {
  const segments: Segment[] = [];
  const leaves: Leaf[] = [];
  let t: Turtle = { pos: [0, 0, 0], h: [0, 1, 0], l: [1, 0, 0], u: [0, 0, 1], length: p.length, width: p.width, depth: 0 };
  const stack: Turtle[] = [];
  const jitter = (a: number): number => a * (1 + (rng.float() * 2 - 1) * p.spread);
  const turn = (axis: Vec3, a: number): void => {
    t = { ...t, h: normalize(rotate(t.h, axis, a)), l: normalize(rotate(t.l, axis, a)), u: normalize(rotate(t.u, axis, a)) };
  };
  for (const ch of word) {
    switch (ch) {
      case 'F': {
        // Tropism: lean the heading towards ±y a little.
        if (p.tropism !== 0) {
          const bent = normalize(add(t.h, [0, p.tropism, 0]));
          const axis = cross(t.h, bent);
          const s = Math.hypot(axis[0], axis[1], axis[2]);
          if (s > 1e-6) turn(normalize(axis), Math.asin(Math.min(1, s)));
        }
        const to = add(t.pos, scale(t.h, t.length));
        const r1 = t.width * 0.92;
        segments.push({ from: t.pos, to, r0: t.width, r1, depth: t.depth });
        t = { ...t, pos: to, width: r1 };
        break;
      }
      case 'L':
        leaves.push({ at: t.pos, dir: t.h, depth: t.depth, size: t.length / p.length });
        break;
      case '+':
        turn(t.u, jitter(p.yaw));
        break;
      case '-':
        turn(t.u, -jitter(p.yaw));
        break;
      case '&':
        turn(t.l, jitter(p.pitch));
        break;
      case '^':
        turn(t.l, -jitter(p.pitch));
        break;
      case '/':
        turn(t.h, jitter(p.roll));
        break;
      case '\\':
        turn(t.h, -jitter(p.roll));
        break;
      case '!':
        t = { ...t, width: t.width * p.widthDecay, length: t.length * p.lengthDecay };
        break;
      case '[':
        stack.push(t);
        t = { ...t, depth: t.depth + 1 };
        break;
      case ']':
        t = stack.pop() ?? t;
        break;
      default:
        break;
    }
  }
  return { segments, leaves };
}
