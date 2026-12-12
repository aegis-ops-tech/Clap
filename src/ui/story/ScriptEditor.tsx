/**
 * The screenplay editor (CodeMirror 6). The editor owns the text while it
 * is open; changes reach the project 250 ms after the last keystroke, or
 * right away through `flush` (page hidden, project switch: see
 * ProjectsApi.registerFlush).
 */
import { redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import { EditorSelection } from '@codemirror/state';
import { EditorView, type ViewUpdate } from '@codemirror/view';
import { useEffect, useImperativeHandle, useRef, useState, type ReactElement, type Ref } from 'react';
import type { LineType } from '../../core/screenplay/parse.ts';
import { createState, insertAction, insertDialogue, insertEmotion, insertScene, insertTransition, lineBreakOf, separatorCompartment, separatorFor, setLineTypes, type Names } from './editor.ts';

export interface ScriptSnapshot {
  text: string;
  selection: { anchor: number; head: number };
}

export interface ScriptEditorHandle {
  /** Sends a pending change now. */
  flush(): void;
  /** Current text, including changes not sent yet. */
  snapshot(): ScriptSnapshot;
  /**
   * Replaces the whole text (can be undone), cursor at the start of
   * `cursorLine` (0-based). Text with other line endings than the current
   * one switches the editor to them, keeping the undo history.
   */
  replace(text: string, cursorLine?: number): void;
  /** Line break of the text ("\n", "\r\n" or "\r"). */
  lineBreak(): string;
  /** Applies the worker's line types if they belong to the current text. */
  setTypes(types: LineType[], version: number): void;
  /** Puts the cursor at the start of a line (0-based) and shows it. */
  gotoLine(line: number): void;
}

export interface ScriptEditorProps {
  initial: ScriptSnapshot;
  names: () => Names;
  onChange: (s: ScriptSnapshot) => void;
  /** Line (0-based) of the cursor, as soon as it moves. */
  onCursor: (line: number) => void;
  /** Every new text, at once (for the analysis worker), with its version. */
  onText: (text: string, version: number) => void;
  handle: Ref<ScriptEditorHandle>;
  /** Shows the insertion bar (always on phones, on request elsewhere). */
  bar: boolean;
}

const DELAY_MS = 250;

const snap = (view: EditorView): ScriptSnapshot => ({
  // sliceDoc keeps the text's own line breaks (doc.toString() uses "\n").
  text: view.state.sliceDoc(),
  selection: { anchor: view.state.selection.main.anchor, head: view.state.selection.main.head },
});

/** Height hidden by the on-screen keyboard, for browsers that do not resize the page. */
function useKeyboardInset(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const set = (): void => {
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      document.documentElement.style.setProperty('--kb', `${Math.round(kb)}px`);
      document.documentElement.classList.toggle('keyboard-open', kb > 80);
    };
    set();
    vv.addEventListener('resize', set);
    vv.addEventListener('scroll', set);
    return () => {
      vv.removeEventListener('resize', set);
      vv.removeEventListener('scroll', set);
      document.documentElement.style.removeProperty('--kb');
      document.documentElement.classList.remove('keyboard-open');
    };
  }, []);
}

