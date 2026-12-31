/**
 * migrate routing tests (design: derived-routing repair family, defect 1 / R1).
 *
 * The load-bearing assertion is RED-FIRST: after a successful `repo migrate
 * <name> --to <target>`, resolving the same ref must route to the TARGET. On the
 * pre-R1 code migrate never rewrote placement, so resolveMachine kept yielding
 * the SOURCE, the silent wrong-host redeploy bug, captured here in one assert.
 *
 * migrateRepo's collaborators are mocked (executor scripted green, config writes
 * tracked in-memory); the routing assertion runs the REAL resolveMachine over a
 * PlacementView built from the placement migrate wrote.
 */

import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MovingMachines } from '../../commands/__tests__/moving-machines.js';
import type { PlacementView } from '../addressing/resolve-machine.js';
import { resolveMachine } from '../addressing/resolve-machine.js';

/** Shared, hoisted so the vi.mock factories can close over it. */
const h = vi.hoisted(() => ({
  GUID: '11111111-1111-4111-8111-111111111111',
  /** Placement migrate wrote via configService.setRepositoryPlacement, if any. */
  written: undefined as { machine: string } | undefined,
  /** renet function name -> whether execute() should report failure. */
  failOn: null as string | null,
  /** The two machines, which know how far the move is. */
  machines: undefined as MovingMachines | undefined,
  marks: [] as object[],
  credential: 'key' as string | undefined,
  /** What the target says when it is asked for its deleted ones, when that is not nothing. */
  deleted: undefined as object | string | undefined,
  /** The disk is open on the target. */
  isOpenThere: false,
  /** One refusal for each start that fails first. */
  upFails: [] as string[],
  recorded: [] as [string, number][],
  networkId: undefined as number | undefined,
  answer: true,
  questions: [] as string[],
  /** Target-licence installs and executor calls, in the order they ran. */
  order: [] as string[],
  /** When set, the target-licence install throws this. */
  licenseError: null as Error | null,
  targetRefusal: null as Error | null,
  contactRefusal: null as Error | null,
  /** What the source job measured, and the output format. */
  measured: undefined as object | undefined,
  format: 'table',
}));

vi.mock('../repo-migrate-license.js', () => ({
  assertTargetTakesRepo: vi.fn((to: string, guid: string) => {
    h.order.push(`asked:${guid}@${to}`);
    return h.targetRefusal ? Promise.reject(h.targetRefusal) : Promise.resolve();
  }),
  ensureTargetRepoLicense: vi.fn((repoKey: string, to: string) => {
    h.order.push(`license:${repoKey}@${to}`);
    return h.licenseError ? Promise.reject(h.licenseError) : Promise.resolve();
  }),
}));

vi.mock('../config/network-id-discovery.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../config/network-id-discovery.js')>()),
  ensureRepositoryNetworkId: vi.fn().mockResolvedValue(1),
  // As the real one: a refused number is replaced by a free one, recorded, and the start runs once more.
  rerunAfterNetworkIdConflict: (input: {
    failed: { stderr?: string };
    repoKey: string;
    rerun: (id: number) => Promise<unknown>;
  }) => {
    if (!input.failed.stderr?.includes('network_id_in_use')) return Promise.resolve(undefined);
    h.recorded.push([input.repoKey, 11776]);
    return input.rerun(11776);
  },
}));
vi.mock('../config/config-resources.js', () => ({
  configService: {
    // undefined config => the R2 family guard is skipped (the fixture family is
    // supplied to resolveMachine directly, not through this service).
    getCurrent: vi.fn().mockResolvedValue(null),
    getRepository: vi.fn((key: string) =>
      Promise.resolve({
        repositoryGuid: guidOf(key),
        ...(h.written && { placement: h.written }),
        credential: h.credential,
        networkId: h.networkId,
      })
    ),
    listArchivedRepositories: vi.fn(() => Promise.resolve([])),
    listRepositories: vi.fn(() => Promise.resolve([])),
    setArchivedAside: vi.fn((news: object[]) => Promise.resolve(void h.marks.push(...news))),
    getLocalConfig: vi.fn().mockResolvedValue({ machines: { m1: {}, m2: {} } }),
    forgetMovedFrom: () => Promise.resolve(),
    setRepositoryPlacement: vi.fn((_family: string, placement: { machine: string }) => {
      h.written = placement;
      return Promise.resolve();
    }),
  },
}));

