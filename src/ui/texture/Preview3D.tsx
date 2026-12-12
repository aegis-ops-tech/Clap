/**
 * Sphere or cube preview. Three.js loads only here, after the workshop
 * opens; while it loads, or if the device cannot draw in 3D, the texture is
 * shown flat, lit by its normals.
 */
import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { Resource } from '../../core/engine/contract.ts';
import { MapCanvas } from './MapCanvas.tsx';
import type { Backend, MaterialViewer, Shape } from './viewer.ts';

export type PreviewBackend = Backend | 'loading' | 'none';

export const BACKEND_LABELS: Record<PreviewBackend, string> = {
  loading: 'chargement de la 3D…',
  webgpu: 'WebGPU',
  webgl2: 'WebGL 2',
  none: '3D indisponible, vue à plat',
};

export function Preview3D({ resource, shape, onBackend }: { resource: Resource | null; shape: Shape; onBackend: (b: PreviewBackend) => void }): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [viewer, setViewer] = useState<MaterialViewer | null>(null);
  const [failed, setFailed] = useState(false);
  const backend: PreviewBackend = viewer ? viewer.backend : failed ? 'none' : 'loading';

  useEffect(() => {
    onBackend(backend);
  }, [backend, onBackend]);

  useEffect(() => {
    let cancelled = false;
    let created: MaterialViewer | null = null;
    const el = canvas.current;
    if (!el) return;
    void (async () => {
      try {
        const { MaterialViewer: Viewer } = await import('./viewer.ts');
        const v = await Viewer.create(el);
        if (cancelled) {
          v?.dispose();
          return;
        }
        created = v;
        setViewer(v);
        setFailed(v === null);
      } catch {
        if (cancelled) return;
        setFailed(true);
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
    // Drawn only when on screen and in a visible tab: both are tracked.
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

  useEffect(() => {
    if (viewer && resource) viewer.setTexture(resource);
  }, [viewer, resource]);

  useEffect(() => {
    viewer?.setShape(shape);
  }, [viewer, shape]);

  const flat = !viewer && resource;
  return (
    <div ref={box} className="preview-3d" data-backend={backend}>
      <canvas
        ref={canvas}
        className="viewer-canvas"
        hidden={!viewer}
        role="img"
        aria-label={shape === 'sphere' ? 'Aperçu de la texture sur une sphère (glisser pour tourner)' : 'Aperçu de la texture sur un cube (glisser pour tourner)'}
      />
      {flat && <MapCanvas resource={resource} view="lit" label="Aperçu à plat de la texture" className="flat-preview" />}
    </div>
  );
}
