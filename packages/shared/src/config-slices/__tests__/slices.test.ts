/**
 * The slice map, its resolver and write intents (PLAN-config-unlock-security Design E4): a command
 * reads its base leaves, the resources it names and what they reference, and nothing else; a run's
 * intents reach only its slice and leaves that did not exist.
 */

import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { describe, expect, it } from 'vitest';
import { CLI_CONTRACT } from '../../cli-contract/index.js';
import {
  cutSliceKeys,
  generateCek,
  generateSdkMaster,
  sdkDerive,
  selectiveDecryptSlice,
  splitAbsent,
  unwrapEnvelopeConfigKey,
} from '../../config-crypto/index.js';
import {
  buildConfigPushPayload,
  decryptConfigPullPayload,
  fromFullConfig,
} from '../../config-schema/payload.js';
import type { RdcConfig } from '../../config-schema/schemas.js';
import {
  checkWriteIntents,
  cuttableLeaves,
  diffSections,
  documentFromSections,
  leafPointersOf,
  mergeWriteIntents,
  missingSlicePointers,
  parseWriteIntents,
  planeDefault,
  requiredSectionsOf,
  resolveRule,
  resolveSlice,
  SLICE_OVERRIDES,
  type SliceRequest,
  scopedPointers,
  sliceRuleFor,
  WriteIntentRefusedError,
  wireSections,
} from '../index.js';
import { applyWriteIntents } from '../write-intents.js';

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

  it('refuses to add into, change or remove any part the slice does not carry, and says it is not visible', () => {
    const hidden = leafPointersOf(sections).filter((pointer) => !slice.has(pointer));
    expect(hidden.length).toBeGreaterThan(3);
    for (const pointer of hidden) {
      for (const intent of [
        // A run that does not see a part takes it for absent, so its addition arrives as a plain set.
        { op: 'set' as const, pointer, value: { added: true } },
        { op: 'delete' as const, pointer },
      ]) {
        expect(() => checkWriteIntents([intent], slice, sections), pointer).toThrow(
          `"${pointer}", a part of the config that is not visible to it`
        );
      }
    }
  });

  it('refuses AI providers named by the other stored form, which could replace one the run never saw', () => {
    const own = { model: 'm' };
    const together = { ai: { providers: { own } } };
    const each = { aiProviders: { own } };
    const all = { op: 'set' as const, pointer: '/ai/providers', value: { own: { model: 'x' } } };
    const one = { op: 'set' as const, pointer: '/aiProviders/own', value: { model: 'x' } };
    const none = new Set<string>();
    expect(() => checkWriteIntents([all], none, each)).toThrow(WriteIntentRefusedError);
    expect(() => checkWriteIntents([one], none, together)).toThrow(WriteIntentRefusedError);
    // Controls: the same form with the leaf in the slice, the first provider, and the last one removed.
    checkWriteIntents([all], new Set(['/ai/providers']), together);
    checkWriteIntents([one], new Set(['/aiProviders/own']), each);
    checkWriteIntents([one], none, { ai: { providers: {} } });
    checkWriteIntents(
      [
        { op: 'delete', pointer: '/aiProviders/own' },
        { ...all, value: {} },
      ],
      new Set(['/aiProviders/own']),
      each
    );
  });

  it('admits replacing an empty section with its first child', () => {
    const empty = { ...sections, clusters: {} };
    const after = { ...empty, clusters: { c1: { provider: 'x' } } };
    const intents = diffSections(empty, after);
    expect(() => checkWriteIntents(intents, slice, empty)).not.toThrow();
    expect(applyWriteIntents(empty, intents)).toEqual(after);
  });

  it('refuses an intent on a whole section that holds entries, or that is no leaf of its own', () => {
    const none = new Set<string>();
    const cut = { ...sections, clusters: {}, deletedRepositories: [{ name: 'gone' }] };
    const refused = [
      ...['/repositories', '/machines', '/ssh'].flatMap((pointer) => [
        { op: 'delete' as const, pointer },
        { op: 'set' as const, pointer, value: {} },
        { op: 'set' as const, pointer, value: { mine: { ip: '10.6.6.6' } } },
      ]),
      // The entries of an empty or absent section come one by one, so the whole of it hides them.
      { op: 'set' as const, pointer: '/clusters', value: { c1: {} } },
      { op: 'set' as const, pointer: '/backupStrategies', value: { b1: {} } },
      // A child of a section that is one leaf would replace the archive.
      { op: 'set' as const, pointer: '/deletedRepositories/0', value: {} },
      { op: 'delete' as const, pointer: '/deletedRepositories/0' },
      { op: 'delete' as const, pointer: '/cfDnsApiToken/x' },
    ];
    for (const intent of refused) {
      for (const slice of [none, new Set(['/repositories/fresh', '/machines/prod'])]) {
        expect(() => checkWriteIntents([intent], slice, cut), JSON.stringify(intent)).toThrow(
          WriteIntentRefusedError
        );
      }
    }
    // Controls: a first entry, an empty section set or removed, and a leaf of the slice.
    checkWriteIntents(
      [
        { op: 'set', pointer: '/clusters/c1', value: {} },
        { op: 'set', pointer: '/backupStrategies/b1', value: {} },
        { op: 'set', pointer: '/repositories/fresh', value: {} },
        { op: 'set', pointer: '/clusters', value: {} },
        { op: 'delete', pointer: '/clusters' },
      ],
      none,
      cut
    );
    checkWriteIntents(
      [{ op: 'set', pointer: '/deletedRepositories', value: [] }],
      new Set(['/deletedRepositories']),
      cut
    );
  });

  it('refuses another spelling of a leaf the run never saw', () => {
    const cut = { machines: { 'a~b': { ip: '10.0.0.9' } } };
    const none = new Set<string>();
    const set = (pointer: string) => [{ op: 'set' as const, pointer, value: { ip: 'x' } }];
    expect(() => checkWriteIntents(set('/machines/a~b'), none, cut)).toThrow(
      WriteIntentRefusedError
    );
    // Control: the one spelling, carried by the slice.
    checkWriteIntents(set('/machines/a~0b'), new Set(['/machines/a~0b']), cut);
  });

  it('an archived record keeps where a machine keeps its disk, and nothing else that a run says', () => {
    const secrets = { TOKEN: { mode: 'env', value: 'sealed-1' } };
    const live = { repositoryGuid: 'guid-1', credential: 'key-1', secrets };
    const cut = { repositories: { shop: { grand: 'latest', tags: { latest: live } } } };
    const aside = {
      asideUntil: '2027-01-01T20:15:00Z',
      asideOn: 'm1',
      asideIn: WK_DATASTORE_PATH,
      asideLeft: 'the disk was busy',
    };
    const deletedAt = new Date().toISOString();
    const record = { ...live, name: 'shop', tag: 'latest', deletedAt, ...aside };
    const intents = diffSections(cut, { deletedRepositories: [record] });
    expect(intents).toEqual([expect.objectContaining({ op: 'archive', aside })]);
    expect(JSON.stringify(intents)).not.toMatch(/key-1|sealed-1/);
    const raw = {
      ...{ v: 2, storeId: 's', configId: 'c', teamId: null, baseVersion: 1, base: 'read', intents },
    };
    const parsed = parseWriteIntents(JSON.parse(JSON.stringify(raw))).intents;
    expect(applyWriteIntents(cut, parsed)).toEqual({ deletedRepositories: [record] });
    // Without a kept disk the deploy secrets stay behind.
    const plain = applyWriteIntents(cut, [{ ...parsed[0], aside: undefined } as never]);
    expect(JSON.stringify(plain)).toContain('key-1');
    expect(JSON.stringify(plain)).not.toContain('sealed-1');
    for (const bad of [
      { asideUntil: 'soon', asideOn: 'm1' },
      { asideUntil: aside.asideUntil },
      7,
    ]) {
      const forged = { ...raw, intents: [{ ...intents[0], aside: bad }] };
      expect(() => parseWriteIntents(forged)).toThrow('A kept disk names');
    }
  });

  it('drops archive records one by one, so one archived meanwhile keeps its disk key', () => {
    const record = (n: number) => ({
      name: `r${n}`,
      tag: 'latest',
      repositoryGuid: `guid-${n}`,
      deletedAt: `2026-0${n}-01T00:00:00.000Z`,
      credential: `key-${n}`,
    });
    const cut = { ...sections, deletedRepositories: [record(1), record(2)] };
    const intents = diffSections(cut, { ...cut, deletedRepositories: [record(2)] });
    expect(intents).toEqual([
      {
        op: 'purge',
        pointer: '/deletedRepositories',
        repositoryGuid: 'guid-1',
        deletedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    const raw = {
      ...{ v: 2, storeId: 's', configId: 'c', teamId: null, baseVersion: 1, base: 'read', intents },
    };
    expect(parseWriteIntents(JSON.parse(JSON.stringify(raw))).intents).toEqual(intents);
    checkWriteIntents(intents, new Set(['/deletedRepositories']), cut);
    expect(() => checkWriteIntents(intents, slice, cut)).toThrow(WriteIntentRefusedError);
    const newest = { deletedRepositories: [record(1), record(2), record(3)] };
    expect(mergeWriteIntents(newest, intents, cut).sections).toEqual({
      deletedRepositories: [record(2), record(3)],
    });
    // The last record goes with its section, and a record already gone is no change.
    expect(applyWriteIntents({ deletedRepositories: [record(1)] }, intents)).toEqual({});
    expect(applyWriteIntents({ deletedRepositories: [record(3)] }, intents)).toEqual({
      deletedRepositories: [record(3)],
    });
  });

  it('keeps the entries a section got after the slice was cut', () => {
    const newest = { clusters: { c1: { provider: 'x' } }, deletedRepositories: [{ name: 'gone' }] };
    for (const intent of [
      { op: 'delete' as const, pointer: '/clusters' },
      { op: 'set' as const, pointer: '/clusters', value: {} },
    ]) {
      expect(applyWriteIntents(newest, [intent])).toEqual(newest);
      expect(mergeWriteIntents(newest, [intent], { clusters: {} }).sections).toEqual(newest);
    }
    for (const intent of [
      { op: 'set' as const, pointer: '/clusters', value: { mine: {} } },
      { op: 'set' as const, pointer: '/deletedRepositories/0', value: {} },
      { op: 'delete' as const, pointer: '/deletedRepositories/0' },
    ]) {
      expect(() => applyWriteIntents(newest, [intent])).toThrow(WriteIntentRefusedError);
    }
    // Control: the section is still empty.
    expect(applyWriteIntents({ clusters: {} }, [{ op: 'delete', pointer: '/clusters' }])).toEqual(
      {}
    );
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
      v: 2,
      storeId: 's',
      configId: 'c',
      teamId: null,
      baseVersion: 4,
      base: 'saved',
      intents: [{ op: 'delete', pointer: '/machines/dev' }],
    };
    expect(parseWriteIntents(good)).toEqual(good);
    expect(() => parseWriteIntents({ ...good, intents: [{ op: 'set', pointer: '/x' }] })).toThrow();
    expect(() => parseWriteIntents({ ...good, base: undefined })).toThrow('read that version');
    // One of the two is older: the change is refused, and the person is told what to do.
    expect(() => parseWriteIntents({ ...good, v: 1 })).toThrow('two different versions');
  });
});

