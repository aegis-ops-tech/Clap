/**
 * Final photo of the environment (SPEC § 5.3b): computed from the current
 * view, slowly, much closer to a photograph than the preview.
 */
import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { download } from '../../app/download.ts';
import { formatDuration } from '../../app/format.ts';
import { encodePng } from '../../core/image/png.ts';
import { PHOTO_PASSES, PHOTO_SIZES, photoName, type PhotoLevel, type PhotoMethod, type PhotoSize } from './photo.ts';
import type { Photo, WorldViewer } from './world.ts';

const METHOD_LABELS: Record<PhotoMethod, string> = {
  pathtracer: 'lancer de rayons (WebGPU)',
  accumulation: 'images de l’aperçu cumulées (sans lancer de rayons)',
};

interface Result {
  photo: Photo;
  png: Uint8Array<ArrayBuffer>;
  url: string;
  name: string;
}

export function PhotoPanel({ viewer, template, seed, seedNumber, phone }: { viewer: WorldViewer | null; template: string; seed: string; seedNumber: number; phone: boolean }): ReactElement {
  const [size, setSize] = useState<PhotoSize>(phone ? '720p' : '1080p');
  const [level, setLevel] = useState<PhotoLevel>('draft');
  const [running, setRunning] = useState<{ done: number; total: number; method: PhotoMethod; started: number } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const sizeId = useId();
  const [now, setNow] = useState(0);

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    if (!result) return;
    return () => URL.revokeObjectURL(result.url);
  }, [result]);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(performance.now()), 500);
    return () => clearInterval(t);
  }, [running]);

  const take = async (): Promise<void> => {
    if (!viewer) return;
    const controller = new AbortController();
    abort.current = controller;
    const [width, height] = PHOTO_SIZES[size];
    const started = performance.now();
    setMessage(null);
    setNow(started);
    setRunning({ done: 0, total: 0, method: viewer.backend === 'webgpu' ? 'pathtracer' : 'accumulation', started });
    try {
      const photo = await viewer.photo({
        width,
        height,
        seed: seedNumber,
        method: 'auto',
        passes: { pathtracer: PHOTO_PASSES.pathtracer[level], accumulation: PHOTO_PASSES.accumulation[level] },
        signal: controller.signal,
        onProgress: (done, total, method) => setRunning({ done, total, method, started }),
      });
      const png = (await encodePng({ width, height, color: 'rgb', depth: 8, data: photo.rgb })) as Uint8Array<ArrayBuffer>;
      const url = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
      setResult({ photo, png, url, name: photoName(template, seed, size) });
      if (photo.fallbackReason) setMessage(`Le lancer de rayons a échoué sur cet appareil (${photo.fallbackReason}) : photo faite par images cumulées.`);
    } catch (e) {
      setMessage((e as Error).name === 'AbortError' ? 'Photo arrêtée.' : `Photo impossible : ${(e as Error).message}`);
    } finally {
      abort.current = null;
      setRunning(null);
    }
  };

  const percent = running && running.total > 0 ? Math.round((running.done / running.total) * 100) : 0;

  return (
    <section className="card photo-panel" aria-labelledby="photo-title">
      <div className="card-head">
        <h2 id="photo-title">Photo finale</h2>
      </div>
      <p className="muted">
        Calcule la vue actuelle lentement, en suivant le trajet de la lumière : lumière indirecte, ombres douces, reflets. L’aperçu s’arrête pendant le calcul.
      </p>
      <div className="photo-options">
        <div className="field">
          <label htmlFor={sizeId}>Taille de la photo</label>
          <select id={sizeId} value={size} disabled={running !== null} onChange={(e) => setSize(e.target.value as PhotoSize)}>
            <option value="720p">1280 × 720</option>
            <option value="1080p">1920 × 1080</option>
          </select>
        </div>
        <div className="weather-picker" role="radiogroup" aria-label="Finition de la photo">
          {(['draft', 'final'] as const).map((l) => (
            <button key={l} type="button" role="radio" aria-checked={level === l} className="chip" disabled={running !== null} onClick={() => setLevel(l)}>
              {l === 'draft' ? 'Brouillon' : 'Finale'}
            </button>
          ))}
        </div>
      </div>
      <div className="actions">
        {running ? (
          <button type="button" className="button" onClick={() => abort.current?.abort()}>
            Arrêter la photo
          </button>
        ) : (
          <button type="button" className="button primary" disabled={!viewer} onClick={() => void take()}>
            Prendre la photo finale
          </button>
        )}
      </div>
      {running && (
        <div className="photo-progress">
          <progress max={100} value={percent} aria-label="Progression de la photo" />
          <p role="status" data-testid="photo-status">
            {running.total > 0 ? `Passe ${running.done} sur ${running.total}` : 'Préparation…'} · {formatDuration(Math.max(0, now - running.started))} · {METHOD_LABELS[running.method]}
          </p>
        </div>
      )}
      {message && (
        <p role="status" className="muted" data-testid="photo-message">
          {message}
        </p>
      )}
      {result && (
        <figure className="photo-result">
          <img src={result.url} alt={`Photo finale du décor, ${result.photo.width} × ${result.photo.height}`} width={result.photo.width} height={result.photo.height} />
          <figcaption data-testid="photo-done">
            {result.photo.width} × {result.photo.height}, {result.photo.passes} passes, {METHOD_LABELS[result.photo.method]}, en {formatDuration(result.photo.ms)}.
          </figcaption>
          <div className="actions">
            <button type="button" className="button" onClick={() => download(result.png, result.name, 'image/png')}>
              Télécharger la photo
            </button>
          </div>
        </figure>
      )}
    </section>
  );
}