type Req = { functionName: string; machineName?: string; params?: Record<string, unknown> };
const okWith = (value: unknown) => ({ success: true, stdout: JSON.stringify(value) });
const no = (stderr: string) => ({ success: false, stderr });
const DELETED: Record<string, object> = {
  unknown: { success: false, error: 'unknown function: repository_deleted_list' },
  away: { success: false, error: 'no route to host' },
};

const FORK = '22222222-2222-4222-8222-222222222222';
/** A step of a move names the repository by its GUID, others by its name. */
const guidOf = (ref: string) => (ref === FORK || ref.endsWith(':test') ? FORK : h.GUID);

/** The answer of a call that a test has something to say about; undefined falls through to the plain ones. */
function special({ functionName, machineName }: Req): object | undefined {
  if (functionName === 'repository_deleted_list' && machineName === 'm2') {
    return typeof h.deleted === 'string' ? DELETED[h.deleted] : h.deleted && okWith(h.deleted);
  }
  if (h.isOpenThere && functionName === 'repository_list' && machineName === 'm2') {
    return okWith([{ name: h.GUID, mounted: true }]);
  }
  const stderr = functionName === 'repository_up' ? h.upFails.shift() : undefined;
  return stderr === undefined ? undefined : no(stderr);
}

/** The scripted answer of one executor call. */
function scriptedResult(req: Req) {
  h.order.push(`${req.functionName}@${req.machineName ?? ''}`);
  const answer = special(req);
  if (answer) return answer;
  if (h.failOn && req.functionName === h.failOn) {
    return { success: false, error: 'scripted failure' };
  }
  const stdout = h.machines?.answer(req, h.measured);
  // The source job (PLAN-detached-jobs J4) ends with the cutover marker the placement rewrite waits on.
  if (stdout !== undefined) {
    return { success: true, stdout, steps: [{ name: 'cutover_complete', duration_ms: 1 }] };
  }
  // repository_list (assertNotMountedOnTarget) needs parseable stdout.
  return { success: true, stdout: '[]' };
}

vi.mock('../executor/executor-factory.js', () => ({
  isBackgroundRequested: () => false,
  getExecutor: () => ({
    execute: vi.fn(
      (req: { functionName: string; machineName?: string; params?: Record<string, unknown> }) =>
        Promise.resolve(scriptedResult(req))
    ),
  }),
}));

vi.mock('../../utils/prompt.js', () => ({
  askConfirm: (question: string) => {
    h.questions.push(question);
    return Promise.resolve(h.answer);
  },
}));
vi.mock('../../utils/agent-guard.js', async (orig) => ({
  ...(await orig<object>()),
  isAgentEnvironment: () => false,
}));
vi.mock('../../utils/spinner.js', () => ({
  // Run the wrapped work; drop the spinner chrome.
  withSpinner: (_label: string, fn: () => Promise<unknown>) => fn(),
}));

vi.mock('../repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../commands/repo-backup.js', () => ({
  autoProvisionTarget: vi.fn(() => {
    h.order.push('provision');
    return Promise.resolve();
  }),
  confirmContactOfNewTarget: vi.fn((to: string) => {
    h.order.push(`contact:${to}`);
    return h.contactRefusal ? Promise.reject(h.contactRefusal) : Promise.resolve();
  }),
  buildPushParams: () => ({ params: {} }),
}));

vi.mock('../../commands/repo-batch-utils.js', () => ({
  postRepoUpTasks: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../utils/remote-resolve.js', () => ({
  resolveRemoteName: (name: string) => Promise.resolve({ type: 'machine', name }),
}));