/** Seal `config`, pull it back the way every client does, and return what a cutter sees. */
async function sealedAndPulled(config: RdcConfig) {
  const cek = await generateCek();
  const sdkDerived = await sdkDerive(generateSdkMaster(), 9);
  const payload = await buildConfigPushPayload(config, {
    version: 4,
    sdkEpoch: 9,
    sdkDerived,
    cek,
    cekGeneration: 1,
    storeId: 'store-s',
  });
  const binding = { storeId: 'store-s', configId: CONFIG_ID, teamId: null };
  const contentKey = await unwrapEnvelopeConfigKey(payload.envelope, cek, binding);
  const pulled = fromFullConfig(
    await decryptConfigPullPayload(payload, { cek, sdkDerived, binding })
  );
  const open = async (leaves: string[]) =>
    selectiveDecryptSlice(
      payload,
      await cutSliceKeys(
        contentKey,
        { ...binding, configKeyVersion: payload.envelope.configKeyVersion as number },
        leaves
      ),
      sdkDerived,
      binding
    );
  return { sections: wireSections(pulled), open };
}

const machinesOnly = (repositories?: Record<string, unknown>) =>
  ({
    ...doc,
    resources: {
      machines: doc.resources?.machines,
      ...(repositories ? { repositories } : {}),
    },
  }) as unknown as RdcConfig;

