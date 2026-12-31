/**
 * A stored step that runs later than it was meant to. Each story is the same at its core: a job
 * finished, its step failed or its command died, the person went on, and up to a week later an unrelated rdc command ran the
 * step. The steps are the real ones from the registry; the config, the machines and the keyboard are fakes.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const w = vi.hoisted(() => ({
  repos: {} as Record<string, { repositoryGuid: string; placement?: unknown }>,
  hints: {} as Record<string, unknown>,
  /** The datastores that the config describes. */
  records: {} as Record<string, object>,
  /** Rows of `repository_list` and `datastore_list` by machine; a machine without an entry does not answer. */
  images: {} as Record<string, Record<string, unknown>[]>,
  datastores: {} as Record<string, Record<string, unknown>[]>,
  calls: [] as string[],
  /** The log of the job; undefined when it cannot be read. */
  log: undefined as string | undefined,
  /** What a machine keeps of its deleted ones. */
  kept: [] as object[],
  /** What it says of the one that was asked about: whether that one lives there. */
  lives: false as boolean | null,
  /** The refusal of a machine that compares the datastore itself. */
  refusal: undefined as object | undefined,
  /** What happens while a question is open. */
  meanwhile: () => undefined as unknown,
  configs: {} as Record<string, unknown>,
  agent: false,
  answer: false,
  asked: [] as string[],
  settled: [] as unknown[],
  /** Steps that were claimed on the machine, which cannot be given back. */
  claimed: [] as string[],
  said: [] as string[],
}));

vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getRepository: (ref: string) => Promise.resolve(w.repos[ref]),
    getRepositoryKey: (ref: string) => Promise.resolve(ref),
    getCurrentName: () => 'test',
    getCurrent: () => Promise.resolve({}),
    getLocalConfig: () =>
      Promise.resolve({ machines: { m1: { ip: '10.0.0.1' }, m2: { ip: '10.0.0.2' } } }),
    applyDefaults: () => Promise.resolve({}),
    listRepositories: () =>
      Promise.resolve(Object.entries(w.repos).map(([name, config]) => ({ name, config }))),
    listArchivedRepositories: () => Promise.resolve([]),
    archiveRepository: (name: string, aside: unknown) =>
      Promise.resolve(void w.settled.push(['aside', name, aside])),
    forgetMovedFrom: () => Promise.resolve(),
    setRepositoryPlacement: (ref: string, placement: unknown) => {
      w.repos[ref] = { ...w.repos[ref], placement };
      return Promise.resolve();
    },
  },
}));
vi.mock('../../config/config-datastores.js', async (original) => ({
  ...(await original<object>()),
  listDatastoreState: () => Promise.resolve(w.hints),
  listDatastores: () => Promise.resolve(w.records),
  reposInDatastore: () => Promise.resolve([]),
  childDatastores: () => Promise.resolve([]),
  setDatastoreState: (ref: string, state: unknown) => {
    if (state === undefined) delete w.hints[ref];
    else w.hints[ref] = state;
    return Promise.resolve();
  },
  forgetDatastore: (ref: string) => {
    w.calls.push(`forget ${ref}`);
    return Promise.resolve();
  },
}));
vi.mock('../../../commands/repo-delete-settle.js', () => ({
  isFork: () => false,
  settleConfigEntry: (...args: unknown[]) =>
    Promise.resolve(void w.settled.push(['entry', ...args])),
  settleCloudBackups: (name: string, _config: unknown, purge: boolean) =>
    Promise.resolve(void w.settled.push(['backups', name, purge])),
  settleRepoLicense: () => Promise.resolve(),
}));
vi.mock('../../../adapters/config-file-storage.js', async (original) => ({
  ...(await original<object>()),
  configFileStorage: {
    list: () => Promise.resolve(['test', ...Object.keys(w.configs)]),
    load: (name: string) =>
      w.configs[name] ? Promise.resolve(w.configs[name]) : Promise.reject(new Error('sealed')),
  },
}));
interface Asked {
  functionName: string;
  machineName: string;
  params?: { datastore_id?: string };
}

const answered = (rows: unknown[] | undefined, stdout: (rows: unknown[]) => string) =>
  rows
    ? { success: true, exitCode: 0, stdout: stdout(rows) }
    : { success: false, exitCode: 1, error: 'unreachable' };

