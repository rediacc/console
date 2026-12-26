/**
 * The approval tap's step key (PLAN-cli-approval-tap AP17): derived from the content key of the config this CLI
 * holds, at the content-key version of its newest copy, with nothing new stored.
 */

import { deriveStepKey, keyedStepDigest } from '@rediacc/shared/advisory';
import { exportAesKey, generateAesKey } from '@rediacc/shared/config-crypto';
import { describe, expect, it } from 'vitest';
import { CONFIG, fakeStore, KEY_VERSION } from '../../executor/__tests__/proxy-slice-fixture.js';
import { sliceStepKey } from '../../executor/proxy-slice.js';

const RUN = { pathKey: 'repo delete', positionals: { name: 'mail' } };

describe('sliceStepKey', () => {
  it('derives the key from the unwrapped content key and names the config and key version', async () => {
    const cek = await generateAesKey();
    const contentKey = await generateAesKey();
    const key = await sliceStepKey(await fakeStore(cek, contentKey), cek);
    expect(key.configId).toBe(CONFIG);
    expect(key.configKeyVersion).toBe(KEY_VERSION);
    expect(key.key).toEqual(await deriveStepKey(await exportAesKey(contentKey)));
  });

  it('another content key gives another key and another digest for one run', async () => {
    const cek = await generateAesKey();
    const a = await sliceStepKey(await fakeStore(cek, await generateAesKey()), cek);
    const b = await sliceStepKey(await fakeStore(cek, await generateAesKey()), cek);
    expect(a.key).not.toEqual(b.key);
    expect(await keyedStepDigest(RUN, a)).not.toBe(await keyedStepDigest(RUN, b));
  });

  it('refuses under a CEK the wrap was not sealed for', async () => {
    const store = await fakeStore(await generateAesKey(), await generateAesKey());
    await expect(sliceStepKey(store, await generateAesKey())).rejects.toThrow('integrity');
  });
});