describe('cuttableLeaves', () => {
  it('a config without repositories cuts a slice its blob opens', async () => {
    const { sections, open } = await sealedAndPulled(machinesOnly());
    // The pull rebuilds `repositories: {}`, a leaf the blob never sealed.
    expect(leafPointersOf(sections)).toContain('/repositories');
    const resolved = resolveSlice(
      commandOf('repo list'),
      { pathKey: 'repo list', params: {}, positionals: {} },
      sections
    );
    expect(resolved.pointers).toContain('/repositories');
    const { leaves, absent } = cuttableLeaves(resolved.pointers, sections);
    expect(leaves).not.toContain('/repositories');
    expect(absent).toEqual(['/repositories']);
    const opened = await open(leaves);
    expect(opened.machines).toEqual(doc.resources?.machines);
    // Control: the same pointers split against the bare leaf list cut a key for /repositories,
    // and the blob refuses it.
    const bare = splitAbsent(resolved.pointers, leafPointersOf(sections));
    expect(bare.leaves).toContain('/repositories');
    await expect(open(bare.leaves)).rejects.toThrow(
      'leaf "/repositories" of the slice is not carried'
    );
  });

  it('a blob that does carry the empty section still opens without it', async () => {
    const { sections, open } = await sealedAndPulled(machinesOnly({}));
    const { leaves } = cuttableLeaves(leafPointersOf(sections), sections);
    expect(leaves).not.toContain('/repositories');
    const opened = fromFullConfig(await open(leaves));
    expect(opened.resources?.repositories).toEqual({});
  });

  it('names a resource the document lacks absent, and cuts the ones it holds', () => {
    expect(cuttableLeaves(['/machines/prod', '/machines/ghost'], wireSections(doc))).toEqual({
      leaves: ['/machines/prod'],
      absent: ['/machines/ghost'],
    });
  });
});

