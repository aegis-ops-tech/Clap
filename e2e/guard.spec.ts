import { expect, isExternal, test } from './fixtures.ts';

/**
 * Proof that the network guard works. Two kinds of tests:
 *  - "recorded": the guard is in report mode and we check WHAT it caught;
 *  - "fails the test": the guard is enforced, the test is marked test.fail(),
 *    so it passes only if the guard really makes it fail.
 */

test('isExternal tells the app origin from other origins', () => {
  const app = 'http://localhost:4173';
  expect(isExternal('http://localhost:4173/assets/x.js', app)).toBe(false);
  expect(isExternal('data:image/png;base64,AAAA', app)).toBe(false);
  expect(isExternal('blob:http://localhost:4173/abc', app)).toBe(false);
  expect(isExternal('https://example.com/font.woff2', app)).toBe(true);
  expect(isExternal('http://localhost:9999/', app)).toBe(true);
});

const fetchFromPage = (url: string): Promise<unknown> => fetch(url).catch(() => undefined);

test.describe('recorded by the guard', () => {
  test.use({ enforceGuard: false });

  test('a fetch() to another origin is blocked by the CSP and recorded', async ({ page, guard }) => {
    await page.goto('./');
    await page.evaluate(fetchFromPage, 'https://example.com/telemetry');
    await expect.poll(() => guard.cspViolations.join('\n')).toContain('example.com/telemetry');
  });

  test('an image from a CDN is blocked by the CSP and recorded', async ({ page, guard }) => {
    await page.goto('./');
    await page.evaluate(() => {
      const img = document.createElement('img');
      img.src = 'https://cdn.example.com/pixel.png';
      document.body.append(img);
    });
    await expect.poll(() => guard.cspViolations.join('\n')).toContain('cdn.example.com/pixel.png');
  });

  test.describe('even if the CSP were missing', () => {
    test.use({ bypassCSP: true });
    test('a fetch() to another origin is caught by the request guard', async ({ page, guard }) => {
      await page.goto('./');
      await page.evaluate(fetchFromPage, 'https://example.com/api');
      await expect.poll(() => guard.external).toEqual(['https://example.com/api']);
    });
  });
});

test.describe('deliberate external requests fail the test (expected failures)', () => {
  test('fetch() blocked by the CSP', async ({ page }) => {
    test.fail();
    await page.goto('./');
    await page.evaluate(fetchFromPage, 'https://example.com/telemetry');
    await page.waitForTimeout(200);
  });

  test.describe('without CSP', () => {
    test.use({ bypassCSP: true });
    test('fetch() caught by the request guard', async ({ page }) => {
      test.fail();
      await page.goto('./');
      await page.evaluate(fetchFromPage, 'https://example.com/api');
      await page.waitForTimeout(200);
    });
  });
});
