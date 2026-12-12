/** Context sheets: characters, places and universe (SPEC § 5.8.1). */
import { useId, useState, type ReactElement, type ReactNode } from 'react';
import { MOVEMENTS, RELATIONS, TEMPERAMENTS, TIMES, VOICE_LABELS, VOICES, WEATHERS, type CharacterSheet, type PlaceSheet, type UniverseSheet } from '../../core/screenplay/context.ts';

/** `key` names the field, so successive keystrokes make one undo step. */
export type Change<T> = (next: T, key: string) => void;

function Field({ label, children, hint }: { label: string; children: (id: string) => ReactNode; hint?: string }): ReactElement {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <p className="muted hint">{hint}</p>}
    </div>
  );
}

function Text<T>({ label, value, obj, k, onChange, multiline, placeholder }: { label: string; value: string; obj: T; k: keyof T & string; onChange: Change<T>; multiline?: boolean; placeholder?: string }): ReactElement {
  return (
    <Field label={label}>
      {(id) =>
        multiline ? (
          <textarea id={id} rows={3} value={value} placeholder={placeholder} onChange={(e) => onChange({ ...obj, [k]: e.target.value }, k)} />
        ) : (
          <input id={id} type="text" value={value} placeholder={placeholder} onChange={(e) => onChange({ ...obj, [k]: e.target.value }, k)} />
        )
      }
    </Field>
  );
}

function Choice<T>({ label, value, options, obj, k, onChange }: { label: string; value: string; options: readonly (readonly [string, string])[]; obj: T; k: keyof T & string; onChange: Change<T> }): ReactElement {
  return (
    <Field label={label}>
      {(id) => (
        <select id={id} value={value} onChange={(e) => onChange({ ...obj, [k]: e.target.value }, `${k}:select`)}>
          {options.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

const capital = (s: string): string => s.charAt(0).toLocaleUpperCase('fr-FR') + s.slice(1);
const withNone = (list: readonly string[]): [string, string][] => [['', '—'], ...list.map((v): [string, string] => [v, capital(v)])];

const splitAliases = (text: string): string[] =>
  text
    .split(',')
    .map((a) => a.trim())
    .filter((a) => a !== '');

/** Comma-separated list ("Goupil, le Bleu"); the typed text is kept while it means the same. */
function Aliases<T extends { aliases: string[] }>({ obj, onChange }: { obj: T; onChange: Change<T> }): ReactElement {
  const joined = obj.aliases.join(', ');
  const [draft, setDraft] = useState(joined);
  const [seen, setSeen] = useState(joined);
  if (seen !== joined) {
    // Changed elsewhere (undo): show the new value.
    setSeen(joined);
    if (splitAliases(draft).join(', ') !== joined) setDraft(joined);
  }
  return (
    <Field label="Autres noms" hint="Séparés par des virgules ; reconnus dans le scénario.">
      {(id) => (
        <input
          id={id}
          type="text"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            onChange({ ...obj, aliases: splitAliases(e.target.value) }, 'aliases');
          }}
        />
      )}
    </Field>
  );
}

function LibraryLink({ label, block }: { label: string; block: number }): ReactElement {
  return (
    <Field label={label} hint={`Arrive au bloc ${block}.`}>
      {(id) => (
        <select id={id} disabled value="">
          <option value="">Aucun</option>
        </select>
      )}
    </Field>
  );
}

export function CharacterForm({ sheet, others, onChange }: { sheet: CharacterSheet; others: readonly CharacterSheet[]; onChange: Change<CharacterSheet> }): ReactElement {
  const relationTargets = others.filter((o) => o.id !== sheet.id);
  return (
    <div className="sheet-form">
      <Text label="Nom" value={sheet.name} obj={sheet} k="name" onChange={onChange} />
      <Aliases key={sheet.id} obj={sheet} onChange={onChange} />
      <Text label="Apparence" value={sheet.appearance} obj={sheet} k="appearance" onChange={onChange} multiline placeholder="Pelage bleu, petites oreilles…" />
      <LibraryLink label="Personnage de la bibliothèque" block={5} />
      <fieldset className="chips-field">
        <legend>Caractère</legend>
        <div className="chips">
          {TEMPERAMENTS.map((t) => {
            const on = sheet.temperament.includes(t);
            return (
              <button
                key={t}
                type="button"
                className="tag"
                aria-pressed={on}
                onClick={() => onChange({ ...sheet, temperament: on ? sheet.temperament.filter((x) => x !== t) : [...sheet.temperament, t] }, 'temperament:toggle')}
              >
                {t}
              </button>
            );
          })}
        </div>
      </fieldset>
      <Text label="Objectifs" value={sheet.goals} obj={sheet} k="goals" onChange={onChange} multiline />
      <Choice label="Façon de bouger" value={sheet.movement} options={withNone(MOVEMENTS)} obj={sheet} k="movement" onChange={onChange} />
      <Choice label="Voix" value={sheet.voice} options={VOICES.map((v) => [v, VOICE_LABELS[v]] as const)} obj={sheet} k="voice" onChange={onChange} />
      <fieldset className="relations">
        <legend>Relations</legend>
        {sheet.relations.length === 0 && <p className="muted">Aucune relation.</p>}
        {sheet.relations.map((r, i) => {
          const set = (patch: Partial<typeof r>, key: string): void => onChange({ ...sheet, relations: sheet.relations.map((x, j) => (j === i ? { ...x, ...patch } : x)) }, `relations.${i}.${key}`);
          return (
            // oxlint-disable-next-line react/no-array-index-key
            <div className="relation" key={i}>
              <select aria-label={`Relation ${i + 1} : avec`} value={r.to} onChange={(e) => set({ to: e.target.value }, 'to:select')}>
                <option value="">Choisir…</option>
                {relationTargets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name || 'Sans nom'}
                  </option>
                ))}
              </select>
              <select aria-label={`Relation ${i + 1} : lien`} value={r.kind} onChange={(e) => set({ kind: e.target.value as typeof r.kind }, 'kind:select')}>
                {RELATIONS.map((k) => (
                  <option key={k} value={k}>
                    {capital(k)}
                  </option>
                ))}
              </select>
              <input aria-label={`Relation ${i + 1} : précision`} type="text" value={r.note} placeholder="Précision" onChange={(e) => set({ note: e.target.value }, 'note')} />
              <button type="button" className="button small" aria-label={`Retirer la relation ${i + 1}`} onClick={() => onChange({ ...sheet, relations: sheet.relations.filter((_, j) => j !== i) }, 'relations:remove')}>
                Retirer
              </button>
            </div>
          );
        })}
        <button type="button" className="button small" disabled={relationTargets.length === 0} onClick={() => onChange({ ...sheet, relations: [...sheet.relations, { to: '', kind: 'ami', note: '' }] }, 'relations:add')}>
          Ajouter une relation
        </button>
      </fieldset>
      <Text label="Notes" value={sheet.notes} obj={sheet} k="notes" onChange={onChange} multiline />
    </div>
  );
}

