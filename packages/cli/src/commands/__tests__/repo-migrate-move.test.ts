/**
 * `repo migrate` against two machines that remember, as the real ones do: the source puts a disk aside and notes how far its move
 * is, the target has a copy waiting or living. What rdc does is judged by what it asked of them, and in which order.
 */

import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

const APP = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const FORK = '33333333-3333-4333-8333-333333333333';

type Step = 'decided' | 'written' | 'released' | 'started';

const h = vi.hoisted(() => ({
  /** By GUID: `here`, or the step of a move, or `deleted`. */
  source: new Map<string, string>(),
  needs: [] as string[],
  /** The engine of each machine: it knows the move, only the week before it, or neither; or it is silent. */
  engine: {} as Record<string, 'move' | 'week' | 'old' | 'silent'>,
  /** Machine and GUID of what a machine keeps as a deleted one. */
  kept: [] as string[],
  /** How the next `repository_migrate` of a GUID ends. */
  ends: new Map<string, { stdout?: string; stderr?: string; error: string; leaves?: string }>(),
  fails: new Set<string>(),
  /** What the machine says of the autostart of the app. */
  autostart: undefined as string | undefined,
  noPassword: false,
  typed: undefined as string | undefined,
  person: false,
  /** What the start of a `repository_migrate` throws. */
  throws: undefined as ((params: Record<string, unknown>) => Error | undefined) | undefined,
  calls: [] as { fn: string; machine: string; params: Record<string, unknown> }[],
  place: 'box1',
  /** How the config reaches the machines, where a test needs it. */
  servers: {} as Record<string, object>,
  /** The machine that the config was told the family comes from, and whose move was called through. */
  from: [] as string[],
  through: [] as string[][],
  /** What the source says of the stop. */
  stop: {} as { ran?: boolean; stoppedAt?: string; downForMs?: number },
  marks: [] as { guid: string; machine: string }[],
  family: {} as Record<string, object>,
  answer: true,
  /** Who asks: an AI, or somebody whose connection has limits. */
  ai: false,
  limited: false,
  /** What the source says instead of where the app is. */
  notSaid: undefined as string | undefined,
  /** What `repository_limits_show` says on the source. */
  grant: {} as Record<string, unknown>,
  passwords: {} as Record<string, string | undefined>,
  /** The network of the app in the config, and the one that its first start takes in its place. */
  network: 7,
  upTakes: undefined as number | undefined,
  /** An older machine: it takes limits only after the first start. */
  limitsNeedStart: false,
}));

const nameOf = (guid: string) => (guid === APP ? 'shop' : 'shop:test');
const guidOf = (name: string) => (name === 'shop' ? APP : FORK);
const isMoved = (guid: string) => ['released', 'started'].includes(h.source.get(guid) ?? '');

const placeOf = (guid: string, state: string) => {
  if (state === 'here') return 'here';
  return isMoved(guid) ? 'there' : 'between';
};
const familyNow = () =>
  [...h.source].map(([guid, state]) => ({
    guid,
    name: nameOf(guid),
    place: placeOf(guid, state),
    command: state === 'started' ? null : 'rdc repo migrate shop --to box2',
  }));
const moveNow = (guid: string) => ({
  to: 'box2',
  step: h.source.get(guid) as Step,
  keepSource: false,
  family: familyNow(),
  needs: h.needs,
  ...h.stop,
});
const movedNow = (guid: string) => ({
  state: 'aside',
  kept: {
    guid,
    datastore: WK_DATASTORE_PATH,
    until: h.source.get(guid) === 'started' ? '2027-01-01T20:15:00Z' : null,
    earliestEnd: null,
    endless: false,
  },
  move: moveNow(guid),
});

const ok = (value: unknown) => ({ success: true, exitCode: 0, stdout: JSON.stringify(value) });
const no = (error: string, stderr = '') => ({ success: false, exitCode: 1, error, stderr });
const refusal = (code: string, message: string, guid = APP, more = {}) =>
  JSON.stringify({ code, message, guid, appStopped: false, ...more });

function listOf(machine: string, guid: string) {
  const engine = h.engine[machine] ?? 'move';
  if (engine === 'silent') return no('no route to host');
  if (engine === 'old') return no('unknown function: repository_deleted_list');
  const aside = machine === 'box1' ? [...h.source].filter(([, s]) => s !== 'here') : [];
  const deleted = aside.map(([one, state]) => ({
    guid: one,
    name: nameOf(one),
    datastore: WK_DATASTORE_PATH,
    until: '2027-01-01T20:15:00Z',
    earliestEnd: null,
    move: state === 'deleted' ? null : moveNow(one),
    problemText: state === 'written' ? 'No data are lost. This brings it back' : null,
  }));
  for (const one of h.kept.filter((k) => k.startsWith(`${machine}/`))) {
    deleted.push({ guid: one.split('/')[1], until: '2027-01-01T20:15:00Z' } as never);
  }
  if (machine === 'box1' && h.notSaid) {
    return ok({ deleted: [], error: h.notSaid, lives: null, arriving: [] });
  }
  const lives = machine === 'box1' ? h.source.get(guid) === 'here' : isMoved(guid);
  return ok({ deleted, error: null, lives, ...(engine === 'move' && { arriving: [] }) });
}

function migrate(guid: string, params: Record<string, unknown>) {
  if (h.noPassword && h.passwords[guid] !== 'right') {
    const code = h.passwords[guid] === undefined ? 'password_needed' : 'password_wrong';
    return no('password', refusal(code, 'the password is needed', guid));
  }
  const phases = [{ name: 'bulk', transferredBytes: 1, transferMs: 1 }];
  if (params.firstCopyOnly) return ok({ migrate_result: { phases, firstCopyOnly: true } });
  const end = h.ends.get(guid);
  if (end) {
    h.ends.delete(guid);
    if (end.leaves) h.source.set(guid, end.leaves);
    return { ...no(end.error, end.stderr), stdout: end.stdout ?? '' };
  }
  h.source.set(guid, 'released');
  return {
    ...ok({ migrate_result: { phases, downtimeMs: 4100, source: movedNow(guid) } }),
    steps: [{ name: 'cutover_complete', duration_ms: 1 }],
  };
}

