import { describe, expect, it } from 'vitest';
import { blocksLabel, SECTIONS, sectionById } from './nav.ts';
import { nextPreference, parsePreference, resolveTheme } from './theme.ts';

describe('theme', () => {
  it('follows the system when set to automatic', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('cycles automatic → light → dark → automatic', () => {
    expect(nextPreference('system')).toBe('light');
    expect(nextPreference('light')).toBe('dark');
    expect(nextPreference('dark')).toBe('system');
  });

  it('falls back to automatic for unknown stored values', () => {
    expect(parsePreference(null)).toBe('system');
    expect(parsePreference('purple')).toBe('system');
    expect(parsePreference('dark')).toBe('dark');
  });
});

describe('navigation', () => {
  it('has five sections with unique ids, as in the spec', () => {
    expect(SECTIONS.map((s) => s.label)).toEqual(['Créer', 'Personnages', 'Scénario', 'Son', 'Montage']);
    expect(new Set(SECTIONS.map((s) => s.id)).size).toBe(5);
  });

  it('falls back to the first section for an unknown id', () => {
    expect(sectionById('nope').id).toBe('create');
  });

  it('writes block labels in French', () => {
    expect(blocksLabel([8])).toBe('au bloc 8');
    expect(blocksLabel([2, 3, 4])).toBe('aux blocs 2, 3 et 4');
  });
});