export function PlaceForm({ sheet, onChange }: { sheet: PlaceSheet; onChange: Change<PlaceSheet> }): ReactElement {
  return (
    <div className="sheet-form">
      <Text label="Nom" value={sheet.name} obj={sheet} k="name" onChange={onChange} />
      <Aliases key={sheet.id} obj={sheet} onChange={onChange} />
      <LibraryLink label="Décor" block={3} />
      <Choice label="Heure" value={sheet.time} options={withNone(TIMES)} obj={sheet} k="time" onChange={onChange} />
      <Choice label="Météo" value={sheet.weather} options={withNone(WEATHERS)} obj={sheet} k="weather" onChange={onChange} />
      <Text label="Ambiance sonore" value={sheet.ambience} obj={sheet} k="ambience" onChange={onChange} multiline placeholder="Vent dans les pins, chouette au loin…" />
      <Text label="Notes" value={sheet.notes} obj={sheet} k="notes" onChange={onChange} multiline />
    </div>
  );
}

const PALETTE_MAX = 8;

export function UniverseForm({ sheet, onChange }: { sheet: UniverseSheet; onChange: Change<UniverseSheet> }): ReactElement {
  return (
    <div className="sheet-form">
      <Text label="Époque" value={sheet.epoch} obj={sheet} k="epoch" onChange={onChange} placeholder="Un futur lointain, l’an 1200…" />
      <Text label="Ambiance générale" value={sheet.mood} obj={sheet} k="mood" onChange={onChange} multiline />
      <Text label="Règles du monde" value={sheet.rules} obj={sheet} k="rules" onChange={onChange} multiline placeholder="Les animaux parlent, la nuit dure trois jours…" />
      <fieldset className="palette">
        <legend>Palette de couleurs</legend>
        <div className="swatches">
          {sheet.palette.map((c, i) => (
            // oxlint-disable-next-line react/no-array-index-key
            <span className="swatch" key={i}>
              <input type="color" aria-label={`Couleur ${i + 1}`} value={c} onChange={(e) => onChange({ ...sheet, palette: sheet.palette.map((x, j) => (j === i ? e.target.value : x)) }, `palette.${i}`)} />
              <button type="button" className="button small" aria-label={`Retirer la couleur ${i + 1}`} onClick={() => onChange({ ...sheet, palette: sheet.palette.filter((_, j) => j !== i) }, 'palette:remove')}>
                ×
              </button>
            </span>
          ))}
          <button type="button" className="button small" disabled={sheet.palette.length >= PALETTE_MAX} onClick={() => onChange({ ...sheet, palette: [...sheet.palette, '#5b3fd1'] }, 'palette:add')}>
            Ajouter une couleur
          </button>
        </div>
      </fieldset>
      <Text label="Style musical" value={sheet.music} obj={sheet} k="music" onChange={onChange} placeholder="Cordes douces, flûte…" />
      <Text label="Notes" value={sheet.notes} obj={sheet} k="notes" onChange={onChange} multiline />
    </div>
  );
}
