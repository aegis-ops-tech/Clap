/**
 * Screenplay parser written for Clap. The syntax is Fountain (an open plain
 * text format for screenplays) with French additions: French transitions
 * ("FONDU AU NOIR", "COUPE FRANCHE"), French scene headings ("INTÉRIEUR"),
 * and emotion notes such as "[[émotion : inquiet]]".
 *
 * `tokenize` gives one typed line per source line and covers every
 * character, so `serialize(tokenize(t)) === t` for any text.
 */
import { fold, readIndication, type Indication } from './emotions.ts';

export type LineType =
  | 'blank'
  | 'title'
  | 'section'
  | 'synopsis'
  | 'heading'
  | 'action'
  | 'character'
  | 'parenthetical'
  | 'dialogue'
  | 'transition'
  | 'centered'
  | 'note'
  | 'pageBreak'
  | 'boneyard'
  | 'lyric';

export interface Line {
  index: number;
  /** Offset of the first character in the text. */
  from: number;
  /** Offset just after the last character, before the line ending. */
  to: number;
  text: string;
  eol: '' | '\n' | '\r\n' | '\r';
  type: LineType;
}

const TITLE_KEYS = new Set(
  ['title', 'credit', 'author', 'authors', 'source', 'draft date', 'date', 'contact', 'copyright', 'notes', 'revision', 'titre', 'auteur', 'auteurs', 'auteure', 'autrice', 'version', 'genre', 'logline'].map(fold),
);

// "EST" (establishing) needs its dot: "Est" starts many French sentences.
const HEADING_RE = /^\s*(?:(?:int\.?\/ext|ext\.?\/int|i\/e|int|ext|interieur|exterieur)[.\s]|est\.)/i;
export const isHeadingText = (t: string): boolean => HEADING_RE.test(`${t.normalize('NFD').replace(/\p{M}/gu, '')} `);
const NOTE_ONLY_RE = /^\s*\[\[[\s\S]*\]\]\s*$/;
const PARENTHETICAL_RE = /^\s*\(.*\)\s*$/;
const CUE_EXTENSION_RE = /\s*\([^)]*\)\s*$/;

export const FRENCH_TRANSITIONS: readonly string[] = [
  'COUPE FRANCHE',
  'COUPE',
  'CUT',
  'FONDU AU NOIR',
  'FONDU AU BLANC',
  'FONDU ENCHAÎNÉ',
  'ENCHAÎNÉ',
  "FONDU D'OUVERTURE",
  'OUVERTURE AU NOIR',
  'OUVERTURE EN FONDU',
  'FERMETURE AU NOIR',
  'FERMETURE EN FONDU',
  'RACCORD',
  'FIN',
];
const KNOWN_TRANSITIONS = new Set(FRENCH_TRANSITIONS.map(fold));

/** Splits a text into lines, keeping each line ending. */
function splitLines(text: string): { text: string; eol: Line['eol']; from: number }[] {
  const out: { text: string; eol: Line['eol']; from: number }[] = [];
  const re = /\r\n|\n|\r/g;
  let start = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    out.push({ text: text.slice(start, m.index), eol: m[0] as Line['eol'], from: start });
    start = m.index + m[0].length;
  }
  out.push({ text: text.slice(start), eol: '', from: start });
  return out;
}

const hasLetter = (s: string): boolean => /\p{L}/u.test(s);
const isUpper = (s: string): boolean => hasLetter(s) && s === s.toLocaleUpperCase('fr-FR');
const isBlank = (s: string | undefined): boolean => s === undefined || s.trim() === '';

function isTitleStart(text: string): boolean {
  const m = /^\s*([^:]{1,30}):/u.exec(text);
  return m !== null && TITLE_KEYS.has(fold(m[1] ?? ''));
}

export function isTransitionText(text: string): boolean {
  const t = text.trim();
  if (!isUpper(t)) return false;
  return t.endsWith('TO:') || /\s?:$/.test(t) || KNOWN_TRANSITIONS.has(fold(t.replace(/[.]+$/, '')));
}

