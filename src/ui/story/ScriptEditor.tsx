/**
 * The screenplay editor (CodeMirror 6). The editor owns the text while it
 * is open; changes reach the project 250 ms after the last keystroke, or
 * right away through `flush` (page hidden, project switch: see
 * ProjectsApi.registerFlush).
 */
import { redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import { EditorSelection, type EditorState } from '@codemirror/state';
import { EditorView, type ViewUpdate } from '@codemirror/view';
import { useEffect, useImperativeHandle, useRef, useState, type ReactElement, type Ref } from 'react';
import { createState, insertAction, insertDialogue, insertEmotion, insertScene, insertTransition, lineBreakOf, type Names } from './editor.ts';

export interface ScriptSnapshot {
  text: string;
  selection: { anchor: number; head: number };
}

export interface ScriptEditorHandle {
  /** Sends a pending change now. */
  flush(): void;
  /** Current text, including changes not sent yet. */
  snapshot(): ScriptSnapshot;
  /** Replaces the whole text (can be undone). */
  replace(text: string, cursor?: number): void;
  /** Puts the cursor at the start of a line (0-based) and shows it. */
  gotoLine(line: number): void;
}

export interface ScriptEditorProps {
  initial: ScriptSnapshot;
  names: () => Names;
  onChange: (s: ScriptSnapshot) => void;
  /** Line (0-based) of the cursor, as soon as it moves. */
  onCursor: (line: number) => void;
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

export function ScriptEditor({ initial, names, onChange, onCursor, handle, bar }: ScriptEditorProps): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callbacks = useRef({ onChange, onCursor });
  /** Read once, when the editor is created. */
  const start = useRef({ initial, names });
  const make = useRef<(s: ScriptSnapshot) => EditorState>(() => {
    throw new Error('editor not ready');
  });
  const [depth, setDepth] = useState({ undo: 0, redo: 0 });
  useKeyboardInset();

  useEffect(() => {
    callbacks.current = { onChange, onCursor };
  }, [onChange, onCursor]);

  // Created once; the parent remounts the editor for another project.
  useEffect(() => {
    const flushNow = (): void => {
      if (timer.current === null || !view.current) return;
      clearTimeout(timer.current);
      timer.current = null;
      callbacks.current.onChange(snap(view.current));
    };
    const onUpdate = (u: ViewUpdate): void => {
      if (u.selectionSet || u.docChanged) {
        callbacks.current.onCursor(u.state.doc.lineAt(u.state.selection.main.head).number - 1);
        if (timer.current !== null) clearTimeout(timer.current);
        timer.current = setTimeout(flushNow, DELAY_MS);
      }
      if (u.docChanged || u.transactions.length) setDepth({ undo: undoDepth(u.state), redo: redoDepth(u.state) });
    };
    make.current = (s) => createState({ ...s, names: start.current.names, onUpdate });
    const v = new EditorView({ state: make.current(start.current.initial), parent: host.current as HTMLDivElement });
    view.current = v;
    callbacks.current.onCursor(v.state.doc.lineAt(v.state.selection.main.head).number - 1);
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
    replace(text, cursor) {
      const v = view.current;
      if (!v) return;
      const pos = Math.min(cursor ?? v.state.selection.main.head, text.length);
      if (v.state.lineBreak !== lineBreakOf(text)) {
        // Other line endings: a fresh editor keeps them exactly.
        v.setState(make.current({ text, selection: { anchor: pos, head: pos } }));
        callbacks.current.onChange(snap(v));
        return;
      }
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text }, selection: EditorSelection.cursor(pos), scrollIntoView: true, userEvent: 'input.replace' });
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
