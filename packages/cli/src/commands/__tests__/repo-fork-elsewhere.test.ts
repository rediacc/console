/** `repo fork --to <machine>`: a fork of an app on another machine, in one command. */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COMMAND_METADATA } from '../../config/command-metadata.js';
import en from '../../i18n/locales/en/cli.json' with { type: 'json' };
import type { PlannedStep } from '../../services/jobs/steps.js';

interface Call {
  functionName: string;
  machineName: string;
  params: Record<string, unknown>;
}

const w = vi.hoisted(() => ({
  repos: {} as Record<string, object>,
  left: undefined as { temporaryForks?: Record<string, object> } | undefined,
  servers: {} as Record<string, object>,
  /** The network IDs that each machine uses. One without an entry does not answer. */
  floors: {} as Record<string, number[]>,
  allocate: vi.fn(() => Promise.resolve(64)),
  /** What each machine has, by GUID, and whether it runs. One without an entry does not answer. */
  disks: {} as Record<string, Record<string, boolean>>,
  /** The calls that fail, as `<function> <machine>`. */
  broken: new Set<string>(),
  calls: [] as string[],
  /** The params of each push. */
  sent: [] as Record<string, unknown>[],
  domain: 'example.com' as string | undefined,
  info: vi.fn(),
  warn: vi.fn(),
  print: vi.fn(),
  format: 'table',
}));

/** The machines of a test. A call changes what they have, as the real one does. */
function execute(call: Call): Promise<{ success: boolean; stdout?: string }> {
  const { functionName: fn, machineName: at, params } = call;
  const short = fn.replace('repository_', '');
  if (fn !== 'repository_list') w.calls.push(`${short} ${at}`);
  if (fn === 'backup_push') w.sent.push(params);
  const disks = w.disks[at];
  if (!disks || w.broken.has(`${short} ${at}`)) {
    return Promise.resolve({ success: false, exitCode: 1, error: 'broken', durationMs: 0 });
  }
  const guid =
    (w.repos[String(params.repository)] as { repositoryGuid: string } | undefined)
      ?.repositoryGuid ?? String(params.repository);
  if (fn === 'repository_fork') disks[String(params.tag)] = false;
  if (fn === 'backup_push') w.disks[String(params.to)][guid] = false;
  if (fn === 'repository_delete') delete disks[guid];
  if (fn === 'repository_up') disks[guid] = true;
  const list = Object.entries(disks).map(([name, runs]) => ({ name, containers_running: runs }));
  return Promise.resolve({
    ...{ success: true, exitCode: 0, durationMs: 0 },
    stdout: fn === 'repository_list' ? JSON.stringify(list) : '',
  });
}

