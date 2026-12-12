import { useId, useState, type ReactElement } from 'react';
import { formatSeed, parseSeed } from '../app/format.ts';
import { Icon } from '../app/icons.tsx';
import { randomSeed } from '../storage/services.ts';

interface Props {
  seed: number;
  locked: boolean;
  onSeed: (seed: number) => void;
  onLock: (locked: boolean) => void;
}

/** Seed as 8 hex digits, with a die (new seed) and a lock. */
export function SeedField({ seed, locked, onSeed, onLock }: Props): ReactElement {
  const id = useId();
  // Text being typed; null shows the current seed.
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? formatSeed(seed);
  const valid = parseSeed(text) !== null;
  return (
    <div className="field seed-field">
      <label htmlFor={id}>Graine</label>
      <div className="seed-row">
        <input
          id={id}
          className="seed-input"
          value={text}
          maxLength={8}
          spellCheck={false}
          autoCapitalize="characters"
          autoComplete="off"
          readOnly={locked}
          aria-invalid={!valid}
          aria-describedby={`${id}-help`}
          onChange={(e) => {
            const v = e.target.value.toUpperCase();
            setDraft(v);
            const parsed = parseSeed(v);
            if (parsed !== null) onSeed(parsed);
          }}
          onBlur={() => setDraft(null)}
        />
        <button type="button" className="icon-button" disabled={locked} onClick={() => {
            setDraft(null);
            onSeed(randomSeed());
          }} aria-label="Tirer une nouvelle graine">
          <Icon name="die" />
        </button>
        <button type="button" className="icon-button" aria-pressed={locked} onClick={() => onLock(!locked)} aria-label={locked ? 'Déverrouiller la graine' : 'Verrouiller la graine'}>
          <Icon name={locked ? 'lock' : 'unlock'} />
        </button>
      </div>
      <p id={`${id}-help`} className={valid ? 'help' : 'help error-text'}>
        {valid ? 'Même graine et mêmes réglages : même résultat.' : 'De 1 à 8 caractères parmi 0-9 et A-F.'}
      </p>
    </div>
  );
}
