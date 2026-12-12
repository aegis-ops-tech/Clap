import { test as base, expect, type Page } from '@playwright/test';

/**
 * Network guard used by every e2e test. A test fails if the page:
 *  - requests any address outside the app's own origin, or
 *  - triggers a Content Security Policy violation (a blocked external request), or
 *  - logs an error in the console, or throws an uncaught exception.
 */
export interface GuardReport {
  external: string[];
  cspViolations: string[];
  consoleErrors: string[];
  pageErrors: string[];
}

export const LOCAL_SCHEMES = new Set(['data:', 'blob:', 'about:']);

export function isExternal(url: string, appOrigin: string): boolean {
  const u = new URL(url);
  if (LOCAL_SCHEMES.has(u.protocol)) return false;
  return u.origin !== appOrigin;
}

export const test = base.extend<{ guard: GuardReport; enforceGuard: boolean }>({
  /** Set to false only in the guard's own tests, which then inspect the report. */
  enforceGuard: [true, { option: true }],
  guard: [
    async ({ page, baseURL, enforceGuard }, use) => {
      const appOrigin = new URL(baseURL ?? 'http://localhost/').origin;
      const report: GuardReport = { external: [], cspViolations: [], consoleErrors: [], pageErrors: [] };

      await page.context().route('**/*', async (route) => {
        const url = route.request().url();
        if (isExternal(url, appOrigin)) {
          report.external.push(url);
          await route.abort('blockedbyclient');
          return;
        }
        await route.fallback();
      });
      const watch = (p: Page): void => {
        p.on('console', (msg) => {
          if (msg.type() !== 'error') return;
          const text = msg.text();
          if (/Content Security Policy/i.test(text)) report.cspViolations.push(text);
          else report.consoleErrors.push(text);
        });
        p.on('pageerror', (err) => report.pageErrors.push(err.message));
      };
      // Every tab of the test is watched, not only the first one.
      watch(page);
      page.context().on('page', watch);

      await use(report);

      if (!enforceGuard) return;
      expect(report.external, 'requests to an external address').toEqual([]);
      expect(report.cspViolations, 'Content Security Policy violations').toEqual([]);
      expect(report.consoleErrors, 'console errors').toEqual([]);
      expect(report.pageErrors, 'uncaught exceptions').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