vi.mock('../../services/executor/executor-factory.js', async (original) => ({
  ...(await original<object>()),
  getExecutor: () => ({ execute }),
}));
vi.mock('../../services/jobs/command-job.js', () => ({
  pendingExitCode: () => undefined,
  runCommandJob: async (_verb: string, call: Call, steps: PlannedStep[]) => {
    const result = await execute(call);
    const ran: string[] = [];
    const arrived = steps.find(({ name }) => name === 'forkArrived');
    if (result.success && arrived) {
      const handler = await resolveStepHandler('forkArrived');
      const ctx = { jobId: 'j', machine: call.machineName, params: arrived.params };
      await handler(ctx as never).catch(() => ran.push('forkArrived'));
    }
    return { kind: 'finished', result, steps: ran };
  },
}));
vi.mock('../../services/jobs/run-job.js', () => ({
  outstandingSteps: (failed: string[]) => failed,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: w.info, warn: w.warn, print: w.print },
}));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: (_name: string, at: string) => {
    w.calls.push(`key ${at}`);
    return Promise.resolve();
  },
  removeRepoKeyIfDeployed: () => Promise.resolve(),
}));
vi.mock('../../services/repo-migrate-license.js', () => ({
  assertTargetTakesRepo: (at: string) =>
    w.broken.has(`takes ${at}`) ? Promise.reject(new Error('no license')) : Promise.resolve(),
  ensureTargetRepoLicense: (_name: string, at: string) =>
    w.broken.has(`license ${at}`) ? Promise.reject(new Error('no license')) : Promise.resolve(),
}));
vi.mock('../repo-migrate-settings.js', () => ({
  readForkSettings: ({ from }: { from: string }) => Promise.resolve(`settings of ${from}`),
  applyForkSettings: ({ member, settings }: { member: { to: string }; settings: string }) => {
    w.calls.push(`${settings} to ${member.to}`);
    return Promise.resolve();
  },
}));
vi.mock('../repo-batch-utils.js', () => ({
  getBaseDomain: () => Promise.resolve(w.domain),
  postRepoUpTasks: () =>
    Promise.resolve(w.domain ? [`https://web-fork-try.shop-dst.dst.${w.domain}`] : []),
}));
vi.mock('../../services/backup/backup-schedule-repo-change.js', () => ({
  repoChangeMovesSchedule: () => Promise.resolve(false),
}));
vi.mock('../../utils/repo-executor.js', () => ({
  recordedDatastoreMount: () => Promise.resolve('/data'),
}));
vi.mock('../_validate.js', () => ({ assertMachineExists: () => Promise.resolve() }));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  getOutputFormat: () => w.format,
}));

vi.mock('../../services/config/synced-write.js', () => ({
  updateSyncedConfig: (_name: string, edit: (config: object) => { leftCopies?: typeof w.left }) => {
    w.left = edit({ leftCopies: w.left }).leftCopies;
    return Promise.resolve();
  },
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getEffectiveConfigName: () => 'test',
    getCurrent: () => Promise.resolve({ leftCopies: w.left, resources: { machines: w.servers } }),
    getRepository: (key: string) => Promise.resolve(w.repos[key]),
    listRepositories: () =>
      Promise.resolve(Object.entries(w.repos).map(([name, config]) => ({ name, config }))),
    addRepository: (key: string, record: object) => {
      w.repos[key] = record;
      return Promise.resolve();
    },
    removeRepository: (key: string) => {
      delete w.repos[key];
      return Promise.resolve();
    },
    allocateNetworkId: w.allocate,
  },
}));
vi.mock('../../services/config/network-id-discovery.js', async (original) => ({
  ...(await original<object>()),
  targetFloor: ({ machine }: { machine: string }) =>
    machine in w.floors
      ? Promise.resolve(w.floors[machine])
      : Promise.reject(new Error('no answer')),
}));

const { resolveStepHandler } = await import('../../services/jobs/steps.js');
const { earlierRun, elsewhereKey, forkElsewhere } = await import('../repo-fork-elsewhere.js');
const { registerFork } = await import('../repo-fork-registration.js');

describe('the texts that lead to a fork on another machine', () => {
  const { fork, push } = en.commands.repo;
  const toolText = (path: string) => COMMAND_METADATA[path].mcp?.descriptionOverride ?? '';

  it.each([
    ['the help of repo fork', fork.description],
    ['the result of repo fork', fork.completed],
    ['the help of repo push', push.description],
    ['the tool repo_fork', toolText('repo fork')],
    ['the tool repo_push', toolText('repo push')],
  ])('%s names the one command and no restore of a fork', (_where, text) => {
    expect(text).toMatch(/fork .*--to <machine>|`to`/);
    expect(text).not.toMatch(/then (boot the artifact|backup_restore|push\b|transfer)/);
  });

  it('says that a restored copy is an app of its own', () => {
    expect(push.description).toContain('app of its own');
    expect(toolText('repo push')).toContain('app of its own');
  });
});

const APP = { repositoryGuid: 'app', credential: 'c', placement: { machine: 'src' } };
const FORK = {
  repositoryGuid: 'f1',
  grandGuid: 'app',
  parentGuid: 'app',
  tag: 'try',
  networkId: 7,
  placement: { machine: 'dst' },
};
const meant = { parent: 'shop:latest', config: APP as never, tag: 'try', to: 'dst' };

