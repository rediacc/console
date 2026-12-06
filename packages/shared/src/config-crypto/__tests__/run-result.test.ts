import { describe, expect, it } from 'vitest';
import { fromBase64, randomBytes, toBase64 } from '../aes.js';
import {
  openRunResult,
  openRunResultWithCek,
  RUN_RESULT_MAX_BYTES,
  RUN_RESULT_MAX_SEALED_CHARS,
  RUN_RESULT_TAIL_MAX_BYTES,
  type RunResultContext,
  runResultObjectKey,
  sealRunResult,
  sealRunResultWithCek,
} from '../run-result.js';
import { deriveRunResultScopeKey, deriveRunTailScopeKey, runTailScopeOf } from '../scoped-keys.js';

const CTX: RunResultContext = { orgId: 'org-1', runId: 'run-7f3a', cekGeneration: 3 };
const encoder = new TextEncoder();
const bytesOf = (text: string) => encoder.encode(text).length;

function scopeKeyOf(cek: Uint8Array, ctx: RunResultContext = CTX): Promise<Uint8Array> {
  return deriveRunResultScopeKey(cek, ctx.orgId, runTailScopeOf(ctx.runId));
}

describe('the sealed run-result object', () => {
  it('round-trips a result and a tail, neither marked partial', async () => {
    const cek = randomBytes(32);
    const result = JSON.stringify([{ name: 'mail', state: 'up é' }]);
    const sealed = await sealRunResult(await scopeKeyOf(cek), CTX, { result, tail: 'line 1\n' });
    expect(sealed).not.toContain('mail');
    expect(await openRunResult(await scopeKeyOf(cek), CTX, sealed)).toEqual({
      result,
      resultPartial: false,
      tail: 'line 1\n',
      tailPartial: false,
    });
  });

  it('keeps a run without a structured result as null', async () => {
    const key = await scopeKeyOf(randomBytes(32));
    const opened = await openRunResult(
      key,
      CTX,
      await sealRunResult(key, CTX, { result: null, tail: '' })
    );
    expect(opened).toEqual({ result: null, resultPartial: false, tail: '', tailPartial: false });
  });

  it('cuts a 300 KiB result at 256 KiB from the end, keeping its head, marked partial', async () => {
    const key = await scopeKeyOf(randomBytes(32));
    const result = `[${'"row",'.repeat((300 * 1024) / 6)}"last"]`;
    const opened = await openRunResult(
      key,
      CTX,
      await sealRunResult(key, CTX, { result, tail: 'x' })
    );
    expect(opened.resultPartial).toBe(true);
    expect(bytesOf(opened.result ?? '')).toBe(RUN_RESULT_MAX_BYTES);
    expect(result.startsWith(opened.result ?? '!')).toBe(true);
    expect(opened.tailPartial).toBe(false);
  });

  it('keeps a result of exactly 256 KiB whole (control)', async () => {
    const key = await scopeKeyOf(randomBytes(32));
    const result = 'r'.repeat(RUN_RESULT_MAX_BYTES);
    const opened = await openRunResult(
      key,
      CTX,
      await sealRunResult(key, CTX, { result, tail: '' })
    );
    expect(opened).toMatchObject({ result, resultPartial: false });
  });

  it('cuts the result on a character boundary', async () => {
    const key = await scopeKeyOf(randomBytes(32));
    // The euro sign is 3 bytes and the cut lands inside it, so the whole character is dropped.
    const result = `${'a'.repeat(RUN_RESULT_MAX_BYTES - 1)}€`;
    const opened = await openRunResult(
      key,
      CTX,
      await sealRunResult(key, CTX, { result, tail: '' })
    );
    expect(opened).toMatchObject({
      result: 'a'.repeat(RUN_RESULT_MAX_BYTES - 1),
      resultPartial: true,
    });
  });

  it('cuts a tail over 8 KiB from the front, keeping its end on a character boundary, marked partial', async () => {
    const key = await scopeKeyOf(randomBytes(32));
    const tail = `€${'a'.repeat(RUN_RESULT_TAIL_MAX_BYTES - 1)}`;
    const opened = await openRunResult(
      key,
      CTX,
      await sealRunResult(key, CTX, { result: null, tail })
    );
    expect(opened).toMatchObject({
      tail: 'a'.repeat(RUN_RESULT_TAIL_MAX_BYTES - 1),
      tailPartial: true,
    });
    const whole = 't'.repeat(RUN_RESULT_TAIL_MAX_BYTES);
    const kept = await openRunResult(
      key,
      CTX,
      await sealRunResult(key, CTX, { result: null, tail: whole })
    );
    expect(kept).toMatchObject({ tail: whole, tailPartial: false });
  });

  it('never seals over the declared maximum, whatever the input', async () => {
    const key = await scopeKeyOf(randomBytes(32));
    const sealed = await sealRunResult(key, CTX, {
      result: '\u0000"\\'.repeat(RUN_RESULT_MAX_BYTES),
      tail: '\u0000'.repeat(RUN_RESULT_TAIL_MAX_BYTES * 2),
    });
    expect(sealed.length).toBeLessThanOrEqual(RUN_RESULT_MAX_SEALED_CHARS);
    expect(sealed.length).toBeGreaterThan(RUN_RESULT_MAX_SEALED_CHARS - 64);
  });

  it('fails to open under a wrong orgId, runId or generation in the AAD', async () => {
    const cek = randomBytes(32);
    const key = await scopeKeyOf(cek);
    const sealed = await sealRunResult(key, CTX, { result: '{}', tail: 'out' });
    await expect(openRunResult(key, { ...CTX, orgId: 'org-2' }, sealed)).rejects.toThrow();
    await expect(openRunResult(key, { ...CTX, runId: 'run-other' }, sealed)).rejects.toThrow();
    await expect(openRunResult(key, { ...CTX, cekGeneration: 4 }, sealed)).rejects.toThrow();
    expect(await openRunResult(key, CTX, sealed)).toMatchObject({ result: '{}' });
  });

  it('does not confuse (org a|b, run c) with (org a, run b|c)', async () => {
    const cek = randomBytes(32);
    const ctx = { orgId: 'a|b', runId: 'c', cekGeneration: 0 };
    const sealed = await sealRunResultWithCek(cek, ctx, { result: 'x', tail: '' });
    await expect(
      openRunResultWithCek(cek, { ...ctx, orgId: 'a', runId: 'b|c' }, sealed)
    ).rejects.toThrow();
  });

  it('fails to open under a wrong key: another CEK, the tail scope key, the CEK itself', async () => {
    const cek = randomBytes(32);
    const sealed = await sealRunResult(await scopeKeyOf(cek), CTX, { result: '{}', tail: '' });
    await expect(openRunResult(await scopeKeyOf(randomBytes(32)), CTX, sealed)).rejects.toThrow();
    await expect(openRunResultWithCek(randomBytes(32), CTX, sealed)).rejects.toThrow();
    const tailScope = await deriveRunTailScopeKey(cek, CTX.orgId, runTailScopeOf(CTX.runId));
    await expect(openRunResult(tailScope, CTX, sealed)).rejects.toThrow();
    await expect(openRunResult(cek, CTX, sealed)).rejects.toThrow();
  });

  it('fails to open a tampered ciphertext', async () => {
    const key = await scopeKeyOf(randomBytes(32));
    const sealed = await sealRunResult(key, CTX, { result: '{"a":1}', tail: 'out' });
    for (const at of [0, 20, -1]) {
      const bytes = fromBase64(sealed);
      const i = at < 0 ? bytes.length + at : at;
      bytes[i] ^= 0x01;
      await expect(openRunResult(key, CTX, toBase64(bytes))).rejects.toThrow();
    }
    await expect(
      openRunResult(key, CTX, toBase64(fromBase64(sealed).subarray(0, 40)))
    ).rejects.toThrow();
  });

  it('a scope key opens what the CEK sealed, and the CEK opens what a scope key sealed', async () => {
    const cek = randomBytes(32);
    const aiRun = { ...CTX, runId: 'conv-a:toolu_1' };
    const byCek = await sealRunResultWithCek(cek, aiRun, { result: '[1]', tail: 'a' });
    // The executor (and a teammate holding only the scope key) opens it from the conversation scope.
    const convScope = await deriveRunResultScopeKey(cek, CTX.orgId, 'conversation:conv-a');
    expect(await openRunResult(convScope, aiRun, byCek)).toMatchObject({
      result: '[1]',
      tail: 'a',
    });
    const byScope = await sealRunResult(await scopeKeyOf(cek), CTX, { result: '[2]', tail: 'b' });
    expect(await openRunResultWithCek(cek, CTX, byScope)).toMatchObject({
      result: '[2]',
      tail: 'b',
    });
    // A scope key of another scope opens nothing.
    const otherScope = await deriveRunResultScopeKey(cek, CTX.orgId, 'conversation:conv-b');
    await expect(openRunResult(otherScope, aiRun, byCek)).rejects.toThrow();
  });

  it('refuses a negative or fractional generation', async () => {
    const key = await scopeKeyOf(randomBytes(32));
    await expect(
      sealRunResult(key, { ...CTX, cekGeneration: -1 }, { result: null, tail: '' })
    ).rejects.toThrow(RangeError);
    await expect(
      sealRunResult(key, { ...CTX, cekGeneration: 1.5 }, { result: null, tail: '' })
    ).rejects.toThrow(RangeError);
  });
});

describe('the object key', () => {
  it('is run/<orgId>/<runId>/<attempt>', () => {
    expect(runResultObjectKey('org-1', 'conv-a:toolu_1', 'a1b2')).toBe(
      'run/org-1/conv-a:toolu_1/a1b2'
    );
  });

  it('refuses an id that would move the key into another path', () => {
    expect(() => runResultObjectKey('org/1', 'r', 'a')).toThrow(RangeError);
    expect(() => runResultObjectKey('org-1', 'r/x', 'a')).toThrow(RangeError);
    expect(() => runResultObjectKey('org-1', 'r', '')).toThrow(RangeError);
    expect(() => runResultObjectKey('org-1', '..', 'a')).toThrow(RangeError);
  });
});
