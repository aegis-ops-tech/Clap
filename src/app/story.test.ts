import { describe, expect, it } from 'vitest';
import { emptyHistory, freeId, HISTORY_MAX, record, redoStep, sheetName, undoStep } from './story.ts';

describe('story helpers', () => {
  it('names a sheet from a name in capitals', () => {
    expect(sheetName('LE VIEUX CERF')).toBe('Le vieux cerf');
    expect(sheetName(' ÉCUREUIL ')).toBe('Écureuil');
  });

  it('gives the smallest free id', () => {
    expect(freeId('c', [])).toBe('c1');
    expect(freeId('c', ['c1', 'c2', 'c4'])).toBe('c3');
  });

  it('merges typing in one field, not buttons, and undoes then redoes', () => {
    let h = emptyHistory<string>();
    h = record(h, 'a', 'name', 0);
    h = record(h, 'ab', 'name', 500);
    h = record(h, 'abc', 'name', 900);
    expect(h.past).toEqual(['a']);
    h = record(h, 'abcd', 'name', 5000);
    expect(h.past).toEqual(['a', 'abcd']);
    h = record(h, 'x', 'palette:add', 5001);
    h = record(h, 'y', 'palette:add', 5002);
    expect(h.past).toEqual(['a', 'abcd', 'x', 'y']);
    const u = undoStep(h, 'z');
    expect(u?.value).toBe('y');
    const r = redoStep(u!.history, 'y');
    expect(r?.value).toBe('z');
    expect(undoStep(emptyHistory<string>(), 'a')).toBe(null);
    expect(redoStep(emptyHistory<string>(), 'a')).toBe(null);
  });

  it('keeps at most HISTORY_MAX steps and clears redo on a new change', () => {
    let h = emptyHistory<number>();
    for (let i = 0; i < HISTORY_MAX + 20; i++) h = record(h, i, `k${i}`, i * 10_000);
    expect(h.past).toHaveLength(HISTORY_MAX);
    const u = undoStep(h, 999)!;
    expect(record(u.history, 1, 'k', 0).future).toEqual([]);
  });
});
