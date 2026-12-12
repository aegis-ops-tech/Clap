import { describe, expect, it } from 'vitest';
import { generatedAssets, insertCsp } from './pwa-plugin.ts';

describe('index.html CSP insertion', () => {
  it('puts the CSP right after <meta charset>, before any script', () => {
    const html = '<head>\n<meta charset="UTF-8" />\n<script src="./a.js"></script>\n</head>';
    const out = insertCsp(html);
    const charset = out.indexOf('charset');
    const csp = out.indexOf('Content-Security-Policy');
    expect(charset).toBeGreaterThanOrEqual(0);
    expect(csp).toBeGreaterThan(charset);
    expect(csp).toBeLessThan(out.indexOf('<script'));
  });

  it('refuses an index.html without charset (the CSP would have no anchor)', () => {
    expect(() => insertCsp('<head></head>')).toThrow(/charset/);
  });
});

describe('generated PWA assets', () => {
  it('produces the manifest and every icon, deterministically', () => {
    const a = generatedAssets();
    const b = generatedAssets();
    expect([...a.keys()].toSorted()).toEqual([
      'icons/apple-touch-icon.png',
      'icons/favicon-32.png',
      'icons/icon-192.png',
      'icons/icon-512.png',
      'icons/maskable-512.png',
      'manifest.webmanifest',
    ]);
    for (const [k, v] of a) expect(Buffer.from(v).equals(Buffer.from(b.get(k)!)), k).toBe(true);
  });
});
