/**
 * Plain text and Fountain import/export. Clap's text already is Fountain
 * with French additions; the export forces, with Fountain's own markers,
 * the lines other Fountain apps would not recognise.
 */
import { isTransitionText, tokenize, type Line } from './parse.ts';

const FOUNTAIN_HEADING = /^\s*(?:INT\.?\/EXT|EXT\.?\/INT|I\/E|INT|EXT|EST)[.\s]/i;

const isBlank = (l: Line | undefined): boolean => l === undefined || l.text.trim() === '';

/**
 * True when a line Clap reads as action would be read otherwise by the
 * Fountain rules: a heading ("Est arrivé…" after a blank line), a name
 * (a line in capitals between a blank line and text), a forced heading
 * (".Quelque chose").
 */
function misreadAction(lines: readonly Line[], i: number): boolean {
  const l = lines[i] as Line;
  const t = l.text.trim();
  const blankBefore = isBlank(lines[i - 1]);
  if (blankBefore && FOUNTAIN_HEADING.test(`${t} `)) return true;
  if (/^\.[\p{L}\p{N}]/u.test(t)) return true;
  const capitals = /\p{Lu}/u.test(t) && t === t.toLocaleUpperCase('fr-FR');
  return capitals && blankBefore && !isBlank(lines[i + 1]);
}

function exportLine(lines: readonly Line[], i: number): string {
  const l = lines[i] as Line;
  const t = l.text;
  switch (l.type) {
    case 'action': {
      if (t.trim().startsWith('!') || !misreadAction(lines, i)) return t;
      // Fountain's marker for "this is action".
      return t.replace(/^(\s*)/, '$1!');
    }
    case 'transition': {
      const trimmed = t.trim();
      if (trimmed.startsWith('>') || trimmed.endsWith('TO:')) return t;
      return `>${trimmed}`;
    }
    case 'heading': {
      const trimmed = t.trim();
      if (trimmed.startsWith('.') || FOUNTAIN_HEADING.test(`${trimmed} `)) return t;
      return `.${trimmed}`;
    }
    case 'character': {
      // Fountain wants a name in capitals made of letters; force the rest.
      const trimmed = t.trim();
      if (trimmed.startsWith('@') || /^[A-Z0-9 .'’()\-^]+$/.test(trimmed)) return t;
      return `@${trimmed}`;
    }
    default:
      return t;
  }
}

/** Fountain text for other screenplay apps. */
export function exportFountain(text: string): string {
  const lines = tokenize(text);
  return lines.map((l, i) => exportLine(lines, i) + l.eol).join('');
}

/** Fountain is read as is: Clap understands its markers. */
export function importFountain(text: string): string {
  return text.replace(/^﻿/, '');
}

/** Plain text keeps the screenplay exactly. */
export const exportText = (text: string): string => text;
export const importText = (text: string): string => text.replace(/^﻿/, '');

export { isTransitionText };
