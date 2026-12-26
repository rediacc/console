/**
 * A build without the present stored form of the AI providers leaves their section in the file it caches. The
 * providers show from there until the next pull; one that was deleted elsewhere is gone with it.
 */
import { createEmptyRdcConfig, normalizeV3Document } from '@rediacc/shared/config-schema';
import { expect, it, vi } from 'vitest';
import type { PullResult, RemoteConfigAdapter } from '../../../adapters/remote-config-adapter.js';
import type { RdcConfig } from '../../../types/index.js';
import { reconcileLocalEdits } from '../local-edit-guard.js';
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

it('nor does the next pull push it as an edit by hand, though that build stamped the file with the newest version', async () => {
  const remote = { storeId: 's', configId: 'c', apiUrl: 'https://x.example.com', cachedVersion: 7 };
  // The web deleted the last provider in version 7; the older build pulled 7 and carried the section along.
  const file = {
    ...createEmptyRdcConfig(),
    remote,
    ai: { providers: {} },
    aiProviders: { gone: provider },
  } as unknown as RdcConfig;
  const pulled = {
    config: { ...createEmptyRdcConfig(), ai: { providers: {} } },
    version: 7,
    sdkEpoch: 1,
  } as unknown as PullResult;
  const push = vi.fn(() => Promise.resolve({ version: 8 }));
  const adapter = { push } as unknown as RemoteConfigAdapter;

  const local = normalizeV3Document(file);
  expect(await reconcileLocalEdits(adapter, 'cfg', local, pulled)).toBe(pulled);
  expect(push).not.toHaveBeenCalled();
  expect(local.remote).toMatchObject({ storeId: 's', configId: 'c' });

  // Control: with its stamp, the same file counts as an edit by hand and is pushed.
  const stamped = { ...local, remote } as unknown as RdcConfig;
  await reconcileLocalEdits(adapter, 'cfg', stamped, pulled);
  expect(push).toHaveBeenCalledTimes(1);
});

it('a provider the older build deleted itself stays in the loaded document and is never sent', async () => {
  const kept = { ...provider, model: 'kept' };
  // It deleted `gone` from the record it knows; the section it does not know still holds it.
  const file = {
    ...createEmptyRdcConfig(),
    remote: { storeId: 's', configId: 'c', apiUrl: 'https://x.example.com', cachedVersion: 8 },
    ai: { providers: { kept } },
    aiProviders: { gone: provider, kept },
  } as unknown as RdcConfig;
  const local = normalizeV3Document(file);
  expect(new Set(Object.keys(local.ai?.providers ?? {}))).toEqual(new Set(['gone', 'kept']));

  const pulled = {
    config: { ...createEmptyRdcConfig(), ai: { providers: { kept } } },
    version: 8,
    sdkEpoch: 1,
  } as unknown as PullResult;
  const push = vi.fn();
  const adapter = { push } as unknown as RemoteConfigAdapter;
  expect(await reconcileLocalEdits(adapter, 'cfg', local, pulled)).toBe(pulled);
  expect(push).not.toHaveBeenCalled();
  expect(mergeRemoteIntoCache(local, pulled.config, 8).ai).toEqual({ providers: { kept } });
});
