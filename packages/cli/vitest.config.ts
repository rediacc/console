import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { vitestMaxWorkers } from '../../scripts/lib/host-memory.mjs';

export default defineConfig({
  test: {
    // Half the cores, and no more workers than half the free memory holds at 512 MB each (scripts/lib/host-memory.mjs); VITEST_MAX_WORKERS, the ci runner's grant, still overrides it.
    maxWorkers: vitestMaxWorkers(),
    // One run directory per `vitest run`, TMPDIR pointed at it for the workers, removed at teardown (PLAN-host-temp-disposal HT7).
    globalSetup: [fileURLToPath(new URL('../../scripts/lib/vitest-run-tmp.ts', import.meta.url))],
    // One module cache per workspace. The shared default (node_modules/.vitest-cache) is wiped by whichever vitest process first sees a changed lockfile hash, while sibling workspaces' runs are writing into it, and that run dies at startup with ENOTEMPTY.
    fsModuleCachePath: fileURLToPath(
      new URL('../../node_modules/.vitest-cache-cli', import.meta.url)
    ),
    globals: true,
    environment: 'node',
    // Several serve-suite tests bind a real HTTP server and loopback-fetch (~100ms healthy). The vitest default 5s cap flakes on starved CI runners (observed: a run where a fork worker took >60s to not even
    // start). 30s only delays genuinely-hung tests; it never slows green ones.
    testTimeout: 30_000,
    include: ['src/**/__tests__/**/*.test.ts'],
    // An empty config home per test file, never the developer's real ~/.config/rediacc.
    setupFiles: ['src/__tests__/isolate-config-home.ts'],
    exclude: [
      'node_modules',
      'dist',
      'tests/**',
      'src/**/*.integration.test.ts', // Integration tests (run separately)
    ],
  },
});
