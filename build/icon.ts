/**
 * Clap app icon, computed pixel by pixel (no image file in the repository).
 * A clapperboard on a deep violet tile. Deterministic: same size, same bytes.
 */

type Rgba = [number, number, number, number];

export interface IconOptions {
  /** Maskable icons fill the whole square; "any" icons have rounded corners. */
  maskable: boolean;
}

const BG_TOP: Rgba = [0x2b, 0x1f, 0x5c, 255];
const BG_BOTTOM: Rgba = [0x12, 0x10, 0x2e, 255];
const PAPER: Rgba = [0xf6, 0xf2, 0xea, 255];
const INK: Rgba = [0x1a, 0x16, 0x2c, 255];
const ACCENT: Rgba = [0xff, 0xb3, 0x47, 255];

function mix(a: Rgba, b: Rgba, t: number): Rgba {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
}

/** Signed distance to a rounded box centred at (cx, cy), half sizes (hx, hy). */
function roundedBox(x: number, y: number, cx: number, cy: number, hx: number, hy: number, r: number): number {
  const qx = Math.abs(x - cx) - hx + r;
  const qy = Math.abs(y - cy) - hy + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

// Clapper stick: rotated around its lower-left hinge.
const HINGE_X = 0.24;
const HINGE_Y = 0.43;
const ANGLE = (-14 * Math.PI) / 180;
const COS = Math.cos(ANGLE);
const SIN = Math.sin(ANGLE);

function stripe(u: number, v: number): boolean {
  // Diagonal stripes in local coordinates.
  return Math.floor((u - v) / 0.085) % 2 === 0;
}

/** Colour of one sample point in unit coordinates (0..1, y down). */
export function shade(x: number, y: number, opts: IconOptions): Rgba {
  if (!opts.maskable && roundedBox(x, y, 0.5, 0.5, 0.5, 0.5, 0.22) > 0) return [0, 0, 0, 0];
  let c = mix(BG_TOP, BG_BOTTOM, y);

  // Board body.
  if (roundedBox(x, y, 0.5, 0.625, 0.27, 0.165, 0.035) <= 0) {
    c = PAPER;
    // Striped band at the top of the body.
    if (y < 0.535) c = stripe(x, y - 0.46) ? INK : PAPER;
    // Small accent "record" dot.
    if (Math.hypot(x - 0.36, y - 0.67) < 0.04) c = ACCENT;
    // Two writing lines.
    if (x > 0.45 && x < 0.69 && (Math.abs(y - 0.63) < 0.012 || Math.abs(y - 0.70) < 0.012)) c = INK;
  }

  // Clapper stick, in the hinge frame.
  const dx = x - HINGE_X;
  const dy = y - HINGE_Y;
  const u = dx * COS + dy * SIN;
  const v = -dx * SIN + dy * COS;
  if (roundedBox(u, v, 0.27, -0.045, 0.27, 0.045, 0.02) <= 0) c = stripe(u, v) ? PAPER : INK;

  return c;
}

/** Render the icon to RGBA bytes, with 4x4 supersampling for smooth edges. */
export function renderIcon(size: number, opts: IconOptions): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const ss = 4;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = shade((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size, opts);
          // Premultiplied accumulation so transparent corners do not darken edges.
          r += c[0] * c[3];
          g += c[1] * c[3];
          b += c[2] * c[3];
          a += c[3];
        }
      }
      const i = (py * size + px) * 4;
      out[i] = a > 0 ? Math.round(r / a) : 0;
      out[i + 1] = a > 0 ? Math.round(g / a) : 0;
      out[i + 2] = a > 0 ? Math.round(b / a) : 0;
      out[i + 3] = Math.round(a / (ss * ss));
    }
  }
  return out;
}