vi.mock('../../utils/command-policy.js', () => ({
  enforceResolvedTarget: vi.fn().mockResolvedValue(undefined),
  CMD: { REPO_PUSH: 'repo push' },
}));

vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: vi.fn().mockResolvedValue({ name: 'shop', repoKey: 'shop', machineName: 'm1' }),
}));

vi.mock('../core/output.js', () => ({
  outputService: {
    ...{ info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn() },
    print: vi.fn(),
  },
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<object>()),
  getOutputFormat: () => h.format,
}));

import { migrateRepo } from '../../commands/repo-migrate.js';
import { ValidationError } from '../../utils/errors.js';
import { resolveRepoRef } from '../../utils/repo-target.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';

/** Stand up a family record for the R2 guards (which read configService.getCurrent). */
function familyConfig(grand: string, tags: string[]): void {
  vi.mocked(configService.getCurrent).mockResolvedValue({
    resources: {
      repositories: {
        shop: {
          grand,
          tags: Object.fromEntries(tags.map((tg) => [tg, { repositoryGuid: h.GUID }])),
        },
      },
    },
  } as never);
}

/** The app with a fork of it. */
function withFork(): void {
  const tags = {
    main: { repositoryGuid: h.GUID },
    test: { repositoryGuid: FORK, parentGuid: h.GUID, grandGuid: h.GUID },
  };
  const config = { resources: { repositories: { shop: { grand: 'main', tags } } } };
  vi.mocked(configService.getCurrent).mockResolvedValue(config as never);
}

/** Build a PlacementView whose sole family carries `placement`. */
function viewWith(placement: { machine: string }): PlacementView {
  return {
    families: {
      shop: { grand: 'main', tags: { main: { repositoryGuid: h.GUID } }, placement },
    },
    datastores: {},
    stateDatastores: {},
    machines: { m1: { ip: '10.0.0.1', user: 'root' }, m2: { ip: '10.0.0.2', user: 'root' } },
  };
}

beforeEach(() => {
  h.written = undefined;
  h.failOn = null;
  h.machines = new MovingMachines('m1', guidOf);
  Object.assign(h, { marks: [], credential: 'key', deleted: undefined });
  Object.assign(h, {
    upFails: [],
    recorded: [],
    networkId: undefined,
    answer: true,
    questions: [],
  });
  h.order = [];
  h.licenseError = null;
  h.targetRefusal = null;
  h.contactRefusal = null;
  Object.assign(h, { measured: undefined, format: 'table', isOpenThere: false });
  // Re-establish defaults each test: clearAllMocks() wipes call history but NOT implementations, so a per-test getCurrent/resolveRepoRef override would leak.
  vi.mocked(configService.getCurrent).mockResolvedValue(null);
  vi.mocked(resolveRepoRef).mockResolvedValue({
    name: 'shop',
    repoKey: 'shop',
    machineName: 'm1',
    tag: 'main',
  });
});

afterEach(() => vi.clearAllMocks());

describe('repo migrate — placement rewrite (R1)', () => {
  it('routes the ref to the TARGET machine after a successful migrate', async () => {
    await migrateRepo('shop', { to: 'm2' });

    // The declaration migrate left behind is what resolveMachine reads. Before R1 nothing was written, so this falls back to the source and FAILS.
    const declared = h.written ?? { machine: 'm1' };
    const resolved = await resolveMachine('shop', viewWith(declared));
    expect(resolved.machine).toBe('m2');
  });

  it('leaves placement on the SOURCE when the source job fails (pre-cutover)', async () => {
    h.failOn = 'repository_migrate';
    await expect(migrateRepo('shop', { to: 'm2' })).rejects.toThrow();

    const declared = h.written ?? { machine: 'm1' };
    const resolved = await resolveMachine('shop', viewWith(declared));
    expect(resolved.machine).toBe('m1');
  });

  it('rewrites placement to the target BEFORE phase 3, so a phase-3 failure keeps it there', async () => {
    h.failOn = 'repository_up';
    await expect(migrateRepo('shop', { to: 'm2' })).rejects.toThrow();
    // The rewrite happened at end of phase 2, so recovery lands on the target.
    expect(h.written).toEqual({ machine: 'm2' });
  });
});