function answer(fn: string, machine: string, params: Record<string, unknown>) {
  const guid = String(params.repository).includes('-')
    ? String(params.repository)
    : guidOf(String(params.repository));
  if (fn !== 'repository_deleted_list' && h.fails.has(fn)) return no(`${fn} broke`);
  switch (fn) {
    case 'repository_deleted_list':
      return listOf(machine, guid);
    case 'repository_migrate':
      return migrate(guid, params);
    case 'repository_move_finish':
      h.source.set(guid, 'released');
      return ok(movedNow(guid));
    case 'repository_move_confirm':
      h.source.set(guid, 'started');
      return ok(movedNow(guid));
    case 'repository_move_abandon':
      return ok({
        guid,
        target: { dropped: true, lives: false, bases: 0, freedBytes: 0 },
        source: { bases: 0, freedBytes: 0 },
      });
    case 'repository_list':
      return { success: true, stdout: '[]' };
    case 'repository_limits_show':
      return ok(machine === 'box1' ? h.grant : {});
    case 'repository_limits_set':
      return h.limitsNeedStart && !h.calls.some(({ fn: one }) => one === 'repository_up')
        ? no('the network has no daemon')
        : ok({ version: 1 });
    case 'repository_autostart_list':
      return ok({ repositories: [{ name: APP, state: h.autostart }] });
    case 'repository_up':
      h.network = h.upTakes ?? h.network;
      return { success: true, stdout: '' };
    default:
      return { success: true, stdout: '' };
  }
}

vi.mock('../../services/executor/executor-factory.js', () => ({
  isBackgroundRequested: () => false,
  getExecutor: () => ({
    execute: async (req: {
      functionName: string;
      machineName: string;
      params?: Record<string, unknown>;
      label?: string;
    }) => {
      const { loadContextRepositories } = await import('../../services/executor/vault-inputs.js');
      h.passwords = (await loadContextRepositories()).credentials ?? {};
      const params = req.params ?? {};
      h.calls.push({ fn: req.functionName, machine: req.machineName, params });
      const thrown = req.functionName === 'repository_migrate' && h.throws?.(params);
      if (thrown) throw thrown;
      const result = answer(req.functionName, req.machineName, params);
      const { busyInAnswer } = await import('../../services/executor/busy.js');
      return {
        ...result,
        busyWith: busyInAnswer(result, { machineName: req.machineName, params, label: req.label }),
      };
    },
  }),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () =>
      Promise.resolve({
        resources: {
          repositories: {
            shop: { grand: 'latest', tags: h.family, placement: { machine: h.place } },
          },
          machines: { box1: {}, box2: {}, box3: {}, ...h.servers },
        },
      }),
    getRepository: (key: string) =>
      Promise.resolve({
        repositoryGuid: guidOf(key),
        placement: { machine: h.place },
        networkId: h.network,
      }),
    getLiveGrand: () => Promise.resolve({ repositoryGuid: APP }),
    listRepositories: () => Promise.resolve([{ name: 'shop', config: { repositoryGuid: APP } }]),
    listArchivedRepositories: () => Promise.resolve([]),
    setArchivedAside: (news: []) => Promise.resolve(void h.marks.push(...news)),
    getLocalConfig: () => Promise.resolve({ machines: { box1: {}, box2: {}, box3: {} } }),
    setRepositoryPlacement: (_name: string, { machine }: { machine: string }, from?: string) => {
      h.place = machine;
      h.from.push(from ?? '-');
      return Promise.resolve();
    },
    forgetMovedFrom: (guids: string[]) => Promise.resolve(void h.through.push(guids)),
  },
}));
vi.mock('../../utils/ai-asking.js', async (original) => ({
  ...(await original<object>()),
  isAiAsking: () => h.ai,
}));
vi.mock('../../services/core/request-context.js', async (original) => ({
  ...(await original<object>()),
  areNamesHidden: () => h.limited,
}));
vi.mock('../../services/repo-migrate-license.js', () => ({
  assertTargetTakesRepo: () => Promise.resolve(),
  ensureTargetRepoLicense: () => Promise.resolve(),
}));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: () => Promise.resolve(),
  removeRepoKeyIfDeployed: () => Promise.resolve(),
}));
vi.mock('../../services/config/network-id-discovery.js', () => ({
  rerunAfterNetworkIdConflict: () => Promise.resolve(undefined),
}));
vi.mock('../../services/backup/repo-change-hook.js', () => ({
  reconcileBackupSchedules: (machine: string) => {
    h.calls.push({ fn: 'reconcile', machine, params: {} });
    return Promise.resolve();
  },
}));
vi.mock('../repo-batch-utils.js', () => ({ postRepoUpTasks: () => Promise.resolve() }));
vi.mock('../repo-policy-lineage.js', () => ({
  isPersonAtTerminal: () => h.person,
  whoOrders: () => (h.person ? 'person' : 'program'),
}));
vi.mock('../../utils/prompt.js', () => ({
  askConfirm: () => Promise.resolve(h.answer),
  askPassword: () => Promise.resolve(h.typed ?? ''),
}));
vi.mock('../../utils/remote-resolve.js', () => ({
  resolveRemoteName: (name: string) => Promise.resolve({ type: 'machine', name }),
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: async (ref: string) => {
    const { placeConflictError } = await import('../../services/addressing/place-rules.js');
    const [name, place = h.place] = ref.split('@');
    if (place !== h.place) throw placeConflictError(name, h.place, place);
    return { name, repoKey: name, machineName: h.place, tag: 'latest' };
  },
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    ...{ info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn() },
    print: vi.fn(),
  },
}));

