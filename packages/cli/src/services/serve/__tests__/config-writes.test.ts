/**
 * Every machine command that writes a config entry through the executor, held against its slice: the
 * real config writer runs on the document the command's slice opens, and what comes back as write
 * intents must pass the client's check and leave the whole config as the same writer leaves it when
 * it runs on the whole config directly. A command whose slice does not carry what it writes is
 * refused after the machine acted, or loses its change, so a new command must be placed in one of
 * the two tables below.
 */

import { CLI_CONTRACT } from '@rediacc/shared/cli-contract';
import { type RdcConfig, RdcConfigSchema } from '@rediacc/shared/config-schema';
import {
  checkWriteIntents,
  cuttableLeaves,
  documentFromSections,
  mergeWriteIntents,
  resolveSlice,
  WriteIntentRefusedError,
  type WriteIntents,
  wireSections,
} from '@rediacc/shared/config-slices';
import type { EffectivePolicy } from '@rediacc/shared/policy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settleMachineRepos } from '../../../commands/machine/provision.js';
import {
  forgetDatastore,
  recordDatastore,
  reposInDatastore,
  setDatastoreState,
} from '../../config/config-datastores.js';
import { configService } from '../../config/config-resources.js';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../../core/request-context.js';
import { analyzePrune } from '../../repo/prune.js';
import { SliceIntentRecorder } from '../sliced-config.js';

const guid = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const byName = (a: string, b: string) => Number(a > b) - Number(a < b);
const CONFIG = guid(1);
const COMMIT = guid(40);
const TARGET = { storeId: 'store-w', configId: CONFIG, teamId: null };
const NOW = new Date('2026-12-23T02:00:00.000Z');

const grand = (n: number, machine: string) => ({
  placement: { machine },
  grand: 'latest',
  tags: { latest: { repositoryGuid: guid(n), credential: `pass-${n}` } },
});

const doc = RdcConfigSchema.parse({
  schemaVersion: 3,
  id: CONFIG,
  version: 4,
  credentials: { ssh: { privateKey: 'PRIVATE' } },
  resources: {
    machines: {
      prod: { ip: '10.0.0.1', user: 'rediacc' },
      dev: { ip: '10.0.0.2', user: 'rediacc' },
      'k3-agents-1': {
        ip: '10.0.0.3',
        user: 'rediacc',
        cluster: { cluster: 'k3', pool: 'agents' },
      },
      'k3-agents-2': {
        ip: '10.0.0.4',
        user: 'rediacc',
        cluster: { cluster: 'k3', pool: 'agents' },
      },
    },
    datastores: {
      pg: { backend: { kind: 'local', machine: 'prod', path: '/mnt/d' } },
      spare: { backend: { kind: 'local', machine: 'dev', path: '/mnt/d' } },
    },
    clusters: { k3: { provider: 'kvm', pools: [{ name: 'agents', role: 'k8s-agent', count: 2 }] } },
    repositories: {
      shop: {
        placement: { machine: 'prod' },
        grand: 'latest',
        tags: {
          latest: { repositoryGuid: guid(2), credential: 'pass-2' },
          f1: { repositoryGuid: guid(3), grandGuid: guid(2), credential: 'pass-2' },
          f2: { repositoryGuid: guid(4), grandGuid: guid(2), credential: 'pass-2' },
        },
      },
      blog: grand(5, 'prod'),
      data: { ...grand(6, 'prod'), placement: { datastore: 'pg' } },
    },
    deletedRepositories: [
      {
        repositoryGuid: guid(7),
        name: 'gone',
        tag: 'latest',
        credential: 'pass-7',
        deletedAt: '2026-12-20T00:00:00.000Z',
      },
      {
        repositoryGuid: guid(8),
        placement: { machine: 'prod' },
        name: 'older',
        tag: 'latest',
        credential: 'pass-8',
        deletedAt: '2026-11-20T00:00:00.000Z',
      },
    ],
  },
  state: {
    repos: {
      shop: { latest: { networkId: 2816 }, f1: { networkId: 2832 }, f2: { networkId: 2848 } },
      blog: {
        latest: {
          networkId: 2864,
          pushState: { dev: { lastPushAt: '2026-12-01', method: 'rsync' } },
        },
      },
      data: { latest: { networkId: 2880 } },
    },
    datastores: { pg: { attachedTo: 'prod' } },
  },
});

