import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { chooseFallbacks, detectCapabilities, requestPersistence, storageState, type Capabilities, type StorageState } from '../device/capabilities.ts';
import { formatBytes } from '../app/format.ts';
import type { Services } from '../storage/services.ts';

const yes = (b: boolean): string => (b ? 'Oui' : 'Non');

const RENDERER = { webgpu: 'WebGPU', webgl2: 'WebGL 2 (repli)', none: 'Aucun' } as const;
const VIDEO = { vp9: 'VP9', av1: 'AV1', avc: 'H.264', png: 'images PNG' } as const;
const AUDIO = { opus: 'Opus', aac: 'AAC', wav: 'WAV' } as const;
const CONTAINER = { webm: 'WebM', mp4: 'MP4', zip: 'Archive .zip' } as const;

const QUALITY = { low: 'Basse', medium: 'Moyenne', high: 'Haute' } as const;

export function DeviceScreen({ services }: { services: Services | null }): ReactElement {
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [storage, setStorage] = useState<StorageState | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const refreshStorage = useCallback(() => {
    void storageState().then(setStorage);
  }, []);

  useEffect(() => {
    let alive = true;
    void detectCapabilities().then((c) => alive && setCaps(c));
    refreshStorage();
    return () => {
      alive = false;
    };
  }, [refreshStorage]);

  // The storage really opened is the reference, not only the detection.
  const fb = caps ? chooseFallbacks(services ? { ...caps, opfs: services.repo.blobKind === 'opfs' } : caps) : null;
  return (
    <section className="screen" aria-labelledby="device-title">
      <h1 id="device-title">Cet appareil</h1>
      {message && (
        <p role="status" className="notice-box">
          {message}
        </p>
      )}

      <div className="card">
        <h2>Stockage</h2>
        <dl className="facts">
          <dt>Espace utilisé</dt>
          <dd>{storage ? `${formatBytes(storage.usage)} sur ${formatBytes(storage.quota)}` : '…'}</dd>
          <dt>Rangement des fichiers</dt>
          <dd>{services ? (services.repo.blobKind === 'opfs' ? 'Système de fichiers privé (OPFS)' : 'IndexedDB (repli)') : '…'}</dd>
          <dt>Données protégées</dt>
          <dd data-testid="persisted">{storage?.persisted === null || !storage ? 'inconnu' : storage.persisted ? 'Oui' : 'Non'}</dd>
        </dl>
        {storage?.persisted === false && (
          <p className="help">Sans protection, le navigateur peut effacer vos projets s’il manque de place (surtout sur iPhone). Exportez régulièrement vos projets.</p>
        )}
        <div className="actions">
          <button
            type="button"
            className="button primary"
            disabled={storage?.persisted === true}
            onClick={() => {
              void requestPersistence().then((ok) => {
                setMessage(ok ? 'Vos données sont protégées.' : 'Le navigateur a refusé pour l’instant. Il accepte souvent après installation de l’application.');
                refreshStorage();
                return undefined;
              });
            }}
          >
            Protéger mes données
          </button>
          <button
            type="button"
            className="button"
            disabled={!services}
            onClick={() => {
              void services?.cache.clear().then((n) => {
                setMessage(n === 0 ? 'Le cache était déjà vide.' : `Cache vidé (${n} résultat${n > 1 ? 's' : ''}).`);
                refreshStorage();
                return undefined;
              });
            }}
          >
            Vider le cache des calculs
          </button>
        </div>
      </div>

      <div className="card">
        <h2>Capacités détectées</h2>
        {!caps || !fb ? (
          <p>Détection en cours…</p>
        ) : (
          <>
            <dl className="facts">
              <dt>Rendu 3D</dt>
              <dd>{RENDERER[fb.renderer]}</dd>
              <dt>Rendu dans un Worker</dt>
              <dd>{yes(caps.offscreenCanvasInWorker)}</dd>
              <dt>Encodeurs vidéo</dt>
              <dd>
                {[caps.video.vp9 && 'VP9', caps.video.av1 && 'AV1', caps.video.avc && 'H.264'].filter(Boolean).join(', ') || 'aucun'}
                {caps.video.uhd ? ' (4K possible)' : ''}
              </dd>
              <dt>Encodeurs audio</dt>
              <dd>{[caps.audio.opus && 'Opus', caps.audio.aac && 'AAC'].filter(Boolean).join(', ') || 'aucun'}</dd>
              <dt>Processeurs</dt>
              <dd>{caps.cores}</dd>
              <dt>Mémoire</dt>
              <dd>{caps.memoryGiB === null ? 'non communiquée' : `${caps.memoryGiB} Go environ`}</dd>
            </dl>
            <h3>Choix appliqués</h3>
            <dl className="facts">
              <dt>Qualité par défaut</dt>
              <dd>{QUALITY[fb.quality]}</dd>
              <dt>Résolution par défaut</dt>
              <dd>{fb.resolution}</dd>
              <dt>Export proposé</dt>
              <dd>
                {fb.exports.map((e) => `${CONTAINER[e.container]} (${VIDEO[e.video]} + ${AUDIO[e.audio]})`).join(' ; ')}
              </dd>
            </dl>
            {fb.notes.length > 0 && (
              <ul className="notes">
                {fb.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}
