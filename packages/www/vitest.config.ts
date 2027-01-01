import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { vitestMaxWorkers } from '../../scripts/lib/host-memory.mjs';

export default defineConfig({
  resolve: {
    // The shared parts of the portal, by the names that astro.config.mjs and tsconfig.json know them by.
    alias: {
      '@rediacc/account-ui': fileURLToPath(
        new URL('../../private/account/ui/src', import.meta.url)
      ),
    },
  },
  test: {
    // Half the cores, and no more workers than half the free memory holds at 512 MB each (scripts/lib/host-memory.mjs); VITEST_MAX_WORKERS, the ci runner's grant, still overrides it.
    maxWorkers: vitestMaxWorkers(),
    // One run directory per `vitest run`, TMPDIR pointed at it for the workers, removed at teardown (PLAN-host-temp-disposal HT7).
    globalSetup: [fileURLToPath(new URL('../../scripts/lib/vitest-run-tmp.ts', import.meta.url))],
    // One module cache per workspace. The shared default (node_modules/.vitest-cache) is wiped by whichever vitest process first sees a changed lockfile hash, while sibling workspaces' runs are writing into it, and that run dies at startup with ENOTEMPTY.
    fsModuleCachePath: fileURLToPath(
      new URL('../../node_modules/.vitest-cache-www', import.meta.url)
    ),
    environment: 'node',
    // Several tests read every page in 31 languages. The default of 5 s is enough on a quiet machine only: under a trace beside a full check another handful of them failed each time (2026-12-26). The portal has the same ceiling.
    testTimeout: 60_000,
    // scripts/ is included too: the release-gate helpers live there, and the one environment that broke the readiness matcher (CI, where astro colours its banner) was also the one nobody could exercise without starting a real dev server.
    include: [
      'src/**/__tests__/**/*.test.ts',
      'src/**/__tests__/**/*.test.tsx',
      'scripts/**/__tests__/**/*.test.ts',
    ],
  },
});
