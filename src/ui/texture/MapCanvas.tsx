/**
 * Draws one map of a texture on a 2D canvas: colour, normals, relief,
 * roughness, a colour lit by its normals (thumbnails, flat fallback), or the
 * colour repeated 3 × 3 to check the joins. At most 512 px per tile.
 */
import { useEffect, useRef, type ReactElement } from 'react';
import type { Resource } from '../../core/engine/contract.ts';
import { viewSteps, type MapView } from './reduce.ts';

export type { MapView } from './reduce.ts';

const MAX_TILE = 512;

/**
 * Drawing jobs run one step per task, so large maps (2048 px) or several
 * maps arriving together never block the interface for long. A job returns
 * true while it has more to do.
 */
const queue: (() => boolean)[] = [];
let pumping = false;
function schedule(job: () => boolean): void {
  queue.push(job);
  if (pumping) return;
  pumping = true;
  const next = (): void => {
    const j = queue[0];
    if (!j) {
      pumping = false;
      return;
    }
    let more = false;
    try {
      more = j();
    } catch (err) {
      // A map that cannot be drawn stays blank; the others still are.
      console.error(err);
    }
    if (!more) queue.shift();
    setTimeout(next, 0);
  };
  setTimeout(next, 0);
}

export function MapCanvas({ resource, view, label, className, maxSide }: { resource: Resource; view: MapView; label: string; className?: string; maxSide?: number }): ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    const n = Number(resource.meta['width']);
    const tile = Math.min(n, view === 'tiled' ? MAX_TILE / 2 : MAX_TILE, maxSide ?? MAX_TILE);
    let steps: Generator<void, Uint8ClampedArray<ArrayBuffer>> | null = null;
    schedule(() => {
      const canvas = ref.current;
      if (cancelled || !canvas || !n) return false;
      steps ??= viewSteps(resource, view, tile);
      const s = steps.next();
      if (!s.done) return true;
      const img = new ImageData(s.value, tile, tile);
      const repeat = view === 'tiled' ? 3 : 1;
      canvas.width = tile * repeat;
      canvas.height = tile * repeat;
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;
      for (let y = 0; y < repeat; y++) for (let x = 0; x < repeat; x++) ctx.putImageData(img, x * tile, y * tile);
      return false;
    });
    return () => {
      cancelled = true;
    };
  }, [resource, view, maxSide]);
  return <canvas ref={ref} className={className ?? 'map-canvas'} role="img" aria-label={label} />;
}