export function tokenize(text: string): Line[] {
  const raw = splitLines(text);
  const lines: Line[] = [];
  let i = 0;
  // Title page: only at the very start.
  if (raw[0] && isTitleStart(raw[0].text)) {
    while (i < raw.length && !isBlank(raw[i]?.text)) i++;
  }
  const types: LineType[] = raw.map((_, k) => (k < i ? 'title' : 'action'));
  let inBoneyard = false;
  let inDialogue = false;
  for (let k = i; k < raw.length; k++) {
    const t = (raw[k] as { text: string }).text;
    const trimmed = t.trim();
    const prevBlank = k === 0 || k === i || types[k - 1] === 'blank' || types[k - 1] === 'title' || types[k - 1] === 'pageBreak';
    const next = raw[k + 1]?.text;
    let type: LineType;
    if (inBoneyard) {
      type = 'boneyard';
      if (t.includes('*/')) inBoneyard = false;
    } else if (trimmed.startsWith('/*')) {
      type = 'boneyard';
      inBoneyard = !t.slice(t.indexOf('/*') + 2).includes('*/');
      inDialogue = false;
    } else if (trimmed === '') {
      // Two spaces keep a dialogue going (Fountain).
      type = inDialogue && t.length >= 2 ? 'dialogue' : 'blank';
      if (type === 'blank') inDialogue = false;
    } else if (inDialogue) {
      type = PARENTHETICAL_RE.test(t) ? 'parenthetical' : 'dialogue';
    } else if (/^\s*={3,}\s*$/.test(t)) {
      type = 'pageBreak';
    } else if (trimmed.startsWith('#')) {
      type = 'section';
    } else if (/^\s*=(?!=)/.test(t)) {
      type = 'synopsis';
    } else if (trimmed.startsWith('!')) {
      type = 'action';
    } else if (trimmed.startsWith('~')) {
      type = 'lyric';
    } else if (trimmed.startsWith('>') && trimmed.endsWith('<')) {
      type = 'centered';
    } else if (trimmed.startsWith('>')) {
      type = 'transition';
    } else if (NOTE_ONLY_RE.test(t)) {
      type = 'note';
    } else if (trimmed.startsWith('.') && !trimmed.startsWith('..') && prevBlank) {
      type = 'heading';
    } else if (prevBlank && isHeadingText(t)) {
      type = 'heading';
    } else if (trimmed.startsWith('@') && !isBlank(next)) {
      type = 'character';
      inDialogue = true;
    } else if (prevBlank && isBlank(next) && isTransitionText(t)) {
      type = 'transition';
    } else if (prevBlank && !isBlank(next) && isUpper(trimmed.replace(CUE_EXTENSION_RE, '').replace(/\^$/, '')) && !trimmed.endsWith(':')) {
      type = 'character';
      inDialogue = true;
    } else {
      type = 'action';
    }
    types[k] = type;
  }
  raw.forEach((r, k) => {
    lines.push({ index: k, from: r.from, to: r.from + r.text.length, text: r.text, eol: r.eol, type: types[k] as LineType });
  });
  return lines;
}

export function serialize(lines: readonly Line[]): string {
  let s = '';
  for (const l of lines) s += l.text + l.eol;
  return s;
}

/* ---------- structure ---------- */

export interface ScreenplayLine {
  line: number;
  text: string;
  indications: Indication[];
}

export type Element =
  | { type: 'action'; line: number; text: string; indications: Indication[] }
  | {
      type: 'dialogue';
      line: number;
      character: string;
      /** Name as written, with extension. */
      cue: string;
      extension: string | null;
      dual: boolean;
      parts: { type: 'parenthetical' | 'line'; line: number; text: string; indications: Indication[] }[];
    }
  | { type: 'transition'; line: number; text: string }
  | { type: 'note'; line: number; text: string; indications: Indication[] }
  | { type: 'other'; line: number; lineType: LineType; text: string };

export interface Scene {
  /** Index of the heading line. */
  line: number;
  /** Last line of the scene (inclusive). */
  endLine: number;
  heading: string;
  prefix: string;
  location: string;
  time: string;
  number: string | null;
  /** Scene-level emotions: notes in the heading or right after it. */
  indications: Indication[];
  elements: Element[];
  characters: string[];
  /** Estimated duration on screen, in seconds. */
  duration: number;
  sequence: string | null;
}

