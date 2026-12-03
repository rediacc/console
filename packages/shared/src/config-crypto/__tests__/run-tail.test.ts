import { describe, expect, it } from 'vitest';
import { randomBytes } from '../aes.js';
import {
  isSealedRunArgs,
  openRunArgs,
  openRunTail,
  RUN_ARGS_MAX_BYTES,
  RUN_ARGS_MAX_SEALED_CHARS,
  RUN_ARGS_PREFIX,
  RUN_TAIL_MAX_BYTES,
  sealRunArgs,
  sealRunTail,
} from '../run-tail.js';

const cek = randomBytes(32);

describe('run tail sealing', () => {
  it('round-trips a tail', async () => {
    const sealed = await sealRunTail(cek, 'org1', 'run1', 'step 1\nstep 2 é\n');
    expect(sealed).not.toContain('step');
    expect(await openRunTail(cek, 'org1', 'run1', sealed)).toBe('step 1\nstep 2 é\n');
  });

  it('fails to open under a changed run_id or org_id (the AAD)', async () => {
    const sealed = await sealRunTail(cek, 'org1', 'run1', 'secret output');
    await expect(openRunTail(cek, 'org1', 'run2', sealed)).rejects.toThrow();
    await expect(openRunTail(cek, 'org2', 'run1', sealed)).rejects.toThrow();
  });

  it('does not confuse (org a|b, run c) with (org a, run b|c) (review 7d41f658.1)', async () => {
    const sealed = await sealRunTail(cek, 'a|b', 'c', 'secret output');
    await expect(openRunTail(cek, 'a', 'b|c', sealed)).rejects.toThrow();
    expect(await openRunTail(cek, 'a|b', 'c', sealed)).toBe('secret output');
  });

  it('fails to open without the sealing CEK', async () => {
    const sealed = await sealRunTail(cek, 'org1', 'run1', 'secret output');
    await expect(openRunTail(randomBytes(32), 'org1', 'run1', sealed)).rejects.toThrow();
  });

  it('cuts a tail over 8 KiB from the front, keeping the end', async () => {
    const text = `${'a'.repeat(RUN_TAIL_MAX_BYTES)}${'b'.repeat(100)}`;
    const opened = await openRunTail(cek, 'o', 'r', await sealRunTail(cek, 'o', 'r', text));
    expect(new TextEncoder().encode(opened).length).toBe(RUN_TAIL_MAX_BYTES);
    expect(opened.endsWith('b'.repeat(100))).toBe(true);
    expect(opened.startsWith('a')).toBe(true);
  });

  it('keeps a tail of exactly 8 KiB whole (control)', async () => {
    const text = 'x'.repeat(RUN_TAIL_MAX_BYTES);
    expect(await openRunTail(cek, 'o', 'r', await sealRunTail(cek, 'o', 'r', text))).toBe(text);
  });

  it('cuts on a character boundary when the cut lands inside a multi-byte character', async () => {
    // The euro sign is 3 bytes and the cut lands inside it, so the whole character is dropped.
    const text = `€${'a'.repeat(RUN_TAIL_MAX_BYTES - 1)}`;
    const opened = await openRunTail(cek, 'o', 'r', await sealRunTail(cek, 'o', 'r', text));
    expect(opened).toBe('a'.repeat(RUN_TAIL_MAX_BYTES - 1));
  });
});

/** JSON bytes around a one-positional object's value, so a value of `RUN_ARGS_MAX_BYTES - nameOverhead()` characters makes the whole exactly the cap. */
function nameOverhead(): number {
  return new TextEncoder().encode(JSON.stringify({ v: 1, positionals: { name: '' } })).length;
}

/** Base64 of `bytes` zero bytes: the body of a value shaped like a seal of that many bytes. */
function bodyOf(bytes: number): string {
  return Buffer.alloc(bytes).toString('base64');
}

