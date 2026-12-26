import * as test from '@playwright/test';

/**
 * PQ1 known-answer runner on Chromium (PLAN-post-quantum.md S8). No VM, no
 * bridge setup: one page, the shared core loaded as a module, the fixtures
 * passed in. Run: npx playwright test -c src/pq-kat/playwright.config.ts
 */
export default test.defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  outputDir: '../../test-results/pq-kat',
  projects: [{ name: 'chromium', use: { ...test.devices['Desktop Chrome'] } }],
});