beforeEach(() => {
  vi.clearAllMocks();
  w.servers = { src: {}, dst: {} };
  Object.assign(w, { repos: { 'shop:latest': APP }, floors: { src: [1], dst: [9] } });
  Object.assign(w, { disks: { src: { app: true }, dst: {} }, broken: new Set(), calls: [] });
  Object.assign(w, { domain: 'example.com', format: 'table', left: undefined, sent: [] });
});

const register = () =>
  registerFork('shop:latest', 'shop-dst:try', 'try', 'src', APP as never, false, [], 'dst');

describe('the name and the record of a fork on another machine', () => {
  it('names it after the app, the machine and the tag', () => {
    expect(elsewhereKey(meant)).toBe('shop-dst:try');
    expect(() => elsewhereKey({ ...meant, to: 'm'.repeat(60) })).toThrow(/63 characters/);
  });

  it('records the parent, the grand and the new place, above the numbers of both machines', async () => {
    const made = await register();
    expect(w.repos['shop-dst:try']).toMatchObject({
      repositoryGuid: made.repositoryGuid,
      parentGuid: 'app',
      grandGuid: 'app',
      placement: { machine: 'dst' },
    });
    expect(w.allocate).toHaveBeenCalledWith({ floor: [1, 9] });
  });

  it('writes nothing when one of the machines does not say its numbers', async () => {
    w.floors = { src: [1] };
    await expect(register()).rejects.toThrow('no answer');
    expect(Object.keys(w.repos)).toEqual(['shop:latest']);
  });

  it('finds what an earlier run has registered, and nothing under a free name', async () => {
    expect(await earlierRun(meant)).toBeUndefined();
    w.repos['shop-dst:try'] = FORK;
    expect(await earlierRun(meant)).toMatchObject({ repositoryGuid: 'f1' });
    expect(await earlierRun({ ...meant, tag: 'other' })).toBeUndefined();
  });

  it.each([
    ['an original', 'shop-dst:latest', { repositoryGuid: 'x', placement: { machine: 'dst' } }],
    ['a fork of another app', 'shop-dst:a', { ...FORK, grandGuid: 'y', parentGuid: 'y' }],
    ['a fork at another place', 'shop-dst:a', { ...FORK, placement: { machine: 'm3' } }],
    ['a restored copy', 'shop-dst:a', { ...FORK, parentGuid: undefined }],
  ])('refuses a family that holds %s', async (_what, key, record) => {
    w.repos[key] = record;
    await expect(earlierRun(meant)).rejects.toThrow(/not a set of forks of "shop" on dst/);
  });

  it('refuses the name of a fork that has another parent', async () => {
    w.repos['shop-dst:try'] = { ...FORK, parentGuid: 'other' };
    await expect(earlierRun(meant)).rejects.toThrow(/another fork/);
  });
});

/** The way out: what `repo delete` does about the temporary copy before it settles the entry. */
const giveUp = async () => {
  const { endTemporaryFork } = await import('../../services/repo/temporary-forks.js');
  await endTemporaryFork('shop-dst:try', guidOf());
};

const go = (more: object = {}) =>
  forkElsewhere('shop:latest', {
    ...{ tag: 'try', from: 'src', to: 'dst', up: true, detach: false, debug: false },
    ...{ isPlain: true, isInCluster: false },
    ...more,
  });
const said = () => [...w.info.mock.calls, ...w.warn.mock.calls].flat().join('\n');
const guidOf = () =>
  (w.repos['shop-dst:try'] as { repositoryGuid: string } | undefined)?.repositoryGuid ?? '-';
const AFTER_THE_COPY = ['key dst', 'settings of src to dst', 'delete src', 'up dst'] as const;
const ALL = ['fork src', 'backup_push src', ...AFTER_THE_COPY];

