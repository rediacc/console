import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { vitestMaxWorkers } from '../../scripts/lib/host-memory.mjs';

export default defineConfig({
  test: {
    maxWorkers: vitestMaxWorkers(),
    globalSetup: [fileURLToPath(new URL('../../scripts/lib/vitest-run-tmp.ts', import.meta.url))],
    // One module cache per workspace, so a sibling's lockfile-hash wipe cannot kill this run at startup.
    fsModuleCachePath: fileURLToPath(
      new URL('../../node_modules/.vitest-cache-ai-knowledge', import.meta.url)
    ),
    globals: true,
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
  },
});