describe('repo migrate to a machine where the disk is open', () => {
  it('names the copy there in its advice, and touches neither', async () => {
    h.isOpenThere = true;
    await expect(migrateRepo('shop', { to: 'm2' })).rejects.toThrow(
      /Run first: rdc repo down shop(:\w+)?@m2 --unmount$/
    );
    expect(h.written).toBeUndefined();
    expect(h.order).not.toContain('repository_migrate@m1');
  });
});

describe('repo migrate: family semantics (R2)', () => {
  it('exits 2 on a fork ref, teaching push/promote', async () => {
    familyConfig('main', ['main', 'test']);
    vi.mocked(resolveRepoRef).mockResolvedValueOnce({
      name: 'shop',
      repoKey: 'shop:test',
      machineName: 'm1',
      tag: 'test',
    });
    // ValidationError is the exit-2 refusal class (handleError -> exit 2), the same precedent `repo promote` uses for its not-a-fork refusal.
    await expect(migrateRepo('shop:test', { to: 'm2' })).rejects.toBeInstanceOf(ValidationError);
    // Nothing moved: no placement write, no source delete.
    expect(h.written).toBeUndefined();
    expect(h.order).not.toContain('repository_delete@m1');
  });

  it('moves a family that has forks together: the config has it at the new home once, and each keeps its old disk', async () => {
    withFork();
    await migrateRepo('shop', { to: 'm2', yes: true });
    expect(vi.mocked(configService.setRepositoryPlacement).mock.calls).toEqual([
      ['shop', { machine: 'm2' }, 'm1'],
    ]);
    expect(h.order.filter((step) => step.includes('delete@') || step.includes('_keep'))).toEqual(
      []
    );
    const until = '2027-01-03T09:15:00Z';
    expect(h.marks).toEqual(
      expect.arrayContaining(
        [h.GUID, FORK].map((guid) => ({
          guid,
          machine: 'm1',
          aside: { asideUntil: until, asideOn: 'm1', asideIn: WK_DATASTORE_PATH },
        }))
      )
    );
  });

  it('refuses a family whose fork names no parent before moving anything', async () => {
    familyConfig('main', ['main', 'test']);
    const refused = migrateRepo('shop', { to: 'm2' });
    await expect(refused).rejects.toBeInstanceOf(ValidationError);
    // The cause is the missing parent, not another refusal (review bcf3b850.2).
    await expect(refused).rejects.toThrow('fork "test" names no parent');
    expect(h.written).toBeUndefined();
  });

  it('allows a single-tag family (bare grand ref) to migrate', async () => {
    familyConfig('main', ['main']);
    await migrateRepo('shop', { to: 'm2' });
    expect(h.written).toEqual({ machine: 'm2' });
  });
});

describe('repo migrate — source disposition (R3)', () => {
  const warned = () => vi.mocked(outputService.warn).mock.calls.map(([line]) => String(line));
  const told = () => vi.mocked(outputService.info).mock.calls.map(([line]) => String(line));

  it('the old machine keeps the disk, with a record of its own, and both ways are said', async () => {
    await migrateRepo('shop', { to: 'm2' });
    expect(h.order).toContain('repository_move_confirm@m1');
    const aside = { asideUntil: '2027-01-03T09:15:00Z', asideOn: 'm1', asideIn: WK_DATASTORE_PATH };
    expect(h.marks.at(-1)).toEqual({ guid: h.GUID, machine: 'm1', aside });
    expect(warned().join()).toMatch(/2027-01-03T09:15:00Z/);
    expect(told().join()).toMatch(/rdc repo delete shop@m2.*rdc repo undelete shop@m1/);
  });

  it('says that the old disk is encrypted only when it is', async () => {
    await migrateRepo('shop', { to: 'm2' });
    expect(told().join()).toContain('It is encrypted');
    vi.clearAllMocks();
    Object.assign(h, { credential: undefined, machines: new MovingMachines('m1', guidOf) });
    h.written = undefined;
    await migrateRepo('shop', { to: 'm2' });
    expect(told().join()).toContain('It is NOT encrypted');
    expect(told().join()).not.toContain('It is encrypted');
  });
});

