/**
 * Texture workshop (SPEC § 5.2): pick a material, tune it, see it on a
 * sphere or a cube, try eight variants, keep favourites in the library and
 * export PNG files. On a computer, the separate maps and a 3 × 3 repetition
 * are shown too.
 */
import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { download } from '../../app/download.ts';
import { fileName, formatDuration, formatSeed } from '../../app/format.ts';
import type { ProjectsApi } from '../../app/useProjects.ts';
import { textureMemory } from '../../app/memoryCache.ts';
import { MAP_LABELS, type TextureMap } from '../../app/textureFiles.ts';
import {
  isUsed,
  library,
  openFromLibrary,
  removeFromLibrary,
  renameInLibrary,
  saveToLibrary,
  suggestName,
  textureModule,
  variants,
  withMaterial,
  withWorkshop,
  workshopNode,
} from '../../app/textures.ts';
import { useComputed } from '../../app/useComputed.ts';
import type { GraphNode } from '../../core/graph/graph.ts';
import { normalize, type JsonValue } from '../../core/settings/schema.ts';
import { TEXTURE_MODULES } from '../../modules/texture/index.ts';
import type { Project } from '../../storage/project.ts';
import type { Services } from '../../storage/services.ts';
import { exportTexture } from '../../workers/exporter.ts';
import { Drawer } from '../Drawer.tsx';
import { SeedField } from '../SeedField.tsx';
import { SettingsForm } from '../SettingsForm.tsx';
import { MapCanvas } from './MapCanvas.tsx';
import { BACKEND_LABELS, Preview3D, type PreviewBackend } from './Preview3D.tsx';
import type { Shape } from './viewer.ts';

const THUMB_SETTINGS = { resolution: '256' } as const;
const MAPS: TextureMap[] = ['albedo', 'normal', 'height', 'roughness'];

/** A small lit preview of a texture node, computed at 256 px. */
function Thumb({ node, services, label }: { node: GraphNode; services: Services | null; label: string }): ReactElement {
  const thumbNode = useMemo(() => ({ ...node, settings: { ...node.settings, ...THUMB_SETTINGS } }), [node]);
  const { state } = useComputed(thumbNode, services, { cache: textureMemory, delayMs: 400 });
  return state.resource ? (
    <MapCanvas resource={state.resource} view="lit" label={label} className="thumb-canvas" />
  ) : (
    <span className="thumb-canvas thumb-wait" role="img" aria-label={`${label} (calcul…)`} />
  );
}

function Settings({ api, project, seedLocked, setSeedLocked }: { api: ProjectsApi; project: Project; seedLocked: boolean; setSeedLocked: (b: boolean) => void }): ReactElement {
  const node = workshopNode(project);
  const def = textureModule(node.module);
  const values = normalize(def.settings, node.settings);
  return (
    <div className="module-settings texture-settings">
      <h3>{def.label}</h3>
      <SeedField seed={node.seed} locked={seedLocked} onSeed={(seed) => api.update((p) => withWorkshop(p, { seed }))} onLock={setSeedLocked} />
      <div className="presets" role="group" aria-label="Préréglages">
        {Object.entries(def.presets).map(([id, preset]) => (
          <button
            key={id}
            type="button"
            className="button small"
            onClick={() =>
              api.update((p) => {
                const resolution = workshopNode(p).settings['resolution'];
                return withWorkshop(p, { settings: { ...(preset.values as Record<string, JsonValue>), ...(resolution === undefined ? {} : { resolution }) } });
              })
            }
          >
            {preset.label}
          </button>
        ))}
      </div>
      <SettingsForm
        schema={def.settings}
        values={values}
        onChange={(key, value) => api.update((p) => withWorkshop(p, { settings: { ...workshopNode(p).settings, [key]: value as JsonValue } }))}
      />
    </div>
  );
}

