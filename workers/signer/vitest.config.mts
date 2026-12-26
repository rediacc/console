import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';
import { vitestMaxWorkers } from '../../scripts/lib/host-memory.mjs';

export default defineConfig({
  resolve: {
    // `cloudflare:workers` exists only inside workerd; the entrypoint loads against this stub.
    alias: {
      'cloudflare:workers': fileURLToPath(
        new URL('./src/__tests__/cloudflare-workers-stub.ts', import.meta.url)
      ),
    },
  },
  test: {
    // Half the cores, and no more workers than half the free memory holds at 512 MB each (scripts/lib/host-memory.mjs); VITEST_MAX_WORKERS, the ci runner's grant, still overrides it.
    maxWorkers: vitestMaxWorkers(),
    globalSetup: [fileURLToPath(new URL('../../scripts/lib/vitest-run-tmp.ts', import.meta.url))],
    fsModuleCachePath: fileURLToPath(
      new URL('../../node_modules/.vitest-cache-workers-signer', import.meta.url)
    ),
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
  },
});