describe('repo migrate: what is asked before a byte is copied', () => {
  const OLD = { guid: h.GUID, until: '2027-01-01T20:15:00Z', earliestEnd: '2027-01-03T09:15:00Z' };
  const nothingMoved = () => {
    expect(h.order).not.toContain('repository_migrate@m1');
    expect(h.written).toBeUndefined();
  };

  it('an older disk of the app at the target: refused, with the way back and the way on', async () => {
    h.deleted = { deleted: [OLD], error: null, lives: false, arriving: [] };
    await expect(migrateRepo('shop', { to: 'm2' })).rejects.toMatchObject({
      message: expect.stringContaining('until 2027-01-03T09:15:00Z'),
      next: {
        options: [
          { run: 'rdc repo delete shop@m1' },
          { run: 'rdc repo undelete shop@m2' },
          { run: 'rdc repo delete shop@m2 --now' },
        ],
      },
    });
    nothingMoved();
  });

  it('a target that cannot be asked is refused, and nothing is copied', async () => {
    h.deleted = 'away';
    await expect(migrateRepo('shop', { to: 'm2' })).rejects.toThrow('no route to host');
    nothingMoved();
  });

  it('another app with the network number at the new home: a free one is taken, and both are said', async () => {
    h.networkId = 11712;
    h.upFails = [
      JSON.stringify({
        code: 'network_id_in_use',
        network_id: 11712,
        holder: { kind: 'repo', name: 'x' },
      }),
    ];
    await migrateRepo('shop', { to: 'm2' });
    expect(h.order.filter((step) => step === 'repository_up@m2')).toHaveLength(2);
    expect(h.recorded).toEqual([['shop', 11776]]);
    const warned = vi.mocked(outputService.warn).mock.calls.map(([line]) => String(line));
    expect(warned.join()).toMatch(/number 11712 of "shop", so it runs there with 11776/);
    expect(h.order).toContain('repository_move_confirm@m1');
  });

  it('any other failure of the start is no reason for another number', async () => {
    h.networkId = 11712;
    h.failOn = 'repository_up';
    await expect(migrateRepo('shop', { to: 'm2' })).rejects.toThrow('did not complete');
    expect(h.recorded).toEqual([]);
  });

  it('forks are named in a question, and a no moves nothing', async () => {
    withFork();
    h.answer = false;
    await migrateRepo('shop', { to: 'm2' });
    expect(h.questions).toEqual([expect.stringMatching(/shop:test/)]);
    nothingMoved();
    // --yes asks nothing and says it all the same.
    await migrateRepo('shop', { to: 'm2', yes: true });
    expect(h.questions).toHaveLength(1);
    const warned = vi.mocked(outputService.warn).mock.calls.map(([line]) => String(line));
    expect(warned.join()).toContain('shop:test');
    expect(h.written).toEqual({ machine: 'm2' });
  });

  it('an app without forks is asked nothing', async () => {
    await migrateRepo('shop', { to: 'm2' });
    expect(h.questions).toEqual([]);
  });
});

describe('repo migrate --checkpoint', () => {
  it('is refused before a server is created or anything is sent', async () => {
    const run = migrateRepo('shop', { to: 'm2', checkpoint: true, provision: 'hetzner' });
    await expect(run).rejects.toBeInstanceOf(ValidationError);
    await expect(run).rejects.toThrow('--checkpoint is not accepted in this version');
    expect(h.order).toEqual([]);
  });
});

describe('repo migrate --provision: the license contact (N32)', () => {
  it('asks before the server is created, and a no creates none', async () => {
    await migrateRepo('shop', { to: 'm2', provision: 'hetzner' });
    expect(h.order.slice(0, 2)).toEqual(['contact:m2', 'provision']);
    h.order.length = 0;
    h.contactRefusal = new Error('declined');
    await expect(migrateRepo('shop', { to: 'm2', provision: 'hetzner' })).rejects.toThrow(
      'declined'
    );
    expect(h.order).toEqual(['contact:m2']);
  });
});

