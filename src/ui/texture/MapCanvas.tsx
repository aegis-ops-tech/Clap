/**
 * Draws one map of a texture on a 2D canvas: colour, normals, relief,
 * roughness, a colour lit by its normals (thumbnails, flat fallback), or the
 * colour repeated 3 × 3 to check the joins. At most 512 px per tile.
 */
import { useEffect, useRef, type ReactElement } from 'react';
import type { Resource } from '../../core/engine/contract.ts';

export type MapView = 'albedo' | 'normal' | 'height' | 'roughness' | 'lit' | 'tiled';

const MAX_TILE = 512;

/** Value of texel i for the view, as RGB (0–255). */
function texel(r: Resource, view: MapView, i: number, out: number[]): void {
  const o = i * 4;
  if (view === 'albedo' || view === 'tiled' || view === 'normal') {
    const src = r.data[view === 'normal' ? 'normal' : 'albedo'] as Uint8Array;
    out[0] = src[o] as number;
    out[1] = src[o + 1] as number;
    out[2] = src[o + 2] as number;
    return;
  }
  if (view === 'height' || view === 'roughness') {
    const v = view === 'height' ? Math.round(((r.data['height'] as Float32Array)[i] as number) * 255) : ((r.data['orm'] as Uint8Array)[o + 1] as number);
    out[0] = v;
    out[1] = v;
    out[2] = v;
    return;
  }
  // Lit: colour × (ambient + light from the upper left, using the normals).
  const albedo = r.data['albedo'] as Uint8Array;
  const nor = r.data['normal'] as Uint8Array;
  const d = ((nor[o] as number) / 127.5 - 1) * -0.45 + ((nor[o + 1] as number) / 127.5 - 1) * 0.55 + ((nor[o + 2] as number) / 127.5 - 1) * 0.7;
  const k = 0.45 + 0.75 * Math.max(0, d);
  out[0] = (albedo[o] as number) * k;
  out[1] = (albedo[o + 1] as number) * k;
  out[2] = (albedo[o + 2] as number) * k;
}

/** The view at `side` px (box filter when the texture is larger). */
export function viewPixels(r: Resource, view: MapView, side: number): Uint8ClampedArray<ArrayBuffer> {
  const n = Number(r.meta['width']);
  const f = Math.max(1, Math.round(n / side));
  const out = new Uint8ClampedArray(side * side * 4);
  const px = [0, 0, 0];
  const area = f * f;
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      let r0 = 0;
      let g0 = 0;
      let b0 = 0;
      for (let dy = 0; dy < f; dy++) {
        const row = (y * f + dy) * n;
        for (let dx = 0; dx < f; dx++) {
          texel(r, view, row + x * f + dx, px);
          r0 += px[0] as number;
          g0 += px[1] as number;
          b0 += px[2] as number;
        }
      }
      const o = (y * side + x) * 4;
      out[o] = r0 / area;
      out[o + 1] = g0 / area;
      out[o + 2] = b0 / area;
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * Drawing jobs run one per task, so several maps arriving together never
 * block the interface for long.
 */
const queue: (() => void)[] = [];
let pumping = false;
function schedule(job: () => void): void {
  queue.push(job);
  if (pumping) return;
  pumping = true;
  const next = (): void => {
    const j = queue.shift();
    if (!j) {
      pumping = false;
      return;
    }
    j();
    setTimeout(next, 0);
  };
  setTimeout(next, 0);
}

export function MapCanvas({ resource, view, label, className, maxSide }: { resource: Resource; view: MapView; label: string; className?: string; maxSide?: number }): ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    schedule(() => {
      const canvas = ref.current;
      const n = Number(resource.meta['width']);
      if (cancelled || !canvas || !n) return;
      const tile = Math.min(n, view === 'tiled' ? MAX_TILE / 2 : MAX_TILE, maxSide ?? MAX_TILE);
      const img = new ImageData(viewPixels(resource, view, tile), tile, tile);
      const repeat = view === 'tiled' ? 3 : 1;
      canvas.width = tile * repeat;
      canvas.height = tile * repeat;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      for (let y = 0; y < repeat; y++) for (let x = 0; x < repeat; x++) ctx.putImageData(img, x * tile, y * tile);
    });
    return () => {
      cancelled = true;
    };
  }, [resource, view, maxSide]);
  return <canvas ref={ref} className={className ?? 'map-canvas'} role="img" aria-label={label} />;
}
