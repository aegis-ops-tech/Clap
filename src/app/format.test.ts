import { describe, expect, it } from 'vitest';
import { fileName, formatBytes, formatDuration, formatSeed, parseSeed } from './format.ts';

describe('format', () => {
  it('formats and parses seeds as 8 hex digits', () => {
    expect(formatSeed(0)).toBe('00000000');
    expect(formatSeed(0xc1a90001)).toBe('C1A90001');
    expect(formatSeed(-1)).toBe('FFFFFFFF');
    expect(parseSeed(' c1a90001 ')).toBe(0xc1a90001);
    expect(parseSeed('ff')).toBe(255);
    expect(parseSeed('')).toBeNull();
    expect(parseSeed('123456789')).toBeNull();
    expect(parseSeed('xyz')).toBeNull();
  });

  it('formats sizes and durations in French', () => {
    expect(formatBytes(512)).toBe('512 octets');
    expect(formatBytes(1_500_000).replace(/\s/g, ' ')).toBe('1,5 Mo');
    expect(formatBytes(null)).toBe('inconnu');
    expect(formatDuration(42.4)).toBe('42 ms');
    expect(formatDuration(1530)).toBe('1,5 s');
  });

  it('builds safe file names', () => {
    expect(fileName('Mon film: été / 2026', '.clap')).toBe('Mon film été 2026.clap');
    expect(fileName('   ', '.clap')).toBe('projet.clap');
  });
});