export function ScriptEditor({ initial, names, onChange, onCursor, onText, handle, bar }: ScriptEditorProps): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callbacks = useRef({ onChange, onCursor, onText });
  const version = useRef(0);
  /** Read once, when the editor is created. */
  const start = useRef({ initial, names });
  const [depth, setDepth] = useState({ undo: 0, redo: 0 });
  useKeyboardInset();

  useEffect(() => {
    callbacks.current = { onChange, onCursor, onText };
  }, [onChange, onCursor, onText]);

  // Created once; the parent remounts the editor for another project.
  useEffect(() => {
    const flushNow = (): void => {
      if (timer.current === null || !view.current) return;
      clearTimeout(timer.current);
      timer.current = null;
      callbacks.current.onChange(snap(view.current));
    };
    const onUpdate = (u: ViewUpdate): void => {
      if (u.docChanged) {
        version.current++;
        callbacks.current.onText(u.state.sliceDoc(), version.current);
      }
      if (u.selectionSet || u.docChanged) {
        callbacks.current.onCursor(u.state.doc.lineAt(u.state.selection.main.head).number - 1);
        if (timer.current !== null) clearTimeout(timer.current);
        timer.current = setTimeout(flushNow, DELAY_MS);
      }
      if (u.docChanged || u.transactions.length) setDepth({ undo: undoDepth(u.state), redo: redoDepth(u.state) });
    };
    const v = new EditorView({ state: createState({ ...start.current.initial, names: start.current.names, onUpdate }), parent: host.current as HTMLDivElement });
    view.current = v;
    callbacks.current.onCursor(v.state.doc.lineAt(v.state.selection.main.head).number - 1);
    callbacks.current.onText(v.state.sliceDoc(), version.current);
    return () => {
      flushNow();
      v.destroy();
      view.current = null;
    };
  }, []);

  useImperativeHandle(handle, () => ({
    flush() {
      if (timer.current === null || !view.current) return;
      clearTimeout(timer.current);
      timer.current = null;
      callbacks.current.onChange(snap(view.current));
    },
    snapshot: () => (view.current ? snap(view.current) : initial),
    replace(text, cursorLine) {
      const v = view.current;
      if (!v) return;
      // The separator first (no change to the history), then the text, split by it.
      if (v.state.lineBreak !== lineBreakOf(text)) v.dispatch({ effects: separatorCompartment.reconfigure(separatorFor(text)) });
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text }, userEvent: 'input.replace' });
      const doc = v.state.doc;
      const line = cursorLine === undefined ? null : doc.line(Math.min(doc.lines, Math.max(1, cursorLine + 1)));
      const pos = line ? line.from : Math.min(v.state.selection.main.head, doc.length);
      v.dispatch({ selection: EditorSelection.cursor(pos), effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: 24 }) });
    },
    lineBreak: () => view.current?.state.lineBreak ?? '\n',
    setTypes(types, forVersion) {
      const v = view.current;
      if (!v || forVersion !== version.current) return;
      v.dispatch({ effects: setLineTypes.of(types) });
    },
    gotoLine(line) {
      const v = view.current;
      if (!v) return;
      const l = v.state.doc.line(Math.min(v.state.doc.lines, Math.max(1, line + 1)));
      v.dispatch({ selection: EditorSelection.cursor(l.from), effects: EditorView.scrollIntoView(l.from, { y: 'start', yMargin: 24 }) });
      v.focus();
    },
  }));

  const run = (cmd: (v: EditorView) => unknown): void => {
    if (view.current) cmd(view.current);
  };

  return (
    <div className="script">
      <div ref={host} className="script-host" />
      {bar && (
        <div className="insert-bar" role="toolbar" aria-label="Insérer">
          {/* preventDefault keeps the keyboard open on phones. */}
          {(
            [
              ['Scène', insertScene],
              ['Action', insertAction],
              ['Réplique', insertDialogue],
              ['Émotion', insertEmotion],
              ['Transition', insertTransition],
            ] as const
          ).map(([label, cmd]) => (
            <button key={label} type="button" className="insert-button" onPointerDown={(e) => e.preventDefault()} onClick={() => run(cmd)}>
              {label}
            </button>
          ))}
          <button type="button" className="insert-button icon" aria-label="Annuler" disabled={depth.undo === 0} onPointerDown={(e) => e.preventDefault()} onClick={() => run(undo)}>
            ↶
          </button>
          <button type="button" className="insert-button icon" aria-label="Rétablir" disabled={depth.redo === 0} onPointerDown={(e) => e.preventDefault()} onClick={() => run(redo)}>
            ↷
          </button>
        </div>
      )}
    </div>
  );
}