import { outputService } from '../../services/core/output.js';
import { JobOverlapRefusedError } from '../../services/executor/job-refusals.js';
import { resolveStepHandler } from '../../services/jobs/steps.js';
import { isAiAsking } from '../../utils/ai-asking.js';
import { stateMismatch } from '../../utils/cli-exit-error.js';
import { migrateRepo } from '../repo-migrate.js';

const run = (options = {}, ref = 'shop') => migrateRepo(ref, { to: 'box2', yes: true, ...options });
/** A step of the move goes out with the GUID, and the rest with the name. */
const nameOfCall = (ref: unknown): unknown =>
  ({ [APP]: 'shop', [FORK]: 'shop:test' })[String(ref)] ?? ref;
const done = (...only: string[]) =>
  h.calls
    .filter(({ fn }) => only.length === 0 || only.includes(fn))
    .map(({ fn, machine, params }) =>
      [
        fn.replace('repository_', ''),
        nameOfCall(params.repository),
        params.firstCopyOnly && 'first',
        machine,
      ]
        .filter(Boolean)
        .join(' ')
    );
const MOVING = [
  'repository_migrate',
  'repository_up',
  'repository_move_finish',
  'repository_move_confirm',
  'repository_autostart_enable',
] as const;
const warned = () => vi.mocked(outputService.warn).mock.calls.map(([line]) => String(line));
const withFork = () => {
  h.source.set(FORK, 'here');
  h.family = {
    latest: { repositoryGuid: APP },
    test: { repositoryGuid: FORK, parentGuid: APP, grandGuid: APP },
  };
};
const nothingTouched = () => expect(done(...MOVING)).toEqual([]);

beforeEach(() => {
  h.source = new Map([[APP, 'here']]);
  h.ends = new Map();
  h.fails = new Set();
  h.throws = undefined;
  Object.assign(h, { needs: [], engine: {}, kept: [], calls: [], place: 'box1', marks: [] });
  Object.assign(h, { noPassword: false, typed: undefined, person: false, answer: true, grant: {} });
  h.family = { latest: { repositoryGuid: APP } };
  Object.assign(h, { network: 7, upTakes: undefined, limitsNeedStart: false });
  h.autostart = undefined;
  h.servers = {};
  Object.assign(h, { from: [], through: [], stop: {} });
  Object.assign(h, { ai: false, limited: false, notSaid: undefined });
});

afterEach(() => {
  // Whatever happened in a test: a move never deletes anything, and never pushes to a live name.
  expect(done().filter((call) => /delete_keep|^delete |delete_end|backup_push/.test(call))).toEqual(
    []
  );
  vi.clearAllMocks();
});

/** An AI client waits for no machine: it gets the refusal at once. For a person rdc finishes such a move, see repo-migrate-lost.test.ts. */
function hasOwnClock(): void {
  process.env.REDIACC_JOB_CLIENT = 'mcp';
  onTestFinished(() => void delete process.env.REDIACC_JOB_CLIENT);
}

