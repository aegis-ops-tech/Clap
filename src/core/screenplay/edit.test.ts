import { describe, expect, it } from 'vitest';
import { dominantEol, moveScene, trailingEolStart } from './edit.ts';
import { parseScreenplay } from './parse.ts';
import { EXAMPLE_SCREENPLAY, generateScreenplay } from './samples.ts';

const headings = (t: string): string[] => parseScreenplay(t).scenes.map((s) => s.heading);
const bodies = (t: string): string[] =>
  parseScreenplay(t)
    .scenes.map((s) => s.elements.map((e) => JSON.stringify({ ...e, line: 0, parts: 'parts' in e ? e.parts.map((p) => ({ ...p, line: 0 })) : undefined })).join('|'))
    .toSorted();

describe('moveScene', () => {
  const text = 'Titre: Test\n\nINT. A — JOUR\n\nAction A.\n\nINT. B — NUIT\n\nZOÉ\nBonsoir.\n\n# Acte 2\n\nEXT. C — SOIR\n\nAction C.';

  it('moves a scene down and up', () => {
    expect(headings(moveScene(text, 0, 2))).toEqual(['INT. B — NUIT', 'EXT. C — SOIR', 'INT. A — JOUR']);
    expect(headings(moveScene(text, 2, 0))).toEqual(['EXT. C — SOIR', 'INT. A — JOUR', 'INT. B — NUIT']);
  });

  it('keeps sections and the title page in place', () => {
    const moved = moveScene(text, 1, 2);
    expect(moved.startsWith('Titre: Test\n\nINT. A — JOUR')).toBe(true);
    const play = parseScreenplay(moved);
    expect(play.sequences.map((s) => s.title)).toEqual(['Acte 2']);
    expect(play.scenes[1]?.sequence).toBe(null);
    expect(play.scenes[2]?.heading).toBe('INT. B — NUIT');
    expect(play.scenes[2]?.sequence).toBe('Acte 2');
  });

  it('keeps every scene content on 20 generated screenplays', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const t = generateScreenplay(seed, 6, { mixedEol: seed % 3 === 0 });
      const n = parseScreenplay(t).scenes.length;
      const m = moveScene(t, 0, n - 1);
      expect(headings(m)).toEqual([...headings(t).slice(1), headings(t)[0]]);
      expect(bodies(m)).toEqual(bodies(t));
      // Moving back gives the original text exactly.
      expect(moveScene(m, n - 1, 0)).toBe(t);
      expect(moveScene(moveScene(t, 1, 3), 3, 1)).toBe(t);
    }
  });

  it('adds no blank line before a section, whatever the number of moves', () => {
    const t = 'INT. A\nAction.\n\n# Acte 2\n\nINT. B\nX.';
    const once = moveScene(t, 0, 1);
    expect(once).toBe('INT. B\nX.\n\n# Acte 2\n\nINT. A\nAction.');
    expect(moveScene(once, 1, 0)).toBe(t);
  });

  it('returns the text unchanged for impossible moves', () => {
    expect(moveScene(EXAMPLE_SCREENPLAY, 0, 0)).toBe(EXAMPLE_SCREENPLAY);
    expect(moveScene(EXAMPLE_SCREENPLAY, 0, 9)).toBe(EXAMPLE_SCREENPLAY);
    expect(moveScene('', 0, 1)).toBe('');
  });

  it('uses the line ending of the text', () => {
    expect(dominantEol('a\r\nb')).toBe('\r\n');
    expect(dominantEol('a')).toBe('\n');
    const crlf = text.replaceAll('\n', '\r\n');
    expect(moveScene(crlf, 0, 1)).not.toMatch(/[^\r]\n/);
  });
});

describe('trailing line breaks', () => {
  it('finds the same start as the former regular expression', () => {
    const OLD = /(?:(?:\r\n|\n|\r)[ \t]*)*$/;
    const parts = ['a', ' ', '\t', '\n', '\r', '\r\n'];
    // Every string of up to 5 parts.
    let all = [''];
    for (let len = 0; len < 5; len++) all = all.flatMap((s) => [s, ...parts.map((p) => s + p)]);
    for (const s of new Set(all)) expect(trailingEolStart(s), JSON.stringify(s)).toBe(OLD.exec(s)?.index);
  });

  it('stays fast on long runs of Windows blank lines', () => {
    const text = `INT. A - JOUR\r\n\r\nAction.${'\r\n'.repeat(60)}Suite.\r\n\r\nINT. B - NUIT\r\n\r\nFin.\r\n`;
    // Before the fix, 30 blank lines here took seconds; now it is linear.
    expect(moveScene(moveScene(text, 0, 1), 1, 0)).toBe(text);
  });
});