describe('the way of a fork to another machine', () => {
  it('makes it, sends it, prepares it, removes the temporary one and starts it, in this order', async () => {
    await go();
    expect(w.calls).toEqual(ALL);
    expect(w.disks).toEqual({ src: { app: true }, dst: { [guidOf()]: true } });
    expect(said()).toMatch(/stored passwords included, and its resource limits, on dst/);
  });

  it('without --up leaves it stopped and names the start', async () => {
    await go({ up: false });
    expect(w.calls).toEqual(ALL.slice(0, -1));
    expect(said()).toContain('rdc repo up shop-dst:try');
  });

  it.each([
    ['the machine it is on', { to: 'src' }],
    ['the tag latest', { tag: 'latest' }],
    ['the tag base', { tag: 'base' }],
    ['another kind of fork', { isPlain: false }],
    ['an app in a cluster', { isInCluster: true }],
  ])('refuses %s before a machine is asked', async (_what, more) => {
    await expect(go(more)).rejects.toThrow();
    expect(w.calls).toEqual([]);
    expect(Object.keys(w.repos)).toEqual(['shop:latest']);
  });

  it('refuses the server of the app under a second name, and goes on with one that has begun', async () => {
    const server = { ip: '10.0.0.1' };
    w.servers = { src: server, dst: server };
    await expect(go()).rejects.toThrow('"src" and "dst" are two names for one server');
    expect(w.calls).toEqual([]);
    expect(Object.keys(w.repos)).toEqual(['shop:latest']);
    w.servers = { src: server, dst: { ...server, port: 2222 } };
    w.broken.add('up dst');
    await go().catch(() => undefined);
    w.broken.clear();
    w.servers = { src: server, dst: server };
    await go();
    expect(w.calls).toEqual([...ALL, 'key dst', 'up dst']);
  });

  it.each(['src', 'dst'])('changes nothing when %s does not answer', async (machine) => {
    delete w.disks[machine];
    await expect(go()).rejects.toThrow(`${machine} did not say`);
    expect(w.calls).toEqual([]);
    expect(Object.keys(w.repos)).toEqual(['shop:latest']);
  });

  it.each(['takes dst', 'fork src'])('leaves no record when "%s" fails', async (broken) => {
    w.broken.add(broken);
    await expect(go()).rejects.toThrow();
    expect(Object.keys(w.repos)).toEqual(['shop:latest']);
    expect(w.disks).toEqual({ src: { app: true }, dst: {} });
  });

  it.each([
    ['backup_push src', ['backup_push src', ...AFTER_THE_COPY]],
    ['license dst', AFTER_THE_COPY],
    ['up dst', ['key dst', 'up dst']],
  ])('goes on with the same command after "%s" failed', async (broken, rest) => {
    w.broken.add(broken);
    await expect(go()).rejects.toThrow();
    expect(said()).toContain('rdc repo fork shop --tag try --to dst --up');
    const guid = guidOf();
    w.broken.clear();
    w.calls = [];
    await go();
    expect(w.calls).toEqual(rest);
    expect(w.disks).toEqual({ src: { app: true }, dst: { [guid]: true } });
  });

  it('names a temporary copy that stayed, and the same command removes only that', async () => {
    w.broken.add('delete src');
    await go();
    expect(said()).toMatch(/still on src, stopped/);
    expect(w.disks.dst[guidOf()]).toBe(true);
    w.broken.clear();
    w.calls = [];
    await go();
    expect(w.calls).toEqual(['delete src']);
    expect(w.disks.src).toEqual({ app: true });
  });

  it('keeps nothing for a next push, since the temporary copy never sends again', async () => {
    await go();
    expect(w.sent).toHaveLength(1);
    for (const name of ['retainBase', 'retainBasePrune', 'deltaBase']) {
      expect(w.sent[0]).not.toHaveProperty(name);
    }
  });

  it.each([
    'none',
    'takes dst',
    'fork src',
    'backup_push src',
    'license dst',
    'delete src',
    'up dst',
  ])(
    'leaves nothing on either machine after the repeat, when what broke was "%s"',
    async (broken) => {
      w.broken.add(broken);
      await go().catch(() => undefined);
      const isDone = broken === 'none';
      w.broken.clear();
      if (!isDone) await go();
      expect(w.disks).toEqual({ src: { app: true }, dst: { [guidOf()]: true } });
      expect(w.left).toBeUndefined();
    }
  );

  it('is given up in the middle, and the temporary copy goes from the first machine', async () => {
    w.broken.add('backup_push src');
    await expect(go()).rejects.toThrow();
    const guid = guidOf();
    expect(w.disks.src).toEqual({ app: true, [guid]: false });
    expect(w.left?.temporaryForks).toEqual({
      [guid]: { machine: 'src', datastore: '/data', since: expect.any(String) },
    });
    w.calls = [];
    await giveUp();
    expect(w.calls).toEqual(['delete src']);
    expect(w.disks).toEqual({ src: { app: true }, dst: {} });
    expect(w.left).toBeUndefined();
  });

  it('is not given up while the first machine cannot remove the temporary copy', async () => {
    w.broken.add('backup_push src');
    await expect(go()).rejects.toThrow();
    w.broken.add('delete src');
    await expect(giveUp()).rejects.toThrow(/temporary copy .* on src/);
    expect(Object.keys(w.left?.temporaryForks ?? {})).toEqual([guidOf()]);
    w.broken.clear();
    await giveUp();
    expect(w.disks.src).toEqual({ app: true });
    // A second time there is nothing to do.
    w.calls = [];
    await giveUp();
    expect(w.calls).toEqual([]);
  });

  it('says that a finished one exists, with its address, and changes nothing', async () => {
    await go();
    w.calls = [];
    w.format = 'json';
    await expect(go()).rejects.toThrow(/already exists/);
    expect(w.calls).toEqual([]);
    expect(w.print.mock.calls[0][0]).toMatchObject({ addresses: [expect.any(String)] });
  });

  it.each(['the target does not have it', 'the target does not answer', 'the name is another one'])(
    'removes and starts nothing when %s',
    async (what) => {
      w.repos['shop-dst:try'] = FORK;
      w.disks = { src: { app: true, f1: false }, dst: { f1: false } };
      if (what.endsWith('have it')) w.disks.dst = {};
      if (what.endsWith('answer')) delete w.disks.dst;
      if (what.endsWith('one')) w.repos['shop-dst:try'] = { ...FORK, repositoryGuid: 'f2' };
      const handler = await resolveStepHandler('forkArrived');
      const params = {
        ...{ repo: 'shop-dst:try', guid: 'f1', parent: 'shop', tag: 'try', up: true },
        ...{ source: 'src', target: 'dst', format: 'table' },
      };
      await expect(handler({ jobId: 'j', machine: 'src', params } as never)).rejects.toThrow();
      expect(w.calls).toEqual([]);
      expect(w.disks.src).toEqual({ app: true, f1: false });
    }
  );
});

describe('the address of a fork on another machine', () => {
  it('is in the JSON answer', async () => {
    w.format = 'json';
    await go();
    expect(w.print).toHaveBeenCalledWith(
      {
        ...{ repository: 'shop-dst:try', repositoryGuid: guidOf(), parent: 'shop' },
        ...{ machine: 'dst', started: true },
        addresses: ['https://web-fork-try.shop-dst.dst.example.com'],
      },
      'json'
    );
  });

  it('is none without a domain, which is said before the copy and at the end, with the way to one', async () => {
    Object.assign(w, { domain: undefined, format: 'json' });
    await go();
    const lines = w.warn.mock.calls.flat();
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('dst has no domain');
    expect(lines[0]).toContain('rdc machine infra set dst --base-domain <domain>');
    expect(w.print.mock.calls[0][0]).toMatchObject({ addresses: [], reason: lines[1] });
  });
});
