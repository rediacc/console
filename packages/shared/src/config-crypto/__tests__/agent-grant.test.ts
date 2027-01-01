/**
 * Agent grants (PLAN-rmcp-agent-grants.md Design 1, PLAN-config-unlock-security E7): known answers from
 * fixed inputs, RFC 5869 test case 1 as the control that the HKDF helper is the standard one, the slice
 * wrap round trip, and the refusals. Every refusal sits beside a control that opens with the same
 * fixture, so a refusal cannot pass because nothing opens at all.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { aesDecryptFromString } from '../aes.js';
import {
  AGENT_BEARER_PREFIX,
  type AgentGrantBinding,
  type AgentGrantSlice,
  agentGrantHkdf,
  agentGrantWrapAad,
  ConfigIntegrityError,
  cutSliceKeys,
  deriveAgentGrantKey,
  deriveAgentGrantSlotKeyRaw,
  deriveAuthTag,
  formatAgentBearer,
  generateConfigKey,
  hashAuthTag,
  newAgentGrantSecret,
  parseAgentBearer,
  unwrapSliceForAgentGrant,
  wrapSliceForAgentGrant,
} from '../index.js';

const hex = (data: Uint8Array): string =>
  Array.from(data, (b) => b.toString(16).padStart(2, '0')).join('');
const seq = (start: number, length: number): Uint8Array =>
  new Uint8Array(Array.from({ length }, (_, i) => (start + i) & 0xff));

// Fixed inputs of the known-answer vectors.
const S = seq(0x00, 32);
const BINDING: AgentGrantBinding = {
  grantId: 'eu_grant-0001',
  storeId: 'store-1',
  configId: 'cfg-a',
  teamId: 'team-1',
  configKeyVersion: 1,
  cekGeneration: 3,
};

describe('agentGrantHkdf', () => {
  it('is RFC 5869 HKDF-SHA256 (test case 1)', async () => {
    const okm = await agentGrantHkdf(
      new Uint8Array(22).fill(0x0b),
      seq(0x00, 13),
      seq(0xf0, 10),
      42
    );
    expect(hex(okm)).toBe(
      '3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865'
    );
  });
});

describe('known answers', () => {
  it('authTag and its stored hash', async () => {
    const tag = await deriveAuthTag(S);
    expect(tag).toBe('B6OKnPsmoR5YVlTc2F8EU2EieCqUq9TDiKR9vtjqHKc');
    expect(await hashAuthTag(tag)).toBe('VWS78iov0uaMni_ch8DT04AOnaFSeiXodRy_hlN66J0');
  });

  it('K', async () => {
    expect(hex(await deriveAgentGrantKey(S, BINDING.grantId))).toBe(
      '209b97f6884068cfb681b67c82054f6e27c50108c8f39db3c46a3108b0feb648'
    );
  });

  it('the slot key derives from K alone, under the v2 slice info', async () => {
    const k = await deriveAgentGrantKey(S, BINDING.grantId);
    const raw = await deriveAgentGrantSlotKeyRaw(k, BINDING);
    expect(raw.byteLength).toBe(32);
    // Deterministic, and bound to the grant: another config gives another key.
    expect(hex(await deriveAgentGrantSlotKeyRaw(k, BINDING))).toBe(hex(raw));
    expect(hex(await deriveAgentGrantSlotKeyRaw(k, { ...BINDING, configId: 'cfg-b' }))).not.toBe(
      hex(raw)
    );
  });

  it('the bearer form', () => {
    expect(formatAgentBearer(BINDING.grantId, S)).toBe(
      'rmcp_eu_grant-0001.AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8'
    );
  });
});

describe('slice wrap and unwrap (E7)', () => {
  let grantSlice: AgentGrantSlice;
  let wrapped: string;

  async function opens(candidate: string, secret: Uint8Array, binding: AgentGrantBinding) {
    try {
      const opened = await unwrapSliceForAgentGrant(candidate, secret, binding);
      return opened.slice.leaves.length === grantSlice.slice.leaves.length;
    } catch {
      return false;
    }
  }

  beforeAll(async () => {
    const contentKey = await generateConfigKey();
    const slice = await cutSliceKeys(contentKey, BINDING, ['/machines/prod', '/account']);
    grantSlice = {
      v: 1,
      slice,
      baseVersion: 7,
      policy: [
        { configId: 'cfg-a', teamId: 'team-1', cekGeneration: 3, key: btoa('k'.repeat(32)) },
      ],
    };
    wrapped = await wrapSliceForAgentGrant(grantSlice, S, BINDING);
  });

  it('round trips the slice: its leaf keys, base version and policy keys', async () => {
    const opened = await unwrapSliceForAgentGrant(wrapped, S, BINDING);
    expect(opened).toEqual(grantSlice);
    expect(opened.slice.leaves.map((l) => l.pointer)).toEqual(['/account', '/machines/prod']);
  });

  it('carries no content key: the wrapped plaintext holds leaf keys only', async () => {
    // Decrypt under the slot key and read the raw JSON: parseAgentGrantSlice rebuilds its result from
    // a fixed literal, so only the plaintext shows a stray content-key field.
    const grantKey = await deriveAgentGrantKey(S, BINDING.grantId);
    const slotRaw = await deriveAgentGrantSlotKeyRaw(grantKey, BINDING);
    const slotKey = await crypto.subtle.importKey('raw', slotRaw.slice(), 'AES-GCM', false, [
      'decrypt',
    ]);
    const plaintext = await aesDecryptFromString(slotKey, wrapped, agentGrantWrapAad(BINDING));
    const raw = JSON.parse(new TextDecoder().decode(plaintext)) as Record<string, unknown>;
    expect(Object.keys(raw).sort((a, b) => a.localeCompare(b))).toEqual([
      'baseVersion',
      'policy',
      'slice',
      'v',
    ]);
    expect(Object.keys(raw.slice as object).sort((a, b) => a.localeCompare(b))).toEqual([
      'configId',
      'configKeyVersion',
      'leaves',
      'storeId',
      'teamId',
      'v',
    ]);
    expect(JSON.stringify(raw)).not.toMatch(/contentKey|content_key/);
    const opened = await unwrapSliceForAgentGrant(wrapped, S, BINDING);
    expect(Object.keys(opened).sort((a, b) => a.localeCompare(b))).toEqual([
      'baseVersion',
      'policy',
      'slice',
      'v',
    ]);
    expect(Object.keys(opened.slice).sort((a, b) => a.localeCompare(b))).toEqual([
      'configId',
      'configKeyVersion',
      'leaves',
      'storeId',
      'teamId',
      'v',
    ]);
  });

  it('refuses a tampered wrap (control: the untouched wrap opens)', async () => {
    expect(await opens(wrapped, S, BINDING)).toBe(true);
    const bytes = atob(wrapped);
    const flipped = btoa(
      bytes.slice(0, -1) + String.fromCharCode(bytes.charCodeAt(bytes.length - 1) ^ 1)
    );
    await expect(unwrapSliceForAgentGrant(flipped, S, BINDING)).rejects.toThrow(
      ConfigIntegrityError
    );
  });

  it('refuses another S (control: the right S opens)', async () => {
    expect(await opens(wrapped, S, BINDING)).toBe(true);
    expect(await opens(wrapped, newAgentGrantSecret(), BINDING)).toBe(false);
  });

  it('refuses a wrap moved to another grant, store, config, team, version or generation (control: the bound one opens)', async () => {
    expect(await opens(wrapped, S, BINDING)).toBe(true);
    expect(await opens(wrapped, S, { ...BINDING, grantId: 'eu_grant-0002' })).toBe(false);
    expect(await opens(wrapped, S, { ...BINDING, storeId: 'store-2' })).toBe(false);
    expect(await opens(wrapped, S, { ...BINDING, configId: 'cfg-b' })).toBe(false);
    expect(await opens(wrapped, S, { ...BINDING, teamId: null })).toBe(false);
    expect(await opens(wrapped, S, { ...BINDING, configKeyVersion: 2 })).toBe(false);
    expect(await opens(wrapped, S, { ...BINDING, cekGeneration: 4 })).toBe(false);
  });

  it('refuses to wrap a slice cut for another config or content-key version (control: its own wraps)', async () => {
    await expect(wrapSliceForAgentGrant(grantSlice, S, BINDING)).resolves.toBeTypeOf('string');
    await expect(
      wrapSliceForAgentGrant(grantSlice, S, { ...BINDING, configId: 'cfg-b' })
    ).rejects.toThrow(/own config/);
    await expect(
      wrapSliceForAgentGrant(grantSlice, S, { ...BINDING, configKeyVersion: 2 })
    ).rejects.toThrow(/own config/);
  });
});

describe('parseAgentBearer', () => {
  const good = formatAgentBearer(BINDING.grantId, S);

  it('parses the bearer it formats (control)', () => {
    const parsed = parseAgentBearer(good);
    expect(parsed?.grantId).toBe(BINDING.grantId);
    expect(hex(parsed?.secret ?? new Uint8Array())).toBe(hex(S));
  });

  it('rejects a wrong prefix', () => {
    expect(good.startsWith(AGENT_BEARER_PREFIX)).toBe(true);
    expect(parseAgentBearer(good.replace(/^rmcp_/, 'rmcx_'))).toBeNull();
    expect(parseAgentBearer(good.replace(/^rmcp_/, ''))).toBeNull();
    expect(parseAgentBearer(`Bearer ${good}`)).toBeNull();
  });

  it('rejects an empty secret or grant id', () => {
    expect(parseAgentBearer(`rmcp_${BINDING.grantId}.`)).toBeNull();
    expect(parseAgentBearer(`rmcp_${BINDING.grantId}`)).toBeNull();
    expect(parseAgentBearer(`rmcp_.${good.split('.')[1]}`)).toBeNull();
  });

  it('rejects a non-base64url body and a wrong-length secret', () => {
    const body = good.split('.')[1];
    expect(parseAgentBearer(`rmcp_${BINDING.grantId}.${body.slice(0, -1)}+`)).toBeNull();
    expect(parseAgentBearer(`rmcp_${BINDING.grantId}.${body.slice(0, -1)}/`)).toBeNull();
    expect(parseAgentBearer(`rmcp_${BINDING.grantId}.${body}=`)).toBeNull();
    expect(parseAgentBearer(`rmcp_${BINDING.grantId}.${body}.x`)).toBeNull();
    // Non-canonical trailing bits: the same 32 bytes under a different text.
    expect(parseAgentBearer(`rmcp_${BINDING.grantId}.${body.slice(0, -1)}9`)).toBeNull();
    expect(parseAgentBearer(`rmcp_${BINDING.grantId}.${body.slice(0, -4)}`)).toBeNull();
  });
});

describe('hashAuthTag', () => {
  it('rejects a tag that is not base64url of 32 bytes (control: a derived tag hashes)', async () => {
    const tag = await deriveAuthTag(S);
    await expect(hashAuthTag(tag)).resolves.toHaveLength(43);
    await expect(hashAuthTag('')).rejects.toThrow();
    await expect(hashAuthTag(tag.slice(0, -2))).rejects.toThrow();
    await expect(hashAuthTag(`${tag}=`)).rejects.toThrow();
    // The failure is a rejected promise, so a caller's try/catch around an awaited call sees it and a bare call throws nothing.
    expect(() => hashAuthTag('').catch(() => undefined)).not.toThrow();
  });
});