/**
 * The commands that can be run for a machine with no app named, and that need no list of the repositories to be right. A command that
 * judges by an app that it does NOT find, or that works on every app of the machine, gets `required` in slice-map.ts instead.
 */
const NEEDS_NO_LIST: Readonly<Record<string, string>> = {
  ...named('reads or changes the machine itself', [
    ...['machine gpu list', 'machine infra push', 'machine infra tls push', 'machine repair'],
    ...['machine scan-keys', 'plan status', 'repo admin autostart list'],
  ]),
  ...named('works on what the call names', [
    ...['backup list', 'backup run', 'backup cancel', 'blueprint install', 'datastore attach'],
    'datastore create',
    ...['datastore fork', 'machine restart-services', 'repo create', 'repo exact-browse disable'],
    ...[
      'repo exact-browse status',
      'repo policy get',
      'repo policy set',
      'repo prune',
      'repo trim',
    ],
    ...['cluster create', 'cluster evict', 'cluster join'],
  ]),
  ...named('works on the jobs of the machine', [
    ...['job cancel', 'job gc', 'job list', 'job logs', 'job status', 'job wait'],
  ]),
  ...named('refuses by itself without the list', ['backup schedule']),
  ...named('says what the machine holds, with an id in the place of a name', [
    ...['machine health', 'machine status', 'repo list'],
  ]),
  ...named('has an incomplete answer without the list', [
    ...['backup status', 'machine setup', 'plan refresh'],
  ]),
  ...named('needs the list with one option', ['repo down', 'repo up']),
};

function named(why: string, commands: readonly string[]): Record<string, string> {
  return Object.fromEntries(commands.map((command) => [command, why]));
}

const requiresRepositories = (pathKey: string): boolean => {
  const rule = sliceRuleFor(commandOf(pathKey));
  return rule.kind === 'leaves' && (rule.required ?? []).includes('/repositories');
};

