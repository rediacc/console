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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlacementView } from '../addressing/resolve-machine.js';
import { resolveMachine } from '../addressing/resolve-machine.js';

/** Shared, hoisted so the vi.mock factories can close over it. */
const h = vi.hoisted(() => ({
  GUID: '11111111-1111-4111-8111-111111111111',
  /** Placement migrate wrote via configService.setRepositoryPlacement, if any. */
  written: undefined as { machine: string } | undefined,
  /** renet function name -> whether execute() should report failure. */
  failOn: null as string | null,
  /** repository_delete calls captured (R3). */
  deletedRepos: [] as string[],
  /** Target-licence installs and executor calls, in the order they ran. */
  order: [] as string[],
  /** When set, the target-licence install throws this. */
  licenseError: null as Error | null,
  targetRefusal: null as Error | null,
  contactRefusal: null as Error | null,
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
}));
vi.mock('../config/config-resources.js', () => ({
  configService: {
    // undefined config => the R2 family guard is skipped (the fixture family is
    // supplied to resolveMachine directly, not through this service).
    getCurrent: vi.fn().mockResolvedValue(null),
    getRepository: vi.fn().mockResolvedValue({ repositoryGuid: h.GUID }),
    getLocalConfig: vi.fn().mockResolvedValue({ machines: { m1: {}, m2: {} } }),
    setRepositoryPlacement: vi.fn((_family: string, placement: { machine: string }) => {
      h.written = placement;
      return Promise.resolve();
    }),
  },
}));

/** The scripted answer of one executor call. */
function scriptedResult(req: {
  functionName: string;
  machineName?: string;
  params?: Record<string, unknown>;
}) {
  h.order.push(`${req.functionName}@${req.machineName ?? ''}`);
  if (req.functionName === 'repository_delete') {
    h.deletedRepos.push(String(req.params?.repository ?? ''));
  }
  if (h.failOn && req.functionName === h.failOn) {
    return { success: false, error: 'scripted failure' };
  }
  // The source job (PLAN-detached-jobs J4) ends with the cutover marker the placement rewrite waits on.
  if (req.functionName === 'repository_migrate') {
    return { success: true, stdout: '', steps: [{ name: 'cutover_complete', duration_ms: 1 }] };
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
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn() },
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
  h.deletedRepos = [];
  h.order = [];
  h.licenseError = null;
  h.targetRefusal = null;
  h.contactRefusal = null;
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
    expect(h.deletedRepos).toHaveLength(0);
  });

  it('moves a family that has forks together: one placement flip, every member deleted from the source', async () => {
    vi.mocked(configService.getCurrent).mockResolvedValue({
      resources: {
        repositories: {
          shop: {
            grand: 'main',
            tags: {
              main: { repositoryGuid: h.GUID },
              test: {
                repositoryGuid: '22222222-2222-4222-8222-222222222222',
                parentGuid: h.GUID,
                grandGuid: h.GUID,
              },
            },
          },
        },
      },
    } as never);
    await migrateRepo('shop', { to: 'm2' });
    expect(h.written).toEqual({ machine: 'm2' });
    expect(vi.mocked(configService.setRepositoryPlacement)).toHaveBeenCalledTimes(1);
    expect(h.deletedRepos).toEqual(['shop', 'shop:test']);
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
  it('deletes the source image after a successful migrate', async () => {
    await migrateRepo('shop', { to: 'm2' });
    expect(h.deletedRepos).toEqual(['shop']);
  });

  it('retains the source under --keep-source', async () => {
    await migrateRepo('shop', { to: 'm2', keepSource: true });
    expect(h.deletedRepos).toHaveLength(0);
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
    expect(h.order.filter((step) => !step.startsWith('repository_list'))).toEqual([
      expect.stringMatching(/^asked:.+@m2$/),
    ]);
    expect(h.written).toBeUndefined();
    expect(h.deletedRepos).toHaveLength(0);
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
    expect(h.deletedRepos).toHaveLength(0);
    expect(h.written).toEqual({ machine: 'm2' });
    // Placement already names the target and nothing runs there, so the failure tells the operator the recovery: `rdc repo up` on the target, with the source copy kept (placementRetryHint).
    const warned = vi.mocked(outputService.warn).mock.calls.map(([line]) => String(line));
    expect(warned).toContainEqual(
      expect.stringMatching(
        /points at m2, so 'rdc repo up shop' will retry there\. The source images were kept/
      )
    );
  });
});
