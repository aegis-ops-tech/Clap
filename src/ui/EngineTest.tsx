import type { ReactElement } from 'react';
import { formatDuration } from '../app/format.ts';
import type { EngineState } from '../app/useEngineTest.ts';

export function EngineStatusCard({ state, onRun, onCancel }: { state: EngineState; onRun: () => void; onCancel: () => void }): ReactElement {
  const running = state.status === 'running';
  return (
    <section className="card engine-card" aria-labelledby="engine-title">
      <h2 id="engine-title">Essai du moteur</h2>
      <p className="muted">
        Un motif calculé dans un Worker, à partir de la graine et des réglages. Il vérifie que le moteur fonctionne sur cet appareil.
      </p>
      <div className="progress-row">
        <progress max={1} value={state.progress} aria-label="Progression du calcul" />
        <span className="progress-value">{Math.round(state.progress * 100)} %</span>
      </div>
      <p role="status" className="engine-status">
        {state.status === 'idle' && 'En attente.'}
        {state.status === 'running' && 'Calcul en cours…'}
        {state.status === 'cancelled' && 'Calcul annulé.'}
        {state.status === 'done' && (state.fromCache ? 'Terminé (déjà calculé, repris du cache).' : `Terminé en ${formatDuration(state.ms ?? 0)}.`)}
        {state.status === 'error' && `Erreur : ${state.error ?? ''}`}
      </p>
      {state.status === 'done' && state.hash && (
        <p className="fingerprint">
          Empreinte : <code data-testid="engine-hash" title={state.hash}>{state.hash.slice(0, 16)}</code>
        </p>
      )}
      <div className="actions">
        {running ? (
          <button type="button" className="button" onClick={onCancel}>
            Annuler
          </button>
        ) : (
          <button type="button" className="button primary" onClick={onRun}>
            Recalculer
          </button>
        )}
      </div>
    </section>
  );
}