/** The machines. */
function answerOf({ functionName: fn, machineName: machine, params }: Asked) {
  const list = { repository_list: w.images, datastore_list: w.datastores }[fn];
  if (list) return answered(list[machine], JSON.stringify);
  if (fn === 'repository_deleted_list') {
    return answered([{ deleted: w.kept, error: null, lives: w.lives }], ([all]) =>
      JSON.stringify(all)
    );
  }
  const refused = fn === 'datastore_delete' ? w.refusal : undefined;
  w.calls.push(`${fn}@${machine}${params?.datastore_id ? ` ${params.datastore_id}` : ''}`);
  if (refused) return { success: false, exitCode: 1, stderr: JSON.stringify(refused) };
  return { success: true, exitCode: 0, stdout: '' };
}
const execute = (asked: Asked) => Promise.resolve(answerOf(asked));
vi.mock('../../executor/executor-factory.js', () => ({
  isBackgroundRequested: () => false,
  getExecutor: () => ({ execute }),
}));
vi.mock('../../backup/repo-change-hook.js', () => ({
  reconcileBackupSchedules: () => Promise.resolve(),
}));
vi.mock('../../repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: () => Promise.resolve(),
}));
vi.mock('../../repo-migrate-license.js', () => ({
  ensureTargetRepoLicense: () => Promise.resolve(),
}));
vi.mock('../../../utils/repo-executor.js', () => ({
  recordedDatastoreMount: () => Promise.resolve(undefined),
}));
vi.mock('../../../utils/agent-guard.js', async (original) => ({
  ...(await original<object>()),
  isAgentEnvironment: () => w.agent,
}));
const yes = vi.hoisted(() => ({ given: false }));
vi.mock('../../core/request-context.js', async (original) => ({
  ...(await original<object>()),
  yesGiven: () => yes.given,
}));
vi.mock('../../../utils/prompt.js', () => ({
  askConfirm: (question: string) => {
    w.asked.push(question);
    w.meanwhile();
    return Promise.resolve(w.answer);
  },
}));

const { runCommandJob, setCommandJobDeps } = await import('../command-job.js');
const { runTicketSteps } = await import('../run-job.js');
const { runJobGroup } = await import('../job-group.js');
const { observeTerminalPoll } = await import('../executor-observation.js');
const { createOutputState, runInRequestContext } = await import('../../core/request-context.js');
const { listStepNames, planStep, resolveStepHandler, toTicketSteps } = await import('../steps.js');
const { TicketStore } = await import('../ticket-store.js');
const { outputService } = await import('../../core/output.js');
const { setOutputFormat } = await import('../../../utils/errors.js');

const COPIED = '2026-12-24T10:00:00.400Z';
const RESULT = '{"migrate_result":{"phases":[],"downtimeMs":1,"x":1}}';

let dir: string;
let store: InstanceType<typeof TicketStore>;
const terminal = { in: process.stdin.isTTY, out: process.stdout.isTTY };

const deps = () => ({
  observer: { configName: 'test' },
  warn: (line: string) => void w.said.push(line),
  claim: ({ steps }: { steps: string[] }) => {
    w.claimed.push(...steps);
    return Promise.resolve(steps.map((name) => ({ name, result: 'claimed' as const })));
  },
});

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'step-guards-'));
  store = new TicketStore('test', dir);
  Object.assign(w, {
    repos: { shop: { repositoryGuid: 'g1', placement: { machine: 'm1' } } },
    hints: { pool: { attachedTo: 'm1' } },
    records: {},
    images: { m1: [] },
    datastores: { m1: [{ name: 'pool', datastoreId: 'd1', state: 'detached' }] },
    ...{ calls: [], claimed: [], asked: [], settled: [], said: [] },
    ...{
      agent: false,
      answer: true,
      configs: {},
      log: RESULT,
      kept: [],
      lives: false,
      refusal: undefined,
    },
    meanwhile: () => undefined,
  });
  outputService.setQuiet(false);
  yes.given = false;
  setOutputFormat('table');
  keyboard(true);
  for (const level of ['info', 'success', 'warn'] as const) {
    vi.spyOn(outputService, level).mockImplementation((line) => void w.said.push(String(line)));
  }
});
afterEach(() => {
  setCommandJobDeps();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
  keyboard(terminal.in, terminal.out);
  process.exitCode = 0;
});