interface Args {
  positionals?: Record<string, unknown>;
  params?: Record<string, unknown>;
}

/** Run `write` as a served command of `pathKey` whose slice `args` cut from `whole`. */
async function onSlice<T>(pathKey: string, args: Args, write: () => Promise<T>, whole = doc) {
  const entry = CLI_CONTRACT.commands.find((command) => command.pathKey === pathKey);
  if (!entry) throw new Error(`no contract command ${pathKey}`);
  const sections = wireSections(whole);
  const { pointers } = resolveSlice(
    entry,
    { pathKey, params: args.params ?? {}, positionals: args.positionals ?? {} },
    sections
  );
  const opened: Record<string, unknown> = {};
  for (const leaf of cuttableLeaves(pointers, sections).leaves) {
    const [, section, child] = leaf.split('/');
    if (child === undefined) opened[section] = sections[section];
    else {
      const parent = sections[section] as Record<string, unknown>;
      opened[section] = { ...(opened[section] as object | undefined), [child]: parent[child] };
    }
  }
  return { ...(await run(opened, write)), slice: new Set(pointers), sections };
}

/** Run `write` with a request config of these sections: its result and the intents it leaves. */
async function run<T>(sections: Record<string, unknown>, write: () => Promise<T>) {
  const recorder = new SliceIntentRecorder(
    documentFromSections(structuredClone(sections), { id: CONFIG, version: 4 }),
    TARGET,
    4,
    {} as EffectivePolicy
  );
  const result = await runInRequestContext(
    {
      output: createOutputState(),
      stdout: [],
      stderr: [],
      config: createRequestConfigScope(recorder.config),
    },
    write
  );
  return { result, intents: recorder.intents(), document: recorder.config };
}

/** A config as the store would parse it: the archive schema drops the runtime fields a record rode with, and an empty section is an absent one. */
const stored = (config: RdcConfig) =>
  Object.fromEntries(
    Object.entries(wireSections(RdcConfigSchema.parse(config))).filter(
      ([, section]) => JSON.stringify(section) !== '{}'
    )
  );

/** What the client saves: the intents checked against the slice, merged into `newest`. */
function saved(
  run: { intents: WriteIntents | undefined; slice: Set<string>; sections: Record<string, unknown> },
  newest = run.sections
) {
  const intents = run.intents?.intents ?? [];
  checkWriteIntents(intents, run.slice, run.sections);
  return documentFromSections(mergeWriteIntents(newest, intents, run.sections).sections, {
    id: CONFIG,
    version: 4,
  });
}

const repo = (n: number) => ({
  repositoryGuid: guid(n),
  credential: 'pass-2',
  networkId: 2896,
  placement: { machine: 'prod' },
});
const fork = (n: number) => ({ ...repo(n), grandGuid: guid(2), parentGuid: guid(2) });

/** A write that edits runtime state of one repository, as every `state.repos` writer does. */
const touch = (key: string, patch: Record<string, unknown>) => async () => {
  const record = await configService.getRepository(key);
  if (!record) throw new Error(`${key} is not in the slice`);
  await configService.addRepository(key, { ...record, ...patch });
};
const SHOP: Args = { positionals: { ref: 'shop' } };

