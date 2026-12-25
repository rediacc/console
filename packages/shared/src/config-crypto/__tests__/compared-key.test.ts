/**
 * Compared keys and the two codes. A vault key is sealed only to a key somebody compared or to the caller's own; the
 * last case walks the sources, so that a new place that seals goes through the same type.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ComparedMemberKey,
  codeMatches,
  comparedSpki,
  compareMemberKey,
  generateMemberKeyPair,
  ownMemberCode,
  ownMemberKey,
  randomBytes,
  sealCekToMember,
  unwrapMemberPrivateKey,
  vaultCode,
  wrapMemberPrivateKey,
} from '../index.js';

/** The source files under `dir`, tests left out. */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const STORE = 'store-1';
const ALICE = 'user-alice';

describe('the member code', () => {
  it('is made from the private key and matches only that key, member and store', async () => {
    const alice = await generateMemberKeyPair();
    const other = await generateMemberKeyPair();
    const code = await ownMemberCode(alice.privateKey, ALICE, STORE);
    expect(code).toMatch(/^(?:[A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/);
    const listed = { userId: ALICE, spki: alice.spki };
    expect((await compareMemberKey(listed, STORE, code))?.spki).toBe(alice.spki);
    expect(await compareMemberKey(listed, STORE, ` ${code.toLowerCase()} `)).not.toBeNull();
    expect(await compareMemberKey({ userId: ALICE, spki: other.spki }, STORE, code)).toBeNull();
    expect(
      await compareMemberKey({ userId: 'user-bob', spki: alice.spki }, STORE, code)
    ).toBeNull();
    expect(await compareMemberKey(listed, 'store-2', code)).toBeNull();
  });

  it('an empty, short or partly right answer never matches', async () => {
    const alice = await generateMemberKeyPair();
    const code = await ownMemberCode(alice.privateKey, ALICE, STORE);
    const last = code.endsWith('A') ? 'B' : 'A';
    for (const typed of ['', '----', code.slice(0, 9), `${code}A`, `${code.slice(0, -1)}${last}`]) {
      expect(await compareMemberKey({ userId: ALICE, spki: alice.spki }, STORE, typed)).toBeNull();
    }
    expect(codeMatches('', '')).toBe(false);
  });
});

describe('the own key', () => {
  it('is computed from a private key that cannot be exported', async () => {
    const pair = await generateMemberKeyPair();
    const secret = randomBytes(32);
    const ctx = { storeId: STORE, userId: ALICE, slotRef: 'recovery:x', generation: 1 };
    const wrapped = await wrapMemberPrivateKey(pair.privateKey, secret, ctx);
    const opened = await unwrapMemberPrivateKey(wrapped, secret, ctx);
    expect(opened.extractable).toBe(false);
    expect((await ownMemberKey(opened, ALICE)).spki).toBe(pair.spki);
  });
});

describe('the vault code', () => {
  it('is the same for everybody who holds the key, and another one for another key, store or generation', async () => {
    const cek = randomBytes(32);
    const code = await vaultCode(cek, STORE, 4);
    expect(await vaultCode(cek.slice(), STORE, 4)).toBe(code);
    expect(await vaultCode(randomBytes(32), STORE, 4)).not.toBe(code);
    expect(await vaultCode(cek, STORE, 5)).not.toBe(code);
    expect(await vaultCode(cek, 'store-2', 4)).not.toBe(code);
  });
});

describe('what a vault key is sealed to', () => {
  const ctx = { storeId: STORE, userId: ALICE, cekGeneration: 1, memberKeyGeneration: 1 };

  it('refuses a key nobody compared, and one compared for somebody else', async () => {
    const pair = await generateMemberKeyPair();
    const forged = { userId: ALICE, spki: pair.spki } as unknown as ComparedMemberKey;
    await expect(sealCekToMember(randomBytes(32), forged, ctx)).rejects.toThrow('compared key');
    const onPrototype = Object.assign(Object.create(ComparedMemberKey.prototype), {
      userId: ALICE,
      spki: pair.spki,
    }) as ComparedMemberKey;
    await expect(sealCekToMember(randomBytes(32), onPrototype, ctx)).rejects.toThrow(
      'compared key'
    );
    const bob = await ownMemberKey(pair.privateKey, 'user-bob');
    await expect(sealCekToMember(randomBytes(32), bob, ctx)).rejects.toThrow('compared key');
    expect(() => new ComparedMemberKey(Symbol('x') as never, ALICE, pair.spki)).toThrow(TypeError);
    expect(comparedSpki(bob, 'user-bob')).toBe(pair.spki);
  });

  it('is asked for in every source that seals to a member', () => {
    const root = resolve(fileURLToPath(new URL('../../../../..', import.meta.url)));
    // The account trees are a private submodule and may be absent from a checkout.
    const trees = ['packages/shared/src', 'packages/cli/src', 'private/account/web/src'];
    const files = trees
      .filter((tree) => existsSync(join(root, tree)))
      .flatMap((tree) => sources(join(root, tree)));
    const silent = files.filter((path) => {
      const text = readFileSync(path, 'utf8');
      return /importMemberPublicKey\(/.test(text) && !/comparedSpki\(/.test(text);
    });
    expect(silent.map((path) => relative(root, path))).toEqual([]);
    const direct = files.filter((path) =>
      /cekHandoffEncrypt\(|'seal-for-member'/.test(readFileSync(path, 'utf8'))
    );
    expect(direct.map((path) => relative(root, path)).sort()).toEqual(
      SEALS_DIRECTLY.filter((path) => existsSync(join(root, path)))
    );
  });
});

/** Every file that encrypts to a public key: a new one is looked at before it is added here. */
const SEALS_DIRECTLY = [
  'packages/shared/src/config-crypto/handoff.ts',
  'packages/shared/src/config-crypto/member-key.ts',
  'packages/shared/src/config-crypto/unattended-slice.ts',
  'packages/shared/src/ssh-ca/passes.ts',
  // The transfer a terminal asks for: its key is in the link, with the pairing code.
  'private/account/web/src/lib/config-handoff.ts',
  'private/account/web/src/lib/config-session/key-ops.ts',
] as const;
