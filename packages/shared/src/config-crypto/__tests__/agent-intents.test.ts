/**
 * Sealed config changes of an agent grant (agent-intents.ts): the intent key derives from the content
 * key and is no leaf's key, rides the grant's slice wrap, and a sealed set opens only under its own
 * grant, config, content-key version and call. Every refusal sits beside a control that opens with
 * the same fixture.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import {
  type AgentGrantBinding,
  type AgentIntentBinding,
  agentIntentKeyPointer,
  ConfigIntegrityError,
  cutSliceKeys,
  deriveAgentIntentKey,
  deriveLeafKeyBytes,
  generateConfigKey,
  openAgentIntents,
  parseAgentGrantSlice,
  sealAgentIntents,
  toBase64,
  unwrapSliceForAgentGrant,
  wrapSliceForAgentGrant,
} from '../index.js';

const hex = (data: Uint8Array): string =>
  Array.from(data, (b) => b.toString(16).padStart(2, '0')).join('');

const LEAF_BINDING = {
  storeId: 'store-1',
  configId: 'cfg-a',
  teamId: 'team-1',
  configKeyVersion: 2,
};
const SEAL: AgentIntentBinding = { ...LEAF_BINDING, grantId: 'eu_grant-1', requestId: 'req-1' };
const INTENTS = {
  v: 1,
  storeId: 'store-1',
  configId: 'cfg-a',
  teamId: 'team-1',
  baseVersion: 9,
  intents: [{ op: 'set', pointer: '/repositories/web', value: { guid: 'g-1' } }],
};

let contentKey: CryptoKey;
let intentKey: Uint8Array;

beforeAll(async () => {
  contentKey = await generateConfigKey();
  intentKey = await deriveAgentIntentKey(contentKey, LEAF_BINDING, SEAL.grantId);
});

describe('intent key', () => {
  it('is 32 bytes, deterministic, and differs per grant and per content-key version', async () => {
    expect(intentKey.byteLength).toBe(32);
    expect(hex(await deriveAgentIntentKey(contentKey, LEAF_BINDING, SEAL.grantId))).toBe(
      hex(intentKey)
    );
    expect(hex(await deriveAgentIntentKey(contentKey, LEAF_BINDING, 'eu_grant-2'))).not.toBe(
      hex(intentKey)
    );
    const rotated = { ...LEAF_BINDING, configKeyVersion: 3 };
    expect(hex(await deriveAgentIntentKey(contentKey, rotated, SEAL.grantId))).not.toBe(
      hex(intentKey)
    );
  });

  it('is no leaf key: its pointer is outside every section pointer', async () => {
    const pointer = agentIntentKeyPointer(SEAL.grantId);
    expect(pointer.startsWith('/')).toBe(false);
    expect(pointer.startsWith('#agent-intents/')).toBe(true);
    // Section pointers are JSON pointers: '' or '/...'; the '#' prefix never collides with one.
    expect(pointer).not.toBe(`/${SEAL.grantId}`);
    expect(agentIntentKeyPointer('eu_grant-2')).not.toBe(pointer);
    const leaf = await deriveLeafKeyBytes(contentKey, LEAF_BINDING, `/${SEAL.grantId}`);
    expect(hex(leaf)).not.toBe(hex(intentKey));
  });

  it('refuses a grant id outside the bearer alphabet', () => {
    expect(() => agentIntentKeyPointer('a.b')).toThrow('grantId');
  });
});

describe('seal and open', () => {
  it('round trips the intents (control)', async () => {
    const sealed = await sealAgentIntents(intentKey, INTENTS, SEAL);
    expect(sealed).not.toContain('repositories');
    expect(await openAgentIntents(intentKey, sealed, SEAL)).toEqual(INTENTS);
  });

  it('reports a malformed binding as a plain error, not an integrity failure', async () => {
    const sealed = await sealAgentIntents(intentKey, INTENTS, SEAL);
    const bad = { ...SEAL, grantId: 'a.b' };
    const error = await openAgentIntents(intentKey, sealed, bad).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ConfigIntegrityError);
  });

  it('refuses a set moved to another call, grant, config, team or content-key version', async () => {
    const sealed = await sealAgentIntents(intentKey, INTENTS, SEAL);
    const moved: AgentIntentBinding[] = [
      { ...SEAL, requestId: 'req-2' },
      { ...SEAL, grantId: 'eu_grant-2' },
      { ...SEAL, configId: 'cfg-b' },
      { ...SEAL, teamId: null },
      { ...SEAL, configKeyVersion: 3 },
    ];
    for (const binding of moved) {
      await expect(openAgentIntents(intentKey, sealed, binding)).rejects.toBeInstanceOf(
        ConfigIntegrityError
      );
    }
  });

  it('refuses another grant key and a flipped byte', async () => {
    const sealed = await sealAgentIntents(intentKey, INTENTS, SEAL);
    const other = await deriveAgentIntentKey(contentKey, LEAF_BINDING, 'eu_grant-2');
    await expect(openAgentIntents(other, sealed, SEAL)).rejects.toBeInstanceOf(
      ConfigIntegrityError
    );
    const bytes = Uint8Array.from(atob(sealed), (c) => c.charCodeAt(0));
    bytes[bytes.length - 1] ^= 1;
    await expect(openAgentIntents(intentKey, toBase64(bytes), SEAL)).rejects.toBeInstanceOf(
      ConfigIntegrityError
    );
  });
});

describe('the grant slice carries the intent key', () => {
  const GRANT: AgentGrantBinding = { ...LEAF_BINDING, grantId: SEAL.grantId, cekGeneration: 1 };
  const S = new Uint8Array(32).fill(7);

  it('wraps and unwraps it beside the leaf keys, and the executor seals what the browser opens', async () => {
    const slice = await cutSliceKeys(contentKey, LEAF_BINDING, ['/repositories']);
    const wrapped = await wrapSliceForAgentGrant(
      { v: 1, slice, baseVersion: 9, policy: [], intentKey: toBase64(intentKey) },
      S,
      GRANT
    );
    const opened = await unwrapSliceForAgentGrant(wrapped, S, GRANT);
    expect(opened.intentKey).toBe(toBase64(intentKey));
    const executorKey = Uint8Array.from(atob(opened.intentKey ?? ''), (c) => c.charCodeAt(0));
    const sealed = await sealAgentIntents(executorKey, INTENTS, SEAL);
    const browserKey = await deriveAgentIntentKey(contentKey, LEAF_BINDING, SEAL.grantId);
    expect(await openAgentIntents(browserKey, sealed, SEAL)).toEqual(INTENTS);
  });

  it('refuses an intent key that is not 32 bytes of base64', async () => {
    const slice = await cutSliceKeys(contentKey, LEAF_BINDING, ['/repositories']);
    const base = { v: 1, slice, baseVersion: 9, policy: [] };
    expect(parseAgentGrantSlice({ ...base, intentKey: toBase64(intentKey) }).intentKey).toBeTypeOf(
      'string'
    );
    expect(() =>
      parseAgentGrantSlice({ ...base, intentKey: toBase64(new Uint8Array(16)) })
    ).toThrow('32 bytes');
    expect(() => parseAgentGrantSlice({ ...base, intentKey: 5 })).toThrow('base64');
  });
});
