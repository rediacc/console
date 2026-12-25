/**
 * A build without the present stored form of the AI providers leaves their section in the file it caches. The
 * providers show from there until the next pull; one that was deleted elsewhere is gone with it.
 */
import { createEmptyRdcConfig, normalizeV3Document } from '@rediacc/shared/config-schema';
import { expect, it } from 'vitest';
import type { RdcConfig } from '../../../types/index.js';
import { mergeRemoteIntoCache } from '../remote-cache.js';

const provider = {
  format: 'openai-chat',
  baseURL: 'https://llm.example.com/v1',
  key: 'k',
  model: 'm',
};

it('a provider deleted elsewhere does not come back from the cached file of an older build', () => {
  const file = {
    ...createEmptyRdcConfig(),
    ai: { providers: {} },
    aiProviders: { gone: provider },
  } as unknown as RdcConfig;
  // As the file is loaded (migrations/index.ts), and then as the next pull is merged into it.
  const local = normalizeV3Document(file);
  expect(local.ai?.providers).toHaveProperty('gone');

  const withNone = { ...createEmptyRdcConfig(), ai: { providers: {} } } as RdcConfig;
  const merged = mergeRemoteIntoCache(local, withNone, 2);
  expect(merged.ai).toEqual({ providers: {} });
  expect(merged).not.toHaveProperty('aiProviders');

  // The same when no AI settings are left at all.
  const bare = mergeRemoteIntoCache(local, createEmptyRdcConfig(), 3);
  expect(bare).not.toHaveProperty('ai');
  expect(bare).not.toHaveProperty('aiProviders');
});
