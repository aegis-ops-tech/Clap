import { EditorState, Text } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { cueField, dialogueRole, lineTypeField, sameLineBreaks, setCue, setLineTypes } from './editor.ts';

const state = (doc: string): EditorState => EditorState.create({ doc, extensions: [lineTypeField, cueField] });

describe('pending name mark', () => {
  it('is forgotten when the line break before it is deleted', () => {
    let s = state('Le renard court.\n');
    s = s.update({ effects: setCue.of(17) }).state;
    expect(s.field(cueField)).toBe(17);
    // Backspace removes the line break: the mark must not move onto the action line.
    s = s.update({ changes: { from: 16, to: 17 } }).state;
    expect(s.field(cueField)).toBe(null);
  });

  it('follows its line when text is typed before it', () => {
    let s = state('A\n\n');
    s = s.update({ effects: setCue.of(3) }).state;
    s = s.update({ changes: { from: 0, insert: 'Texte. ' } }).state;
    expect(s.field(cueField)).toBe(10);
    expect(s.doc.lineAt(10).from).toBe(10);
  });
});

describe('line types between two answers of the worker', () => {
  it('shift with inserted lines and keep the type of an edited line', () => {
    let s = state('INT. A — JOUR\n\nZOÉ\nSalut.\n');
    s = s.update({ effects: setLineTypes.of(['heading', 'blank', 'character', 'dialogue', 'blank']) }).state;
    // Typing inside the dialogue keeps its type.
    s = s.update({ changes: { from: 24, insert: ' toi' } }).state;
    expect(s.field(lineTypeField)).toEqual(['heading', 'blank', 'character', 'dialogue', 'blank']);
    // A new line under the dialogue is guessed as dialogue.
    s = s.update({ changes: { from: 28, insert: '\nÇa va ?' } }).state;
    expect(s.field(lineTypeField)).toEqual(['heading', 'blank', 'character', 'dialogue', 'dialogue', 'blank']);
    // Two lines inserted at the top shift the rest.
    s = s.update({ changes: { from: 0, insert: 'Note.\n\n' } }).state;
    expect(s.field(lineTypeField)).toEqual(['action', 'blank', 'heading', 'blank', 'character', 'dialogue', 'dialogue', 'blank']);
  });

  it('ignore types sent for another number of lines', () => {
    let s = state('A\nB');
    s = s.update({ effects: setLineTypes.of(['heading']) }).state;
    expect(s.field(lineTypeField)).toHaveLength(2);
  });
});

describe('dialogue role', () => {
  const doc = Text.of(['Action.', '', 'ZOÉ', '(inquiète)', 'Salut.', '', '@Zoé', 'Oui.', '', 'INT. A — JOUR']);
  it('reads names and speech from the text', () => {
    expect([1, 3, 4, 5, 7, 8, 10].map((n) => dialogueRole(doc, n))).toEqual([null, 'name', 'speech', 'speech', 'name', 'speech', null]);
  });

  it('does not take headings, sections or transitions for names', () => {
    for (const head of ['.CUISINE — NUIT', 'EXT/INT. RUE — JOUR', 'INTERIEUR CAVE — NUIT', '# ACTE 2', '>FONDU<', 'FONDU AU NOIR.', '=== ', '~LA LA']) {
      const d = Text.of([head, 'Zoé entre.']);
      expect([dialogueRole(d, 1), dialogueRole(d, 2)], head).toEqual([null, null]);
    }
  });
});

it('writes every line ending as the given one', () => {
  expect(sameLineBreaks('a\nb\r\nc\rd', '\r\n')).toBe('a\r\nb\r\nc\r\nd');
});
