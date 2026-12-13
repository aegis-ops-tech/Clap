/**
 * 3D view of the environment. Three.js loads only here; while it loads, or
 * if the device cannot draw in 3D, the biome map is shown instead.
 */
import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { Layer } from '../../app/environments.ts';
import type { Resource } from '../../core/engine/contract.ts';
import type { Atmosphere } from '../../core/gen/env/atmosphere.ts';
import type { Quality } from '../../core/gen/env/terrain.ts';
import { BiomeMap } from './BiomeMap.tsx';
import type { Backend, FrameStats, Visibility, WorldViewer } from './world.ts';

export type ViewBackend = Backend | 'loading' | 'none';

export const VIEW_BACKEND_LABELS: Record<ViewBackend, string> = {
  loading: 'chargement de la 3D…',
  webgpu: 'WebGPU',
  webgl2: 'WebGL 2',
  none: '3D indisponible, vue de dessus',
};

export function World3D({
  terrain,
  scene,
  layers,
  atmosphere,
  visibility,
  quality,
  onBackend,
  onStats,
  onViewer,
}: {
  terrain: Resource | null;
  scene: Resource | null;
  layers: Partial<Record<Layer, Resource>>;
  atmosphere: Atmosphere;
  visibility: Visibility;
  quality: Quality;
  onBackend: (b: ViewBackend) => void;
  onStats: (s: FrameStats) => void;
  /** The viewer once created (null while loading or without 3D), for the final photo. */
  onViewer?: (v: WorldViewer | null) => void;
}): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [viewer, setViewer] = useState<WorldViewer | null>(null);
  const [failed, setFailed] = useState(false);
  const backend: ViewBackend = viewer ? viewer.backend : failed ? 'none' : 'loading';
  const firstQuality = useRef(quality);
  const statsRef = useRef(onStats);
  useEffect(() => {
    statsRef.current = onStats;
  }, [onStats]);

  useEffect(() => {
    onBackend(backend);
  }, [backend, onBackend]);

  useEffect(() => {
    onViewer?.(viewer);
    return () => onViewer?.(null);
  }, [viewer, onViewer]);

  useEffect(() => {
    let cancelled = false;
    let created: WorldViewer | null = null;
    const el = canvas.current;
    if (!el) return;
    void (async () => {
      try {
        const { WorldViewer: Viewer } = await import('./world.ts');
        const v = await Viewer.create(el, firstQuality.current);
        if (cancelled) {
          v?.dispose();
          return;
        }
        created = v;
        if (v) v.onStats = (s) => statsRef.current(s);
        setViewer(v);
        setFailed(v === null);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      created?.dispose();
    };
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!viewer || !el) return;
    const resize = (): void => viewer.setSize(el.clientWidth, el.clientHeight);
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    let onScreen = true;
    const io = new IntersectionObserver(([entry]) => {
      onScreen = Boolean(entry?.isIntersecting);
      viewer.setVisible(onScreen && !document.hidden);
    });
    io.observe(el);
    const onVis = (): void => viewer.setVisible(onScreen && !document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [viewer]);

  // Only the layers whose texture changed are sent again.
  const sent = useRef(new Map<Layer, Resource>());
  useEffect(() => {
    if (!viewer) return;
    for (const [layer, r] of Object.entries(layers) as [Layer, Resource][]) {
      if (sent.current.get(layer) === r) continue;
      sent.current.set(layer, r);
      viewer.setLayer(layer, r);
    }
  }, [viewer, layers]);

  useEffect(() => {
    if (viewer && terrain && scene) viewer.setWorld(terrain, scene);
  }, [viewer, terrain, scene]);

  useEffect(() => {
    viewer?.setAtmosphere(atmosphere);
  }, [viewer, atmosphere]);

  useEffect(() => {
    viewer?.setVisibility(visibility);
  }, [viewer, visibility]);

  useEffect(() => {
    viewer?.setQuality(quality);
  }, [viewer, quality]);

  return (
    <div ref={box} className="world-3d" data-backend={backend}>
      <canvas
        ref={canvas}
        className="viewer-canvas"
        hidden={!viewer}
        tabIndex={0}
        role="img"
        aria-label="Vue 3D du décor : glisser pour tourner, pincer ou molette pour approcher, deux doigts ou clic droit pour se déplacer ; au clavier, flèches, plus, moins et W A S D"
      />
      {!viewer && terrain && <BiomeMap terrain={terrain} side={256} label="Vue de dessus du décor" className="flat-preview" />}
    </div>
  );
}
