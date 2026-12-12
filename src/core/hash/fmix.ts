/** Small integer hashes. All results are unsigned 32-bit integers. */

/** MurmurHash3 32-bit finaliser (public domain). */
export function fmix32(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** FNV-1a 32-bit over the UTF-8 bytes of a string. */
export function fnv1a32(text: string): number {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(text)) {
    h ^= b;
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Derives a named sub-seed: derive(seed, "trunk") and derive(seed, "leaves")
 * are independent, and adding a new label never shifts the others.
 */
export function derive(seed: number, label: string): number {
  return fmix32((fmix32(seed >>> 0) ^ Math.imul(fnv1a32(label), 0x9e3779b1)) >>> 0);
}

/** Hash of integer lattice coordinates, used by the noises. */
export function hash2(seed: number, x: number, y: number): number {
  return fmix32((seed ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1)) >>> 0);
}

export function hash3(seed: number, x: number, y: number, z: number): number {
  return fmix32((seed ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x9e3779b1)) >>> 0);
}