function keyboard(input: boolean, output = input): void {
  process.stdin.isTTY = input;
  process.stdout.isTTY = output;
}

const CUTOVER = { name: 'cutover_complete', duration_ms: 1 };

type Plan = [string, Record<string, unknown>][];

/** The command: its job succeeds. With `away` it is over before the job is, so its steps stay on the ticket. */
async function command(
  plan: Plan,
  away = false,
  end: { state: 'succeeded' | 'failed' | 'cancelled'; marker: boolean } = {
    state: 'succeeded',
    marker: true,
  }
): Promise<void> {
  const ok = end.state === 'succeeded';
  const over = {
    state: end.state,
    stdout: w.log,
    finishedAt: COPIED,
    steps: end.marker ? [CUTOVER] : [],
  };
  const answer = away ? { state: 'running' as const, stdout: '' } : over;
  setCommandJobDeps({
    executor: () => ({
      execute: () =>
        Promise.resolve({
          success: ok,
          exitCode: ok ? 0 : 1,
          durationMs: 1,
          jobId: 'j1',
          ...answer,
        }),
    }),
    store: () => store,
    stepDeps: () => Promise.resolve(deps()),
  });
  await runCommandJob(
    'verb',
    { functionName: 'f', machineName: 'm1', params: {} },
    plan.map(([name, params]) => planStep(name, params))
  );
}

/** Days later, an rdc command that has nothing to do with it finds the ticket. */
async function later(
  state: 'succeeded' | 'failed' | 'cancelled' = 'succeeded',
  markers: string[] = [CUTOVER.name]
): Promise<void> {
  const [ticket] = store.tickets();
  // It has not seen the job, so it reads the log when a step needs it.
  const readLog = () =>
    Promise.resolve(w.log === undefined ? undefined : { markers, output: w.log });
  await runTicketSteps(store, ticket, { state, finishedAt: COPIED }, { ...deps(), readLog });
}

/** The same with a ticket that an older rdc wrote: it names nothing but names. */
async function laterFromOldRdc(plan: Plan): Promise<void> {
  store.append('starting', 'old', {
    machine: 'm1',
    config: 'test',
    steps: toTicketSteps(plan.map(([name, params]) => planStep(name, params))),
  });
  store.append('started', 'old', { jobId: 'j0' });
  await later();
}

const said = () => w.said.join('\n');
const pending = () => {
  const [{ steps, stepsDone }] = store.tickets();
  return steps.map((step) => step.name).filter((name) => !stepsDone.includes(name));
};

/** Everything that must be true for a question at all, taken away one by one. */
const NOBODY_THERE: [string, () => void][] = [
  ['no terminal', () => keyboard(false)],
  ['output to a file', () => keyboard(true, false)],
  ['-o json', () => setOutputFormat('json')],
  ['--quiet', () => outputService.setQuiet(true)],
  ['an AI agent', () => void (w.agent = true)],
  ['--yes, which answers another question', () => void (yes.given = true)],
];

