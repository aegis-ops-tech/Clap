import { lazy, Suspense, useState, type ReactElement } from 'react';
import { Icon } from './app/icons.tsx';
import { blocksLabel, SECTIONS, sectionById, type SectionId } from './app/nav.ts';
import type { UpdateHandle } from './app/serviceWorker.ts';
import { nextPreference, THEME_LABELS, type ThemePreference } from './app/theme.ts';
import { useIsWide } from './app/useMediaQuery.ts';
import { useProjects } from './app/useProjects.ts';
import { useTheme } from './app/useTheme.ts';
import { DeviceScreen } from './ui/DeviceScreen.tsx';
import { CreateScreen } from './ui/CreateScreen.tsx';
import { ProjectsScreen } from './ui/ProjectsScreen.tsx';

type View = 'section' | 'projects' | 'device';

// The screenplay editor (CodeMirror) loads only when the section opens.
const StoryScreen = lazy(() => import('./ui/story/StoryScreen.tsx').then((m) => ({ default: m.StoryScreen })));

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

const SAVE_LABEL = { saved: 'Enregistré', pending: 'Enregistrement…', error: 'Non enregistré' } as const;

export function App({ update }: { update: UpdateHandle | null }): ReactElement {
  const [current, setCurrent] = useState<SectionId>('create');
  const [view, setView] = useState<View>('section');
  const { preference, setPreference } = useTheme();
  const api = useProjects();
  const wide = useIsWide();
  const section = sectionById(current);
  const showCreate = view === 'section' && current === 'create' && api.current !== null;
  const showStory = view === 'section' && current === 'story' && api.current !== null;
  const [inspectorSlot, setInspectorSlot] = useState<HTMLDivElement | null>(null);

  return (
    <div className={['shell', showCreate && !wide ? 'with-drawer' : '', showStory ? 'story-mode' : ''].filter(Boolean).join(' ')}>
      <header className="topbar">
        <div className="brand">
          <Icon name="logo" />
          <span>Clap</span>
        </div>
        <div className="topbar-actions">
          <button
            type="button"
            className="chip project-chip"
            aria-pressed={view === 'projects'}
            onClick={() => setView(view === 'projects' ? 'section' : 'projects')}
            aria-label={`Projets. Projet ouvert : ${api.current?.name ?? 'aucun'}. ${SAVE_LABEL[api.saveState]}`}
          >
            <Icon name="folder" />
            <span className="project-name">{api.current?.name ?? '…'}</span>
            <span className={`save-dot ${api.saveState}`} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="chip icon-chip"
            aria-pressed={view === 'device'}
            onClick={() => setView(view === 'device' ? 'section' : 'device')}
            aria-label="Cet appareil : capacités et stockage"
          >
            <Icon name="device" />
          </button>
          <button
            type="button"
            className="chip theme-toggle"
            onClick={() => setPreference(nextPreference(preference))}
            aria-label={`Thème : ${THEME_LABELS[preference]}. Changer de thème`}
          >
            <Icon name="theme" />
            <span className="theme-toggle-label">{THEME_LABELS[preference]}</span>
          </button>
        </div>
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
                aria-current={view === 'section' && s.id === current ? 'page' : undefined}
                onClick={() => {
                  setCurrent(s.id);
                  setView('section');
                }}
              >
                <Icon name={s.id} />
                <span>{s.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <main className="stage" aria-labelledby={view === 'section' ? 'section-title' : `${view}-title`}>
        {view === 'projects' && <ProjectsScreen api={api} onOpened={() => setView('section')} />}
        {view === 'device' && <DeviceScreen services={api.services} />}
        {view === 'section' && api.error && (
          <p role="alert" className="error-box">
            {api.error}
          </p>
        )}
        {showStory && api.current && (
          <Suspense fallback={<p className="muted">Ouverture de l’éditeur…</p>}>
            <StoryScreen key={api.current.id} api={api} project={api.current} wide={wide} inspector={inspectorSlot} />
          </Suspense>
        )}
        {showCreate && api.current && <CreateScreen key={api.current.id} api={api} project={api.current} wide={wide} inspector={inspectorSlot} />}
        {view === 'section' && !showStory && !showCreate && (
          <>
            <div className="preview" role="img" aria-label="Aperçu (vide pour l'instant)">
              <span>Aperçu</span>
            </div>
            <section className="card">
              <h1 id="section-title">{section.label}</h1>
              <p>{section.summary}</p>
              <p className="muted">Arrive {blocksLabel(section.blocks)}.</p>
            </section>
          </>
        )}
      </main>

      <aside className="inspector" aria-label="Réglages">
        <h2>{showStory ? 'Fiche' : 'Réglages'}</h2>
        <div ref={setInspectorSlot} />
        {!showStory && <ThemeChoice preference={preference} onChange={setPreference} />}
        {!showCreate && !showStory && <p className="muted">Les réglages de chaque module apparaîtront ici.</p>}
      </aside>

    </div>
  );
}