/** Every machine command that writes a config entry, and the write it makes. */
const WRITES: Record<string, { args: Args; write: () => Promise<unknown> }> = {
  'backup restore': {
    args: {
      positionals: { 'artifact-ref': 'shop' },
      params: { as: 'blog:restored', machine: 'prod' },
    },
    write: () => configService.addRepository('blog:restored', fork(20)),
  },
  'backup verify': {
    args: { positionals: { 'repo-ref': 'shop' } },
    write: () => configService.addRepository('restore-test-1:latest', fork(21)),
  },
  'cluster create': {
    args: { positionals: { cluster: 'k3' } },
    write: () =>
      configService.writeClusterMember('k3-agents-1', { ip: '10.0.0.9', user: 'rediacc' }),
  },
  'cluster destroy': {
    args: { positionals: { cluster: 'k3' } },
    write: async () => {
      await configService.removeMachine('k3-agents-1');
      await configService.removeMachine('k3-agents-2');
      await configService.removeCluster('k3');
    },
  },
  'cluster evict': {
    args: { positionals: { machine: 'k3-agents-1' } },
    write: () => configService.updateMachine('k3-agents-1', { cluster: undefined }),
  },
  'cluster join': {
    args: { positionals: { machine: 'dev' }, params: { cluster: 'k3' } },
    write: () => configService.updateMachine('dev', { cluster: { cluster: 'k3', pool: 'agents' } }),
  },
  'cluster scale': {
    args: { positionals: { cluster: 'k3' } },
    write: async () => {
      await configService.updateCluster('k3', {
        pools: [{ name: 'agents', role: 'k8s-agent', count: 1 }],
      });
      await configService.removeMachine('k3-agents-2');
    },
  },
  'config reconcile': {
    args: { params: { machine: ['prod'] } },
    write: () => configService.setRepositoryPlacement('blog', { machine: 'dev' }),
  },
  'datastore attach': {
    args: { positionals: { datastore: 'spare' }, params: { to: 'dev' } },
    write: () => setDatastoreState('spare', { attachedTo: 'dev' }),
  },
  'datastore create': {
    args: { positionals: { datastore: 'fresh' }, params: { machine: 'dev' } },
    write: () =>
      recordDatastore('fresh', { backend: { kind: 'local', machine: 'dev', path: '/mnt/d' } }),
  },
  'datastore delete': {
    args: { positionals: { datastore: 'spare' } },
    write: () => forgetDatastore('spare'),
  },
  'datastore detach': {
    args: { positionals: { datastore: 'pg' } },
    write: () => setDatastoreState('pg', undefined),
  },
  'datastore fork': {
    args: { positionals: { datastore: 'pg' }, params: { tag: 't1' } },
    write: () =>
      recordDatastore('pg:t1', { backend: { kind: 'local', machine: 'prod', path: '/mnt/d' } }),
  },
  'datastore resize': {
    args: { positionals: { datastore: 'pg' } },
    write: () =>
      recordDatastore('pg', {
        backend: { kind: 'local', machine: 'prod', path: '/mnt/d' },
        size: '20G',
      }),
  },
  'machine deprovision': {
    args: { positionals: { name: 'prod' } },
    write: async () => {
      await configService.removeMachine('prod');
      await settleMachineRepos('prod', ['shop:latest', 'shop:f1', 'shop:f2', 'blog:latest'], true);
    },
  },
  'machine infra push': {
    args: { positionals: { machine: 'prod' } },
    write: () => configService.updateConfigFields({ certEmail: 'ops@example.com' }),
  },
  'machine provision': {
    args: { positionals: { name: 'fresh' } },
    write: () => configService.addMachine('fresh', { ip: '10.0.0.8', user: 'rediacc' }),
  },
  'repo undelete': {
    args: { positionals: { name: 'old' } },
    write: async () => {
      const [record] = await configService.listArchivedRepositories();
      await configService.restoreArchivedRepository(record.repositoryGuid, 'old');
    },
  },
  'machine prune': {
    args: { positionals: { name: 'prod' } },
    write: async () => {
      const { expired } = await configService.expiredArchives();
      return configService.purgeArchivedRepositories(expired);
    },
  },
  'machine repair': {
    args: { positionals: { name: 'prod' } },
    write: () => configService.updateMachine('prod', { knownHosts: 'prod ssh-ed25519 AAAB' }),
  },
  'machine scan-keys': {
    args: { positionals: { name: 'prod' } },
    write: () => configService.updateMachine('prod', { knownHosts: 'prod ssh-ed25519 AAAA' }),
  },
  'machine setup': {
    args: { positionals: { name: 'prod' } },
    write: () => configService.updateMachine('prod', { knownHosts: 'prod ssh-ed25519 AAAC' }),
  },
  'repo canary create': {
    args: SHOP,
    write: () => configService.setStateBucket('canaries', {}),
  },
  'repo checkout': {
    args: { positionals: { 'commit-or-branch-ref': 'main' }, params: { from: 'shop' } },
    write: () => configService.addRepository('shop:work', fork(22)),
  },
  'repo commit': {
    args: SHOP,
    write: async () => {
      await configService.addRepository(COMMIT, { ...fork(40), immutable: true });
      await touch('shop:latest', { headCommit: COMMIT })();
    },
  },
  'blueprint install': {
    args: { positionals: { app: 'wordpress' }, params: { machine: 'prod', repo: 'fresh' } },
    write: () => configService.addRepository('fresh:latest', repo(23)),
  },
  'repo create': {
    args: { positionals: { name: 'fresh' }, params: { machine: 'prod' } },
    write: () => configService.addRepository('fresh:latest', repo(23)),
  },
  'repo delete': {
    args: { positionals: { ref: 'shop:f1' } },
    write: () => configService.archiveRepository('shop:f1'),
  },
  'repo fork': {
    args: { positionals: { ref: 'shop' }, params: { tag: 'f3' } },
    write: () => configService.addRepository('shop:f3', fork(24)),
  },
  'repo gpu grant': {
    args: SHOP,
    write: () => configService.setRepositoryGpuDevices('shop', ['g']),
  },
  'repo gpu revoke': { args: SHOP, write: () => configService.setRepositoryGpuDevices('shop', []) },
  'repo merge': {
    args: { positionals: { ref: 'shop:f1' }, params: { from: 'shop:f2' } },
    write: touch('shop:f1', { headCommit: COMMIT }),
  },
  'repo migrate': {
    args: { positionals: { ref: 'shop' }, params: { to: 'dev' } },
    write: () => configService.setRepositoryPlacement('shop', { machine: 'dev' }),
  },
  'repo privilege grant': {
    args: SHOP,
    write: () => configService.setRepositoryLifecycle('shop', { root: true, paths: [] }),
  },
  'repo privilege revoke': {
    args: SHOP,
    write: () => configService.setRepositoryLifecycle('shop', { root: false, paths: ['/srv'] }),
  },
  'repo promote': {
    args: { positionals: { 'fork-ref': 'shop:f1' } },
    write: async () => {
      const record = await configService.getRepository('shop:f1');
      if (!record) throw new Error('shop:f1 is not in the slice');
      await configService.addRepository('shop:pre-promote', { ...record, tag: 'pre-promote' });
      await configService.removeRepository('shop:f1');
    },
  },
  'repo push': {
    args: { positionals: { ref: 'shop' }, params: { to: 'dev' } },
    write: touch('shop:latest', {
      pushState: { dev: { lastPushAt: '2026-12-23', method: 'rsync' } },
    }),
  },
};