describe('one app', () => {
  it('does not go to its own server under a second name, and a move that has begun is finished', async () => {
    h.servers = { box1: { ip: '10.0.0.1' }, box2: { ip: '10.0.0.1', port: 22 } };
    await expect(run()).rejects.toThrow(
      '"box1" and "box2" are two names for one server, and "shop" is on it already. Nothing was sent.'
    );
    nothingTouched();
    h.source.set(APP, 'decided');
    await run();
    expect(done('repository_up')).toEqual(['up shop box2']);
  });

  it('goes, starts, and the source is told, in this order', async () => {
    await run();
    expect(done(...MOVING)).toEqual([
      'migrate shop box1',
      'up shop box2',
      'move_confirm shop box1',
    ]);
    expect(h.place).toBe('box2');
    expect(h.marks.at(-1)).toMatchObject({
      guid: APP,
      machine: 'box1',
      aside: { asideUntil: '2027-01-01T20:15:00Z', asideOn: 'box1' },
    });
  });

  it('the config learns the old machine with the new place, and forgets it once that one has the word', async () => {
    await run();
    expect(h.from).toEqual(['box1']);
    expect(h.through).toEqual([[APP, APP]]);
  });

  it('a word that does not get through leaves the old machine in the config', async () => {
    h.fails.add('repository_move_confirm');
    await run();
    expect([h.from, h.through]).toEqual([['box1'], []]);
  });

  const away = () =>
    vi
      .mocked(outputService.info)
      .mock.calls.map(([line]) => String(line))
      .filter((line) => line.includes('was away'));

  it('is away since the first stop, when an attempt before this one was cut off', async () => {
    // 530.8 s since the stop of the earlier attempt; the last copy of this one took 4.1 s of them.
    h.stop = { ran: true, stoppedAt: '2027-01-01T14:18:00Z', downForMs: 530_800 };
    await run();
    expect(away().join()).toMatch(
      /"shop" was away for \d+m? ?[\d.]+.*stopped by an earlier attempt .* before this one, stopping/
    );
  });

  it('is away at least that long, when the machine does not say since when', async () => {
    await run();
    expect(away().join()).toContain('"shop" was away for at least 4.1s');
  });

  it('that did not run was not taken away', async () => {
    h.stop = { ran: false };
    await run();
    expect(away()).toEqual([]);
  });

  it('with --abandon nothing is copied, stopped or started, and the config stays', async () => {
    await run({ abandon: true });
    nothingTouched();
    expect(done('repository_move_abandon')).toEqual(['move_abandon shop box1']);
    expect([h.place, h.source.get(APP)]).toEqual(['box1', 'here']);
  });

  it('names its family also when it is alone, and never without', async () => {
    await run();
    const [{ params }] = h.calls.filter(({ fn }) => fn === 'repository_migrate');
    expect(JSON.parse(String(params.family))).toEqual([{ guid: APP, name: 'shop' }]);
  });

  it('gets its autostart on the target before the source is told, and docker rights are only named', async () => {
    h.needs = ['autostart', 'docker_grants'];
    await run();
    expect(done(...MOVING).slice(1)).toEqual([
      'up shop box2',
      'autostart_enable shop box2',
      'move_confirm shop box1',
    ]);
    expect(warned().join()).toContain('had extra Docker rights on "box1"');
    expect(done('repository_policy_set')).toEqual([]);
  });

  it('its limits are set before its first start, and are not called rights', async () => {
    h.needs = ['docker_grants'];
    h.grant = {
      ...{
        version: 1,
        repo_mount_path: `${WK_DATASTORE_PATH}/mounts/x`,
        ram_volume: { size: 1024 },
      },
      limits: { memory_max: 2048, cpu_max: '250000 100000', io_max: { rbps: 5, riops: 7 } },
    };
    await run();
    const set = h.calls.find(({ fn }) => fn === 'repository_limits_set');
    expect(set).toMatchObject({
      machine: 'box2',
      params: {
        ...{ repository: 'shop', memory_max: '2048', cpu_max: '2.5', ram_volume: '1024' },
        io_max: 'rbps=5,riops=7',
        by: 'program',
      },
    });
    expect(done('repository_up', 'repository_limits_set', 'repository_move_confirm')).toEqual([
      'limits_set shop box2',
      'up shop box2',
      'move_confirm shop box1',
    ]);
    expect(warned().join()).not.toContain('extra Docker rights');
  });

  it.each([
    ['an older machine takes the limits only after the start', { limitsNeedStart: true }],
    ['the start took another network, and the limits belong to the network', { upTakes: 9 }],
  ])('sets them after the start when that is needed: %s', async (_, how) => {
    h.grant = { version: 1, limits: { memory_max: 2048 } };
    Object.assign(h, how);
    await run();
    const order = ['limits_set shop box2', 'up shop box2', 'limits_set shop box2'];
    expect(done('repository_up', 'repository_limits_set')).toEqual(order);
    expect(warned().join()).not.toContain('without the limits');
  });

  it('limits beside a right: the right is still said', async () => {
    h.needs = ['docker_grants'];
    h.grant = { version: 1, limits: { pids_max: 9 }, unsafe_binds: true };
    await run();
    expect(warned().join()).toContain('had extra Docker rights on "box1"');
  });

  it('limits that cannot be set are a warning with the command, and the move is done', async () => {
    h.grant = { version: 1, limits: { memory_max: 2048 } };
    h.fails.add('repository_limits_set');
    await run();
    expect(warned().join()).toContain('rdc repo policy set shop --memory-max 2048');
    expect(h.source.get(APP)).toBe('started');
  });

  it('limits that nobody could read are said', async () => {
    h.fails.add('repository_limits_show');
    await run();
    expect(warned().join()).toContain('Nobody could read whether "shop" had limits on "box1"');
    expect(done('repository_limits_set')).toEqual([]);
  });

  it('an autostart that cannot be switched on is a warning with its command, and the move is done', async () => {
    h.needs = ['autostart'];
    h.fails.add('repository_autostart_enable');
    await run();
    expect(warned().join()).toContain('rdc repo admin autostart enable shop');
    expect(h.source.get(APP)).toBe('started');
  });

  it.each([['needs-secrets'], [undefined]])(
    'an autostart that is on: whether the new machine can start the app by itself (%s)',
    async (state) => {
      h.needs = ['autostart'];
      h.autostart = state;
      await run();
      expect(done('repository_autostart_enable')).toHaveLength(1);
      const said = warned().filter((line) => line.includes('will not come back by itself'));
      expect(said).toHaveLength(state ? 1 : 0);
      if (state) expect(said[0]).toMatch(/"shop".*rdc repo up shop$/);
      expect(h.source.get(APP)).toBe('started');
    }
  );

  it('does not start there: the source is not told, and the same command starts it', async () => {
    h.fails.add('repository_up');
    await expect(run()).rejects.toThrow('did not complete');
    expect(h.source.get(APP)).toBe('released');
    expect(warned().join()).toContain('rdc repo migrate shop --to box2');
    h.fails.clear();
    h.calls = [];
    await run();
    expect(done(...MOVING)).toEqual(['up shop box2', 'move_confirm shop box1']);
  });

  it('a word that is lost is said with its command, and the move stands', async () => {
    h.fails.add('repository_move_confirm');
    await run();
    expect(warned().join()).toMatch(/does not know that yet.*rdc repo migrate shop --to box2/);
    expect(h.place).toBe('box2');
  });

  it('--keep-source goes to the machine', async () => {
    await run({ keepSource: true });
    const [{ params }] = h.calls.filter(({ fn }) => fn === 'repository_migrate');
    expect(params.keepSource).toBe(true);
  });
});

describe('an older renet', () => {
  it.each([
    ['source', 'box1', 'old'],
    ['source', 'box1', 'week'],
    ['target', 'box2', 'old'],
    ['target', 'box2', 'week'],
  ] as const)('on the %s stops the move before anything (%s, %s)', async (_, machine, engine) => {
    h.engine[machine] = engine;
    await expect(run()).rejects.toThrow(`first: rdc machine setup ${machine}`);
    nothingTouched();
    expect(h.place).toBe('box1');
  });

  it('no option gets around it', async () => {
    h.engine.box1 = 'old';
    await expect(run({ keepSource: true, yes: true, skipDns: true })).rejects.toThrow('too old');
    nothingTouched();
  });
});

