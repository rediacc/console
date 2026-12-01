import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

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
    globalSetup: [fileURLToPath(new URL('../../scripts/lib/vitest-run-tmp.ts', import.meta.url))],
    fsModuleCachePath: fileURLToPath(
      new URL('../../node_modules/.vitest-cache-workers-signer', import.meta.url)
    ),
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
  },
});
