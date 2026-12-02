/**
 * The slice map, its resolver and write intents (PLAN-config-unlock-security Design E4): a command
 * reads its base leaves, the resources it names and what they reference, and nothing else; a run's
 * intents reach only its slice and leaves that did not exist.
 */

import { describe, expect, it } from 'vitest';
import { CLI_CONTRACT } from '../../cli-contract/index.js';
import {
  cutSliceKeys,
  generateCek,
  generateSdkMaster,
  sdkDerive,
  selectiveDecryptSlice,
  unwrapEnvelopeConfigKey,
} from '../../config-crypto/index.js';
import { buildConfigPushPayload, decryptConfigPullPayload } from '../../config-schema/payload.js';
import type { RdcConfig } from '../../config-schema/schemas.js';
import {
  applyWriteIntents,
  checkWriteIntents,
  diffSections,
  documentFromSections,
  parseWriteIntents,
  resolveSlice,
  SLICE_OVERRIDES,
  sliceRuleFor,
  WriteIntentRefusedError,
  wireSections,
} from '../index.js';

const CONFIG_ID = '00000000-0000-0000-0000-0000000005c1';

const doc: RdcConfig = {
  schemaVersion: 3,
  id: CONFIG_ID,
  version: 4,
  account: { serverUrl: 'https://eu.example' },
  defaults: { machine: 'prod' },
  credentials: {
    ssh: { privateKey: 'PRIVATE', publicKey: 'ssh-ed25519 AAA' },
    cfDnsApiToken: 'CF-TOKEN',
  },
  resources: {
    machines: {
      prod: { ip: '10.0.0.1', user: 'rediacc' },
      dev: { ip: '10.0.0.2', user: 'rediacc' },
      anchor: { ip: '10.0.0.3', user: 'rediacc' },
    },
    datastores: {
      fast: { backend: { kind: 'local', machine: 'anchor' } },
    },
    repositories: {
      shop: { placement: { machine: 'prod' }, grand: 'base', tags: {} },
      blog: { placement: { datastore: 'fast' }, grand: 'base', tags: {} },
    },
  },
} as unknown as RdcConfig;

const commandOf = (pathKey: string) => {
  const entry = CLI_CONTRACT.commands.find((command) => command.pathKey === pathKey);
  if (!entry) throw new Error(`no contract command ${pathKey}`);
  return entry;
};

describe('the slice map', () => {
  it('every override names a contract command', () => {
    const known = new Set(CLI_CONTRACT.commands.map((command) => command.pathKey));
    for (const pathKey of Object.keys(SLICE_OVERRIDES)) expect(known).toContain(pathKey);
  });

  it('a config-plane command reads the whole document; an account call reads the account only', () => {
    expect(sliceRuleFor(commandOf('config show')).kind).toBe('whole');
    const other = CLI_CONTRACT.commands.find((command) => command.plane === 'other');
    expect(sliceRuleFor(other as never)).toEqual({
      kind: 'leaves',
      leaves: ['/account'],
      resources: false,
    });
  });
});

describe('resolveSlice', () => {
  const sections = wireSections(doc);

  it('repo up reads its repo, the machine its placement names and the base leaves', () => {
    const slice = resolveSlice(
      commandOf('repo up'),
      {
        pathKey: 'repo up',
        params: {},
        positionals: { ref: 'shop' },
      },
      sections
    );
    expect(slice.whole).toBe(false);
    expect(slice.pointers).toEqual([
      '/account/serverUrl',
      '/defaults/machine',
      '/machines/prod',
      '/repositories/shop',
      '/ssh/privateKey',
      '/ssh/publicKey',
    ]);
    expect(slice.pointers).not.toContain('/cfDnsApiToken');
    expect(slice.pointers).not.toContain('/machines/dev');
  });

  it('follows a datastore placement to the datastore and its anchor machine', () => {
    const slice = resolveSlice(
      commandOf('repo up'),
      {
        pathKey: 'repo up',
        params: {},
        positionals: { ref: 'blog:staging@dev' },
      },
      sections
    );
    expect(slice.pointers).toEqual(
      expect.arrayContaining([
        '/repositories/blog',
        '/datastores/fast',
        '/machines/anchor',
        '/machines/dev',
      ])
    );
    expect(slice.pointers).not.toContain('/repositories/shop');
  });

  it('a machine command naming no resource reads every resource family, still without the DNS token', () => {
    const entry = { ...commandOf('repo up'), positionals: [], options: [] };
    const slice = resolveSlice(entry, { pathKey: 'repo up', params: {} }, sections);
    expect(slice.pointers).toEqual(
      expect.arrayContaining(['/machines/dev', '/repositories/shop', '/repositories/blog'])
    );
    expect(slice.pointers).not.toContain('/cfDnsApiToken');
  });

  it('an override adds the Cloudflare token where DNS is provisioned', () => {
    const slice = resolveSlice(
      commandOf('machine infra push'),
      {
        pathKey: 'machine infra push',
        params: {},
        positionals: { machine: 'dev' },
      },
      sections
    );
    expect(slice.pointers).toContain('/cfDnsApiToken');
    expect(slice.pointers).toContain('/machines/dev');
  });

  it('the resolved slice opens exactly its leaves from a sealed v5 payload', async () => {
    const cek = await generateCek();
    const sdkDerived = await sdkDerive(generateSdkMaster(), 9);
    const payload = await buildConfigPushPayload(doc, {
      version: 4,
      sdkEpoch: 9,
      sdkDerived,
      cek,
      cekGeneration: 1,
      storeId: 'store-s',
    });
    const binding = { storeId: 'store-s', configId: CONFIG_ID, teamId: null };
    const contentKey = await unwrapEnvelopeConfigKey(payload.envelope, cek, binding);
    const resolved = resolveSlice(
      commandOf('repo up'),
      {
        pathKey: 'repo up',
        params: {},
        positionals: { ref: 'shop' },
      },
      sections
    );
    const slice = await cutSliceKeys(
      contentKey,
      { ...binding, configKeyVersion: payload.envelope.configKeyVersion as number },
      resolved.pointers
    );
    const opened = await selectiveDecryptSlice(payload, slice, sdkDerived, binding);
    expect(opened.machines).toEqual({ prod: { ip: '10.0.0.1', user: 'rediacc' } });
    expect(opened.cfDnsApiToken).toBeUndefined();
    // Control: the full reader sees the token the slice withheld.
    const full = await decryptConfigPullPayload(payload, { cek, sdkDerived, binding });
    expect(full.cfDnsApiToken).toBe('CF-TOKEN');
  });
});

