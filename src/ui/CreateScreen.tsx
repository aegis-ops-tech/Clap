/**
 * "Créer" section: the texture workshop (block 2), the environment
 * workshop (block 3) and the engine test (block 1). The camera (block 4)
 * will join as a tab.
 */
import { useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { engineNode, useEngineTest, withEngineNode } from '../app/useEngineTest.ts';
import type { ProjectsApi } from '../app/useProjects.ts';
import { normalize } from '../core/settings/schema.ts';
import { testNoise } from '../modules/test-noise/module.ts';
import type { Project } from '../storage/project.ts';
import { Drawer } from './Drawer.tsx';
import { EngineStatusCard } from './EngineTest.tsx';
import { NoiseCanvas } from './NoiseCanvas.tsx';
import { SeedField } from './SeedField.tsx';
import { SettingsForm } from './SettingsForm.tsx';
import { EnvironmentScreen } from './environment/EnvironmentScreen.tsx';
import { TextureScreen } from './texture/TextureScreen.tsx';

type CreateTab = 'textures' | 'environments' | 'engine';

const TABS: [CreateTab, string][] = [
  ['textures', 'Textures'],
  ['environments', 'Décors'],
  ['engine', 'Essai du moteur'],
];

function EngineSettings({ api, project }: { api: ProjectsApi; project: Project }): ReactElement {
  const [seedLocked, setSeedLocked] = useState(false);
  const node = engineNode(project);
  const values = normalize(testNoise.settings, node.settings);
  return (
    <div className="module-settings">
      <h3>Essai du moteur</h3>
      <SeedField seed={node.seed} locked={seedLocked} onSeed={(seed) => api.update((p) => withEngineNode(p, { seed }))} onLock={setSeedLocked} />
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

function EnginePanel({ api, project, wide, inspector }: { api: ProjectsApi; project: Project; wide: boolean; inspector: HTMLElement | null }): ReactElement {
  const engine = useEngineTest(project, api.services);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const settings = <EngineSettings api={api} project={project} />;
  return (
    <>
      {engine.state.resource ? (
        <div className="preview has-canvas" role="img" aria-label="Aperçu : motif de l’essai du moteur">
          <NoiseCanvas resource={engine.state.resource} />
        </div>
      ) : (
        <div className="preview" role="img" aria-label="Aperçu (vide pour l'instant)">
          <span>Aperçu</span>
        </div>
      )}
      <EngineStatusCard state={engine.state} onRun={engine.run} onCancel={engine.cancel} />
      {wide && inspector ? createPortal(settings, inspector) : null}
      {!wide && (
        <Drawer open={drawerOpen} setOpen={setDrawerOpen}>
          {settings}
        </Drawer>
      )}
    </>
  );
}

export function CreateScreen({ api, project, wide, inspector }: { api: ProjectsApi; project: Project; wide: boolean; inspector: HTMLElement | null }): ReactElement {
  const [tab, setTab] = useState<CreateTab>('textures');
  return (
    <section className="create" aria-labelledby="section-title">
      <h1 id="section-title" className="visually-hidden">
        Créer
      </h1>
      <div className="story-tabs create-tabs" role="tablist" aria-label="Ateliers">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" id={`create-tab-${id}`} aria-selected={tab === id} aria-controls={`create-panel-${id}`} className="story-tab" onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`create-panel-${tab}`} aria-labelledby={`create-tab-${tab}`} className="create-panel">
        {tab === 'textures' ? (
          <TextureScreen api={api} project={project} wide={wide} inspector={inspector} />
        ) : tab === 'environments' ? (
          <EnvironmentScreen api={api} project={project} wide={wide} inspector={inspector} />
        ) : (
          <EnginePanel api={api} project={project} wide={wide} inspector={inspector} />
        )}
      </div>
    </section>
  );
}