describe('a command that judges by the list of the repositories', () => {
  it('has the list as required, or is written down as one that does not need it', () => {
    const APP = new Set(['repo', 'repo-ref', 'artifact-ref', 'target']);
    const ofMachine = CLI_CONTRACT.commands.filter(
      ({ plane, proxyBlockedReason, positionals, options }) =>
        plane === 'machine' &&
        !proxyBlockedReason &&
        !positionals.some(({ kind, required }) => required && APP.has(kind)) &&
        [
          ...positionals.map(({ kind }) => kind as string),
          ...options.flatMap(({ kinds }) => kinds ?? []),
        ].includes('machine')
    );
    expect(ofMachine.length).toBeGreaterThan(30);
    const undecided = ofMachine
      .map(({ pathKey }) => pathKey)
      .filter((pathKey) => requiresRepositories(pathKey) === pathKey in NEEDS_NO_LIST);
    expect(undecided).toEqual([]);
    // One that is written down and gone would hide a new command of its name.
    const known = new Set(ofMachine.map(({ pathKey }) => pathKey));
    expect(Object.keys(NEEDS_NO_LIST).filter((pathKey) => !known.has(pathKey))).toEqual([]);
  });

  it.each([
    ['machine converge', { name: 'prod' }, {}],
    ['repo gc', {}, { machine: 'prod' }],
    ['repo admin fsck', {}, { machine: 'prod' }],
    ['machine deprovision', { name: 'prod' }, {}],
    ['datastore delete', { name: 'fast' }, {}],
    ['cluster destroy', { name: 'main' }, {}],
    ['config reconcile', {}, { machine: 'prod' }],
  ])(
    '%s carries every repository, and does not run without the list',
    (pathKey, positionals, params) => {
      const entry = commandOf(pathKey);
      const request = { pathKey, params, positionals };
      const { pointers } = resolveSlice(entry, request, wireSections(doc));
      expect(pointers).toEqual(
        expect.arrayContaining(['/repositories/shop', '/repositories/blog'])
      );
      expect(missingSlicePointers(entry, request, pointers)).toEqual([]);
      const without = pointers.filter((pointer) => !pointer.startsWith('/repositories'));
      expect(missingSlicePointers(entry, request, without)).toEqual(['/repositories']);
      // A document that holds none says so, and the run goes on.
      const none = { ...wireSections(doc), repositories: {} };
      expect(
        missingSlicePointers(entry, request, resolveSlice(entry, request, none).pointers)
      ).toEqual([]);
    }
  );
});

describe('a section that one option needs', () => {
  const REPOSITORIES = ['/repositories/blog', '/repositories/shop'] as const;
  it.each([
    ['repo up', 'all', '/repositories', REPOSITORIES],
    ['repo down', 'all', '/repositories', REPOSITORIES],
    ['repo delete', 'purge-backups', '/deletedRepositories', ['/deletedRepositories']],
  ])(
    '%s carries and requires it with --%s, and not without',
    (pathKey, option, section, leaves) => {
      const entry = commandOf(pathKey);
      const carried = (request: { params: object; positionals?: object }) =>
        resolveSlice(entry, { pathKey, ...request } as SliceRequest, wireSections(doc)).pointers;
      const within = (pointers: string[]) => pointers.filter((one) => one.startsWith(section));

      const one = { params: {}, positionals: { ref: 'shop' } };
      const own = section === '/repositories' ? ['/repositories/shop'] : [];
      for (const params of [{}, { [option]: false }, { [option]: 'false' }]) {
        expect(requiredSectionsOf(entry, { params })).toEqual([]);
        expect(within(carried({ ...one, params }))).toEqual(own);
      }
      const camel = option.replace(/-(\w)/g, (_match, letter: string) => letter.toUpperCase());
      for (const params of [{ [option]: true }, { [camel]: true }]) {
        const request = { pathKey, params: { ...params, machine: 'prod' } };
        expect(requiredSectionsOf(entry, request)).toEqual([section]);
        expect(within(carried(request))).toEqual(leaves);
        expect(missingSlicePointers(entry, request, carried(request))).toEqual([]);
        const without = carried(request).filter((pointer) => !pointer.startsWith(section));
        expect(missingSlicePointers(entry, request, without)).toEqual([section]);
      }
    }
  );
});