describe('a move that broke off', () => {
  it('`decided`: it gets its name, starts, and the source is told', async () => {
    h.source.set(APP, 'decided');
    await run();
    expect(done(...MOVING)).toEqual([
      'move_finish shop box1',
      'up shop box2',
      'move_confirm shop box1',
    ]);
    expect(h.place).toBe('box2');
  });

  it('`written`: nothing is started or finished, and the one command is the way back', async () => {
    h.source.set(APP, 'written');
    await expect(run()).rejects.toMatchObject({
      message: expect.stringContaining('No data are lost'),
      next: { options: [{ run: 'rdc repo undelete shop@box1' }] },
    });
    nothingTouched();
  });

  it('`released`, and the config has the new place already: the machine that it left is found', async () => {
    h.source.set(APP, 'released');
    h.place = 'box2';
    await run();
    expect(done(...MOVING)).toEqual(['up shop box2', 'move_confirm shop box1']);
  });

  it('the same command again names the machine that it left, and goes on', async () => {
    withFork();
    h.source.set(APP, 'released');
    h.place = 'box2';
    await run({}, 'shop@box1');
    expect(done(...MOVING)).toEqual([
      'up shop box2',
      'move_confirm shop box1',
      'migrate shop:test first box1',
      'migrate shop:test box1',
      'up shop:test box2',
      'move_confirm shop:test box1',
    ]);
    h.calls = [];
    await run({}, 'shop@box1');
    nothingTouched();
  });

  it('a machine that it did not leave is refused, and so is a wrong one for a new move', async () => {
    h.source.set(APP, 'released');
    h.place = 'box2';
    await expect(run({}, 'shop@box3')).rejects.toMatchObject({ code: 'STATE_MISMATCH' });
    await expect(run({ to: 'box3' }, 'shop@box1')).rejects.toMatchObject({
      code: 'STATE_MISMATCH',
    });
    nothingTouched();
  });

  it('`started`: nothing is left to do', async () => {
    h.source.set(APP, 'started');
    h.place = 'box2';
    await run();
    nothingTouched();
  });

  it('nobody can say: nothing is started on either side', async () => {
    h.engine.box1 = 'silent';
    await expect(run()).rejects.toThrow('no route to host');
    nothingTouched();
    h.place = 'box2';
    await run();
    nothingTouched();
    expect(warned().join()).toMatch(/did not say.*box1/);
  });

  it('a deleted disk of it on either machine stops it', async () => {
    h.source.set(APP, 'deleted');
    await expect(run()).rejects.toThrow('"box1" keeps a deleted disk');
    h.source.set(APP, 'here');
    h.kept = [`box2/${APP}`];
    await expect(run()).rejects.toThrow('"box2" still keeps an older disk');
    nothingTouched();
  });
});

describe('what a machine says of a move', () => {
  const BANK = 'bank: /mnt/data is full';
  const failedJob = (source: string, stderr = '') => ({
    ...{ error: BANK, stderr },
    stdout: JSON.stringify({ migrate_failed: { source, family: familyNow() } }),
  });
  const lost = '"shop" is stopped on "box1"';
  const cases: [string, () => void, RegExp][] = [
    [
      'the job has failed',
      () => void h.ends.set(APP, failedJob('stopped')),
      new RegExp(`^The move of "shop" to "box2" did not go through: .*\\. ${lost}`),
    ],
    [
      'the job was refused',
      () => void h.ends.set(APP, failedJob('untouched', refusal('unsettled', BANK))),
      /^The move of "shop" to "box2" did not go through: [^.]*$/,
    ],
    [
      'the source does not say where the app is',
      () => void (h.notSaid = BANK),
      /^"box1" does not say where "shop" is: /,
    ],
    ['something wrote afterwards', () => void h.source.set(APP, 'written'), /runs nowhere now/],
    ['the source cannot be told', () => void h.fails.add('repository_move_confirm'), /notTold/],
  ];

  it.each(cases)(
    '%s: its words are for a person whose connection has no limits',
    async (name, set, sentence) => {
      const words = { 'something wrote afterwards': 'This brings it back' }[name] ?? 'bank';
      const theirs = name === 'the source cannot be told' ? 'move_confirm broke' : words;
      const heard = async (who: { ai?: boolean; limited?: boolean }) => {
        h.source = new Map([[APP, 'here']]);
        h.place = 'box1';
        vi.mocked(outputService.warn).mockClear();
        set();
        Object.assign(h, { ai: false, limited: false, ...who });
        const error = await run().then(
          () => undefined,
          (thrown: Error) => thrown
        );
        return error?.message ?? `notTold ${warned().join(' ')}`;
      };
      expect(await heard({})).toContain(theirs);
      for (const who of [{ limited: true }, { ai: true }, { ai: true, limited: true }]) {
        const said = await heard(who);
        expect(said).not.toContain(theirs);
        expect(said).toMatch(sentence);
      }
    }
  );
});

