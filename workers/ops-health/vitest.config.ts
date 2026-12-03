import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';
import { vitestMaxWorkers } from '../../scripts/lib/host-memory.mjs';

export default defineConfig({
  resolve: {
    // `cloudflare:workers` and `cloudflare:sockets` exist only inside workerd; modules that import them load against these stubs.
    alias: {
      'cloudflare:workers': fileURLToPath(
        new URL('./src/__tests__/cloudflare-workers-stub.ts', import.meta.url)
      ),
      'cloudflare:sockets': fileURLToPath(
        new URL('./src/__tests__/cloudflare-sockets-stub.ts', import.meta.url)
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
      new URL('../../node_modules/.vitest-cache-workers-ops-health', import.meta.url)
    ),
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
  },
});
