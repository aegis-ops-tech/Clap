import { describe, expect, it } from 'vitest';
import { buildServiceWorker, cacheVersion } from './sw.ts';

const enc = (s: string): Uint8Array => new TextEncoder().encode(s);

describe('service worker builder', () => {
  it('precaches every file, relative to its own location', () => {
    const src = buildServiceWorker(['index.html', 'assets/app.js', 'icons/icon-192.png'], 'abc');
    expect(src).toContain('"./index.html"');
    expect(src).toContain('"./assets/app.js"');
    expect(src).toContain('"./icons/icon-192.png"');
    expect(src).toContain('"clap-abc"');
  });

  it('never forces an update on its own', () => {
    const src = buildServiceWorker(['index.html'], 'v');
    const code = src.replace(/\/\/.*$/gm, '');
    // skipWaiting only appears inside the message handler (user request).
    const idx = code.indexOf('self.skipWaiting()');
    expect(idx).toBeGreaterThan(code.indexOf("addEventListener('message'"));
    expect(code.match(/skipWaiting\(\)/g)).toHaveLength(1);
  });

  it('serves cached files even when the request varies by Origin (crossorigin scripts)', () => {
    const src = buildServiceWorker([], 'v');
    expect(src.match(/ignoreVary: true/g)).toHaveLength(2);
  });

  it('ignores requests to other origins', () => {
    expect(buildServiceWorker([], 'v')).toContain('if (url.origin !== self.location.origin) return;');
  });

  it('changes the cache version when any file changes, not when order changes', () => {
    const a = cacheVersion([{ path: 'a', bytes: enc('1') }, { path: 'b', bytes: enc('2') }]);
    const b = cacheVersion([{ path: 'b', bytes: enc('2') }, { path: 'a', bytes: enc('1') }]);
    const c = cacheVersion([{ path: 'a', bytes: enc('1') }, { path: 'b', bytes: enc('3') }]);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});