describe('repo delete: its job deleted the repository, its step did not run', () => {
  const PLAN: Plan = [
    ['settleRepoDelete', { repo: 'shop', machine: 'm1', archiveConfig: true, purgeBackups: true }],
  ];
  const COMMAND = 'rdc repo delete shop:latest --archive-config --purge-backups';

  it('a new repository of the same name keeps its config entry and its cloud backups', async () => {
    await command(PLAN, true);
    w.repos.shop = { repositoryGuid: 'g2', placement: { machine: 'm1' } };
    await later();
    expect(w.settled).toEqual([]);
    expect(w.asked).toEqual([]);
    expect(said()).toContain('is another repository now');
    // The command would delete the new one and its backups.
    expect(said()).not.toContain('rdc repo delete');
    expect(said()).toContain('rdc backup purge --lineage g1');
    expect(store.tickets()[0].stepsDone).toEqual(['settleRepoDelete-guarded']); // said once, not every fifteen minutes
  });

  it.each([
    [
      'restored on its machine',
      () => void (w.images.m1 = [{ name: 'g1' }]),
      'exists on "m1" again',
    ],
    ['moved', () => void (w.repos.shop.placement = { machine: 'm2' }), 'or has moved'],
    ['on a machine that does not answer', () => void delete w.images.m1, 'does not say'],
  ])('the same repository, %s: nothing is touched', async (_name, change, reason) => {
    await command(PLAN, true);
    change();
    await later();
    expect(w.settled).toEqual([]);
    expect(said()).toContain(reason);
  });

  it('an empty list from a machine that has others in the config says nothing: it stays open', async () => {
    w.repos.blog = { repositoryGuid: 'g5', placement: { machine: 'm1' } };
    await command(PLAN, true);
    await later();
    expect([w.asked, w.claimed, w.settled]).toEqual([[], [], []]);
    expect(pending()).toEqual(['settleRepoDelete-guarded']);
    expect(said()).toContain('does not say whether the repository exists again');
    // With one of the others in it the list was read, and with none in the config an empty one is right.
    w.images.m1 = [{ name: 'g5' }];
    await later();
    expect(w.asked).toHaveLength(1);
  });

  it('the answer of the delete is lost, and the machine keeps the disk: its key and its backups stay', async () => {
    w.log = undefined;
    const until = '2027-01-01T20:15:00Z';
    w.kept = [{ guid: 'g1', datastore: WK_DATASTORE_PATH, until, earliestEnd: null }];
    await command(
      [['settleRepoDelete', { repo: 'shop', machine: 'm1', purgeBackups: true }]],
      true
    );
    await later();
    expect(w.settled).toContainEqual(['aside', 'shop', expect.objectContaining({ asideOn: 'm1' })]);
    expect(w.settled).toContainEqual(['backups', 'shop', false]);
    expect(w.settled.filter((one) => (one as unknown[])[0] === 'entry')).toEqual([]);
  });

  it.each([[true], [null]])(
    'the answer of the delete is lost, and the machine says of it "lives: %s": nothing is settled',
    async (lives) => {
      Object.assign(w, { log: undefined, lives });
      await command(
        [['settleRepoDelete', { repo: 'shop', machine: 'm1', purgeBackups: true }]],
        true
      );
      await later();
      expect(w.settled).toEqual([]);
      expect(said()).toContain(lives ? 'has it in its place' : 'it did not say');
    }
  );

  it('one that was to go at once: the command to repeat says so, with its machine', async () => {
    const now: Plan = [[PLAN[0][0], { ...PLAN[0][1], now: true }]];
    w.answer = false;
    await command(now, true);
    await later();
    expect(said()).toContain(
      'rdc repo delete shop:latest@m1 --now --archive-config --purge-backups'
    );
  });

  it('one that was to go at once: an AI hears that the step waits, and gets no command for it', async () => {
    w.agent = true;
    await command([[PLAN[0][0], { ...PLAN[0][1], now: true }]], true);
    await later();
    expect(said()).toContain('cloud backups of the deleted repository "shop"');
    expect(said()).not.toContain('rdc repo delete');
  });

  it('nobody there, or a silent machine: it stays open, unclaimed, and a person settles it later', async () => {
    await command(PLAN, true);
    keyboard(false);
    await later();
    delete w.images.m1;
    keyboard(true);
    await later();
    expect([w.claimed, w.settled]).toEqual([[], []]);
    expect(pending()).toEqual(['settleRepoDelete-guarded']);
    expect(said()).toContain('Try it again with: rdc job wait j1');
    w.images.m1 = [];
    await later();
    expect(w.settled).toContainEqual(['backups', 'shop', true]);
    expect(pending()).toEqual([]);
  });

  it('unchanged: a person at a terminal is asked, and the question names what goes', async () => {
    await command(PLAN, true);
    await later();
    expect(w.asked).toHaveLength(1);
    expect(w.asked[0]).toMatch(/"shop" \(g1\).*"m1".*DELETE ITS CLOUD BACKUPS FOR GOOD/);
    expect(w.settled).toContainEqual(['backups', 'shop', true]);
  });

  it.each([
    ['the name goes to another repository', () => void (w.repos.shop = { repositoryGuid: 'g2' })],
    ['it is restored on its machine', () => void (w.images.m1 = [{ name: 'g1' }])],
  ])('while the question is open, %s: nothing is touched', async (_name, change) => {
    await command(PLAN, true);
    w.meanwhile = change;
    await later();
    expect(w.asked).toHaveLength(1);
    expect(w.settled).toEqual([]);
  });

  it('unchanged, and the person says no', async () => {
    w.answer = false;
    await command(PLAN, true);
    await later();
    expect(w.settled).toEqual([]);
    expect(said()).toContain(COMMAND);
  });

  describe.each([
    ['of a cluster', { kube: { cluster: 'c1' } }, /it belongs to cluster "c1"/],
    ['that the config has no record of', {}, /the config has no record of datastore "kube"/],
  ])('on a datastore %s, which no machine will ever answer for', (_name, records, why) => {
    beforeEach(async () => {
      Object.assign(w, { records, images: {} });
      w.repos.shop.placement = { datastore: 'kube' };
      await command(PLAN, true);
    });

    it('a person is asked, and the question says what rdc cannot see, and why', async () => {
      await later();
      expect(w.asked).toEqual([
        expect.stringMatching(/RDC CANNOT SEE WHETHER IT EXISTS AGAIN.*DELETE ITS CLOUD BACKUPS/),
      ]);
      expect(w.asked[0]).toMatch(why);
      expect(w.settled).toContainEqual(['backups', 'shop', true]);
      expect(pending()).toEqual([]);
    });

    it('the person says no: settled, and nothing went', async () => {
      w.answer = false;
      await later();
      expect([w.settled, pending()]).toEqual([[], []]);
    });

    it('nobody there: it stays open for a person', async () => {
      keyboard(false);
      await later();
      expect([w.asked, w.claimed, w.settled]).toEqual([[], [], []]);
      expect(pending()).toEqual(['settleRepoDelete-guarded']);
      expect(said()).toContain('A person finishes it at a terminal with: rdc job wait j1');
    });
  });

  it.each(NOBODY_THERE)(
    'unchanged, with %s: nobody is asked, nothing is done',
    async (_name, away) => {
      away();
      await command(PLAN, true);
      await later();
      expect(w.asked).toEqual([]);
      expect(w.settled).toEqual([]);
      expect(said()).toContain(COMMAND);
    }
  );

  it('a ticket from an older rdc cannot tell what was meant', async () => {
    await laterFromOldRdc(PLAN);
    expect([w.settled, w.asked]).toEqual([[], []]);
    expect(said()).toContain('older rdc');
    expect(said()).not.toContain('rdc repo delete');
  });

  it('control: the waiting command settles it without a question', async () => {
    keyboard(false);
    await command(PLAN);
    expect(w.settled).toContainEqual(['backups', 'shop', true]);
    expect(w.asked).toEqual([]);
  });
});

