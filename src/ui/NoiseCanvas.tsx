import { useEffect, useRef, type ReactElement } from 'react';
import type { Resource } from '../core/engine/contract.ts';

const MAX_SIDE = 512;
// Colour ramp from the app palette: night violet → violet → amber.
const STOPS: [number, [number, number, number]][] = [
  [0, [18, 16, 46]],
  [0.55, [91, 63, 209]],
  [1, [255, 179, 71]],
];

function ramp(t: number): [number, number, number] {
  const x = Math.min(1, Math.max(0, t));
  for (let i = 1; i < STOPS.length; i++) {
    const [p1, c1] = STOPS[i] as [number, [number, number, number]];
    const [p0, c0] = STOPS[i - 1] as [number, [number, number, number]];
    if (x <= p1) {
      const k = (x - p0) / (p1 - p0);
      return [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k];
    }
  }
  return STOPS[STOPS.length - 1]?.[1] ?? [0, 0, 0];
}

const LUT = (() => {
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) lut.set(ramp(i / 255), i * 3);
  return lut;
})();

/** Draws a noise field, downsampled to at most 512 px a side. */
export function NoiseCanvas({ resource }: { resource: Resource }): ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const values = resource.data['values'];
    const width = Number(resource.meta['width']);
    if (!canvas || !values || !width) return;
    const side = Math.min(width, MAX_SIDE);
    const step = width / side;
    canvas.width = side;
    canvas.height = side;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Only the points shown are read (512 × 512, not the whole field, which
    // can be 4 million values): a 2048 px field stays light to draw.
    const shown = new Float32Array(side * side);
    let min = Infinity;
    let max = -Infinity;
    for (let y = 0; y < side; y++) {
      const row = Math.floor(y * step) * width;
      for (let x = 0; x < side; x++) {
        const v = values[row + Math.floor(x * step)] as number;
        shown[y * side + x] = v;
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    // Display only: stretch the contrast to the range shown.
    const scale = max > min ? 255 / (max - min) : 0;
    const img = ctx.createImageData(side, side);
    const px = img.data;
    for (let k = 0; k < shown.length; k++) {
      const i = Math.round(((shown[k] as number) - min) * scale) | 0;
      const li = Math.min(255, Math.max(0, i)) * 3;
      const o = k * 4;
      px[o] = LUT[li] as number;
      px[o + 1] = LUT[li + 1] as number;
      px[o + 2] = LUT[li + 2] as number;
      px[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, [resource]);
  return <canvas ref={ref} className="noise-canvas" />;
}
