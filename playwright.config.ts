import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  // On the CI machine (2 cores, tests in parallel) a timing test can miss
  // once under load: one retry, reported as "flaky". A real regression
  // fails both times. Locally, no retry.
  retries: process.env['CI'] ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}/`,
    serviceWorkers: 'allow',
    // The test browser draws 3D in software (no GPU): a spinning preview
    // would redraw all the time. Pages honour this and draw only on change;
    // one test checks the spinning preview on its own.
    reducedMotion: 'reduce',
  },
  // The three widths of CLAUDE.md.
  projects: [
    {
      name: 'phone-390',
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
    },
    { name: 'laptop-1366', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } } },
    { name: 'desktop-1920', use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } } },
  ],
  // `pnpm e2e` builds first; the preview server serves the production build.
  webServer: {
    command: `pnpm exec vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