describe('repo migrate: a target the plan does not take (N23)', () => {
  it('is refused before a byte is copied, and nothing has changed', async () => {
    h.targetRefusal = new Error('m2 is over your plan');
    await expect(migrateRepo('shop', { to: 'm2' })).rejects.toThrow('m2 is over your plan');
    expect(h.order.filter((step) => !/^repository_(deleted_)?list@/.test(step))).toEqual([
      expect.stringMatching(/^asked:.+@m2$/),
    ]);
    expect(h.written).toBeUndefined();
    expect(h.order).not.toContain('repository_delete@m1');
  });
});

describe('repo migrate: how long the app was away', () => {
  const measured = {
    phases: [{ name: 'cutover', transferredBytes: 1, transferMs: 6000 }],
    downtimeMs: 9000,
  };
  const said = () => vi.mocked(outputService.info).mock.calls.map(([line]) => String(line));

  it('is said once the app has started, with its parts, and as the least where the machine does not say when it stopped', async () => {
    h.measured = measured;
    await migrateRepo('shop', { to: 'm2' });
    const lines = said();
    const away = lines.findIndex((line) => line.includes('was away for'));
    expect(lines[away]).toMatch(
      /"shop" was away for at least 9\.\ds: stopping 3\.0s, last copy 6\.0s, start/
    );
    expect(away).toBeGreaterThan(lines.findIndex((line) => line.includes('services started')));
    expect(outputService.print).not.toHaveBeenCalled();
  });

  it('as data for each member of a family, with the field of the machine as it was', async () => {
    h.measured = measured;
    h.format = 'json';
    withFork();
    await migrateRepo('shop', { to: 'm2' });
    const parts = { downtimeMs: 9000, stopMs: 3000, lastCopyMs: 6000, waitedMs: 0 };
    expect(vi.mocked(outputService.print).mock.calls).toEqual([
      [
        {
          ...{ name: 'shop', from: 'm1', to: 'm2' },
          members: [
            expect.objectContaining({ repository: 'shop', ...parts }),
            expect.objectContaining({ repository: 'shop:test', ...parts }),
          ],
        },
        'json',
      ],
    ]);
  });

  it('is not said when the start failed: until when is not known', async () => {
    h.measured = measured;
    h.failOn = 'repository_up';
    await expect(migrateRepo('shop', { to: 'm2' })).rejects.toThrow();
    expect(said().join()).not.toContain('was away');
    expect(said().join()).toContain('is away until it has started on the new machine');
  });
});

describe('repo migrate: the target licence (#89f10804)', () => {
  it('installs the licence on the TARGET before repository_up runs there', async () => {
    await migrateRepo('shop', { to: 'm2' });
    // Before the fix the target got no licence at all: repository_up on m2 ended in `LICENSE_REQUIRED: missing: no license data`.
    const license = h.order.indexOf('license:shop@m2');
    const up = h.order.indexOf('repository_up@m2');
    expect(license).toBeGreaterThanOrEqual(0);
    expect(up).toBeGreaterThan(license);
  });

  it('a failed licence install stops before repository_up and keeps the source', async () => {
    h.licenseError = new Error('machine slot limit reached');
    await expect(migrateRepo('shop', { to: 'm2' })).rejects.toThrow();
    expect(h.order).not.toContain('repository_up@m2');
    // The target never came up, so the source copy is the recovery material and is not deleted.
    expect(h.order).not.toContain('repository_delete@m1');
    expect(h.written).toEqual({ machine: 'm2' });
    // Nothing runs on either machine now, so the one command that goes on is said.
    const warned = vi.mocked(outputService.warn).mock.calls.map(([line]) => String(line));
    expect(warned.join()).toContain('rdc repo migrate shop --to m2');
  });
});
