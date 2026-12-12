import { lazy, Suspense, useRef, useState, type ReactElement, type PointerEvent } from 'react';
import { Icon } from './app/icons.tsx';
import { blocksLabel, SECTIONS, sectionById, type SectionId } from './app/nav.ts';
import type { UpdateHandle } from './app/serviceWorker.ts';
import { nextPreference, THEME_LABELS, type ThemePreference } from './app/theme.ts';
import { engineNode, useEngineTest, withEngineNode } from './app/useEngineTest.ts';
import { useIsWide } from './app/useMediaQuery.ts';
import { useProjects, type ProjectsApi } from './app/useProjects.ts';
import { useTheme } from './app/useTheme.ts';
import { normalize } from './core/settings/schema.ts';
import { testNoise } from './modules/test-noise/module.ts';
import { DeviceScreen } from './ui/DeviceScreen.tsx';
import { EngineStatusCard } from './ui/EngineTest.tsx';
import { NoiseCanvas } from './ui/NoiseCanvas.tsx';
import { ProjectsScreen } from './ui/ProjectsScreen.tsx';
import { SeedField } from './ui/SeedField.tsx';
import { SettingsForm } from './ui/SettingsForm.tsx';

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

/** Settings of the engine test: seed, presets and the generated form. */
function EngineSettings({ api, seedLocked, setSeedLocked }: { api: ProjectsApi; seedLocked: boolean; setSeedLocked: (b: boolean) => void }): ReactElement | null {
  const project = api.current;
  if (!project) return null;
  const node = engineNode(project);
  const values = normalize(testNoise.settings, node.settings);
  return (
    <div className="module-settings">
      <h3>Essai du moteur</h3>
      <SeedField
        seed={node.seed}
        locked={seedLocked}
        onSeed={(seed) => api.update((p) => withEngineNode(p, { seed }))}
        onLock={setSeedLocked}
      />
      <div className="presets" role="group" aria-label="Préréglages">
        {Object.entries(testNoise.presets).map(([id, preset]) => (
          <button
            key={id}
            type="button"
            className="button small"
            onClick={() => api.update((p) => withEngineNode(p, { settings: { ...engineNode(p).settings, ...preset.values } }))}
          >
            {preset.label}
          </button>
        ))}
      </div>
      <SettingsForm
        schema={testNoise.settings}
        values={values}
        onChange={(key, value) => api.update((p) => withEngineNode(p, { settings: { ...engineNode(p).settings, [key]: value } }))}
      />
    </div>
  );
}

/** Distance in px a finger must travel on the handle to open or close the drawer. */
const DRAG_THRESHOLD = 24;

/** Settings drawer for phones: drag the handle up or down, or tap it. */
function Drawer({ open, setOpen, children }: { open: boolean; setOpen: (b: boolean) => void; children: ReactElement | null }): ReactElement {
  const start = useRef<number | null>(null);
  const dragged = useRef(false);
  const onDown = (e: PointerEvent<HTMLButtonElement>): void => {
    start.current = e.clientY;
    dragged.current = false;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onUp = (e: PointerEvent<HTMLButtonElement>): void => {
    if (start.current === null) return;
    const dy = e.clientY - start.current;
    start.current = null;
    if (Math.abs(dy) >= DRAG_THRESHOLD) {
      dragged.current = true;
      setOpen(dy < 0);
    }
  };
  return (
    <section className={open ? 'drawer open' : 'drawer'} aria-label="Tiroir de réglages">
      <button
        type="button"
        className="drawer-handle"
        aria-expanded={open}
        aria-controls="drawer-body"
        onPointerDown={onDown}
        onPointerUp={onUp}
        onPointerCancel={() => {
          start.current = null;
        }}
        onClick={() => {
          // A drag already decided; the click that follows it is ignored.
          if (dragged.current) {
            dragged.current = false;
            return;
          }
          setOpen(!open);
        }}
      >
        <span className="grip" aria-hidden="true" />
        {open ? 'Fermer les réglages' : 'Réglages'}
      </button>
      <div id="drawer-body" className="drawer-body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}

const SAVE_LABEL = { saved: 'Enregistré', pending: 'Enregistrement…', error: 'Non enregistré' } as const;

export function App({ update }: { update: UpdateHandle | null }): ReactElement {
  const [current, setCurrent] = useState<SectionId>('create');
  const [view, setView] = useState<View>('section');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [seedLocked, setSeedLocked] = useState(false);
  const { preference, setPreference } = useTheme();
  const api = useProjects();
  const engine = useEngineTest(api.current, api.services);
  const wide = useIsWide();
  const section = sectionById(current);
  const showEngine = view === 'section' && current === 'create';
  const showStory = view === 'section' && current === 'story' && api.current !== null;
  const [inspectorSlot, setInspectorSlot] = useState<HTMLDivElement | null>(null);

  const settings = showEngine ? <EngineSettings api={api} seedLocked={seedLocked} setSeedLocked={setSeedLocked} /> : null;

  return (
    <div className={['shell', showEngine && !wide ? 'with-drawer' : '', showStory ? 'story-mode' : ''].filter(Boolean).join(' ')}>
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
        {view === 'section' && !showStory && (
          <>
            {showEngine && engine.state.resource ? (
              <div className="preview has-canvas" role="img" aria-label="Aperçu : motif de l’essai du moteur">
                <NoiseCanvas resource={engine.state.resource} />
              </div>
            ) : (
              <div className="preview" role="img" aria-label="Aperçu (vide pour l'instant)">
                <span>Aperçu</span>
              </div>
            )}
            <section className="card">
              <h1 id="section-title">{section.label}</h1>
              <p>{section.summary}</p>
              <p className="muted">Arrive {blocksLabel(section.blocks)}.</p>
            </section>
            {showEngine && <EngineStatusCard state={engine.state} onRun={engine.run} onCancel={engine.cancel} />}
          </>
        )}
      </main>

      <aside className="inspector" aria-label="Réglages">
        <h2>{showStory ? 'Fiche' : 'Réglages'}</h2>
        {wide && settings}
        <div ref={setInspectorSlot} />
        {!showStory && <ThemeChoice preference={preference} onChange={setPreference} />}
        {!showEngine && !showStory && <p className="muted">Les réglages de chaque module apparaîtront ici.</p>}
      </aside>

      {showEngine && !wide && (
        <Drawer open={drawerOpen} setOpen={setDrawerOpen}>
          {settings}
        </Drawer>
      )}
    </div>
  );
}