export interface Sequence {
  line: number;
  depth: number;
  title: string;
}

export interface Screenplay {
  format: 1;
  title: Record<string, string>;
  sequences: Sequence[];
  /** Elements before the first scene. */
  preamble: Element[];
  scenes: Scene[];
  lines: Line[];
}

const NOTE_RE = /\[\[([\s\S]*?)\]\]/g;
const EMOTION_NOTE_RE = /^\s*(?:emotion|emotions|ton|intention|intentions)\s*:?\s*/;

/** Emotion notes of a line: "[[émotion : inquiet]]". Other notes are ignored. */
export function emotionNotes(text: string): Indication[] {
  const out: Indication[] = [];
  for (const m of text.matchAll(NOTE_RE)) {
    const body = m[1] ?? '';
    const f = fold(body);
    const head = EMOTION_NOTE_RE.exec(f);
    if (!head) continue;
    // Drop the "émotion :" label from the original text.
    const rest = body.replace(/^\s*[^:]*:\s*/, '');
    out.push(...readIndication(body.includes(':') ? rest : body.slice(head[0].length)));
  }
  return out;
}

const stripNotes = (text: string): string => text.replace(NOTE_RE, '').replace(/\s+$/, '');

/** Canonical character name: upper case, without @, extension or ^. */
export function characterName(cue: string): string {
  return cue
    .trim()
    .replace(/^@/, '')
    .replace(/\^$/, '')
    .replace(CUE_EXTENSION_RE, '')
    .trim()
    .toLocaleUpperCase('fr-FR');
}

export function parseHeading(text: string): { prefix: string; location: string; time: string; number: string | null } {
  let t = stripNotes(text).trim();
  if (t.startsWith('.') && !t.startsWith('..')) t = t.slice(1);
  let number: string | null = null;
  const num = /\s*#([^#]+)#\s*$/.exec(t);
  if (num) {
    number = num[1] ?? null;
    t = t.slice(0, num.index);
  }
  const pm = /^((?:INT\.?\/EXT|EXT\.?\/INT|I\/E|INT|EXT|EST|INTÉRIEUR|EXTÉRIEUR|INTERIEUR|EXTERIEUR)\.?)\s+/i.exec(t);
  const prefix = pm ? (pm[1] ?? '').toUpperCase() : '';
  const body = pm ? t.slice(pm[0].length) : t;
  const split = /\s+[—–-]\s+(?!.*\s[—–-]\s)/u.exec(body);
  const location = (split ? body.slice(0, split.index) : body).trim();
  const time = split ? body.slice(split.index + split[0].length).trim() : '';
  return { prefix, location, time, number };
}

const words = (s: string): number => (s.match(/[\p{L}\p{N}]+/gu) ?? []).length;

/**
 * Rough screen time: dialogue at 2.5 words per second (spoken French),
 * action at 3.5 words per second plus one second per paragraph,
 * one second per heading and per transition, two seconds at least.
 */
export function estimateDuration(elements: readonly Element[]): number {
  let s = 1;
  for (const e of elements) {
    if (e.type === 'action') s += 1 + words(stripNotes(e.text)) / 3.5;
    else if (e.type === 'dialogue') {
      for (const p of e.parts) s += p.type === 'line' ? words(p.text) / 2.5 : 0.5;
      s += 0.5;
    } else if (e.type === 'transition') s += 1;
  }
  return Math.max(2, Math.round(s));
}