describe('datastore delete: its job detached the datastore, its step did not run', () => {
  const PLAN: Plan = [
    ['setDatastoreState', { datastore: 'pool' }],
    ['deleteDatastoreTail', { datastore: 'pool' }],
  ];
  const COMMANDS = 'rdc datastore attach pool --to m1, and then rdc datastore delete pool';
  const untouched = () => expect(w.calls).toEqual([]);

  it('used again and detached again: it is not deleted', async () => {
    await command(PLAN, true);
    w.hints.pool = { lastHolder: 'm1' };
    await later();
    untouched();
    expect(w.asked).toEqual([]);
    expect(w.hints.pool).toEqual({ lastHolder: 'm1' });
    expect(said()).toContain('has been used since');
    expect(said()).not.toContain('rdc datastore delete');
  });

  it.each([
    ['attached again', { state: 'attached' }, 'is attached again'],
    ['another datastore of that name', { datastoreId: 'd2' }, 'is another datastore now'],
  ])('%s: it is not deleted, and no command is given that would', async (_name, row, reason) => {
    await command(PLAN, true);
    Object.assign(w.datastores.m1[0], row);
    await later();
    untouched();
    expect(said()).toContain(reason);
    expect(said()).not.toContain('rdc datastore delete');
  });

  it('a datastore without an id cannot be told from a new one of its name', async () => {
    w.datastores.m1 = [{ name: 'pool', backend: 'local', state: 'detached' }];
    await command(PLAN, true);
    await later();
    untouched();
    expect(w.asked).toEqual([]);
    expect(said()).toContain('from before datastores had an id');
  });

  it.each([
    [
      'has a repository on it',
      { resources: { repositories: { web: { placement: { datastore: 'pool' } } } } },
      'config "work" has repositories on a datastore "pool"',
    ],
    ['cannot be read', undefined, 'config "work" cannot be read'],
  ])('another config %s: it is not deleted', async (_name, config, reason) => {
    w.configs = { work: config };
    await command(PLAN, true);
    await later();
    untouched();
    expect(said()).toContain(reason);
  });

  it('unchanged: a person at a terminal is asked first', async () => {
    await command(PLAN, true);
    await later();
    expect(w.asked[0]).toMatch(/"pool".*d1.*DELETE IT FOR GOOD/);
    // This ticket carries no list, and nobody calls the datastore empty for that.
    expect(w.asked[0]).toContain('Nobody wrote down what is in it. It may hold apps and forks.');
    expect(w.calls).toEqual(['datastore_delete@m1 d1', 'forget pool']);
  });

  it('the question names what the machine listed right before the detach', async () => {
    const holds = JSON.stringify({ names: ['shop', 'shop:test'], more: 3 });
    await command([PLAN[0], ['deleteDatastoreTail', { datastore: 'pool', holds }]], true);
    await later();
    expect(w.asked[0]).toContain(
      'The list of the machine from right before the detach: It holds shop, shop:test and 3 more. Their backups in the cloud stay.'
    );
  });

  it.each(NOBODY_THERE)('unchanged, with %s: nothing is done', async (_name, away) => {
    away();
    await command(PLAN, true);
    await later();
    untouched();
    expect(said()).toContain(COMMANDS);
  });

  it('a ticket from an older rdc cannot tell what was meant, and leaves the record alone too', async () => {
    await laterFromOldRdc(PLAN);
    untouched();
    expect(w.asked).toEqual([]);
    expect(w.hints.pool).toEqual({ attachedTo: 'm1' });
  });

  it.each([['d2'], [null]])(
    'the machine finds another one (%s) under its lock: said once, settled, and the record stays',
    async (datastoreId) => {
      const message = 'words of renet';
      w.refusal = { code: 'not_as_expected', message, name: 'pool', datastoreId };
      await command(PLAN);
      expect(w.calls).toEqual(['datastore_delete@m1 d1']);
      expect(said()).toContain('is not the one that was to be deleted');
      expect(said()).not.toContain('not_as_expected');
      expect(pending()).toEqual([]);
      expect(process.exitCode).toBe(1);
    }
  );

  it('any other failure of the delete is a failed step, and the record stays', async () => {
    w.refusal = { code: 'busy', message: 'words of renet', name: 'pool', datastoreId: 'd1' };
    await command(PLAN);
    expect(w.calls).toEqual(['datastore_delete@m1 d1']);
    expect(said()).toContain('The delete of the datastore failed on m1');
  });

  it('control: the waiting command deletes it, and compares the id right before', async () => {
    await command(PLAN);
    expect(w.calls).toEqual(['datastore_delete@m1 d1', 'forget pool']);
    expect(w.asked).toEqual([]);

    w.calls = [];
    const rows = w.datastores;
    let looks = 0;
    w.datastores = new Proxy(rows, {
      get: (all, machine: string) =>
        ++looks > 1 ? [{ name: 'pool', datastoreId: 'd2', state: 'detached' }] : all[machine],
    });
    await command(PLAN);
    untouched();
    expect(process.exitCode).toBe(1);
  });
});

