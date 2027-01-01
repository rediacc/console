import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';
import { vitestMaxWorkers } from '../../scripts/lib/host-memory.mjs';

export default defineConfig({
  test: {
    // Half the cores, and no more workers than half the free memory holds at 512 MB each (scripts/lib/host-memory.mjs); VITEST_MAX_WORKERS, the ci runner's grant, still overrides it.
    maxWorkers: vitestMaxWorkers(),
    // One run directory per `vitest run`, TMPDIR pointed at it for the workers, removed at teardown (PLAN-host-temp-disposal HT7).
    globalSetup: [fileURLToPath(new URL('../../scripts/lib/vitest-run-tmp.ts', import.meta.url))],
    // One module cache per workspace: the shared default is wiped by whichever vitest process first sees a changed lockfile hash, while sibling workspaces' runs write into it.
    fsModuleCachePath: fileURLToPath(
      new URL('../../node_modules/.vitest-cache-workers-mcp', import.meta.url)
    ),
    environment: 'node',
    // The OAuth library imports `cloudflare:workers`, which Node cannot resolve: the shim maps it before any suite loads the Worker.
    setupFiles: ['../../packages/shared/src/mcp-host/__tests__/helpers/workers-shim.ts'],
    include: ['src/**/__tests__/**/*.test.ts'],
  },
});
