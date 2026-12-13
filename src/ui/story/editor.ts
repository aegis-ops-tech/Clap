/**
 * CodeMirror 6 setup for the screenplay editor: one class per line type,
 * name completion from the sheets, Tab from action to dialogue, and the
 * commands of the insertion bar.
 */
import { autocompletion, completionKeymap, startCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { Compartment, EditorSelection, EditorState, MapMode, RangeSetBuilder, StateEffect, StateField, type Extension, type Text, type TransactionSpec } from '@codemirror/state';
import { Decoration, EditorView, keymap, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { dominantEol } from '../../core/screenplay/edit.ts';
import { EMOTIONS } from '../../core/screenplay/emotions.ts';
import { FRENCH_TRANSITIONS, isHeadingText, isTransitionText, type LineType } from '../../core/screenplay/parse.ts';

/** Names offered by completion, read when completion runs. */
export interface Names {
  characters: readonly string[];
  places: readonly string[];
}

const upper = (s: string): string => s.toLocaleUpperCase('fr-FR');

/* ---------- line types ---------- */

/** Types computed by the analysis worker for one version of the text. */
export const setLineTypes = StateEffect.define<LineType[]>();

const DIALOGUE_SIDE = new Set<LineType>(['character', 'parenthetical', 'dialogue']);

/** Quick guess for a new or emptied line, until the worker answers. */
function guess(text: string, prev: LineType | undefined, kept: LineType | undefined): LineType {
  if (text.trim() === '') return 'blank';
  if (kept && kept !== 'blank') return kept;
  if (prev && DIALOGUE_SIDE.has(prev)) return /^\s*\(.*\)\s*$/.test(text) ? 'parenthetical' : 'dialogue';
  return 'action';
}

/**
 * Type of every line. The worker sends the exact types (setLineTypes);
 * meanwhile, edits shift the known types and guess the changed lines, so
 * nothing heavy runs on the interface thread while typing.
 */
export const lineTypeField = StateField.define<LineType[]>({
  create: (state) => Array.from({ length: state.doc.lines }, (_, i) => guess(state.doc.line(i + 1).text, undefined, undefined)),
  update(value, tr) {
    let v = value;
    if (tr.docChanged) {
      const a = tr.startState.doc;
      const b = tr.state.doc;
      const out: LineType[] = [];
      let nextA = 1;
      let nextB = 1;
      tr.changes.iterChangedRanges((fromA, toA, fromB, toB) => {
        const a1 = a.lineAt(fromA).number;
        const a2 = a.lineAt(toA).number;
        const b1 = b.lineAt(fromB).number;
        const b2 = b.lineAt(toB).number;
        // Unchanged lines before this change keep their type.
        for (let n = nextA; n < a1 && nextB < b1; n++, nextB++) out.push(v[n - 1] ?? 'action');
        const single = a1 === a2 && b1 === b2;
        for (let n = Math.max(b1, nextB); n <= b2; n++) {
          const t = b.line(n).text;
          // A line whose text did not change (lines added before or after it) keeps its type.
          let kept: LineType | undefined;
          if (single) kept = v[a1 - 1];
          else if (n === b2 && t === a.line(a2).text) kept = v[a2 - 1];
          else if (n === b1 && t === a.line(a1).text) kept = v[a1 - 1];
          out.push(guess(t, out[n - 2], kept));
        }
        nextA = Math.max(nextA, a2 + 1);
        nextB = Math.max(nextB, b2 + 1);
      });
      for (let n = nextA; nextB <= b.lines; n++, nextB++) out.push(v[n - 1] ?? 'action');
      v = out;
    }
    for (const e of tr.effects) if (e.is(setLineTypes) && e.value.length === tr.state.doc.lines) v = e.value;
    return v;
  },
});

/** Text of a line looks like a character's name (capitals, or "@Name"). */
function looksLikeName(text: string): boolean {
  const t = text.trim();
  if (t.startsWith('@')) return t.length > 1;
  // Not a heading (also forced ".CUISINE"), section, transition, centred
  // text, lyric, forced action or page break.
  if (/^[.#>=~!]/.test(t) || isHeadingText(t) || isTransitionText(t)) return false;
  return /\p{Lu}/u.test(t) && t === upper(t) && !t.endsWith(':');
}

/**
 * Whether a line belongs to a dialogue, read from the text around it (not
 * from the worker), so the insertion bar is right even mid-typing:
 * "name" for the name line, "speech" for the lines under it.
 */
export function dialogueRole(doc: Text, lineNo: number): 'name' | 'speech' | null {
  if (doc.line(lineNo).text.trim() === '') return null;
  let first = lineNo;
  while (first > 1 && doc.line(first - 1).text.trim() !== '') first--;
  if (!looksLikeName(doc.line(first).text)) return null;
  // A name needs a line under it, except the one being written.
  return first === lineNo ? 'name' : 'speech';
}

/* ---------- pending character name ---------- */

/**
 * Start of a line where a character name is being typed (after Tab or the
 * "Réplique" button). It is shown in capitals and written in capitals once
 * the cursor leaves the line, which works with phone keyboards that
 * compose words (no rewriting while typing).
 */
export const setCue = StateEffect.define<number | null>();

export const cueField = StateField.define<number | null>({
  create: () => null,
  update(value, tr) {
    let v: number | null = value;
    if (v !== null && tr.docChanged) {
      // Forgotten when the line break before it is deleted: the mark
      // must never move onto another line.
      const mapped = tr.changes.mapPos(v, -1, MapMode.TrackBefore);
      v = mapped !== null && (mapped === 0 || tr.state.doc.lineAt(mapped).from === mapped) ? mapped : null;
    }
    for (const e of tr.effects) if (e.is(setCue)) v = e.value;
    return v;
  },
});

/** When the cursor leaves the pending name line, write the name in capitals. */
const cueCapitals = EditorState.transactionFilter.of((tr) => {
  const pos = tr.state.field(cueField, false);
  if (pos === null || pos === undefined || tr.effects.some((e) => e.is(setCue))) return tr;
  const state = tr.state;
  const line = state.doc.lineAt(pos);
  const head = state.doc.lineAt(state.selection.main.head);
  if (head.number === line.number) return tr;
  const text = upper(line.text);
  const extra: TransactionSpec = { effects: setCue.of(null), sequential: true };
  if (text !== line.text) extra.changes = { from: line.from, to: line.to, insert: text };
  return [tr, extra];
});

/* ---------- decorations ---------- */

const lineDeco = new Map<string, Decoration>();
const decoFor = (cls: string): Decoration => {
  let d = lineDeco.get(cls);
  if (!d) {
    d = Decoration.line({ class: cls });
    lineDeco.set(cls, d);
  }
  return d;
};
const noteMark = Decoration.mark({ class: 'cm-sp-note-inline' });
const NOTE_RE = /\[\[[\s\S]*?\]\]/g;

function buildDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const types = view.state.field(lineTypeField);
  const cue = view.state.field(cueField);
  const cueLine = cue === null ? -1 : view.state.doc.lineAt(cue).number;
  for (const { from, to } of view.visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = view.state.doc.lineAt(pos);
      const type = line.number === cueLine ? 'cue' : (types[line.number - 1] ?? 'action');
      builder.add(line.from, line.from, decoFor(`cm-sp-${type}`));
      if (type !== 'note' && type !== 'boneyard' && line.text.includes('[[')) {
        for (const m of line.text.matchAll(NOTE_RE)) builder.add(line.from + m.index, line.from + m.index + m[0].length, noteMark);
      }
      pos = line.to + 1;
    }
  }
  return builder.finish();
}

const decorations = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildDecorations(view);
    }
    update(u: ViewUpdate): void {
      if (u.docChanged || u.viewportChanged || u.startState.field(cueField) !== u.state.field(cueField) || u.startState.field(lineTypeField) !== u.state.field(lineTypeField)) this.decorations = buildDecorations(u.view);
    }
  },
  { decorations: (v) => v.decorations },
);