describe('repo migrate: a ticket of an older rdc, whose move ended in a delete of the source', () => {
  const PLAN: Plan = [
    ['migratePlacement', { repo: 'shop', machine: 'm2' }],
    ['migrateComplete', { repo: 'shop', ref: 'shop', source: 'm1', target: 'm2', skipDns: true }],
  ];
  const nothing = () => {
    expect(w.repos.shop.placement).toEqual({ machine: 'm1' });
    expect([w.calls, w.asked, pending()]).toEqual([[], [], []]);
    expect(said()).toMatch(/new place of repository "shop".*older rdc.*rdc repo status shop/);
    expect(said()).toMatch(/start of the migrated repository "shop" on "m2".*rdc repo up shop/);
  };

  it.each([
    ['is stopped', () => void (w.images.m1 = [{ name: 'g1', mounted: false }])],
    ['runs again', () => void (w.images.m1 = [{ name: 'g1', mounted: true }])],
    ['is gone', () => void (w.images.m1 = [])],
    ['cannot be seen', () => void delete w.images.m1],
  ])('the source %s: nothing is moved, started or deleted, and nobody is asked', async (_, set) => {
    set();
    await command(PLAN, true);
    await later();
    nothing();
  });

  it('nor by the command that waits for it, nor from a ticket without a note of what was meant', async () => {
    await command(PLAN);
    nothing();
    await laterFromOldRdc(PLAN);
    expect([w.calls, w.asked]).toEqual([[], []]);
  });
});