describe('a job that fails', () => {
  const failed = (source: string) =>
    JSON.stringify({ migrate_failed: { source, family: familyNow() } });

  it.each([
    ['untouched', 'was not stopped'],
    ['restored', 'is on "box1" again as it was before'],
    ['stopped', '"shop" is stopped on "box1". Its disk is whole'],
  ])('%s is said, and the one way is the same command', async (source, words) => {
    h.ends.set(APP, { error: 'the line broke', stdout: failed(source) });
    const error = await run().then(
      () => undefined,
      (thrown: Error) => thrown
    );
    expect(error?.message).toContain(words);
    expect(error?.message).not.toContain('repo up');
    expect(error).toMatchObject({
      next: { options: [{ run: 'rdc repo migrate shop --to box2' }] },
    });
    expect(done('repository_up')).toEqual([]);
    expect(h.place).toBe('box1');
  });

  it('a fork that is down after the app has arrived: no start, since the config refuses it', async () => {
    withFork();
    h.ends.set(FORK, { error: 'the line broke', stdout: failed('stopped') });
    const error = await run().then(
      () => undefined,
      (thrown: Error) => thrown
    );
    expect(h.place).toBe('box2');
    expect(error?.message).toContain('"shop:test" is stopped on "box1". Its disk is whole');
    expect(error?.message).not.toContain('repo up');
    expect(error).toMatchObject({
      next: { options: [{ run: 'rdc repo migrate shop --to box2' }] },
    });
  });

  /** What a machine said when the other one went away during the last copy of the fork, after the app had arrived there. */
  const LOST =
    'command failed: exit status 255: migrate step delta push failed: transfer failed: SSH connection failed: exit status 255: ssh: connect to host box2 port 22: Connection refused';
  const failedFork = async (error: string, source: string) => {
    withFork();
    h.ends.set(FORK, { error, stdout: failed(source) });
    const thrown = await run().then(
      () => undefined,
      (one: Error) => one
    );
    return thrown?.message ?? '';
  };

  it('a fork that was started again is said once, with its name and the machine', async () => {
    const said = await failedFork(
      `${LOST}. shop:test is on this machine again as it was before the move`,
      'restored'
    );
    expect(said).toBe(
      `${LOST}. "shop:test" had been stopped and is on "box1" again as it was before`
    );
    expect(warned().join('\n')).not.toContain('as it was');
  });

  it('a fork whose start has failed too is said once: that it is down, since when, and the way', async () => {
    const down =
      'shop:test could not be started again here, and a person has to. Its disk is whole (no). shop:test was stopped for its move to box2, and the move was cut off before it was decided. The app has been down since 2027-01-01 15:34:20 UTC, and its disk here is the valid one. Go on with the move: rdc repo migrate shop --to box2';
    expect(await failedFork(`${LOST}. ${down}`, 'stopped')).toBe(`${LOST}. ${down}`);
    expect(warned().join('\n')).not.toContain('as it was');
  });

  const GO_ON = 'rdc repo migrate shop --to box2';
  /** The app alone, down on box1 after an attempt that has failed there. */
  const failedAlone = async (error: string, line: object, stderr?: string) => {
    const family = familyNow();
    const stdout = JSON.stringify({ migrate_failed: { source: 'stopped', family, ...line } });
    h.ends.set(APP, { error, stdout, ...(stderr !== undefined && { stderr }) });
    return await run().then(
      () => undefined,
      (one: Error & { next?: { options?: { run: string; description: string }[] } }) => ({
        message: one.message,
        runs: one.next?.options?.map((option) => option.run),
        about: one.next?.options?.map((option) => option.description),
      })
    );
  };

  it.each([
    ['by its GUID', `rdc repo up ${APP}`],
    ['by its short name', 'rdc repo up shop'],
  ])('one that stays down with its disk names the start after the move, %s', async (_, theirs) => {
    const down =
      'shop:latest stays down here: an earlier attempt to move it to box2 had stopped it, and a person has stopped it since. Its disk is whole';
    const ways = `Go on with the move: ${GO_ON}. Only if box2 does not come back, start it here: `;
    expect(
      await failedAlone(`${LOST}. ${down}. ${ways}${theirs}`, { start: `rdc repo up ${APP}` })
    ).toMatchObject({
      message: `${LOST}. ${down}. ${ways}rdc repo up shop`,
      runs: [GO_ON, 'rdc repo up shop'],
    });
    expect(done('repository_up')).toEqual([]);
  });

  it.each([
    ['the line broke', 'the line broke. "shop" is stopped'],
    [', and a person has to. Go on: rdc repo migrate shop', '"shop" is stopped'],
  ])('words without the ways get both of them: %s', async (words, begin) => {
    const said = await failedAlone(words, { start: `rdc repo up ${APP}` });
    expect(said?.message.startsWith(begin)).toBe(true);
    expect(
      said?.message.endsWith(
        `Its disk is whole. Go on with the move: ${GO_ON}. Only if "box2" does not come back, start it here: rdc repo up shop`
      )
    ).toBe(true);
    expect(said?.runs).toEqual([GO_ON, 'rdc repo up shop']);
  });

  it.each([true, false])('a start with another disk says that it can be older: %s', async (is) => {
    const line = { start: `rdc repo up ${APP}`, ...(is && { otherDisk: true }) };
    const said = await failedAlone('the line broke', line);
    expect(said?.message.includes('its data can be older: rdc repo up shop')).toBe(is);
    expect(said?.about?.[1]?.includes('which can be older')).toBe(is);
    expect(said?.runs).toEqual([GO_ON, 'rdc repo up shop']);
  });

  it.each([
    ['the machine names no start', { source: 'stopped' }, undefined],
    ['nothing was stopped', { source: 'untouched', start: `rdc repo up ${APP}` }, undefined],
    ['it was started again', { source: 'restored', start: `rdc repo up ${APP}` }, undefined],
    [
      'the new machine has one of that name',
      { source: 'stopped', start: `rdc repo up ${APP}` },
      refusal('another_there', 'box2 has another one'),
    ],
  ])('no start is named when %s', async (_, line, stderr) => {
    const said = await failedAlone('the line broke', line, stderr);
    expect(said?.message).not.toContain('repo up');
    expect(said?.runs?.length).toBeGreaterThan(0);
    expect(said?.runs?.join()).not.toContain('repo up');
  });

  it('`unsettled` after the decision: it runs nowhere, and the way back is the only command', async () => {
    const stderr = refusal(
      'unsettled',
      'No data are lost. It runs nowhere. rdc repo undelete shop'
    );
    h.ends.set(APP, { error: 'failed', stderr, stdout: failed('aside'), leaves: 'written' });
    await expect(run()).rejects.toMatchObject({
      message: expect.stringContaining('No data are lost. It runs nowhere'),
      next: { options: [{ run: 'rdc repo undelete shop@box1' }] },
      data: { code: 'unsettled', source: 'aside' },
    });
  });

  it('the same code before it has stopped anything offers the move again', async () => {
    const stderr = refusal('unsettled', 'a promote is not finished');
    h.ends.set(APP, { error: 'failed', stderr, stdout: failed('untouched') });
    await expect(run()).rejects.toMatchObject({
      next: { options: [{ run: 'rdc repo migrate shop --to box2' }] },
    });
  });

  it.each(['busy', 'still_open'])('`%s` has the same command again', async (code) => {
    h.ends.set(APP, {
      error: 'failed',
      stderr: refusal(code, 'words'),
      stdout: failed('untouched'),
    });
    await expect(run()).rejects.toMatchObject({
      next: { options: [{ run: 'rdc repo migrate shop --to box2' }] },
    });
  });

  it('a killed job left no line: a caller with a clock of its own hears where the app is', async () => {
    hasOwnClock();
    h.ends.set(APP, { error: 'killed', leaves: 'decided' });
    await expect(run()).rejects.toThrow('runs nowhere now');
    expect(warned().join()).toContain('"shop" is stopped on "box1" and on "box2"');
  });

  it('words that begin in the middle of a sentence are left out, and what became of the app is said', async () => {
    const fragment = 'command failed: exit status 1: ). This goes on from here and copies nothing';
    h.ends.set(APP, { error: fragment, stdout: failed('restored') });
    const error = await run().then(
      () => undefined,
      (thrown: Error) => thrown
    );
    expect(error?.message).toContain('is on "box1" again as it was before');
    expect(error?.message).not.toContain('This goes on from here');
  });

  it('a copy that the config does not know is named with its GUID and a way for a person', async () => {
    const stderr = refusal('unknown_family', 'Copies are here', APP, {
      unknown: [{ guid: FORK, name: 'shop:test' }],
    });
    h.ends.set(APP, { error: 'failed', stderr, stdout: failed('untouched') });
    await expect(run()).rejects.toMatchObject({
      next: {
        summary: expect.stringContaining(`shop:test (${FORK})`),
        options: [
          { run: `rdc repo admin orphan adopt ${FORK}@box1 --key-of shop` },
          { run: 'rdc repo migrate shop --to box2' },
        ],
      },
    });
  });
});

