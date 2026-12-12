/**
 * PCG32 (PCG-XSH-RR 64/32), written for Clap from M. E. O'Neill's paper
 * "PCG: A Family of Simple Fast Space-Efficient Statistically Good
 * Algorithms for Random Number Generation" (2014).
 * The 64-bit state is kept as two unsigned 32-bit halves (no BigInt).
 */

const MUL_HI = 0x5851f42d;
const MUL_LO = 0x4c957f2d; // 6364136223846793005

/** Low 64 bits of a 32 × 32 bit product, as [hi, lo]. */
function mul32(a: number, b: number): [number, number] {
  const a0 = a & 0xffff;
  const a1 = a >>> 16;
  const b0 = b & 0xffff;
  const b1 = b >>> 16;
  const p00 = a0 * b0;
  const p01 = a0 * b1;
  const p10 = a1 * b0;
  const p11 = a1 * b1;
  const mid = (p00 >>> 16) + (p01 & 0xffff) + (p10 & 0xffff);
  const lo = (((mid & 0xffff) << 16) | (p00 & 0xffff)) >>> 0;
  const hi = (p11 + (p01 >>> 16) + (p10 >>> 16) + (mid >>> 16)) >>> 0;
  return [hi, lo];
}

export class Pcg32 {
  private hi = 0;
  private lo = 0;
  private readonly incHi: number;
  private readonly incLo: number;

  /** Same as pcg32_srandom_r(initstate, initseq), with 64-bit values given as halves. */
  constructor(stateHi: number, stateLo: number, seqHi: number, seqLo: number) {
    // inc = (initseq << 1) | 1
    this.incHi = ((seqHi << 1) | (seqLo >>> 31)) >>> 0;
    this.incLo = ((seqLo << 1) | 1) >>> 0;
    this.step();
    this.add(stateHi >>> 0, stateLo >>> 0);
    this.step();
  }

  private add(hi: number, lo: number): void {
    const sum = this.lo + lo;
    this.lo = sum >>> 0;
    this.hi = (this.hi + hi + (sum > 0xffffffff ? 1 : 0)) >>> 0;
  }

  private step(): void {
    // state = state * MUL + inc  (mod 2^64)
    const [pHi, pLo] = mul32(this.lo, MUL_LO);
    const hi = (pHi + Math.imul(this.hi, MUL_LO) + Math.imul(this.lo, MUL_HI)) >>> 0;
    this.hi = hi;
    this.lo = pLo;
    this.add(this.incHi, this.incLo);
  }

  /** Next unsigned 32-bit value. */
  nextU32(): number {
    const hi = this.hi;
    const lo = this.lo;
    this.step();
    // xorshifted = ((old >> 18) ^ old) >> 27, truncated to 32 bits
    const sHi = hi >>> 18;
    const sLo = ((lo >>> 18) | (hi << 14)) >>> 0;
    const xHi = hi ^ sHi;
    const xLo = lo ^ sLo;
    const xorshifted = ((xLo >>> 27) | (xHi << 5)) >>> 0;
    const rot = hi >>> 27;
    return ((xorshifted >>> rot) | (xorshifted << ((32 - rot) & 31))) >>> 0;
  }
}
