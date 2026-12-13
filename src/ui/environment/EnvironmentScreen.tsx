/**
 * Environment workshop (SPEC § 5.3): choose a template, explore it in 3D
 * with a finger, set the hour and the weather (applied live), tune relief,
 * erosion, water and densities, try eight variants. On a computer, the top
 * view (biome map) and the settings of each layer are shown too.
 */
import { useCallback, useEffect, useId, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  envVariants,
  openEnvironment,
  removeEnvironment,
  saveEnvironment,
  savedEnvironments,
  isCustomLayer,
  LAYER_LABELS,
  LAYERS,
  layerNode,
  previewSceneNode,
  sceneNode,
  sceneValues,
  templateOf,
  TERRAIN_NODE,
  terrainNode,
  terrainValues,
  variantNode,
  withLayer,
  withQuality,
  withScene,
  withTemplate,
  withTerrain,
  type Layer,
} from '../../app/environments.ts';
import { formatDuration, formatSeed } from '../../app/format.ts';
import { MemoryCache, textureMemory } from '../../app/memoryCache.ts';
import { library } from '../../app/textures.ts';
import { useComputed } from '../../app/useComputed.ts';
import type { ProjectsApi } from '../../app/useProjects.ts';
import type { Resource } from '../../core/engine/contract.ts';
import { atmosphere, WEATHERS, WEATHER_LABELS, type Weather } from '../../core/gen/env/atmosphere.ts';
import { TEMPLATES, TEMPLATE_LABELS, type Quality } from '../../core/gen/env/terrain.ts';
import type { JsonValue, Schema } from '../../core/settings/schema.ts';
import { chooseFallbacks, detectCapabilities } from '../../device/capabilities.ts';
import { scene as sceneModule, sceneSettings } from '../../modules/environment/scene.ts';
import { terrain as terrainModule, terrainSettings } from '../../modules/environment/terrain.ts';
import type { Project } from '../../storage/project.ts';
import type { Services } from '../../storage/services.ts';
import { Drawer } from '../Drawer.tsx';
import { SeedField } from '../SeedField.tsx';
import { SettingsForm } from '../SettingsForm.tsx';
import { BiomeMap } from './BiomeMap.tsx';
import { VIEW_BACKEND_LABELS, World3D, type ViewBackend } from './World3D.tsx';
import { PhotoPanel } from './PhotoPanel.tsx';
import type { FrameStats, Visibility, WorldViewer } from './world.ts';

/** Variant previews: small terrains kept in memory only. */
const variantMemory = new MemoryCache(64 * 1024 * 1024);

const pick = (schema: Schema, keys: readonly string[]): Schema => Object.fromEntries(keys.map((k) => [k, schema[k]])) as Schema;
const TERRAIN_FIELDS = pick(terrainSettings, ['relief', 'erosion', 'water', 'humidity', 'extent']);
const SCENE_FIELDS = pick(sceneSettings, ['vegetation', 'buildings', 'rocks']);