describe('something else has the app, or the engine refuses', () => {
  const HELD = {
    ...{ action: 'refuse', jobId: 'j1-abcdef01', function: 'backup_snapshot' },
    ...{ repoGuid: APP, lockClass: 'repo-shared', startedAt: '2026-12-26T13:26:00Z' },
  };
  const overlap = () =>
    new JobOverlapRefusedError([HELD as never], {
      machineName: 'box1',
      params: { repository: 'shop' },
    });
  const SEE = 'rdc job logs j1-abcdef01 -m box1 --follow';
  const WAIT = 'rdc job wait j1-abcdef01 -m box1';
  const AGAIN = 'rdc repo migrate shop --to box2';
  const schedules = () => h.calls.filter(({ fn }) => fn === 'reconcile');
  const commandsOf = (error: unknown) =>
    (error as { next: { options: { run: string }[] } }).next.options.map((one) => one.run);

  it.each([
    ['the first copy', 'first'],
    ['the last copy', 'last'],
  ])('another job at %s: the refusal as it is, and where the app runs', async (_what, at) => {
    withFork();
    h.throws = (params) =>
      (at === 'first') === (params.firstCopyOnly === true) ? overlap() : undefined;
    const error = await run().catch((thrown: unknown) => thrown);
    expect(error).toMatchObject({
      ...{ code: 'BUSY', exitCode: 15, retryable: true, overlaps: [HELD] },
      message: expect.stringMatching(
        /^Refused: a backup of shop has been running on box1.*was not stopped on "box1"/
      ),
    });
    expect(commandsOf(error)).toEqual([SEE, WAIT, AGAIN]);
    expect(h.place).toBe('box1');
    expect(schedules()).toEqual([]);
  });

  it('a fork at its last copy, with the app over there: only then the schedules are written', async () => {
    withFork();
    h.throws = (params) =>
      params.repository === 'shop:test' && !params.firstCopyOnly ? overlap() : undefined;
    await expect(run()).rejects.toMatchObject({ code: 'BUSY' });
    expect(warned().join('\n')).toContain('"shop" is on "box2"');
    expect(schedules()).toHaveLength(2);
  });

  it('control: another coded refusal of a start goes through untouched', async () => {
    const refused = stateMismatch('not here');
    h.throws = () => refused;
    await expect(run()).rejects.toBe(refused);
  });

  const LONG = `No move. ${'What the engine knows of it stands here in full. '.repeat(20)}The last word`;
  const CODES = [
    ...['busy', 'still_open', 'unsettled', 'not_the_copy', 'no_copy_there', 'deleted_apps_there'],
    ...['other_target', 'another_there', 'move_undecided', 'old_disk_aside', 'old_disk_undecided'],
    ...['unknown_family', 'not_released', 'not_as_expected', 'already_aside', 'moved', 'not_found'],
  ];
  it.each(CODES)('`%s`: the whole text of the engine, once, and no schedule', async (code) => {
    withFork();
    const text =
      code === 'busy'
        ? `${LONG}. repository '${APP}': another operation is in progress: renet backup snapshot (process 8, since 2026-12-26T13:30:04Z)`
        : LONG;
    h.ends.set(APP, {
      error: `command failed: exit status 1: ${text.slice(0, 200)}...`,
      stderr: refusal(code, text),
      stdout: JSON.stringify({ migrate_failed: { source: 'untouched', family: familyNow() } }),
    });
    const error = await run().catch((thrown: unknown) => thrown);
    expect((error as Error).message).toBe(text);
    const all = JSON.stringify([(error as Error).message, warned(), { ...(error as object) }]);
    expect(all.split('The last word')).toHaveLength(2);
    expect(error).toMatchObject(
      code === 'busy'
        ? { code: 'BUSY', exitCode: 15, retryable: true }
        : { code: 'STATE_MISMATCH', exitCode: 12 }
    );
    // The two disks are for a person at a terminal, which this run has not.
    const isForPerson = code.startsWith('old_disk_') && isAiAsking();
    const isOther = ['other_target', 'move_undecided'].includes(code);
    const look = 'rdc repo list --machine box2';
    const last = isForPerson || isOther ? 'rdc repo deleted list -m box1' : AGAIN;
    expect(commandsOf(error).at(-1)).toBe(code === 'another_there' ? look : last);
    expect(commandsOf(error).join(' ')).not.toContain('--force');
    expect(schedules()).toEqual([]);
  });
});

