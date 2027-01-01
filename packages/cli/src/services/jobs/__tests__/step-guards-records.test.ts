/**
 * The guards of the steps that start, move or write down something (step-guards-records.ts). Each row says what the person
 * did between the command and the late step; an older result must never win over that.
 */
import { CLI_CONTRACT } from '@rediacc/shared/cli-contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface World {
  resources: {
    machines: Record<string, Record<string, unknown>>;
    datastores: Record<string, Record<string, unknown>>;
    repositories: Record<string, Record<string, unknown>>;
  };
  state: Record<'datastores' | 'replicaSets' | 'canaries', Record<string, Record<string, unknown>>>;
}

const w = vi.hoisted(() => ({
  config: {} as unknown,
  repos: {} as Record<string, Record<string, unknown>>,
  rows: [] as { name: string }[],
  confirmed: false,
  asked: [] as string[],
  removed: [] as string[],
  said: [] as string[],
}));
const world = () => w.config as World;

vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve(w.config),
    getRepository: (ref: string) => Promise.resolve(w.repos[ref]),
    listRepositories: () =>
      Promise.resolve(Object.entries(w.repos).map(([name, config]) => ({ name, config }))),
    getRepositoryKey: (ref: string) => Promise.resolve(ref),
    removeRepository: (ref: string) => Promise.resolve(void w.removed.push(ref)),
  },
}));
vi.mock('../../executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: () => Promise.resolve({ success: true, stdout: JSON.stringify(w.rows) }),
  }),
}));
vi.mock('../../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => false }));
vi.mock('../../../utils/prompt.js', () => ({
  askConfirm: (question: string) => {
    w.asked.push(question);
    return Promise.resolve(w.confirmed);
  },
}));

const { adviceOf, guardedSteps, judgeStep, withIdentities } = await import('../step-guards.js');
const { planStep, resolveStepHandler } = await import('../steps.js');

type Params = Record<string, string | number | boolean>;
const RECORDED = 'the newer one stays';

/** The step, its params, what the person did since, and what the refusal says. */
const ROWS: [step: string, params: Params, since: () => void, says: string][] = [
  [
    'recordDatastore',
    { datastore: 'pool', record: '{}' },
    () => void (world().resources.datastores.pool.size = '9G'),
    RECORDED,
  ],
  [
    'setDatastoreSize',
    { datastore: 'pool', size: '2G' },
    () => void (world().resources.datastores.pool.size = '9G'),
    RECORDED,
  ],
  [
    'advanceHeadCommit',
    { repo: 'shop', commit: 'c1' },
    () => void (w.repos.shop.headCommit = 'c9'),
    RECORDED,
  ],
  [
    'advanceHeadCommit',
    { repo: 'shop', commit: 'c1' },
    () => void (w.repos.shop.repositoryGuid = 'g9'),
    RECORDED,
  ],
  [
    'recordRepoCommit',
    { repo: 'shop', commit: 'c1' },
    () => void (w.repos.shop.repositoryGuid = 'g9'),
    RECORDED,
  ],
  [
    'recordPushBase',
    { repo: 'shop', machine: 'm2' },
    () => void (w.repos.shop.pushState = { m2: { verifiedBase: 'b9' } }),
    RECORDED,
  ],
  ['mirrorGpuGrants', { repo: 'shop' }, () => void (w.repos.shop.gpuDevices = ['gpu9']), RECORDED],
  [
    'mirrorLifecycleGrants',
    { repo: 'shop' },
    () => void (w.repos.shop.lifecycleRoot = true),
    RECORDED,
  ],
  [
    'recordReplicaSet',
    { set: 's1', replicaSet: '{}' },
    () => void delete world().state.replicaSets.s1,
    RECORDED,
  ],
  [
    'recordCanary',
    { set: 'c1', canary: '{}' },
    () => void (world().state.canaries.c1.weight = 90),
    RECORDED,
  ],
  ['forgetCanary', { set: 'c1' }, () => void (world().state.canaries.c1.weight = 90), RECORDED],
  [
    'setMachineInfra',
    { machine: 'm1', infra: '{}' },
    () => void (world().resources.machines.m1.infra = { baseDomain: 'new' }),
    RECORDED,
  ],
  [
    'updateMachineCluster',
    { machine: 'm1' },
    () => void (world().resources.machines.m1.cluster = { cluster: 'c9' }),
    RECORDED,
  ],
  [
    'forgetDatastore',
    { datastore: 'pool' },
    () => void w.rows.push({ name: 'pool' }),
    'exists again',
  ],
  [
    'rollbackRestoreRegistration',
    { repo: 'shop' },
    () => void (w.repos.shop.repositoryGuid = 'g9'),
    'another repository',
  ],
  [
    'settlePromote',
    { fork: 'shop', grand: 'g', machine: 'm1', backup: 'old' },
    () => void (w.repos.shop.repositoryGuid = 'g9'),
    'another repository',
  ],
  [
    'postRepoUpTasks',
    { repo: 'shop', machine: 'm1' },
    () => void (w.repos.shop.placement = { machine: 'm2' }),
    'has moved since',
  ],
  [
    // The record has the name, whether the name or the id was typed. A promote can give it to another app.
    'postRepoUpTasks',
    { repo: 'shop', machine: 'm1' },
    () => void (w.repos.shop.repositoryGuid = 'g9'),
    'belongs to another one',
  ],
  [
    'postRepoUpTasks',
    { repo: 'inpool', machine: 'm1' },
    () => void (world().state.datastores.pool.attachedTo = 'm2'),
    'has moved since',
  ],
  ['forkUp', { repo: 'shop' }, () => void (w.repos.shop.placement = { machine: 'm2' }), 'moved'],
  [
    'promoteStart',
    { repo: 'shop' },
    () => void (w.repos.shop.repositoryGuid = 'g9'),
    'another repository',
  ],
  [
    'pullDeploy',
    { repo: 'shop' },
    () => void (w.repos.shop.repositoryGuid = 'g9'),
    'another repository',
  ],
  ['restoreDeploy', { repo: 'shop' }, () => void delete w.repos.shop, 'another repository'],
  [
    'restoreDeploy',
    { repo: 'shop', copyOf: 'g' },
    () => void (w.repos.shop.lineage = 'original'),
    'changed since',
  ],
  [
    'markRestoredCopy',
    { repo: 'shop', copyOf: 'g' },
    () => void (w.repos.shop.lineage = 'original'),
    RECORDED,
  ],
  [
    'markRestoredCopy',
    { repo: 'shop', copyOf: 'g' },
    () => void (w.repos.shop.repositoryGuid = 'g9'),
    RECORDED,
  ],
  [
    'attachForkedDatastore',
    { datastore: 'pool:t', to: 'm2', writes: 'ceph' },
    () => void (world().state.datastores['pool:t'] = { lastHolder: 'm3' }),
    'attached, detached or deleted',
  ],
  [
    'attachForkedDatastore',
    { datastore: 'pool:t', to: 'm2', writes: 'ceph' },
    () => void delete world().resources.datastores['pool:t'],
    'attached, detached or deleted',
  ],
  [
    'removeTail',
    { plan: '{"setName":"s1","repoKey":"shop"}' },
    () => void (world().state.replicaSets.s1.createdAt = 'later'),
    'created anew',
  ],
  [
    'replicateTail',
    { plan: '{"setName":"s1","repoKey":"shop"}' },
    () => void (world().state.replicaSets.s1.createdAt = 'later'),
    'created anew',
  ],
  [
    'refreshTail',
    { plan: '{"setName":"s1","repoKey":"shop"}' },
    () => void (world().state.replicaSets.s1.refreshing = 'another snapshot'),
    'created anew',
  ],
  [
    'renderPermissionShow',
    { repo: 'shop' },
    () => void (w.repos.shop.lifecycleRoot = true),
    RECORDED,
  ],
  ...['reconcileConfigState', 'reconcileConfigStateFailed'].map(
    (step): [string, Params, () => void, string] => [
      step,
      { group: 'g', acceptObserved: true, dryRun: false, machines: '', expected: 'm1' },
      () => void (world().resources.repositories.shop.placement = { machine: 'm9' }),
      'have moved since',
    ]
  ),
  [
    'relocateDatastore',
    { datastore: 'pool', to: 'm2' },
    () => void (world().state.datastores.pool.attachedAt = 'later'),
    'attached, detached or changed',
  ],
  [
    'evictClusterTail',
    { member: 'm1', cluster: 'c1', startedAt: 'x' },
    () => void (world().resources.machines.m1.cluster = { cluster: 'c9' }),
    'joined another',
  ],
];
/** These delete or move, so a person is asked as well. */
const ASKING: Record<string, RegExp> = {
  refreshTail: /"s1" did not end\. REPLACE EACH READ REPLICA/,
  removeTail: /"s1" of t1.*DELETE ITS 1 READ REPLICA\(S\) FOR GOOD \(pool:s1-r1\)/,
  relocateDatastore: /"pool" was to move from "m1" to "m2"\. MOVE IT NOW\?/,
  evictClusterTail: /REMOVE KUBERNETES AND ITS FILES from "m1"/,
};
const STARTS = ['forkUp', 'pullDeploy', 'restoreDeploy', 'attachForkedDatastore'] as const;
const RETIRED = [
  'updateClusterRecord',
  'materializeClusterMachines',
  'removeClusterMembers',
  'forgetReplicaSet',
] as const;

const terminal = { in: process.stdin.isTTY, out: process.stdout.isTTY };
beforeEach(() => {
  w.config = {
    resources: {
      machines: { m1: { ip: '10.0.0.1', cluster: { cluster: 'c1', pool: 'ag' } } },
      datastores: { pool: { size: '1G' }, 'pool:t': { parent: { datastore: 'pool' } } },
      repositories: { shop: { placement: { machine: 'm1' } } },
    },
    state: {
      datastores: { pool: { attachedTo: 'm1' } },
      replicaSets: { s1: { createdAt: 't1', replicas: [{ fork: 'pool:s1-r1' }] } },
      canaries: { c1: { weight: 10 } },
    },
  };
  w.repos = {
    shop: { repositoryGuid: 'g1', placement: { machine: 'm1' }, headCommit: 'c0' },
    inpool: { repositoryGuid: 'g2', placement: { datastore: 'pool' } },
  };
  Object.assign(w, { rows: [], asked: [], confirmed: false, removed: [], said: [] });
  process.stdin.isTTY = true;
  process.stdout.isTTY = true;
});
afterEach(() => {
  process.stdin.isTTY = terminal.in;
  process.stdout.isTTY = terminal.out;
  process.exitCode = 0;
});

async function plan(step: string, params: Params): Promise<Params> {
  const [planned] = await withIdentities([planStep(step, params)], 'm1');
  return planned.params;
}
const run = async (
  step: string,
  params: Params,
  by: { own?: boolean; retried?: boolean } = {}
): Promise<string | undefined> =>
  (await judgeStep(step, { jobId: 'j1', machine: 'm1', state: 'succeeded', params, ...by }))
    .refusal;

describe.each(ROWS)('%s %o', (step, params, since, says) => {
  it('changed since: nothing is done, and nobody is asked', async () => {
    const planned = await plan(step, params);
    since();
    expect(await run(step, planned)).toContain(says);
    expect(w.asked).toEqual([]);
  });

  it('unchanged: it runs, after a question when it deletes or moves', async () => {
    const planned = await plan(step, params);
    w.confirmed = true;
    expect(await run(step, planned)).toBeUndefined();
    expect(w.asked).toEqual(step in ASKING ? [expect.stringMatching(ASKING[step])] : []);
    w.confirmed = false;
    const refused = await run(step, planned);
    if (step in ASKING) expect(refused).toContain('the answer was no');
    else expect(refused).toBeUndefined();
  });

  it('control: the command that planned it runs it without a question', async () => {
    expect(await run(step, await plan(step, params), { own: true })).toBeUndefined();
    expect(w.asked).toEqual([]);
  });

  it('a ticket from an older rdc does nothing', async () => {
    expect(await run(step, params)).toContain('older rdc');
  });
});

it.each(STARTS)('%s is not started a second time: the first failure was reported', async (step) => {
  const params = { repo: 'shop', datastore: 'pool:t', to: 'm2' };
  const planned = { ...params, ...(await plan(step, params)) };
  expect(await run(step, planned, { retried: true })).toContain('was tried before');
  expect(await run(step, planned)).toBeUndefined();
});

it('a promotion whose names are moved already is finished without a word', async () => {
  const planned = await plan('settlePromote', {
    fork: 'shop',
    grand: 'g',
    machine: 'm1',
    backup: 'old',
  });
  w.repos = { old: w.repos.shop };
  expect(await run('settlePromote', planned)).toBeUndefined();
  w.repos = { 'old-2': w.repos.old, old: { repositoryGuid: 'g8' } }; // the planned name was taken
  expect(await run('settlePromote', planned)).toBeUndefined();
  w.repos.shop = { repositoryGuid: 'g9' }; // a new fork of the same name
  expect(await run('settlePromote', planned)).toContain('another repository');
});

it.each(RETIRED)('%s, which no command plans any more, does nothing late', async (step) => {
  const planned = await plan(step, {});
  expect(await run(step, planned)).toContain('is over');
  expect(await run(step, planned, { own: true })).toBeUndefined();
});

describe('what a refusal tells the person to run', () => {
  const PATHS = new Set(CLI_CONTRACT.commands.map((c) => c.pathKey));
  const SAMPLE: Params = {
    ...{
      repo: 'shop',
      ref: 'shop',
      machine: 'm1',
      source: 'm1',
      target: 'm2',
      to: 'm2',
      datastore: 'pool',
    },
    ...{
      set: 's1',
      commit: 'c1',
      member: 'm1',
      fork: 'shop',
      parent: 'shop',
      tag: 'try',
      plan: '{"setName":"s1","repoKey":"shop"}',
    },
  };

  it.each(guardedSteps())('%s names commands that exist', (step) => {
    const text = adviceOf(step, SAMPLE, 'm1').join('; ');
    const commands = [...text.matchAll(/rdc ([a-z -]+)/g)].map((m) => m[1].trim().split(' '));
    expect(commands.length, text).toBeGreaterThan(0);
    for (const words of commands) {
      const known = words.some((_, i) => PATHS.has(words.slice(0, words.length - i).join(' ')));
      expect(known, `rdc ${words.join(' ')}`).toBe(true);
    }
  });
});

describe('a failed restore takes back its config entry', () => {
  const undo = async (output: string | undefined, now = 'g-restored') => {
    const { outputService } = await import('../../core/output.js');
    vi.spyOn(outputService, 'warn').mockImplementation((line) => void w.said.push(String(line)));
    const handler = await resolveStepHandler('rollbackRestoreRegistration');
    w.repos['app2:latest'] = { repositoryGuid: now };
    const params = { repo: 'app2', guid: 'g-restored' };
    await handler({ jobId: 'j1', machine: 'm1', state: 'failed', params, output });
  };

  it('its own entry goes', async () => {
    await undo('some text');
    expect(w.removed).toEqual(['app2:latest']);
  });

  it('another app has the name by now: its entry stays', async () => {
    await undo('some text', 'g-other');
    expect(w.removed).toEqual([]);
  });

  it.each([
    ['a damaged copy was placed', '{"status":"restored-damaged","cellsTotal":1,"chunksFetched":1}'],
    ['the log cannot be read', undefined],
  ])('%s: the entry stays', async (_name, output) => {
    await undo(output);
    expect(w.removed).toEqual([]);
  });
});
