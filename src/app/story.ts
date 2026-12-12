/** Helpers of the Scénario screen: the story in the project, sheet undo. */
import { emptyStory, type Story } from '../core/screenplay/context.ts';
import type { Project } from '../storage/project.ts';

export const storyOf = (p: Project): Story => p.story ?? emptyStory();

export const withStory = (p: Project, story: Story): Project => ({ ...p, story });

/** "LE VIEUX CERF" → "Le vieux cerf": a name read in the script, for a new sheet. */
export function sheetName(name: string): string {
  const t = name.trim().toLocaleLowerCase('fr-FR');
  return t.charAt(0).toLocaleUpperCase('fr-FR') + t.slice(1);
}

/** Smallest free id "c1", "c2"… (no randomness: same edits, same project). */
export function freeId(prefix: string, used: Iterable<string>): string {
  const taken = new Set(used);
  let n = 1;
  while (taken.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

/* ---------- undo for sheets ---------- */

export interface History<T> {
  past: T[];
  future: T[];
  lastKey: string | null;
  lastAt: number;
}

export const HISTORY_MAX = 100;
/** Keystrokes in the same field within this time make one step. */
export const MERGE_MS = 1500;

export const emptyHistory = <T,>(): History<T> => ({ past: [], future: [], lastKey: null, lastAt: 0 });

/**
 * Records `current` before a change. Typing in a field merges into one
 * step; keys with ":" (buttons, lists) always make their own step.
 */
export function record<T>(h: History<T>, current: T, key: string, now: number): History<T> {
  const merge = h.lastKey === key && !key.includes(':') && now - h.lastAt < MERGE_MS && h.past.length > 0;
  const past = merge ? h.past : [...h.past, current].slice(-HISTORY_MAX);
  return { past, future: [], lastKey: key, lastAt: now };
}

export function undoStep<T>(h: History<T>, current: T): { history: History<T>; value: T } | null {
  const value = h.past.at(-1);
  if (value === undefined) return null;
  return { history: { past: h.past.slice(0, -1), future: [current, ...h.future], lastKey: null, lastAt: 0 }, value };
}

export function redoStep<T>(h: History<T>, current: T): { history: History<T>; value: T } | null {
  const value = h.future[0];
  if (value === undefined) return null;
  return { history: { past: [...h.past, current], future: h.future.slice(1), lastKey: null, lastAt: 0 }, value };
}
