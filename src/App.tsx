import { useState, type ReactElement } from 'react';
import { Icon } from './app/icons.tsx';
import { blocksLabel, SECTIONS, sectionById, type SectionId } from './app/nav.ts';
import { nextPreference, THEME_LABELS, type ThemePreference } from './app/theme.ts';
import { useTheme } from './app/useTheme.ts';
import type { UpdateHandle } from './app/serviceWorker.ts';

function ThemeChoice({ preference, onChange }: { preference: ThemePreference; onChange: (p: ThemePreference) => void }): ReactElement {
  return (
    <fieldset className="theme-choice">
      <legend>Thème</legend>
      {(Object.keys(THEME_LABELS) as ThemePreference[]).map((p) => (
        <label key={p}>
          <input type="radio" name="theme" value={p} checked={preference === p} onChange={() => onChange(p)} />
          {THEME_LABELS[p]}
        </label>
      ))}
    </fieldset>
  );
}

export function App({ update }: { update: UpdateHandle | null }): ReactElement {
  const [current, setCurrent] = useState<SectionId>('create');
  const { preference, setPreference } = useTheme();
  const section = sectionById(current);

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <Icon name="logo" />
          <span>Clap</span>
        </div>
        <button
          type="button"
          className="theme-toggle"
          onClick={() => setPreference(nextPreference(preference))}
          aria-label={`Thème : ${THEME_LABELS[preference]}. Changer de thème`}
        >
          <Icon name="theme" />
          <span className="theme-toggle-label">{THEME_LABELS[preference]}</span>
        </button>
      </header>

      {update && (
        <div className="update-banner" role="status">
          <span>Une nouvelle version de Clap est prête.</span>
          <button type="button" onClick={update.apply}>
            Mettre à jour
          </button>
        </div>
      )}

      <nav className="nav" aria-label="Sections">
        <ul>
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className="nav-item"
                aria-current={s.id === current ? 'page' : undefined}
                onClick={() => setCurrent(s.id)}
              >
                <Icon name={s.id} />
                <span>{s.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <main className="stage" aria-labelledby="section-title">
        <div className="preview" role="img" aria-label="Aperçu (vide pour l'instant)">
          <span>Aperçu</span>
        </div>
        <section className="card">
          <h1 id="section-title">{section.label}</h1>
          <p>{section.summary}</p>
          <p className="muted">Arrive {blocksLabel(section.blocks)}.</p>
        </section>
      </main>

      <aside className="inspector" aria-label="Réglages">
        <h2>Réglages</h2>
        <ThemeChoice preference={preference} onChange={setPreference} />
        <p className="muted">Les réglages de chaque module apparaîtront ici.</p>
      </aside>
    </div>
  );
}