describe('the target says no for good, and the app runs nowhere', () => {
  it.each([
    ['not_the_copy', {}, 'rdc repo undelete shop@box1'],
    ['no_copy_there', {}, 'rdc repo undelete shop@box1'],
    ['another_there', {}, 'rdc repo list --machine box2'],
    ['other_target', { movedTo: 'box3' }, 'rdc repo migrate shop --to box3'],
    ['other_target', { movedTo: null }, 'rdc repo deleted list -m box1'],
    ['move_undecided', { movedTo: 'box3' }, 'rdc repo migrate shop --to box3'],
  ])('`%s` %j: one command, and none that is refused again', async (code, more, command) => {
    h.ends.set(APP, {
      error: 'failed',
      stderr: refusal(code, 'the target says no', APP, more),
      stdout: JSON.stringify({ migrate_failed: { source: 'aside', family: [] } }),
      leaves: 'decided',
    });
    const error = (await run().catch((thrown: unknown) => thrown)) as {
      next: { options: { run: string }[] };
      message: string;
    };
    expect(error.message).toMatch(/the target says no\. "shop" runs nowhere now/);
    expect(error.next.options.map((one) => one.run)).toEqual([command]);
  });
});

describe('a step of the move that runs later, from another command', () => {
  const params = {
    repo: 'shop',
    ref: 'shop',
    guid: APP,
    source: 'box1',
    target: 'box2',
    alone: true,
  };
  const late = async (name: 'moveArrived' | 'moveComplete', own = false) => {
    const handler = await resolveStepHandler(name);
    await handler({ params, own, machine: 'box1', jobId: 'j1' } as never);
  };

  it('goes on from what the source says now', async () => {
    h.source.set(APP, 'released');
    await late('moveArrived');
    expect(h.place).toBe('box2');
    await late('moveComplete');
    expect(done(...MOVING)).toEqual(['up shop box2', 'move_confirm shop box1']);
  });

  it('taken back since: nothing is started, and the config stays', async () => {
    await late('moveArrived');
    await expect(late('moveComplete')).rejects.toThrow('box1');
    nothingTouched();
    expect(h.place).toBe('box1');
  });

  it.each(['silent', 'old'] as const)('the source is %s: nothing is started', async (engine) => {
    h.source.set(APP, 'released');
    h.engine.box1 = engine;
    await expect(late('moveArrived')).rejects.toThrow();
    await expect(late('moveComplete')).rejects.toThrow();
    nothingTouched();
    expect(h.place).toBe('box1');
  });

  it('the source does not say where the app is: its words are for a person without limits', async () => {
    h.source.set(APP, 'released');
    h.notSaid = 'bank: /mnt/data is full';
    await expect(late('moveComplete')).rejects.toThrow('bank');
    for (const who of [{ limited: true }, { ai: true }]) {
      Object.assign(h, { ai: false, limited: false, ...who });
      const error = await late('moveComplete').catch((thrown: Error) => thrown);
      expect(String(error)).toMatch(/"box1" does not say where "shop" is: (?!.*bank)/);
    }
    nothingTouched();
    expect(h.place).toBe('box1');
  });

  it('another app has the name by now: neither that one nor this one is touched', async () => {
    h.source.set(APP, 'released');
    params.guid = FORK;
    await expect(late('moveArrived')).rejects.toThrow('shop');
    await expect(late('moveComplete')).rejects.toThrow('shop');
    params.guid = APP;
    expect(h.calls).toEqual([]);
  });
});

describe('the password', () => {
  beforeEach(() => void (h.noPassword = true));

  it('is asked of a person with a reason first, and used for this run alone', async () => {
    Object.assign(h, { person: true, typed: 'right' });
    await run();
    const said = vi.mocked(outputService.info).mock.calls.map(([line]) => String(line));
    expect(said.join()).toContain('is needed for the move: if it fails, "shop" is started again');
    expect(h.source.get(APP)).toBe('started');
    expect(JSON.stringify(h.calls)).not.toContain('right');
  });

  it('nobody to ask: the words of the machine, and nothing has moved', async () => {
    await expect(run()).rejects.toThrow('the password is needed');
    expect(h.source.get(APP)).toBe('here');
  });
});

describe('a family', () => {
  beforeEach(withFork);

  it('is copied first, and then each one goes by itself, the app first', async () => {
    await run();
    expect(done(...MOVING)).toEqual([
      'migrate shop first box1',
      'migrate shop:test first box1',
      'migrate shop box1',
      'up shop box2',
      'move_confirm shop box1',
      'migrate shop:test box1',
      'up shop:test box2',
      'move_confirm shop:test box1',
    ]);
    const families = h.calls
      .filter(({ fn }) => fn === 'repository_migrate')
      .map(({ params }) => params.family);
    expect(new Set(families).size).toBe(1);
    expect(JSON.parse(String(families[0]))).toEqual([
      { guid: APP, name: 'shop' },
      { guid: FORK, name: 'shop:test' },
    ]);
  });

  it('that breaks off names every member with its place and its command, and goes on from there', async () => {
    hasOwnClock();
    h.ends.set(FORK, { error: 'the line broke', leaves: 'decided' });
    await expect(run()).rejects.toThrow('the line broke');
    expect(warned().join('\n')).toContain('"shop" is on "box2"');
    expect(warned().join('\n')).toMatch(
      /"shop:test" is stopped on "box1" and on "box2".*rdc repo migrate shop --to box2/
    );
    expect(h.calls.filter(({ fn }) => fn === 'reconcile').map(({ machine }) => machine)).toEqual([
      'box1',
      'box2',
    ]);
    h.calls = [];
    await run();
    expect(done(...MOVING)).toEqual([
      'move_finish shop:test box1',
      'up shop:test box2',
      'move_confirm shop:test box1',
    ]);
  });

  it('a no of a person moves nothing', async () => {
    h.answer = false;
    await run({ yes: false });
    nothingTouched();
  });

  it('a reason against one member stops all of them before the first copy', async () => {
    h.source.set(FORK, 'deleted');
    await expect(run()).rejects.toThrow('"box1" keeps a deleted disk of "shop:test"');
    nothingTouched();
  });
});
