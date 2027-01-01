import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';
import { vitestMaxWorkers } from '../../scripts/lib/host-memory.mjs';
import { leftToPqNode, MIN_NODE } from './src/pq-kat/__tests__/kat-fixtures.js';

// CI's default Node is 24, which has no native X-Wing. The one runner that needs it is run by `npm run test:pq-node` (check:test-shared-pq-node, a step on Node 26 in quality-packages), so this run says that it leaves it out.
const elsewhere = leftToPqNode(process.versions.node);
if (elsewhere.length > 0) {
  console.warn(
    `NOT RUN HERE: ${elsewhere.join(', ')} needs Node >= ${MIN_NODE} and this is Node ${process.versions.node}; check:test-shared-pq-node runs it.`
  );
}

export default defineConfig({
  test: {
    // Half the cores, and no more workers than half the free memory holds at 512 MB each (scripts/lib/host-memory.mjs); VITEST_MAX_WORKERS, the ci runner's grant, still overrides it.
    maxWorkers: vitestMaxWorkers(),
    // One run directory per `vitest run`, TMPDIR pointed at it for the workers, removed at teardown (PLAN-host-temp-disposal HT7).
    globalSetup: [fileURLToPath(new URL('../../scripts/lib/vitest-run-tmp.ts', import.meta.url))],
    // One module cache per workspace. The shared default (node_modules/.vitest-cache) is wiped by whichever vitest process first sees a changed lockfile hash, while sibling workspaces' runs are writing into it, and that run dies at startup with ENOTEMPTY.
    fsModuleCachePath: fileURLToPath(
      new URL('../../node_modules/.vitest-cache-shared', import.meta.url)
    ),
    globals: true,
    // As in packages/cli: a test that makes real keys took 5.6 s on a loaded GitHub runner, above vitest's limit of 5 s.
    testTimeout: 30_000,
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
    exclude: [...configDefaults.exclude, ...elsewhere],
  },
});
