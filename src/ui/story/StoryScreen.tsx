/**
 * The Scénario section: tabs Scénario, Personnages, Lieux, Univers; the
 * editor with its outline and the list of things to check; on computers,
 * the sheet under the cursor in the inspector.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { download } from '../../app/download.ts';
import { fileName } from '../../app/format.ts';
import { emptyHistory, freeId, record, redoStep, sheetName, storyOf, undoStep, withStory, type History } from '../../app/story.ts';
import type { ProjectsApi } from '../../app/useProjects.ts';
import { findSheet, type Issue } from '../../core/screenplay/analyze.ts';
import { StoryAnalyzer } from '../../workers/storyAnalyzer.ts';
import { newCharacter, newPlace, type CharacterSheet, type PlaceSheet, type Story, type StoryContext } from '../../core/screenplay/context.ts';
import { dominantEol, moveScene } from '../../core/screenplay/edit.ts';
import { emotionLabel } from '../../core/screenplay/emotions.ts';
import { exportFountain, exportText, importFountain, importText } from '../../core/screenplay/fountain.ts';
import { dialogueAt, parseScreenplay, sceneAt, type Scene, type Screenplay } from '../../core/screenplay/parse.ts';
import { EXAMPLE_SCREENPLAY } from '../../core/screenplay/samples.ts';
import type { Project } from '../../storage/project.ts';
import { ScriptEditor, type ScriptEditorHandle, type ScriptSnapshot } from './ScriptEditor.tsx';
import { CharacterForm, PlaceForm, UniverseForm, type Change } from './Sheets.tsx';
import { sameLineBreaks } from './editor.ts';

type Tab = 'script' | 'characters' | 'places' | 'universe';
const TABS: readonly [Tab, string][] = [
  ['script', 'Scénario'],
  ['characters', 'Personnages'],
  ['places', 'Lieux'],
  ['universe', 'Univers'],
];

/** "1 min 05 s", "8 s". */
export function formatSceneDuration(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

/* ---------- outline ---------- */

function Outline({ play, current, onGo, onMove, draggable }: { play: Screenplay; current: number; onGo: (line: number) => void; onMove: (from: number, to: number) => void; draggable: boolean }): ReactElement {
  const total = play.scenes.reduce((t, s) => t + s.duration, 0);
  const [over, setOver] = useState<number | null>(null);
  const n = play.scenes.length;
  return (
    <nav className="outline" aria-label="Plan du scénario">
      <p className="outline-total">
        {n} scène{n > 1 ? 's' : ''} · environ {formatSceneDuration(total)}
      </p>
      {n === 0 && <p className="muted">Les scènes apparaissent ici dès qu’un en-tête est écrit (par exemple « INT. CUISINE — JOUR »).</p>}
      <ol>
        {play.scenes.map((s, i) => (
          <li
            key={`${s.line}-${s.heading}`}
            className={['outline-item', current === i ? 'current' : '', over === i ? 'drop' : ''].join(' ').trim()}
            draggable={draggable}
            onDragStart={(e: DragEvent) => {
              e.dataTransfer.setData('text/x-clap-scene', String(i));
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e: DragEvent) => {
              if (!e.dataTransfer.types.includes('text/x-clap-scene')) return;
              e.preventDefault();
              setOver(i);
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e: DragEvent) => {
              e.preventDefault();
              setOver(null);
              const from = Number(e.dataTransfer.getData('text/x-clap-scene'));
              if (Number.isInteger(from)) onMove(from, i);
            }}
          >
            {s.sequence && (i === 0 || play.scenes[i - 1]?.sequence !== s.sequence) && <p className="outline-sequence">{s.sequence}</p>}
            <button type="button" className="outline-go" onClick={() => onGo(s.line)}>
              <span className="outline-num">{s.number ?? i + 1}</span>
              <span className="outline-heading">{s.heading}</span>
              <span className="outline-meta">
                {formatSceneDuration(s.duration)}
                {s.characters.length > 0 && ` · ${s.characters.join(', ')}`}
              </span>
            </button>
            <span className="outline-move">
              <button type="button" className="button small" aria-label={`Monter la scène ${i + 1}`} disabled={i === 0} onClick={() => onMove(i, i - 1)}>
                ↑
              </button>
              <button type="button" className="button small" aria-label={`Descendre la scène ${i + 1}`} disabled={i === n - 1} onClick={() => onMove(i, i + 1)}>
                ↓
              </button>
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* ---------- things to check ---------- */

/** Stable, unique key: sheet id, or kind + line + text (+ rank among equals). */
function issueKey(issue: Issue, index: number, all: readonly Issue[]): string {
  if ('id' in issue) return `${issue.kind}-${issue.id}`;
  const base = `${issue.kind}-${issue.line}-${'name' in issue ? issue.name : issue.text}`;
  const rank = all.slice(0, index).filter((o) => !('id' in o) && `${o.kind}-${o.line}-${'name' in o ? o.name : o.text}` === base).length;
  return `${base}-${rank}`;
}

function Issues({ issues, onCreate, onGo, onShow }: { issues: Issue[]; onCreate: (kind: 'character' | 'place', name: string) => void; onGo: (line: number) => void; onShow: (tab: Tab) => void }): ReactElement {
  if (issues.length === 0) return <p className="muted">Rien à vérifier : chaque personnage et chaque lieu a sa fiche.</p>;
  return (
    <ul className="issues">
      {issues.map((issue, i) => (
        <li key={issueKey(issue, i, issues)}>
          <p>{issue.message}</p>
          <div className="row">
            {issue.kind === 'missing-character' && (
              <button type="button" className="button small" onClick={() => onCreate('character', issue.name)}>
                Créer la fiche
              </button>
            )}
            {issue.kind === 'missing-place' && (
              <button type="button" className="button small" onClick={() => onCreate('place', issue.name)}>
                Créer la fiche
              </button>
            )}
            {'line' in issue && (
              <button type="button" className="button small" onClick={() => onGo(issue.line)}>
                Voir la ligne
              </button>
            )}
            {issue.kind === 'unused-character' && (
              <button type="button" className="button small" onClick={() => onShow('characters')}>
                Voir la fiche
              </button>
            )}
            {issue.kind === 'unused-place' && (
              <button type="button" className="button small" onClick={() => onShow('places')}>
                Voir la fiche
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ---------- sheet lists ---------- */

function SheetList<T extends { id: string; name: string }>({
  title,
  items,
  open,
  setOpen,
  onAdd,
  onRemove,
  render,
  addLabel,
}: {
  title: string;
  items: readonly T[];
  open: string | null;
  setOpen: (id: string | null) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
  render: (item: T) => ReactElement;
  addLabel: string;
}): ReactElement {
  return (
    <div className="sheets">
      <h2 className="visually-hidden">{title}</h2>
      {items.length === 0 && <p className="muted">Aucune fiche pour l’instant.</p>}
      {items.map((item) => (
        <section key={item.id} className="card sheet">
          <div className="sheet-head">
            <button type="button" className="sheet-title" aria-expanded={open === item.id} onClick={() => setOpen(open === item.id ? null : item.id)}>
              <span className="caret" aria-hidden="true">
                {open === item.id ? '▾' : '▸'}
              </span>
              {item.name || 'Sans nom'}
            </button>
            <button type="button" className="button small" aria-label={`Supprimer la fiche ${item.name || 'sans nom'}`} onClick={() => onRemove(item.id)}>
              Supprimer
            </button>
          </div>
          {open === item.id && render(item)}
        </section>
      ))}
      <button type="button" className="button" onClick={onAdd}>
        {addLabel}
      </button>
    </div>
  );
}

/* ---------- the screen ---------- */

/** Sheet or summary for what is under the cursor (computer inspector). */
function CursorPanel({ play, line, ctx, setCtx, onCreate }: { play: Screenplay; line: number; ctx: StoryContext; setCtx: (c: StoryContext, key: string) => void; onCreate: (kind: 'character' | 'place', name: string) => void }): ReactElement {
  const scene: Scene | null = sceneAt(play, line);
  const dialogue = dialogueAt(play, line);
  if (dialogue) {
    const sheet = findSheet(ctx.characters, dialogue.character);
    return (
      <section aria-label="Fiche sous le curseur">
        <h3>Personnage : {dialogue.character}</h3>
        {sheet ? (
          <CharacterForm key={sheet.id} sheet={sheet} others={ctx.characters} onChange={(s, key) => setCtx({ ...ctx, characters: ctx.characters.map((c) => (c.id === s.id ? s : c)) }, `${s.id}.${key}`)} />
        ) : (
          <button type="button" className="button" onClick={() => onCreate('character', dialogue.character)}>
            Créer la fiche
          </button>
        )}
      </section>
    );
  }
  if (scene) {
    const sheet = scene.location ? findSheet(ctx.places, scene.location) : undefined;
    const emotions = scene.indications.filter((i) => i.emotion).map((i) => emotionLabel(i.emotion as string));
    return (
      <section aria-label="Fiche sous le curseur">
        <h3>Scène : {scene.heading}</h3>
        <p className="muted">
          Durée estimée : {formatSceneDuration(scene.duration)}
          {emotions.length > 0 && ` · ${emotions.join(', ')}`}
        </p>
        {scene.location &&
          (sheet ? (
            <>
              <h4>Lieu : {sheet.name}</h4>
              <PlaceForm key={sheet.id} sheet={sheet} onChange={(s, key) => setCtx({ ...ctx, places: ctx.places.map((p) => (p.id === s.id ? s : p)) }, `${s.id}.${key}`)} />
            </>
          ) : (
            <button type="button" className="button" onClick={() => onCreate('place', scene.location)}>
              Créer la fiche du lieu
            </button>
          ))}
      </section>
    );
  }
  return <p className="muted">Placez le curseur dans une scène ou une réplique pour voir sa fiche.</p>;
}

const EMPTY_PLAY: Screenplay = { format: 1, title: {}, sequences: [], preamble: [], scenes: [], lines: [] };

export function StoryScreen({ api, project, wide, inspector }: { api: ProjectsApi; project: Project; wide: boolean; inspector: HTMLElement | null }): ReactElement {
  const story = useMemo(() => storyOf(project), [project]);
  const [tab, setTab] = useState<Tab>('script');
  const [panel, setPanel] = useState<'outline' | 'issues' | null>(null);
  const [cursorLine, setCursorLine] = useState(0);
  const [openSheet, setOpenSheet] = useState<string | null>(null);
  const [history, setHistory] = useState<History<StoryContext>>(emptyHistory);
  const [notice, setNotice] = useState<string | null>(null);
  const editor = useRef<ScriptEditorHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [initial] = useState<ScriptSnapshot>(() => story.screenplay);

  const text = story.screenplay.text;
  const ctx = story.context;

  // Analysis in a worker: line types for the editor, structure, checks.
  const [{ play, issues }, setAnalysis] = useState<{ play: Screenplay; issues: Issue[] }>({ play: EMPTY_PLAY, issues: [] });
  const analyzer = useRef<StoryAnalyzer | null>(null);
  const latest = useRef({ text: initial.text, version: 0, ctx });
  useEffect(() => {
    const a = new StoryAnalyzer((r) => {
      editor.current?.setTypes(r.types, r.version);
      setAnalysis({ play: r.play, issues: r.issues });
    });
    analyzer.current = a;
    const { text: t, version, ctx: c } = latest.current;
    a.request({ version, text: t, context: c });
    return () => {
      a.dispose();
      analyzer.current = null;
    };
  }, []);
  const onText = useCallback((t: string, version: number) => {
    latest.current = { ...latest.current, text: t, version };
    analyzer.current?.request({ version, text: t, context: latest.current.ctx });
  }, []);
  useEffect(() => {
    if (latest.current.ctx === ctx) return;
    latest.current = { ...latest.current, ctx };
    analyzer.current?.request({ version: latest.current.version, text: latest.current.text, context: ctx });
  }, [ctx]);

  // Names offered by completion: sheets first, then names already written.
  const names = useRef({ characters: [] as string[], places: [] as string[] });
  useEffect(() => {
    const uniq = (list: string[]): string[] => [...new Map(list.filter((x) => x.trim() !== '').map((x) => [x.toLocaleUpperCase('fr-FR'), x])).values()];
    names.current = {
      characters: uniq([...ctx.characters.map((c) => c.name), ...play.scenes.flatMap((s) => s.characters)]),
      places: uniq([...ctx.places.map((p) => p.name), ...play.scenes.map((s) => s.location)]),
    };
  }, [ctx, play]);
  const getNames = useCallback(() => names.current, []);

  // Only this project: a late edit must never land in another one.
  const projectId = project.id;
  const apiUpdate = api.update;
  const update = useCallback((change: (s: Story) => Story) => apiUpdate((p) => (p.id === projectId ? withStory(p, change(storyOf(p))) : p)), [apiUpdate, projectId]);

  const { registerFlush } = api;
  useEffect(() => registerFlush(() => editor.current?.flush()), [registerFlush]);

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const onScript = useCallback((s: ScriptSnapshot) => update((st) => ({ ...st, screenplay: s })), [update]);

  const setCtx = (next: StoryContext, key: string): void => {
    setHistory((h) => record(h, ctx, key, performance.now()));
    update((st) => ({ ...st, context: next }));
  };
  const undoCtx = (): void => {
    const step = undoStep(history, ctx);
    if (!step) return;
    setHistory(step.history);
    update((st) => ({ ...st, context: step.value }));
  };
  const redoCtx = (): void => {
    const step = redoStep(history, ctx);
    if (!step) return;
    setHistory(step.history);
    update((st) => ({ ...st, context: step.value }));
  };

  const createSheet = (kind: 'character' | 'place', name: string): void => {
    const used = [...ctx.characters.map((c) => c.id), ...ctx.places.map((p) => p.id)];
    if (kind === 'character') {
      const sheet = newCharacter(freeId('c', used), sheetName(name));
      setCtx({ ...ctx, characters: [...ctx.characters, sheet] }, 'characters:add');
      setOpenSheet(sheet.id);
    } else {
      const sheet = newPlace(freeId('p', used), sheetName(name));
      setCtx({ ...ctx, places: [...ctx.places, sheet] }, 'places:add');
      setOpenSheet(sheet.id);
    }
    setNotice(`Fiche « ${sheetName(name)} » créée.`);
  };

  const go = (line: number): void => {
    setTab('script');
    setPanel(null);
    // The editor may be mounting (tab change): wait a frame.
    requestAnimationFrame(() => editor.current?.gotoLine(line));
  };

  const move = (from: number, to: number): void => {
    const h = editor.current;
    if (!h) return;
    const current = h.snapshot().text;
    const next = moveScene(current, from, to);
    if (next === current) return;
    // A click, not typing: parsing here once is fine.
    h.replace(next, parseScreenplay(next).scenes[to]?.line ?? 0);
    h.flush();
    setNotice(`Scène déplacée en position ${to + 1}.`);
  };

  const insertExample = (): void => {
    const h = editor.current;
    if (!h) return;
    const current = h.snapshot().text;
    const eol = h.lineBreak();
    const blankEnd = current.endsWith(eol + eol) ? '' : current.endsWith(eol) ? eol : eol + eol;
    const base = current.trim() === '' ? '' : current + blankEnd;
    // The example takes the text's line endings.
    h.replace(base + sameLineBreaks(EXAMPLE_SCREENPLAY, eol), base === '' ? 0 : base.split(eol).length - 1);
    h.flush();
  };

  const importFile = async (file: File): Promise<void> => {
    const raw = await file.text();
    const read = /\.fountain$/i.test(file.name) ? importFountain(raw) : importText(raw);
    // Mixed line endings are made the same, so editor and analysis count lines alike.
    const mixed = new Set(read.match(/\r\n|\n|\r/g) ?? []).size > 1;
    const next = mixed ? sameLineBreaks(read, dominantEol(read)) : read;
    const h = editor.current;
    if (!h) return;
    if (h.snapshot().text.trim() !== '' && !window.confirm('Remplacer le scénario actuel par ce fichier ? Vous pourrez annuler avec ↶.')) return;
    h.replace(next, 0);
    h.flush();
    setNotice(`« ${file.name} » importé.${mixed ? ' Ses fins de ligne ont été uniformisées.' : ''}`);
  };

  const exportAs = (kind: 'txt' | 'fountain'): void => {
    const h = editor.current;
    const current = h ? h.snapshot().text : text;
    if (kind === 'txt') download(exportText(current), fileName(project.name, '.txt'), 'text/plain;charset=utf-8');
    else download(exportFountain(current), fileName(project.name, '.fountain'), 'text/plain;charset=utf-8');
  };

  const sceneIndex = play.scenes.findIndex((s) => cursorLine >= s.line && cursorLine <= s.endLine);
  const outline = <Outline play={play} current={sceneIndex} onGo={go} onMove={move} draggable={wide} />;
  const issueList = <Issues issues={issues} onCreate={createSheet} onGo={go} onShow={setTab} />;

  const sheetUndo = (
    <div className="row sheet-undo">
      <button type="button" className="button small" disabled={history.past.length === 0} onClick={undoCtx}>
        ↶ Annuler
      </button>
      <button type="button" className="button small" disabled={history.future.length === 0} onClick={redoCtx}>
        ↷ Rétablir
      </button>
    </div>
  );

  return (
    <section className="story" aria-labelledby="section-title">
      <h1 id="section-title" className="visually-hidden">
        Scénario
      </h1>
      <div className="story-tabs" role="tablist" aria-label="Scénario et fiches">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`} className="story-tab" onClick={() => setTab(id)}>
            {label}
            {id === 'characters' && ctx.characters.length > 0 && <span className="count">{ctx.characters.length}</span>}
            {id === 'places' && ctx.places.length > 0 && <span className="count">{ctx.places.length}</span>}
          </button>
        ))}
      </div>

      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      {/* Always mounted: the editor keeps its text, cursor and undo history. */}
      <div id="panel-script" role="tabpanel" aria-labelledby="tab-script" className="story-script" hidden={tab !== 'script'}>
          <div className="story-toolbar">
            {!wide && (
              <button type="button" className="button small" aria-expanded={panel === 'outline'} onClick={() => setPanel(panel === 'outline' ? null : 'outline')}>
                Plan · {play.scenes.length}
              </button>
            )}
            {!wide && (
              <button type="button" className="button small" aria-expanded={panel === 'issues'} onClick={() => setPanel(panel === 'issues' ? null : 'issues')}>
                À vérifier · {issues.length}
              </button>
            )}
            <details
              className="menu"
              onClick={(e) => {
                // Close the menu once an item is chosen.
                if ((e.target as HTMLElement).closest('.menu-items button')) e.currentTarget.open = false;
              }}
            >
              <summary className="button small">Fichier</summary>
              <div className="menu-items">
                <button type="button" onClick={insertExample}>
                  Insérer un exemple
                </button>
                <button type="button" onClick={() => fileInput.current?.click()}>
                  Importer (.txt, .fountain)
                </button>
                <button type="button" onClick={() => exportAs('txt')}>
                  Exporter en .txt
                </button>
                <button type="button" onClick={() => exportAs('fountain')}>
                  Exporter en .fountain
                </button>
              </div>
            </details>
            <input
              ref={fileInput}
              type="file"
              hidden
              accept=".txt,.fountain,.spmd,text/plain"
              aria-label="Fichier de scénario à importer"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) importFile(f).catch((err: unknown) => setNotice(`Import impossible : ${err instanceof Error ? err.message : String(err)}`));
              }}
            />
            <button type="button" className="button small" disabled title="Arrive au bloc 8">
              Mettre en scène
            </button>
          </div>
          {!wide && panel && (
            <div className="story-panel" role="region" aria-label={panel === 'outline' ? 'Plan' : 'À vérifier'}>
              {panel === 'outline' ? outline : issueList}
            </div>
          )}
          <div className="story-body">
            {wide && outline}
            <ScriptEditor initial={initial} names={getNames} onChange={onScript} onCursor={setCursorLine} onText={onText} handle={editor} bar />
          </div>
        </div>

      {tab === 'characters' && (
        <div id="panel-characters" role="tabpanel" aria-labelledby="tab-characters">
          {sheetUndo}
          <SheetList<CharacterSheet>
            title="Personnages"
            items={ctx.characters}
            open={openSheet}
            setOpen={setOpenSheet}
            addLabel="Ajouter un personnage"
            onAdd={() => createSheet('character', 'Nouveau personnage')}
            onRemove={(id) => setCtx({ ...ctx, characters: ctx.characters.filter((c) => c.id !== id).map((c) => ({ ...c, relations: c.relations.filter((r) => r.to !== id) })) }, 'characters:remove')}
            render={(c) => <CharacterForm sheet={c} others={ctx.characters} onChange={((s, key) => setCtx({ ...ctx, characters: ctx.characters.map((x) => (x.id === s.id ? s : x)) }, `${s.id}.${key}`)) as Change<CharacterSheet>} />}
          />
        </div>
      )}

      {tab === 'places' && (
        <div id="panel-places" role="tabpanel" aria-labelledby="tab-places">
          {sheetUndo}
          <SheetList<PlaceSheet>
            title="Lieux"
            items={ctx.places}
            open={openSheet}
            setOpen={setOpenSheet}
            addLabel="Ajouter un lieu"
            onAdd={() => createSheet('place', 'Nouveau lieu')}
            onRemove={(id) => setCtx({ ...ctx, places: ctx.places.filter((p) => p.id !== id) }, 'places:remove')}
            render={(p) => <PlaceForm sheet={p} onChange={(s, key) => setCtx({ ...ctx, places: ctx.places.map((x) => (x.id === s.id ? s : x)) }, `${s.id}.${key}`)} />}
          />
        </div>
      )}

      {tab === 'universe' && (
        <div id="panel-universe" role="tabpanel" aria-labelledby="tab-universe">
          {sheetUndo}
          <section className="card">
            <UniverseForm sheet={ctx.universe} onChange={(u, key) => setCtx({ ...ctx, universe: u }, `universe.${key}`)} />
          </section>
        </div>
      )}

      {wide &&
        inspector &&
        createPortal(
          <div className="story-inspector">
            <CursorPanel play={play} line={cursorLine} ctx={ctx} setCtx={setCtx} onCreate={createSheet} />
            <h3>À vérifier · {issues.length}</h3>
            {issueList}
          </div>,
          inspector,
        )}
    </section>
  );
}
