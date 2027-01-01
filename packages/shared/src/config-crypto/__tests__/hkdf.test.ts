import { afterEach, describe, expect, it, vi } from 'vitest';
import { sealAiTitle } from '../../ai/seal.js';
import { cekWrap, deriveWrappingKey } from '../cek.js';
import { hkdfDeriveKey } from '../hkdf.js';
import { sealRunResult } from '../run-result.js';
import { sdkDerive } from '../sdk.js';

/** Random bytes over a plain ArrayBuffer, the BufferSource Web Crypto takes. */
function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(length));
}

const ikm = randomBytes(32);
const salt = new Uint8Array(0);

afterEach(() => vi.restoreAllMocks());

/** The `extractable` argument of every deriveKey call `run` makes. */
async function extractableFlags(run: () => Promise<unknown>): Promise<boolean[]> {
  const spy = vi.spyOn(crypto.subtle, 'deriveKey');
  await run();
  const flags = spy.mock.calls.map((call) => call[3] as boolean);
  spy.mockRestore();
  return flags;
}

describe('hkdfDeriveKey extractability', () => {
  it('derives a non-extractable key by default, whose raw bytes cannot be read', async () => {
    const key = await hkdfDeriveKey(ikm, salt, 'test/info');
    expect(key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('raw', key)).rejects.toThrow();
    // It still encrypts and decrypts.
    const iv = randomBytes(12);
    const sealed = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new Uint8Array([1, 2])
    );
    expect(
      new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, sealed))
    ).toEqual(new Uint8Array([1, 2]));
  });

  it('control: extractable true still exports, for the keys a test pins', async () => {
    const key = await hkdfDeriveKey(ikm, salt, 'test/info', true);
    expect(key.extractable).toBe(true);
    expect((await crypto.subtle.exportKey('raw', key)).byteLength).toBe(32);
  });

  it('keeps the run-result and AI conversation subkeys non-extractable', async () => {
    expect(
      await extractableFlags(() =>
        sealRunResult(
          ikm,
          { orgId: 'org', runId: 'run', cekGeneration: 1 },
          { result: null, tail: 'tail' }
        )
      )
    ).toEqual([false]);
    expect(
      await extractableFlags(() =>
        sealAiTitle(
          ikm,
          { orgId: 'org', userId: 'u', conversationId: 'c', cekGeneration: 1 },
          'title'
        )
      )
    ).toEqual([false]);
  });

  it('keeps the CEK wrapping path working: the wrapping and SDK keys are extractable', async () => {
    const wrapping = await deriveWrappingKey(randomBytes(32), randomBytes(32));
    expect(wrapping.extractable).toBe(true);
    const cek = await crypto.subtle.importKey('raw', randomBytes(32), 'AES-GCM', true, [
      'encrypt',
      'decrypt',
    ]);
    expect(typeof (await cekWrap(cek, wrapping))).toBe('string');
    expect((await sdkDerive(ikm, 1)).extractable).toBe(true);
  });
});