export function parseScreenplay(text: string): Screenplay {
  const lines = tokenize(text);
  const title: Record<string, string> = {};
  const sequences: Sequence[] = [];
  const preamble: Element[] = [];
  const scenes: Scene[] = [];
  let lastKey: string | null = null;
  let currentSequence: string | null = null;
  let target: Element[] = preamble;
  let scene: Scene | null = null;
  let k = 0;

  const closeScene = (end: number): void => {
    if (!scene) return;
    scene.endLine = end;
    scene.duration = estimateDuration(scene.elements);
    scene.characters = [...new Set(scene.elements.flatMap((e) => (e.type === 'dialogue' ? [e.character] : [])))];
  };

  while (k < lines.length) {
    const l = lines[k] as Line;
    switch (l.type) {
      case 'title': {
        const m = /^\s*([^:]{1,30}):\s?(.*)$/.exec(l.text);
        if (m) {
          lastKey = (m[1] ?? '').trim();
          title[lastKey] = (m[2] ?? '').trim();
        } else if (lastKey) {
          title[lastKey] = `${title[lastKey] ? `${title[lastKey]}\n` : ''}${l.text.trim()}`;
        }
        k++;
        break;
      }
      case 'section': {
        const depth = (/^\s*(#+)/.exec(l.text)?.[1] ?? '#').length;
        const t = l.text.trim().replace(/^#+\s*/, '');
        sequences.push({ line: k, depth, title: t });
        currentSequence = t;
        k++;
        break;
      }
      case 'heading': {
        closeScene(k - 1);
        const h = parseHeading(l.text);
        scene = {
          line: k,
          endLine: k,
          heading: stripNotes(l.text).trim().replace(/^\.(?!\.)/, ''),
          ...h,
          indications: emotionNotes(l.text),
          elements: [],
          characters: [],
          duration: 0,
          sequence: currentSequence,
        };
        scenes.push(scene);
        target = scene.elements;
        k++;
        break;
      }
      case 'character': {
        const parts: Extract<Element, { type: 'dialogue' }>['parts'] = [];
        // Name as written, without Fountain's forcing "@".
        const cue = l.text.trim().replace(/^@/, '');
        const ext = /\(([^)]*)\)\s*\^?$/.exec(cue);
        let current: Indication[] = [];
        let j = k + 1;
        while (j < lines.length && (lines[j]?.type === 'dialogue' || lines[j]?.type === 'parenthetical')) {
          const d = lines[j] as Line;
          if (d.type === 'parenthetical') {
            const inner = d.text.trim().slice(1, -1);
            current = readIndication(inner);
            parts.push({ type: 'parenthetical', line: j, text: inner, indications: current });
          } else {
            parts.push({ type: 'line', line: j, text: d.text, indications: [...current.filter((x) => x.emotion), ...emotionNotes(d.text)] });
          }
          j++;
        }
        target.push({ type: 'dialogue', line: k, character: characterName(cue), cue, extension: ext ? (ext[1] ?? null) : null, dual: cue.endsWith('^'), parts });
        k = j;
        break;
      }
      case 'action':
        target.push({ type: 'action', line: k, text: l.text, indications: emotionNotes(l.text) });
        k++;
        break;
      case 'transition':
        target.push({ type: 'transition', line: k, text: l.text.trim().replace(/^>\s*/, '') });
        k++;
        break;
      case 'note': {
        const indications = emotionNotes(l.text);
        // A note before any content of the scene sets the scene's emotion.
        if (scene && scene.elements.every((e) => e.type === 'note')) scene.indications.push(...indications);
        target.push({ type: 'note', line: k, text: l.text.trim(), indications });
        k++;
        break;
      }
      case 'blank':
        k++;
        break;
      default:
        target.push({ type: 'other', line: k, lineType: l.type, text: l.text });
        k++;
    }
  }
  closeScene(lines.length - 1);
  return { format: 1, title, sequences, preamble, scenes, lines };
}

/** Scene containing a line, if any. */
export function sceneAt(play: Screenplay, line: number): Scene | null {
  for (const s of play.scenes) if (line >= s.line && line <= s.endLine) return s;
  return null;
}

/** Dialogue element containing a line, if any. */
export function dialogueAt(play: Screenplay, line: number): Extract<Element, { type: 'dialogue' }> | null {
  const s = sceneAt(play, line);
  const elements = s ? s.elements : play.preamble;
  for (const e of elements) {
    if (e.type !== 'dialogue') continue;
    const last = e.parts.at(-1)?.line ?? e.line;
    if (line >= e.line && line <= last) return e;
  }
  return null;
}