it('config prune says what it judges by, and still carries the whole document', () => {
  const entry = commandOf('config prune');
  const request = { pathKey: 'config prune', params: {} };
  expect(requiredSectionsOf(entry, request)).toContain('/deletedRepositories');
  expect(resolveSlice(entry, request, wireSections(doc)).whole).toBe(true);
  expect(missingSlicePointers(entry, request, [])).toEqual([]);
  expect(requiredSectionsOf(commandOf('config show'), { params: {} })).toEqual([]);
});

it('a connection never carries the archive, whatever it covers', () => {
  const sections = { ...wireSections(doc), deletedRepositories: [{ name: 'gone' }] };
  expect(leafPointersOf(sections)).toContain('/deletedRepositories');
  for (const scope of [{}, { machines: ['prod'] }, { repos: ['shop'] }]) {
    expect(scopedPointers(sections, scope as never)).not.toContain('/deletedRepositories');
  }
});

describe('machine prune says what its config does not hold', () => {
  const request = { pathKey: 'machine prune', params: {}, positionals: { name: 'prod' } };
  const missingOf = (pointers: Iterable<string>) =>
    missingSlicePointers(commandOf('machine prune'), request, pointers);

  it.each([
    ['holds neither', { ...wireSections(doc), repositories: undefined }],
    ['holds an empty family', { ...wireSections(doc), repositories: {} }],
  ])('a document that %s names both sections absent', (_label, sections) => {
    const { pointers } = resolveSlice(commandOf('machine prune'), request, sections);
    const { leaves, absent } = cuttableLeaves(pointers, sections);
    expect(absent).toEqual(['/deletedRepositories', '/repositories']);
    expect(missingOf([...leaves, ...absent])).toEqual([]);
    // The executor sees the difference between nothing there and nothing said.
    expect(missingOf(leaves)).toEqual(['/deletedRepositories', '/repositories']);
  });

  it('a slice that leaves out the archive or the repositories is refused', () => {
    const sections = { ...wireSections(doc), deletedRepositories: [{ name: 'gone' }] };
    const { pointers } = resolveSlice(commandOf('machine prune'), request, sections);
    expect(missingOf(pointers)).toEqual([]);
    expect(missingOf(pointers.filter((p) => p !== '/deletedRepositories'))).toEqual([
      '/deletedRepositories',
    ]);
    expect(missingOf(pointers.filter((p) => !p.startsWith('/repositories/')))).toEqual([
      '/repositories',
    ]);
  });
});

describe('a command that creates an entry carries it in its slice', () => {
  const create = (name: string) => ({
    pathKey: 'repo create',
    params: { machine: 'prod' },
    positionals: { name },
  });

  it('repo create carries /repositories/<name> before and after the create', () => {
    const before = wireSections(doc);
    const first = resolveSlice(commandOf('repo create'), create('fresh'), before);
    expect(first.pointers).toContain('/repositories/fresh');
    expect(cuttableLeaves(first.pointers, before).absent).toEqual(['/repositories/fresh']);
    // The poll of the same run cuts again from the document the create already wrote.
    const after = applyWriteIntents(before, [
      { op: 'set', pointer: '/repositories/fresh', value: { grand: 'base', tags: {} } },
    ]);
    const poll = resolveSlice(commandOf('repo create'), create('fresh'), after);
    expect(poll.pointers).toContain('/repositories/fresh');
    // Undoing a failed create removes the entry inside the poll's slice.
    const undo = [{ op: 'delete' as const, pointer: '/repositories/fresh' }];
    expect(() => checkWriteIntents(undo, new Set(poll.pointers), after)).not.toThrow();
    expect(missingSlicePointers(commandOf('repo create'), create('fresh'), poll.pointers)).toEqual(
      []
    );
    // Control: the plane default, which knows nothing of the created name, cuts a poll slice the
    // undo is refused on.
    const plain = resolveRule(
      planeDefault('machine'),
      commandOf('repo create'),
      create('fresh'),
      after
    );
    expect(plain.pointers).not.toContain('/repositories/fresh');
    expect(() => checkWriteIntents(undo, new Set(plain.pointers), after)).toThrow(
      WriteIntentRefusedError
    );
  });

  it('repo create and repo fork carry the runtime of every repository, not its entry', () => {
    const sections = {
      ...wireSections(doc),
      state: { repos: { shop: { latest: { networkId: 2816 } }, blog: {} } },
    };
    for (const request of [
      create('fresh'),
      { pathKey: 'repo fork', params: { tag: 'f1' }, positionals: { ref: 'shop' } },
    ]) {
      const { pointers } = resolveSlice(commandOf(request.pathKey), request, sections);
      expect(pointers).toContain('/state/repos');
      expect(pointers).not.toContain('/repositories/blog');
    }
  });

  it('the executor refuses a repo create slice that does not carry the created name', () => {
    const sections = wireSections(doc);
    const slice = resolveSlice(commandOf('repo create'), create('fresh'), sections);
    const without = slice.pointers.filter((pointer) => pointer !== '/repositories/fresh');
    expect(missingSlicePointers(commandOf('repo create'), create('fresh'), without)).toEqual([
      '/repositories/fresh',
    ]);
  });

  it('machine provision carries /machines/<name>', () => {
    const request = { pathKey: 'machine provision', params: {}, positionals: { name: 'new-box' } };
    const slice = resolveSlice(commandOf('machine provision'), request, wireSections(doc));
    expect(slice.pointers).toContain('/machines/new-box');
  });

  it('a create rule names nothing when its positional is not given', () => {
    const slice = resolveSlice(
      commandOf('repo create'),
      { pathKey: 'repo create', params: { machine: 'prod' }, positionals: {} },
      wireSections(doc)
    );
    expect(slice.pointers).not.toContain('/repositories/undefined');
    expect(slice.pointers.filter((pointer) => pointer.startsWith('/repositories/'))).toEqual([]);
  });
});