describe('a served command whose client goes on waiting by polls', () => {
  const PLAN: Plan = [['settleRepoDelete', { repo: 'shop', machine: 'm1', purgeBackups: true }]];
  const served = () =>
    runInRequestContext(
      { output: createOutputState(), onEvent: () => undefined, caller: 'token-ann' } as never,
      () => command(PLAN, true)
    );
  const poll = (finishedAt: Date, caller?: string) =>
    observeTerminalPoll(
      'j1',
      { state: 'succeeded', finishedAt: finishedAt.toISOString(), ...(caller ? { caller } : {}) },
      { store: () => store, stepDeps: () => Promise.resolve(deps()) }
    );

  it('the poll that sees the end is still that command', async () => {
    await served();
    await poll(new Date(), 'token-ann');
    expect(w.settled).toContainEqual(['backups', 'shop', true]);
    expect(w.asked).toEqual([]);
  });

  it.each([
    ['a client that comes back an hour later', served, 60, 'token-ann'],
    ['a poll in another process', () => command(PLAN, true), 0, 'token-ann'],
    ['somebody else who may read the log', served, 0, 'token-bob'],
    ['a poll that nobody has signed', served, 0, undefined],
  ])('%s is not', async (_name, start, minutes, caller) => {
    keyboard(false);
    await start();
    await poll(new Date(Date.now() - minutes * 60_000), caller);
    expect(w.settled).toEqual([]);
    expect(said()).toContain('rdc repo delete shop:latest --purge-backups');
  });
});

it('a job group runs its own steps through their guards', async () => {
  const members = [{ machineName: 'm1', functionName: 'f', params: {} }];
  const step = planStep('settleRepoDelete', { repo: 'shop', machine: 'm1' });
  await command([], true); // installs the fake executor: a job that is handed back running
  await runJobGroup('verb', members, { success: [step] });
  w.repos.shop = { repositoryGuid: 'g2', placement: { machine: 'm1' } };
  const ticket = store.tickets().find((one) => one.steps.length > 0);
  if (!ticket) throw new Error('no ticket carries the group');
  await runTicketSteps(store, ticket, { state: 'succeeded' }, deps());
  expect(w.settled).toEqual([]);
  expect(said()).toMatch(/nothing was done about the config entry.*is another repository now/);
});

it('the runner tells a step that somebody has tried it before', async () => {
  const claim = ({ steps }: { steps: string[] }) =>
    Promise.resolve(steps.map((name) => ({ name, result: 'reclaimed' as const })));
  await command([['forkUp', { repo: 'shop' }]], true);
  const [ticket] = store.tickets();
  await runTicketSteps(store, ticket, { state: 'succeeded' }, { ...deps(), claim });
  expect(w.calls).toEqual([]);
  expect(said()).toContain('was tried before');
});

it('control: every guarded step of this file is in the registry', async () => {
  for (const name of ['settleRepoDelete', 'deleteDatastoreTail', 'migrateComplete']) {
    await expect(resolveStepHandler(name)).resolves.toBeTypeOf('function');
  }
});

it('an older rdc does not know the guarded steps of a new ticket, so it runs none of them', async () => {
  await command([['settleRepoDelete', { repo: 'shop', machine: 'm1' }]], true);
  const [ticket] = store.tickets();
  expect(ticket.steps.map((step) => step.name)).toEqual(['settleRepoDelete-guarded']);
  // Its registry is ours without the suffix, and it looks the stored name up as it is.
  expect(listStepNames()).not.toContain('settleRepoDelete-guarded');
});