function LibraryItemRow({ id, name, node, services, onOpen, onRename, onRemove }: {
  id: string;
  name: string;
  node: GraphNode;
  services: Services | null;
  onOpen: () => void;
  onRename: (name: string) => void;
  onRemove: () => void;
}): ReactElement {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <li className="library-item">
      <button type="button" className="thumb-button" onClick={onOpen} aria-label={`Ouvrir « ${name} »`}>
        <Thumb node={node} services={services} label={name} />
      </button>
      <div className="library-meta">
        <input
          className="library-name"
          aria-label={`Nom de la texture ${id}`}
          value={draft ?? name}
          maxLength={80}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (draft !== null && draft !== name) onRename(draft);
            setDraft(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
        <span className="muted small">
          {textureModule(node.module).label} · {formatSeed(node.seed)}
        </span>
      </div>
      <button type="button" className="button small" onClick={onRemove} aria-label={`Supprimer « ${name} »`}>
        Supprimer
      </button>
    </li>
  );
}

export function TextureScreen({ api, project, wide, inspector }: { api: ProjectsApi; project: Project; wide: boolean; inspector: HTMLElement | null }): ReactElement {
  const node = workshopNode(project);
  const def = textureModule(node.module);
  const settings = normalize(def.settings, node.settings) as Record<string, JsonValue>;
  const { state, current, run, cancel } = useComputed(node, api.services, { cache: textureMemory });
  const [shape, setShape] = useState<Shape>('sphere');
  const [backend, setBackend] = useState<PreviewBackend>('loading');
  const [round, setRound] = useState(0);
  const [seedLocked, setSeedLocked] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const exportMenu = useRef<HTMLDetailsElement>(null);
  // `shown` may be the previous result for a moment (no flicker while a
  // slider moves); `resource` is only the result of the settings shown.
  const shown = state.resource;
  const resource = current && state.status === 'done' ? state.resource : null;
  const items = library(project);
  const options = variants(def, node.seed, node.settings, round, seedLocked);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const doExport = (maps: TextureMap[]): void => {
    if (!resource) return;
    if (exportMenu.current) exportMenu.current.open = false;
    setExporting(true);
    const base = fileName(`${def.label}-${formatSeed(node.seed)}`, '');
    void (async () => {
      try {
        const f = await exportTexture(resource, maps, base);
        download(f.bytes, f.name, f.type);
        setNotice(`« ${f.name} » enregistré.`);
      } catch (e) {
        setNotice(`Export impossible : ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        setExporting(false);
      }
    })();
  };

  const settingsPanel = <Settings api={api} project={project} seedLocked={seedLocked} setSeedLocked={setSeedLocked} />;
  let status: ReactNode;
  if (!current || state.status === 'running') status = `Calcul en cours… ${current ? Math.round(state.progress * 100) : 0} %`;
  else if (state.status === 'done') status = state.fromCache ? `Prête (déjà calculée, ${String(state.resource?.meta['width'] ?? '')} px).` : `Calculée en ${formatDuration(state.ms ?? 0)} (${String(state.resource?.meta['width'] ?? '')} px).`;
  else if (state.status === 'error') status = `Erreur : ${state.error ?? ''}`;
  else if (state.status === 'cancelled') status = 'Calcul annulé.';
  else status = 'En attente.';

  return (
    <div className="texture-screen">
      <div className="material-picker" role="radiogroup" aria-label="Matière">
        {TEXTURE_MODULES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={m.id === node.module}
            className="chip material-chip"
            onClick={() => {
              api.update((p) => withMaterial(p, m.id));
              setRound(0);
            }}
          >
            {m.label}
          </button>
        ))}
      </div>

      <section className="texture-stage" aria-label="Aperçu de la texture">
        <div className="texture-views">
          <div className="view-3d">
            <Preview3D resource={shown} shape={shape} onBackend={setBackend} />
            <div className="shape-toggle" role="group" aria-label="Forme de l’aperçu">
              <button type="button" className="chip" aria-pressed={shape === 'sphere'} onClick={() => setShape('sphere')}>
                Sphère
              </button>
              <button type="button" className="chip" aria-pressed={shape === 'cube'} onClick={() => setShape('cube')}>
                Cube
              </button>
            </div>
          </div>
          {wide && shown && (
            <div className="view-tiled">
              <MapCanvas resource={shown} view="tiled" label="Répétition 3 × 3 pour vérifier les raccords" />
              <span className="map-caption">Répétition 3 × 3</span>
            </div>
          )}
        </div>
        <div className="texture-status">
          <progress max={1} value={resource ? 1 : current ? state.progress : 0} aria-label="Progression du calcul" />
          <p role="status" className="engine-status" data-testid="texture-status">
            {status} <span className="muted">Aperçu : {BACKEND_LABELS[backend]}</span>
          </p>
          {resource && state.hash && <code className="texture-hash" data-testid="texture-hash" title={state.hash} hidden />}
          <div className="actions">
            {state.status === 'running' ? (
              <button type="button" className="button" onClick={cancel}>
                Annuler le calcul
              </button>
            ) : (
              <button type="button" className="button" onClick={run}>
                Recalculer
              </button>
            )}
            <button
              type="button"
              className="button primary"
              onClick={() => {
                const name = suggestName(project, def.label);
                api.update((p) => saveToLibrary(p, name).project);
                setNotice(`« ${name} » ajoutée à la bibliothèque.`);
              }}
            >
              Enregistrer dans la bibliothèque
            </button>
            <details className="menu" ref={exportMenu}>
              <summary className="button" aria-disabled={!resource || exporting}>
                {exporting ? 'Export…' : 'Exporter en PNG'}
              </summary>
              <div className="menu-items">
                {MAPS.map((m) => (
                  <button key={m} type="button" disabled={!resource || exporting} onClick={() => doExport([m])}>
                    {MAP_LABELS[m]}
                    {m === 'height' ? ' (16 bits)' : ''}
                  </button>
                ))}
                <button type="button" disabled={!resource || exporting} onClick={() => doExport(MAPS)}>
                  Les 4 cartes (.zip)
                </button>
              </div>
            </details>
          </div>
          {notice && (
            <p className="notice" role="status">
              {notice}
            </p>
          )}
        </div>
        {wide && shown && (
          <div className="map-row" aria-label="Cartes séparées">
            {MAPS.map((m) => (
              <figure key={m} className="map-figure">
                <MapCanvas resource={shown} view={m} label={`Carte : ${MAP_LABELS[m]}`} maxSide={256} />
                <figcaption>{MAP_LABELS[m]}</figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>

      <section className="card variants" aria-labelledby="variants-title">
        <div className="card-head">
          <h2 id="variants-title">Variantes</h2>
          <button type="button" className="button small" onClick={() => setRound((r) => r + 1)}>
            Autres variantes
          </button>
        </div>
        <p className="muted small">
          Huit essais à partir des réglages actuels{seedLocked ? ', avec la graine verrouillée' : ''}. Touchez-en un pour le reprendre.
        </p>
        <ul className="variant-grid">
          {options.map((v, i) => {
            const vNode: GraphNode = { id: `variant-${i}`, module: node.module, seed: v.seed, settings: v.settings, inputs: {} };
            return (
              <li key={`${round}-${i}`}>
                <button
                  type="button"
                  className="thumb-button"
                  aria-label={`Variante ${i + 1}`}
                  onClick={() => api.update((p) => withWorkshop(p, { seed: v.seed, settings: { ...v.settings, resolution: settings['resolution'] as JsonValue } }))}
                >
                  <Thumb node={vNode} services={api.services} label={`Variante ${i + 1}`} />
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card texture-library" aria-labelledby="library-title">
        <h2 id="library-title">Bibliothèque</h2>
        {items.length === 0 ? (
          <p className="muted">Aucune texture enregistrée. « Enregistrer dans la bibliothèque » garde la texture affichée dans ce projet.</p>
        ) : (
          <ul className="library-list">
            {items.map((item) => (
              <LibraryItemRow
                key={item.id}
                id={item.id}
                name={item.name}
                node={item.node}
                services={api.services}
                onOpen={() => {
                  api.update((p) => openFromLibrary(p, item.id));
                  setNotice(`« ${item.name} » ouverte.`);
                }}
                onRename={(name) => api.update((p) => renameInLibrary(p, item.id, name))}
                onRemove={() => {
                  if (isUsed(project, item.id)) {
                    setNotice(`« ${item.name} » est utilisée ailleurs dans le projet : elle est gardée.`);
                    return;
                  }
                  api.update((p) => removeFromLibrary(p, item.id));
                  setNotice(`« ${item.name} » supprimée.`);
                }}
              />
            ))}
          </ul>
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