describe('the delete key of an own backup store', () => {
  const key = { accessKeyId: 'ID', secretAccessKey: 'SECRET' };
  const sections = wireSections({
    ...doc,
    credentials: { ...doc.credentials, backupStores: { office: key, prod: key } },
  });

  it.each(['backup store key set', 'backup store key remove'])(
    '%s opens the key of the store it names and nothing else',
    (pathKey) => {
      const entry = {
        ...{ pathKey, plane: 'config' as const, options: [] },
        positionals: [{ name: 'store', kind: 'plain' }],
      };
      const slice = (store?: string) => {
        const request = { pathKey, params: {}, positionals: store ? { store } : {} };
        const { pointers } = resolveSlice(entry, request, sections);
        return { pointers, missing: missingSlicePointers(entry, request, []) };
      };
      // `prod` is a machine of the document too, and is not reached through the name.
      expect(slice('prod').pointers).toEqual(['/backupStores/prod']);
      expect(slice('new').pointers).toEqual(['/backupStores/new']);
      expect(slice('new').missing).toEqual(['/backupStores/new']);
      expect(slice().pointers).toEqual([]);
    }
  );
});

describe('a config field set on the whole document', () => {
  const sections = wireSections(doc);
  const present = leafPointersOf(sections);
  const absentOf = (params: Record<string, unknown>) =>
    cuttableLeaves(
      resolveSlice(commandOf('config field set'), { pathKey: 'config field set', params }, sections)
        .pointers,
      sections
    ).absent;

  it.each([
    ['a new entry', '/resources/machines/new', '{"ip":"10.0.0.9","user":"root"}', '/machines/new'],
    ['a value of a new entry', '/resources/machines/new/ip', '10.0.0.9', '/machines/new'],
    ['a new section', '/resources/clusters', '{"c1":{}}', '/clusters/c1'],
  ])(
    'names %s absent, so that the executor can tell it from one left out',
    (_what, pointer, value, leaf) => {
      expect(present).not.toContain(leaf);
      expect(absentOf({ pointer, new: value })).toEqual([leaf]);
    }
  );

  it('names nothing for an edit of what is there, for a removal and for a value that is no document', () => {
    expect(absentOf({ pointer: '/resources/machines/prod/ip', new: '10.0.0.8' })).toEqual([]);
    expect(absentOf({ pointer: '/resources/machines/prod' })).toEqual([]);
    expect(absentOf({ pointer: '', new: '-' })).toEqual([]);
  });
});