export function formatHour(h: number): string {
  const total = Math.round(h * 60) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, '0')} h ${String(total % 60).padStart(2, '0')}`;
}

function VariantThumb({ project, index, round, locked, services, onPick }: { project: Project; index: number; round: number; locked: boolean; services: Services | null; onPick: () => void }): ReactElement {
  const v = envVariants(project, round, locked)[index];
  // useComputed compares nodes by content: a new object each render is fine.
  const node = v ? variantNode(v) : null;
  const { state } = useComputed(node, services, { cache: variantMemory, delayMs: 400 });
  const label = `Variante ${index + 1}`;
  return (
    <button type="button" className="thumb-button" aria-label={label} onClick={onPick}>
      {state.resource ? <BiomeMap terrain={state.resource} side={96} label={label} className="thumb-canvas" /> : <span className="thumb-canvas thumb-wait" role="img" aria-label={`${label} (calcul…)`} />}
    </button>
  );
}

function Settings({ api, project, seedLocked, setSeedLocked, wide, visibility, setVisibility }: {
  api: ProjectsApi;
  project: Project;
  seedLocked: boolean;
  setSeedLocked: (b: boolean) => void;
  wide: boolean;
  visibility: Visibility;
  setVisibility: (v: Visibility) => void;
}): ReactElement {
  const t = terrainNode(project);
  const tv = terrainValues(project);
  const sv = sceneValues(project);
  const items = library(project);
  return (
    <div className="module-settings environment-settings">
      <h3>{TEMPLATE_LABELS[tv.template]}</h3>
      <SeedField seed={t.seed} locked={seedLocked} onSeed={(seed) => api.update((p) => withTerrain(p, { seed }))} onLock={setSeedLocked} />
      <div className="presets" role="group" aria-label="Préréglages du relief">
        {Object.entries(terrainModule.presets).map(([id, preset]) => (
          <button key={id} type="button" className="button small" onClick={() => api.update((p) => withTerrain(p, { settings: { ...terrainNode(p).settings, ...(preset.values as Record<string, JsonValue>) } }))}>
            {preset.label}
          </button>
        ))}
      </div>
      <SettingsForm schema={TERRAIN_FIELDS} values={tv as unknown as Record<string, JsonValue>} onChange={(key, value) => api.update((p) => withTerrain(p, { settings: { ...terrainNode(p).settings, [key]: value as JsonValue } }))} />
      <div className="presets" role="group" aria-label="Préréglages du décor">
        {Object.entries(sceneModule.presets).map(([id, preset]) => (
          <button key={id} type="button" className="button small" onClick={() => api.update((p) => withScene(p, { settings: { ...sceneNode(p).settings, ...(preset.values as Record<string, JsonValue>) } }))}>
            {preset.label}
          </button>
        ))}
      </div>
      <SettingsForm schema={SCENE_FIELDS} values={sv as unknown as Record<string, JsonValue>} onChange={(key, value) => api.update((p) => withScene(p, { settings: { ...sceneNode(p).settings, [key]: value as JsonValue } }))} />
      <label className="field">
        <span className="field-label">Qualité</span>
        <select value={tv.quality} onChange={(e) => api.update((p) => withQuality(p, e.target.value as Quality))}>
          <option value="low">Basse (téléphone ancien)</option>
          <option value="medium">Moyenne</option>
          <option value="high">Haute (ordinateur)</option>
        </select>
      </label>
      {wide && (
        <section className="layers" aria-labelledby="layers-title">
          <h3 id="layers-title">Couches</h3>
          <fieldset className="layer-toggles">
            <legend className="muted small">Afficher</legend>
            {(
              [
                ['plant', 'Végétation'],
                ['rock', 'Rochers'],
                ['building', 'Bâtiments et meubles'],
                ['water', 'Eau'],
                ['weather', 'Pluie et neige'],
              ] as [keyof Visibility, string][]
            ).map(([k, label]) => (
              <label key={k} className="check">
                <input type="checkbox" checked={visibility[k]} onChange={(e) => setVisibility({ ...visibility, [k]: e.target.checked })} /> {label}
              </label>
            ))}
          </fieldset>
          <p className="muted small">Textures : choisies selon le modèle, ou prises dans la bibliothèque des textures.</p>
          {LAYERS.map((layer) => (
            <label key={layer} className="field">
              <span className="field-label">{LAYER_LABELS[layer]}</span>
              <select
                aria-label={`Texture de la couche ${LAYER_LABELS[layer]}`}
                value={isCustomLayer(project, layer) ? (items.find((i) => i.name === layerNode(project, layer).label)?.id ?? '') : ''}
                onChange={(e) => api.update((p) => withLayer(p, layer, e.target.value === '' ? null : e.target.value))}
              >
                <option value="">Automatique</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </section>
      )}
    </div>
  );
}

/** Computes one texture layer (small, in memory) and reports it when ready. */
function LayerTexture({ project, layer, services, onReady }: { project: Project; layer: Layer; services: Services | null; onReady: (layer: Layer, r: Resource) => void }): null {
  const { state } = useComputed(layerNode(project, layer), services, { cache: textureMemory, delayMs: 100 });
  const r = state.resource;
  useEffect(() => {
    if (r) onReady(layer, r);
  }, [r, layer, onReady]);
  return null;
}

export function EnvironmentScreen({ api, project, wide, inspector }: { api: ProjectsApi; project: Project; wide: boolean; inspector: HTMLElement | null }): ReactElement {
  const ready = project.graph.nodes[TERRAIN_NODE] !== undefined;
  // First visit: start from a forest, at the quality this device can carry.
  useEffect(() => {
    if (ready) return;
    let alive = true;
    void (async () => {
      let q: Quality = 'medium';
      try {
        q = chooseFallbacks(await detectCapabilities()).quality;
      } catch {
        // Detection failed: medium quality.
      }
      if (alive) api.update((p) => (p.graph.nodes[TERRAIN_NODE] ? p : withQuality(withTemplate(p, 'forest'), q)));
    })();
    return () => {
      alive = false;
    };
  }, [ready, api]);

  // The objects are computed without the hour and weather (applied live).
  const { state, current, run, cancel } = useComputed(ready ? previewSceneNode(project) : null, api.services, { deps: [terrainNode(project)], delayMs: 300 });
  const [layers, setLayers] = useState<Partial<Record<Layer, Resource>>>({});
  const onLayer = useCallback((layer: Layer, r: Resource) => setLayers((old) => (old[layer] === r ? old : { ...old, [layer]: r })), []);
  const tv = terrainValues(project);
  const sv = sceneValues(project);
  const atmo = useMemo(() => atmosphere(sv.hour, sv.weather), [sv.hour, sv.weather]);
  const [visibility, setVisibility] = useState<Visibility>({ plant: true, rock: true, building: true, water: true, weather: true });
  const [backend, setBackend] = useState<ViewBackend>('loading');
  const [stats, setStats] = useState<FrameStats | null>(null);
  const [viewer, setViewer] = useState<WorldViewer | null>(null);
  const [round, setRound] = useState(0);
  const [seedLocked, setSeedLocked] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const hourId = useId();
  const [notice, setNotice] = useState<string | null>(null);
  const saved = savedEnvironments(project);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const sceneRes = state.resource;
  const terrainRes = state.related[TERRAIN_NODE] ?? null;
  const done = current && state.status === 'done';

  let status: ReactNode;
  if (!ready) status = 'Préparation…';
  else if (!current || state.status === 'running') status = `Calcul du décor… ${current ? Math.round(state.progress * 100) : 0} %`;
  else if (state.status === 'done') {
    const c = (sceneRes?.meta['counts'] ?? {}) as Record<string, number>;
    const objects = Object.values(c).reduce((a, b) => a + b, 0);
    status = `${state.fromCache ? 'Prêt (déjà calculé)' : `Calculé en ${formatDuration(state.ms ?? 0)}`} : ${objects} objets.`;
  } else if (state.status === 'error') status = `Erreur : ${state.error ?? ''}`;
  else if (state.status === 'cancelled') status = 'Calcul annulé.';
  else status = 'En attente.';

  const settingsPanel = <Settings api={api} project={project} seedLocked={seedLocked} setSeedLocked={setSeedLocked} wide={wide} visibility={visibility} setVisibility={setVisibility} />;
  const template = templateOf(project);

  return (
    <div className="environment-screen">
      {ready && LAYERS.map((layer) => <LayerTexture key={layer} project={project} layer={layer} services={api.services} onReady={onLayer} />)}
      <div className="material-picker" role="radiogroup" aria-label="Modèle de décor">
        {TEMPLATES.map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={ready && t === template}
            className="chip material-chip"
            onClick={() => {
              api.update((p) => withTemplate(p, t));
              setRound(0);
            }}
          >
            {TEMPLATE_LABELS[t]}
          </button>
        ))}
      </div>

      <section className="environment-stage" aria-label="Aperçu du décor">
        <div className="environment-views">
          <div className="view-world">
            <World3D terrain={terrainRes} scene={sceneRes} layers={layers} atmosphere={atmo} visibility={visibility} quality={tv.quality} onBackend={setBackend} onStats={setStats} onViewer={setViewer} />
          </div>
          {wide && terrainRes && (
            <figure className="view-top">
              <BiomeMap terrain={terrainRes} side={256} label="Vue de dessus : carte des biomes" />
              <figcaption className="map-caption">Vue de dessus (biomes)</figcaption>
            </figure>
          )}
        </div>

        <div className="live-controls">
          <div className="field hour-field">
            <div className="field-label">
              <label htmlFor={hourId}>Heure</label>
              <output htmlFor={hourId} data-testid="env-hour">
                {formatHour(sv.hour)}
              </output>
            </div>
            <input
              id={hourId}
              type="range"
              min={0}
              max={24}
              step={0.25}
              value={sv.hour}
              aria-valuetext={formatHour(sv.hour)}
              onChange={(e) => api.update((p) => withScene(p, { settings: { ...sceneNode(p).settings, hour: Number(e.target.value) } }))}
            />
          </div>
          <div className="weather-picker" role="radiogroup" aria-label="Météo">
            {WEATHERS.map((w: Weather) => (
              <button
                key={w}
                type="button"
                role="radio"
                aria-checked={sv.weather === w}
                className="chip"
                onClick={() => api.update((p) => withScene(p, { settings: { ...sceneNode(p).settings, weather: w } }))}
              >
                {WEATHER_LABELS[w]}
              </button>
            ))}
          </div>
        </div>

        <div className="texture-status">
          <progress max={1} value={done ? 1 : current ? state.progress : 0} aria-label="Progression du calcul" />
          <p role="status" className="engine-status" data-testid="env-status">
            {status} <span className="muted">Vue : {VIEW_BACKEND_LABELS[backend]}</span>
            {stats && stats.fps > 0 && (
              <span className="muted" data-testid="env-fps" data-cpu-ms={stats.cpuMs} data-build-ms={stats.buildMs} data-draw-calls={stats.drawCalls}>
                {' '}
                · {stats.fps} images/s
              </span>
            )}
          </p>
          {done && state.hash && <code data-testid="env-hash" title={state.hash} hidden />}
          <div className="actions">
            {state.status === 'running' ? (
              <button type="button" className="button" onClick={cancel}>
                Annuler le calcul
              </button>
            ) : (
              <button type="button" className="button" onClick={run} disabled={!ready}>
                Recalculer
              </button>
            )}
          </div>
        </div>
      </section>

      {ready && (
        <PhotoPanel
          viewer={done && sceneRes && terrainRes ? viewer : null}
          template={TEMPLATE_LABELS[template]}
          seed={formatSeed(terrainNode(project).seed)}
          seedNumber={terrainNode(project).seed}
          phone={!wide}
        />
      )}

      <section className="card variants" aria-labelledby="env-variants-title">
        <div className="card-head">
          <h2 id="env-variants-title">Variantes</h2>
          <button type="button" className="button small" onClick={() => setRound((r) => r + 1)}>
            Autres variantes
          </button>
        </div>
        <p className="muted small">
          Huit terrains voisins du décor actuel{seedLocked ? ', avec la graine verrouillée' : ''}, vus de dessus. Touchez-en un pour le reprendre.
        </p>
        {ready && (
          <ul className="variant-grid">
            {Array.from({ length: 8 }, (_, i) => (
              <li key={`${round}-${i}`}>
                <VariantThumb
                  project={project}
                  index={i}
                  round={round}
                  locked={seedLocked}
                  services={api.services}
                  onPick={() => {
                    const v = envVariants(project, round, seedLocked)[i];
                    if (v) api.update((p) => withTerrain(p, { seed: v.seed, settings: { ...v.settings, quality: terrainValues(p).quality } }));
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card texture-library" aria-labelledby="env-saved-title">
        <div className="card-head">
          <h2 id="env-saved-title">Mes décors</h2>
          <button
            type="button"
            className="button small primary"
            disabled={!ready}
            onClick={() => {
              let name = '';
              api.update((p) => {
                const result = saveEnvironment(p, TEMPLATE_LABELS[templateOf(p)]);
                name = result.name;
                return result.project;
              });
              if (name !== '') setNotice(`« ${name} » enregistré.`);
            }}
          >
            Enregistrer ce décor
          </button>
        </div>
        {saved.length === 0 ? (
          <p className="muted">Aucun décor enregistré. « Enregistrer ce décor » garde le modèle, la graine et les réglages dans ce projet.</p>
        ) : (
          <ul className="library-list">
            {saved.map((e) => (
              <li key={e.id} className="saved-env">
                <button type="button" className="button" onClick={() => api.update((p) => openEnvironment(p, e.id))} aria-label={`Ouvrir « ${e.name} »`}>
                  {e.name}
                </button>
                <button type="button" className="button small" onClick={() => api.update((p) => removeEnvironment(p, e.id))} aria-label={`Supprimer « ${e.name} »`}>
                  Supprimer
                </button>
              </li>
            ))}
          </ul>
        )}
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
      </section>

      {wide && inspector ? createPortal(settingsPanel, inspector) : null}
      {!wide && (
        <Drawer open={drawerOpen} setOpen={setDrawerOpen}>
          {settingsPanel}
        </Drawer>
      )}
    </div>
  );
}
