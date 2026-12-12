import { describe, expect, it } from 'vitest';
import { CSP_DIRECTIVES, cspString, STYLE_NONCE } from './csp.ts';

describe('Content Security Policy', () => {
  it('only allows the app origin (plus local data/blob URLs)', () => {
    for (const [directive, sources] of Object.entries(CSP_DIRECTIVES)) {
      for (const s of sources) {
        const allowed = ["'self'", "'none'", 'data:', 'blob:', ...(directive === 'style-src' ? [`'nonce-${STYLE_NONCE}'`] : [])];
        expect(allowed, `${directive} ${s}`).toContain(s);
      }
    }
  });

  it('blocks inline and evaluated scripts', () => {
    const csp = cspString();
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
    expect(CSP_DIRECTIVES['script-src']).toEqual(["'self'"]);
    expect(STYLE_NONCE).toMatch(/^[A-Za-z0-9]+$/);
  });

  it('restricts network connections to the app itself', () => {
    expect(cspString()).toContain("connect-src 'self'");
    expect(cspString()).toContain("default-src 'self'");
  });
});