/** Machine commands that write no entry of their own: at most the run state every slice carries. */
const WRITES_NO_ENTRY = [
  'advisory check',
  'backup browse',
  'backup cancel',
  'backup check',
  'backup list',
  'backup repair',
  'backup run',
  'backup schedule',
  'backup snapshot',
  'blueprint publish',
  'backup status',
  'backup toc-key sync',
  'cluster fork',
  'cluster migrate',
  'cluster rehearse',
  'cluster snapshot create',
  'cluster snapshot list',
  'datastore list',
  'datastore snapshot create',
  'datastore snapshot list',
  'datastore status',
  'forensics level',
  'job cancel',
  'job dismiss',
  'job gc',
  'job list',
  'job logs',
  'job status',
  'job wait',
  'machine converge',
  'machine gpu list',
  'machine health',
  'machine infra tls push',
  'machine restart-services',
  'machine status',
  'plan refresh',
  'plan status',
  'repo admin autostart disable',
  'repo admin autostart enable',
  'repo admin autostart list',
  'repo admin fsck',
  'repo admin ownership',
  'repo admin template apply',
  'repo admin validate',
  'repo canary remove',
  'repo canary weight',
  'repo cat',
  'repo deleted list',
  'repo diff',
  'repo down',
  'repo exact-browse disable',
  'repo exact-browse enable',
  'repo exact-browse status',
  'repo exec',
  'repo expand',
  'repo freeze',
  'repo gc',
  'repo health',
  'repo list',
  'repo log',
  'repo logs',
  'repo own-port',
  'repo policy get',
  'repo policy set',
  'repo privilege show',
  'repo prune',
  'repo pull',
  'repo repair',
  'repo replicate refresh',
  'repo replicate remove',
  'repo replicate',
  'repo resize',
  'repo route reset',
  'repo route switch',
  'repo status',
  'repo thaw',
  'repo trim',
  'repo up',
  'stack propose',
  'vscode expose',
  'vscode serve status',
  'vscode serve stop',
  'vscode unexpose',
] as const;

