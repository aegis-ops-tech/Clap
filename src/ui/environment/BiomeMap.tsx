import { useEffect, useRef, type ReactElement } from 'react';
import type { Resource } from '../../core/engine/contract.ts';
import { biomeImage } from './biomeMap.ts';

/** Canvas of the biome map (top view). */
export function BiomeMap({ terrain, side, label, className }: { terrain: Resource; side: number; label: string; className?: string }): ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    c.width = side;
    c.height = side;
    ctx.putImageData(new ImageData(biomeImage(terrain, side), side, side), 0, 0);
  }, [terrain, side]);
  return <canvas ref={ref} className={className ?? 'biome-map'} role="img" aria-label={label} />;
}
