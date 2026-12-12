/**
 * Checks a screenplay against its context sheets: characters or places
 * without a sheet, sheets never used, indications not understood.
 */
import type { ResourceBody } from '../engine/contract.ts';
import { asJson, type StoryContext } from './context.ts';
import { fold } from './emotions.ts';
import { emotionNotes, parseScreenplay, type Element, type LineType, type Screenplay } from './parse.ts';

export type Issue =
  | { kind: 'missing-character'; name: string; line: number; message: string }
  | { kind: 'unused-character'; id: string; name: string; message: string }
  | { kind: 'missing-place'; name: string; line: number; message: string }
  | { kind: 'unused-place'; id: string; name: string; message: string }
  | { kind: 'unknown-indication'; text: string; line: number; message: string };

const namesOf = (s: { name: string; aliases: string[] }): string[] => [s.name, ...s.aliases].map(fold).filter((n) => n !== '');

/** Finds the sheet matching a name (case, accents and aliases ignored). */
export function findSheet<T extends { name: string; aliases: string[] }>(sheets: readonly T[], name: string): T | undefined {
  const f = fold(name);
  return sheets.find((s) => namesOf(s).includes(f));
}

function allElements(play: Screenplay): Element[] {
  return [...play.preamble, ...play.scenes.flatMap((s) => s.elements)];
}

export function analyzeStory(play: Screenplay, ctx: StoryContext): Issue[] {
  const issues: Issue[] = [];
  const usedCharacters = new Set<string>();
  const missingCharacters = new Set<string>();
  for (const e of allElements(play)) {
    if (e.type !== 'dialogue') continue;
    const sheet = findSheet(ctx.characters, e.character);
    if (sheet) usedCharacters.add(sheet.id);
    else if (!missingCharacters.has(e.character)) {
      missingCharacters.add(e.character);
      issues.push({ kind: 'missing-character', name: e.character, line: e.line, message: `« ${e.character} » parle mais n’a pas de fiche.` });
    }
  }
  // A character named in an action line also counts as used.
  const actionText = fold(allElements(play).flatMap((e) => (e.type === 'action' ? [e.text] : [])).join(' '));
  for (const c of ctx.characters) {
    if (!usedCharacters.has(c.id) && namesOf(c).some((n) => new RegExp(`(^| )${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( |$)`).test(actionText))) usedCharacters.add(c.id);
  }
  const usedPlaces = new Set<string>();
  const missingPlaces = new Set<string>();
  for (const s of play.scenes) {
    if (s.location === '') continue;
    const sheet = findSheet(ctx.places, s.location);
    if (sheet) usedPlaces.add(sheet.id);
    else if (!missingPlaces.has(fold(s.location))) {
      missingPlaces.add(fold(s.location));
      issues.push({ kind: 'missing-place', name: s.location, line: s.line, message: `Le lieu « ${s.location} » n’a pas de fiche.` });
    }
  }
  for (const c of ctx.characters) {
    if (!usedCharacters.has(c.id)) issues.push({ kind: 'unused-character', id: c.id, name: c.name, message: `La fiche « ${c.name || 'sans nom'} » n’est jamais utilisée.` });
  }
  for (const p of ctx.places) {
    if (!usedPlaces.has(p.id)) issues.push({ kind: 'unused-place', id: p.id, name: p.name, message: `Le lieu « ${p.name || 'sans nom'} » n’est jamais utilisé.` });
  }
  const unknown = (text: string, line: number): void => {
    issues.push({ kind: 'unknown-indication', text, line, message: `Indication « ${text} » non reconnue : gardée comme note.` });
  };
  // Notes inside the heading; notes on their own line are checked below.
  for (const s of play.scenes) for (const i of emotionNotes(play.lines[s.line]?.text ?? '')) if (!i.emotion) unknown(i.text, s.line);
  for (const e of allElements(play)) {
    if (e.type === 'dialogue') {
      // Parentheticals, and notes on the lines of dialogue (recognised
      // emotions of a parenthetical are copied to its lines: no duplicate).
      for (const p of e.parts) for (const i of p.indications) if (!i.emotion) unknown(i.text, p.line);
    } else if (e.type === 'action' || e.type === 'note') {
      for (const i of e.indications) if (!i.emotion) unknown(i.text, e.line);
    }
  }
  return issues.toSorted((a, b) => ('line' in a ? a.line : 1e9) - ('line' in b ? b.line : 1e9));
}

/** The `screenplay` resource (SPEC § 3.5), without the line table. */
export function screenplayResource(play: Screenplay, text: string): ResourceBody {
  const { lines: _lines, ...structure } = play;
  return { kind: 'screenplay', format: 1, meta: { ...asJson(structure) as Record<string, never>, source: text }, data: {} };
}

export function storyContextResource(ctx: StoryContext): ResourceBody {
  return { kind: 'story-context', format: 1, meta: asJson(ctx) as Record<string, never>, data: {} };
}

/** What the Scénario screen needs after each change (computed in a worker). */
export interface StoryAnalysis {
  /** Type of every line, in the editor's line order. */
  types: LineType[];
  /** The structure, without the line table (not needed by the screen). */
  play: Screenplay;
  issues: Issue[];
}

export function analyzeText(text: string, ctx: StoryContext): StoryAnalysis {
  const play = parseScreenplay(text);
  const issues = analyzeStory(play, ctx);
  return { types: play.lines.map((l) => l.type), play: { ...play, lines: [] }, issues };
}