describe('write intents', () => {
  const sections = wireSections(doc);
  const slice = new Set(['/machines/prod', '/repositories/shop']);

  it('diff and apply round-trip a change, an addition and a deletion', () => {
    const after = structuredClone(sections) as Record<string, Record<string, unknown>>;
    (after.machines.prod as Record<string, unknown>).ip = '10.9.9.9';
    after.repositories.fresh = { placement: { machine: 'prod' }, grand: 'base', tags: {} };
    delete after.repositories.shop;
    const intents = diffSections(sections, after);
    expect(intents).toEqual([
      { op: 'delete', pointer: '/repositories/shop' },
      { op: 'set', pointer: '/machines/prod', value: { ip: '10.9.9.9', user: 'rediacc' } },
      { op: 'set', pointer: '/repositories/fresh', value: after.repositories.fresh },
    ]);
    expect(applyWriteIntents(sections, intents)).toEqual(after);
    checkWriteIntents(intents, slice, sections);
    const rebuilt = documentFromSections(applyWriteIntents(sections, intents), {
      id: CONFIG_ID,
      version: 5,
    });
    expect(rebuilt.resources?.repositories?.fresh).toBeDefined();
  });

  it('refuses an intent on an existing leaf outside the slice', () => {
    for (const intent of [
      { op: 'set' as const, pointer: '/ssh/privateKey', value: 'ATTACKER' },
      { op: 'delete' as const, pointer: '/machines/dev' },
    ]) {
      expect(() => checkWriteIntents([intent], slice, sections)).toThrow(WriteIntentRefusedError);
    }
  });

  it('admits replacing an empty section with its first child', () => {
    const empty = { ...sections, clusters: {} };
    const after = { ...empty, clusters: { c1: { provider: 'x' } } };
    const intents = diffSections(empty, after);
    expect(() => checkWriteIntents(intents, slice, empty)).not.toThrow();
    expect(applyWriteIntents(empty, intents)).toEqual(after);
  });

  it('an empty section appearing or vanishing yields no intent, a non-empty one still does', () => {
    const withEmpty = { ...sections, state: {} };
    expect(diffSections(sections, withEmpty)).toEqual([]);
    expect(diffSections(withEmpty, sections)).toEqual([]);
    const withoutRepos = { ...sections, repositories: {} };
    expect(diffSections(sections, withoutRepos)).toEqual(
      Object.keys(sections.repositories as object)
        .sort((a, b) => a.localeCompare(b))
        .map((name) => ({ op: 'delete', pointer: `/repositories/${name}` }))
    );
    // Control: a section gaining its first child is a change.
    expect(diffSections(withEmpty, { ...sections, state: { a: 1 } })).toEqual([
      { op: 'set', pointer: '/state/a', value: 1 },
    ]);
  });

  it('parses only well-formed intent sets', () => {
    const good = {
      v: 1,
      storeId: 's',
      configId: 'c',
      teamId: null,
      baseVersion: 4,
      intents: [{ op: 'delete', pointer: '/machines/dev' }],
    };
    expect(parseWriteIntents(good)).toEqual(good);
    expect(() => parseWriteIntents({ ...good, intents: [{ op: 'set', pointer: '/x' }] })).toThrow();
  });
});
