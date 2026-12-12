import { describe, expect, it } from 'vitest';
import { canonicalJson, defaults, normalize, snap, type Schema } from './schema.ts';

const schema = {
  scale: { type: 'number', label: 'Échelle', default: 1, min: 0.1, max: 10, step: 0.1 },
  octaves: { type: 'integer', label: 'Détails', default: 4, min: 1, max: 8 },
  tile: { type: 'boolean', label: 'Répétable', default: true },
  kind: {
    type: 'choice',
    label: 'Bruit',
    default: 'gradient',
    options: [
      { value: 'value', label: 'Valeur' },
      { value: 'gradient', label: 'Gradient' },
    ],
  },
  tint: { type: 'color', label: 'Teinte', default: '#FFB347' },
  name: { type: 'text', label: 'Nom', default: 'Essai', maxLength: 5 },
} as const satisfies Schema;

describe('normalize', () => {
  it('fills defaults and sorts keys', () => {
    const n = normalize(schema);
    expect(Object.keys(n)).toEqual(['kind', 'name', 'octaves', 'scale', 'tile', 'tint']);
    expect(n).toEqual({ kind: 'gradient', name: 'Essai', octaves: 4, scale: 1, tile: true, tint: '#ffb347' });
    expect(defaults(schema)).toEqual(n);
  });

  it('is independent of key order', () => {
    const a = normalize(schema, { scale: 2, kind: 'value', tile: false });
    const b = normalize(schema, { tile: false, kind: 'value', scale: 2 });
    expect(canonicalJson(a)).toBe(canonicalJson(b));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('clamps and snaps numbers to their step without float noise', () => {
    expect(normalize(schema, { scale: 0.3000000004 }).scale).toBe(0.3);
    expect(normalize(schema, { scale: 0.26 }).scale).toBe(0.3);
    expect(normalize(schema, { scale: 99 }).scale).toBe(10);
    expect(normalize(schema, { scale: -5 }).scale).toBe(0.1);
    expect(normalize(schema, { octaves: 3.6 }).octaves).toBe(4);
    expect(normalize(schema, { octaves: 100 }).octaves).toBe(8);
    expect(snap(0.7, 0, 1, 0.25)).toBe(0.75);
    expect(snap(1, 0, 0.9, 0.4)).toBe(0.8);
  });

  it('replaces invalid values by defaults and drops unknown keys', () => {
    const n = normalize(schema, { scale: Number.NaN, tile: 'yes', kind: 'nope', tint: 'red', extra: 1 });
    expect(n).toEqual(defaults(schema));
    expect('extra' in n).toBe(false);
  });

  it('cuts text by characters, not code units', () => {
    expect(normalize(schema, { name: '🎬🎬🎬🎬🎬🎬' }).name).toBe('🎬🎬🎬🎬🎬');
    expect(normalize(schema, { name: 'éte' }).name).toBe('éte');
  });
});

describe('canonicalJson', () => {
  it('sorts nested keys and rejects non-finite numbers', () => {
    expect(canonicalJson({ b: [{ z: 1, a: 2 }], a: null })).toBe('{"a":null,"b":[{"a":2,"z":1}]}');
    expect(() => canonicalJson(Number.POSITIVE_INFINITY)).toThrow(TypeError);
  });
});
