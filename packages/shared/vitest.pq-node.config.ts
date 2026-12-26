import { mergeConfig } from 'vitest/config';
import { NODE_RUNNER } from './src/pq-kat/__tests__/kat-fixtures.js';
import base from './vitest.config.js';

/** The post-quantum known-answer runner alone, for a Node that has native X-Wing. It never leaves the file out: an older Node fails in it by name. */
export default mergeConfig(
  { ...base, test: { ...base.test, include: [], exclude: [] } },
  { test: { include: [NODE_RUNNER] } }
);