describe('a served command writes inside its slice', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('every machine command the executor runs is in exactly one table', () => {
    const served = CLI_CONTRACT.commands
      .filter((command) => command.plane === 'machine' && command.proxyCapable)
      .map((command) => command.pathKey);
    expect([...Object.keys(WRITES), ...WRITES_NO_ENTRY].sort(byName)).toEqual(
      [...served].sort(byName)
    );
  });

  it.each(Object.entries(WRITES))('%s saves what a direct run saves', async (pathKey, row) => {
    const served = await onSlice(pathKey, row.args, row.write);
    const direct = await run(wireSections(doc), row.write);
    expect(stored(saved(served))).toEqual(stored(direct.document));
  });
});

describe('the delete of a fork', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const deleteF1 = () =>
    onSlice('repo delete', { positionals: { ref: 'shop:f1' } }, () =>
      configService.archiveRepository('shop:f1')
    );

  it('names the fork alone, and carries no archive content', async () => {
    const { intents, slice } = await deleteF1();
    expect(slice).not.toContain('/deletedRepositories');
    const archive = intents?.intents.filter((intent) => intent.op === 'archive');
    expect(archive).toEqual([
      {
        op: 'archive',
        pointer: '/repositories/shop',
        tag: 'f1',
        repositoryGuid: guid(3),
        deletedAt: expect.any(String),
      },
    ]);
    // The client drops the runtime of the tag itself, so the run sends no `/state/repos` of its own.
    expect(intents?.intents.map((intent) => intent.pointer)).toEqual(['/repositories/shop']);
  });

  it.each([
    ['a fork', 'shop:f1'],
    ['the last tag of a family', 'blog:latest'],
    ['a repository on a named datastore', 'data:latest'],
  ])('archives %s with the record a direct delete writes, field for field', async (_what, key) => {
    const write = () => configService.archiveRepository(key);
    const served = await onSlice('repo delete', { positionals: { ref: key } }, write);
    const direct = await run(wireSections(doc), write);
    // Not through `stored`: the schema drops the runtime and placement of a record, which hid the poorer one.
    const record = saved(served).resources?.deletedRepositories?.at(-1);
    expect(record).toEqual(direct.document.resources?.deletedRepositories?.at(-1));
    expect(record).toHaveProperty('networkId');
    expect(record).toHaveProperty('placement');
    expect(saved(served).state).toEqual(direct.document.state);
  });

  it("keeps the runtime another device recorded, and archives the tag's newest", async () => {
    const served = await deleteF1();
    const newest = structuredClone(served.sections);
    const repos = (newest.state as { repos: Record<string, Record<string, unknown>> }).repos;
    repos.shop.f9 = { networkId: 2912 };
    repos.shop.f1 = { networkId: 2928 };
    const after = saved(served, newest);
    expect(after.state?.repos?.shop).toEqual({
      latest: { networkId: 2816 },
      f2: { networkId: 2848 },
      f9: { networkId: 2912 },
    });
    expect(after.resources?.deletedRepositories?.at(-1)).toMatchObject({ networkId: 2928 });
  });

  it('is saved when another device removed the entry first, or it has no runtime', async () => {
    const served = await deleteF1();
    const gone = structuredClone(served.sections) as Record<string, Record<string, unknown>>;
    delete (gone.repositories.shop as { tags: Record<string, unknown> }).tags.f1;
    const after = saved(served, gone);
    // It left no record of it, so this one keeps the disk key.
    expect(after.resources?.deletedRepositories?.at(-1)).toMatchObject({ repositoryGuid: guid(3) });
    expect(after.state?.repos?.shop).not.toHaveProperty('f1');

    delete gone.repositories;
    expect(saved(served, gone).resources?.deletedRepositories).toHaveLength(3);

    const { state, ...bare } = served.sections;
    expect(state).toBeDefined();
    const record = saved(served, bare).resources?.deletedRepositories?.at(-1);
    expect(record).toMatchObject({ repositoryGuid: guid(3), placement: { machine: 'prod' } });
    expect(record).not.toHaveProperty('networkId');
  });

  it('keeps what another device archived or forked since the slice was cut', async () => {
    const served = await deleteF1();
    const newest = structuredClone(served.sections) as Record<string, Record<string, unknown>>;
    (newest.repositories.shop as { tags: Record<string, unknown> }).tags.f9 = {
      repositoryGuid: guid(9),
      grandGuid: guid(2),
      credential: 'pass-2',
    };
    (newest.deletedRepositories as unknown as unknown[]).push({
      repositoryGuid: guid(10),
      name: 'other',
      tag: 'latest',
      credential: 'pass-10',
      deletedAt: '2026-12-22T00:00:00.000Z',
    });
    const after = saved(served, newest);
    expect(Object.keys(after.resources?.repositories?.shop.tags ?? {}).sort(byName)).toEqual([
      'f2',
      'f9',
      'latest',
    ]);
    expect(after.resources?.deletedRepositories?.map((record) => record.repositoryGuid)).toEqual([
      guid(7),
      guid(8),
      guid(10),
      guid(3),
    ]);
  });

  it('saved twice leaves one record', async () => {
    const served = await deleteF1();
    const once = wireSections(saved(served));
    expect(stored(saved(served, once))).toEqual(stored(saved(served)));
  });

  it('refuses the archive of a repository outside the slice, or under another GUID', async () => {
    const { slice, sections } = await deleteF1();
    const archive = (pointer: string, repositoryGuid: string) => ({
      op: 'archive' as const,
      pointer,
      tag: 'latest',
      repositoryGuid,
      deletedAt: NOW.toISOString(),
    });
    for (const pointer of ['/repositories/blog', '/machines/prod', '/deletedRepositories']) {
      expect(() => checkWriteIntents([archive(pointer, guid(5))], slice, sections)).toThrow(
        WriteIntentRefusedError
      );
    }
    expect(() =>
      mergeWriteIntents(sections, [archive('/repositories/shop', guid(9))], sections)
    ).toThrow(WriteIntentRefusedError);
    // Control: the list written whole, as the run used to, is refused.
    expect(() =>
      checkWriteIntents(
        [{ op: 'set', pointer: '/deletedRepositories', value: [] }],
        slice,
        sections
      )
    ).toThrow(WriteIntentRefusedError);
  });
});

describe('a deleting command sees what protects an image', () => {
  it('machine prune protects the live and the recently archived repositories', async () => {
    const { result } = await onSlice('machine prune', { positionals: { name: 'prod' } }, () =>
      analyzePrune([2, 3, 5, 6, 7, 8, 30].map(guid), { machine: 'prod', graceDays: 30 })
    );
    // 8 was archived by this config more than 30 days ago; 30 is unknown to it and may be another config's.
    expect(result.orphaned.map((item) => item.guid)).toEqual([guid(8)]);
  });

  it('datastore delete sees the repositories placed on the datastore', async () => {
    const { result } = await onSlice('datastore delete', { positionals: { datastore: 'pg' } }, () =>
      reposInDatastore('pg')
    );
    expect(result).toEqual(['data']);
  });
});