describe('isSealedRunArgs, the shape check the account server refuses plaintext with (review 0460a1b5.2)', () => {
  it('accepts a real seal, the smallest and the largest', async () => {
    expect(isSealedRunArgs(await sealRunArgs(cek, 'o', 'r', {}))).toBe(true);
    // The largest object is one whose JSON is exactly RUN_ARGS_MAX_BYTES, so it is sealed whole and its seal is the longest form.
    const largest = { positionals: { name: 'x'.repeat(RUN_ARGS_MAX_BYTES - nameOverhead()) } };
    expect(new TextEncoder().encode(JSON.stringify({ v: 1, ...largest })).length).toBe(
      RUN_ARGS_MAX_BYTES
    );
    const sealed = await sealRunArgs(cek, 'o', 'r', largest);
    expect(isSealedRunArgs(sealed)).toBe(true);
    expect(sealed.length).toBe(RUN_ARGS_MAX_SEALED_CHARS);
    expect(await openRunArgs(cek, 'o', 'r', sealed)).toEqual({ v: 1, ...largest });
  });

  it('seals an object one byte over the cap truncated, not whole (control)', async () => {
    const over = { positionals: { name: 'x'.repeat(RUN_ARGS_MAX_BYTES - nameOverhead() + 1) } };
    const sealed = await sealRunArgs(cek, 'o', 'r', over);
    expect(await openRunArgs(cek, 'o', 'r', sealed)).toEqual({ v: 1, truncated: true });
  });

  it('refuses a value without the marker', async () => {
    const sealed = await sealRunArgs(cek, 'o', 'r', {});
    expect(isSealedRunArgs(sealed.slice(RUN_ARGS_PREFIX.length))).toBe(false);
    expect(isSealedRunArgs(`rra2.${sealed.slice(RUN_ARGS_PREFIX.length)}`)).toBe(false);
    expect(isSealedRunArgs('{"v":1,"params":{"token":"s3cret"}}')).toBe(false);
  });

  it('refuses a body that is not base64', () => {
    expect(isSealedRunArgs(`${RUN_ARGS_PREFIX}${'a'.repeat(39)}!`)).toBe(false);
    expect(isSealedRunArgs(`${RUN_ARGS_PREFIX}${'a'.repeat(36)} abc`)).toBe(false);
    expect(isSealedRunArgs(`${RUN_ARGS_PREFIX}${bodyOf(40)}===`)).toBe(false);
  });

  it('refuses a body whose length is not a multiple of four', () => {
    expect(isSealedRunArgs(`${RUN_ARGS_PREFIX}${bodyOf(48).slice(0, -1)}`)).toBe(false);
  });

  it('refuses a body shorter than an iv, a tag and the smallest object', () => {
    // 12-byte iv + 16-byte tag + `{"v":1}` (7 bytes) is the floor; one byte less is refused, padding counted.
    expect(isSealedRunArgs(`${RUN_ARGS_PREFIX}${bodyOf(34)}`)).toBe(false);
    expect(isSealedRunArgs(`${RUN_ARGS_PREFIX}${bodyOf(35)}`)).toBe(true);
    expect(isSealedRunArgs(RUN_ARGS_PREFIX)).toBe(false);
  });

  it('refuses a body longer than the 1 KiB cap sealed', () => {
    const most = 12 + RUN_ARGS_MAX_BYTES + 16;
    expect(isSealedRunArgs(`${RUN_ARGS_PREFIX}${bodyOf(most)}`)).toBe(true);
    expect(isSealedRunArgs(`${RUN_ARGS_PREFIX}${bodyOf(most + 1)}`)).toBe(false);
  });

  it('cannot tell a plaintext crafted in the sealed shape from a seal: the shape is all a keyless server checks (review 0460a1b5.1)', () => {
    const crafted = `${RUN_ARGS_PREFIX}${Buffer.from('{"v":1,"params":{"token":"s3cret"}}').toString('base64')}`;
    expect(isSealedRunArgs(crafted)).toBe(true);
  });
});