/* ---------- completion ---------- */

/** Emotion and intention words, as typed in an indication. */
export const EMOTION_WORDS: readonly string[] = EMOTIONS.map((e) => e.label.toLocaleLowerCase('fr-FR'));

const HEADING_PREFIX_RE = /^\s*\.?(?:INT\.?\/EXT|EXT\.?\/INT|I\/E|INT|EXT|INTÉRIEUR|INTERIEUR|EXTÉRIEUR|EXTERIEUR|EST)[.\s]\s*/iu;

function emotionOptions(): Completion[] {
  return EMOTIONS.map((e) => ({ label: e.label.toLocaleLowerCase('fr-FR'), type: e.kind === 'emotion' ? 'emotion' : 'intention', detail: e.kind === 'emotion' ? 'émotion' : 'intention' }));
}

/** Completion of names, places, emotions and transitions, from the context of the line. */
export function screenplayCompletion(names: () => Names) {
  return (ctx: CompletionContext): CompletionResult | null => {
    const line = ctx.state.doc.lineAt(ctx.pos);
    const before = line.text.slice(0, ctx.pos - line.from);
    const cue = ctx.state.field(cueField);
    const word = ctx.matchBefore(/[\p{L}\p{N}'’ -]*$/u);
    const from = word ? word.from : ctx.pos;
    const typed = word?.text ?? '';

    // Indication: "(en colère" or "[[émotion : inquiet".
    const inParen = /^\s*\([^)]*$/.exec(before);
    const inNote = /\[\[\s*(?:émotion|emotion|ton|intention)s?\s*:?\s*([^\]]*)$/iu.exec(before);
    if (inParen || inNote) {
      const start = ctx.pos - (/[^(,:;]*$/.exec(before)?.[0].trimStart().length ?? 0);
      return { from: start, options: emotionOptions(), validFor: /^[\p{L}' -]*$/u };
    }

    // Scene heading: places after "INT. ".
    const prefix = HEADING_PREFIX_RE.exec(before);
    if (prefix && !before.slice(prefix[0].length).includes('—')) {
      const start = line.from + prefix[0].length;
      const options = names().places.map((p) => ({ label: upper(p), type: 'place', detail: 'lieu' }));
      return options.length ? { from: start, options, validFor: /^[\p{L}\p{N}'’ -]*$/u } : null;
    }

    // Character name or transition: a line in capitals after a blank line.
    const prevBlank = line.number === 1 || ctx.state.doc.line(line.number - 1).text.trim() === '';
    const isCueLine = cue !== null && ctx.state.doc.lineAt(cue).number === line.number;
    const looksLikeCue = prevBlank && typed !== '' && typed === upper(typed) && /\p{Lu}/u.test(typed) && from === line.from;
    if (isCueLine || looksLikeCue || (ctx.explicit && from === line.from && prevBlank)) {
      const chars = names().characters.map((c): Completion => ({
        label: upper(c),
        type: 'character',
        detail: 'personnage',
        apply: (view, _c, f, t) => {
          const eol = view.state.lineBreak;
          const name = upper(c);
          const l = view.state.doc.lineAt(f);
          const hasNext = l.number < view.state.doc.lines;
          view.dispatch({
            changes: { from: f, to: t, insert: hasNext ? name : name + eol },
            selection: { anchor: f + name.length + (hasNext ? 0 : eol.length) },
            effects: setCue.of(null),
          });
          if (hasNext) view.dispatch({ selection: { anchor: view.state.doc.line(l.number + 1).from } });
        },
      }));
      const transitions = isCueLine ? [] : FRENCH_TRANSITIONS.map((t): Completion => ({ label: t, type: 'transition', detail: 'transition' }));
      const options = [...chars, ...transitions];
      return options.length ? { from: line.from + (/^\s*@?/.exec(line.text)?.[0].length ?? 0), options, validFor: /^[\p{L}\p{N}'’ -]*$/u } : null;
    }
    return null;
  };
}

/* ---------- commands ---------- */

/**
 * Prepares a new paragraph after the cursor's line: returns where its text
 * goes and what to insert before and after so it is surrounded by blank
 * lines.
 */
function newParagraph(state: EditorState): { at: number; before: string; after: string; atEnd: boolean } {
  const eol = state.lineBreak;
  const doc = state.doc;
  let line = doc.lineAt(state.selection.main.head);
  if (line.text.trim() === '') {
    const prevBlank = line.number === 1 || doc.line(line.number - 1).text.trim() === '';
    const nextBlank = line.number >= doc.lines || doc.line(line.number + 1).text.trim() === '';
    return { at: line.from, before: prevBlank ? '' : eol, after: nextBlank ? '' : eol, atEnd: line.number === doc.lines };
  }
  // After the whole paragraph (a dialogue is not cut in two).
  while (line.number < doc.lines && doc.line(line.number + 1).text.trim() !== '') line = doc.line(line.number + 1);
  return { at: line.to, before: eol + eol, after: '', atEnd: line.number === doc.lines };
}

function insertParagraph(view: EditorView, text: string, select: [number, number] | null, extra: TransactionSpec = {}): void {
  const { at, before, after } = newParagraph(view.state);
  const start = at + before.length;
  view.dispatch({
    changes: { from: at, to: view.state.doc.lineAt(at).text.trim() === '' ? view.state.doc.lineAt(at).to : at, insert: before + text + after },
    selection: select ? EditorSelection.range(start + select[0], start + select[1]) : EditorSelection.cursor(start + text.length),
    scrollIntoView: true,
    userEvent: 'input',
    ...extra,
  });
  view.focus();
}

export function insertScene(view: EditorView): void {
  const text = 'INT. LIEU — JOUR';
  insertParagraph(view, text, [5, 9]);
  startCompletion(view);
}

export function insertAction(view: EditorView): void {
  insertParagraph(view, '', null);
}

export function insertDialogue(view: EditorView): void {
  const { at, before } = newParagraph(view.state);
  insertParagraph(view, '', null, {});
  view.dispatch({ effects: setCue.of(at + before.length) });
  startCompletion(view);
}

/** Indication in parentheses for a line of dialogue, a note elsewhere. */
export function insertEmotion(view: EditorView): void {
  const state = view.state;
  const eol = state.lineBreak;
  const line = state.doc.lineAt(state.selection.main.head);
  const role = dialogueRole(state.doc, line.number);
  const paren = /^\s*\(.*\)\s*$/.test(line.text);
  if (role === 'speech' && !paren) {
    view.dispatch({ changes: { from: line.from, insert: `()${eol}` }, selection: { anchor: line.from + 1 }, userEvent: 'input' });
  } else if (role === 'name' || (role === 'speech' && paren)) {
    const hasNext = line.number < state.doc.lines && state.doc.line(line.number + 1).text.trim() !== '';
    view.dispatch({ changes: { from: line.to, insert: `${eol}()${hasNext ? '' : eol}` }, selection: { anchor: line.to + eol.length + 1 }, userEvent: 'input' });
  } else if (line.text.trim() === '') {
    view.dispatch({ changes: { from: line.from, to: line.to, insert: '[[émotion : ]]' }, selection: { anchor: line.from + 12 }, userEvent: 'input' });
  } else {
    const note = ' [[émotion : ]]';
    view.dispatch({ changes: { from: line.to, insert: note }, selection: { anchor: line.to + note.length - 2 }, userEvent: 'input' });
  }
  view.focus();
  startCompletion(view);
}

export function insertTransition(view: EditorView): void {
  const eol = view.state.lineBreak;
  const { atEnd } = newParagraph(view.state);
  const text = 'COUPE FRANCHE';
  insertParagraph(view, atEnd ? text + eol + eol : text, [0, text.length]);
  startCompletion(view);
}

/**
 * Tab, as in screenplay software: on a line of action, the line becomes
 * the character's name and the cursor goes to the line of dialogue; on an
 * empty line, what is typed next is a name.
 */
export function tabToDialogue(view: EditorView): boolean {
  const state = view.state;
  if (!state.selection.main.empty) return false;
  const eol = state.lineBreak;
  const doc = state.doc;
  const line = doc.lineAt(state.selection.main.head);
  const role = dialogueRole(doc, line.number);
  const prevBlank = line.number === 1 || doc.line(line.number - 1).text.trim() === '';
  if (line.text.trim() === '') {
    const before = prevBlank ? '' : eol;
    view.dispatch({ changes: { from: line.from, insert: before }, selection: { anchor: line.from + before.length } });
    view.dispatch({ effects: setCue.of(view.state.doc.lineAt(view.state.selection.main.head).from) });
    return true;
  }
  const t = line.text.trim();
  const type = state.field(lineTypeField)[line.number - 1];
  if (HEADING_PREFIX_RE.test(t) || isTransitionText(t) || /^[#=~>!.]/.test(t) || type === 'title') return false;
  if (role === 'speech') {
    // End of the dialogue: a new paragraph for the next name.
    insertParagraph(view, '', null);
    view.dispatch({ effects: setCue.of(view.state.selection.main.head) });
    return true;
  }
  const name = role === 'name' ? line.text : upper(t);
  const before = prevBlank ? '' : eol;
  const hasNext = line.number < doc.lines && doc.line(line.number + 1).text.trim() !== '';
  const insert = before + name + (hasNext ? '' : eol);
  view.dispatch({
    changes: { from: line.from, to: line.to, insert },
    selection: { anchor: line.from + before.length + name.length + (hasNext ? 0 : eol.length) },
    effects: setCue.of(null),
    userEvent: 'input',
  });
  if (hasNext) view.dispatch({ selection: { anchor: view.state.doc.line(view.state.doc.lineAt(line.from + before.length).number + 1).from } });
  return true;
}

/* ---------- theme ---------- */

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: '16px', backgroundColor: 'var(--surface)', color: 'var(--text)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'ui-monospace, "Cascadia Mono", "Segoe UI Mono", Menlo, "Roboto Mono", monospace', lineHeight: '1.55' },
  '.cm-content': { padding: '12px 12px 40vh', caretColor: 'var(--accent)' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'color-mix(in srgb, var(--accent) 28%, transparent)' },
  '.cm-tooltip': { backgroundColor: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '10px', overflow: 'hidden' },
  '.cm-tooltip-autocomplete > ul > li': { padding: '8px 12px', minHeight: '40px', display: 'flex', alignItems: 'center' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--accent)', color: 'var(--accent-text)' },
  '.cm-completionDetail': { marginLeft: 'auto', paddingLeft: '12px', opacity: '0.7', fontStyle: 'normal' },
});

/* ---------- setup ---------- */

/** Nonce of the page's Content Security Policy for <style> elements, if any. */
function styleNonce(): string | null {
  const meta = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
  return /'nonce-([A-Za-z0-9+/=_-]+)'/.exec(meta?.getAttribute('content') ?? '')?.[1] ?? null;
}

export interface EditorOptions {
  text: string;
  selection: { anchor: number; head: number };
  names: () => Names;
  onUpdate: (u: ViewUpdate) => void;
}

/** Line break the editor uses for a text: "\n" unless the text has "\r". */
export const lineBreakOf = (text: string): string => (/\r/.test(text) ? dominantEol(text) : '\n');

/** Keeps "\r\n" or "\r" files byte for byte (CodeMirror uses "\n" otherwise). */
export function separatorFor(text: string): Extension {
  return /\r/.test(text) ? EditorState.lineSeparator.of(dominantEol(text)) : [];
}

/** Holds the line separator, changed when a file with other line endings is imported. */
export const separatorCompartment = new Compartment();

/** Any line ending written as the text's own: editor lines and parser lines then always match. */
export const sameLineBreaks = (text: string, lineBreak: string): string => text.replace(/\r\n|\n|\r/g, lineBreak);

export function createState(o: EditorOptions): EditorState {
  const len = o.text.length;
  const clamp = (n: number): number => Math.min(len, Math.max(0, n));
  const selection = EditorSelection.single(clamp(o.selection.anchor), clamp(o.selection.head));
  return EditorState.create({
    doc: o.text,
    selection,
    extensions: [
      ((n) => (n ? EditorView.cspNonce.of(n) : []))(styleNonce()),
      separatorCompartment.of(separatorFor(o.text)),
      // Pasted or dropped text takes the document's line endings.
      EditorView.clipboardInputFilter.of((text, state) => sameLineBreaks(text, state.lineBreak)),
      lineTypeField,
      cueField,
      cueCapitals,
      history(),
      decorations,
      autocompletion({ override: [screenplayCompletion(o.names)], activateOnTyping: true, icons: false }),
      keymap.of([...completionKeymap, { key: 'Tab', run: tabToDialogue }, ...historyKeymap, ...defaultKeymap]),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ 'aria-label': 'Texte du scénario', autocapitalize: 'sentences', spellcheck: 'true' }),
      EditorView.updateListener.of(o.onUpdate),
      keepCursorOnFocus(selection),
      theme,
    ],
  });
}

/**
 * The cursor stays where it was (or where the project was saved) when the
 * editor gets the focus without a tap or a click (keyboard, program): the
 * browser would otherwise put the caret at the start of the text.
 */
function keepCursorOnFocus(initial: EditorSelection): Extension {
  let kept: EditorSelection | null = initial;
  let pointer = false;
  // After a focus without pointer: until when the browser's own caret (put at
  // the start of the text) is replaced by the kept cursor.
  let armedUntil = 0;
  return [
    EditorView.updateListener.of((u) => {
      if (!u.view.hasFocus) kept = u.state.selection;
    }),
    // The browser's caret arrives as a selection change read from the page:
    // replaced in the same transaction, so no key can slip in before it.
    EditorState.transactionFilter.of((tr) => {
      if (armedUntil === 0 || !kept || tr.docChanged || !tr.selection) return tr;
      if (performance.now() > armedUntil) {
        armedUntil = 0;
        return tr;
      }
      if (tr.selection.main.head !== 0 || kept.main.head === 0 || kept.main.head > tr.startState.doc.length) return tr;
      armedUntil = 0;
      return [tr, { selection: kept, sequential: true }];
    }),
    EditorView.domEventHandlers({
      pointerdown() {
        pointer = true;
        return false;
      },
      focus(_e, view) {
        const fromPointer = pointer;
        pointer = false;
        if (fromPointer || !kept) return false;
        armedUntil = performance.now() + 400;
        // Write the kept cursor into the page now: the browser has put its own
        // caret at the start, and typed text goes where the page's caret is.
        if (kept.main.head <= view.state.doc.length) view.dispatch({ selection: kept, scrollIntoView: true });
        return false;
      },
      blur(_e, view) {
        kept = view.state.selection;
        return false;
      },
    }),
  ];
}
