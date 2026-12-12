/**
 * Plain text and Fountain import/export. Clap's text already is Fountain
 * with French additions; the export forces, with Fountain's own markers,
 * the lines other Fountain apps would not recognise.
 */
import { isTransitionText, tokenize, type Line } from './parse.ts';

const FOUNTAIN_HEADING = /^\s*(?:INT\.?\/EXT|EXT\.?\/INT|I\/E|INT|EXT|EST)[.\s]/i;

function exportLine(l: Line): string {
  const t = l.text;
  switch (l.type) {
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
  return tokenize(text)
    .map((l) => exportLine(l) + l.eol)
    .join('');
}

/** Fountain is read as is: Clap understands its markers. */
export function importFountain(text: string): string {
  return text.replace(/^﻿/, '');
}

/** Plain text keeps the screenplay exactly. */
export const exportText = (text: string): string => text;
export const importText = (text: string): string => text.replace(/^﻿/, '');

export { isTransitionText };
