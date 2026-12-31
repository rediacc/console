/** `rdc machine repair` acts by the config only on a machine that is the place that the config has for the repository. */

import { type HealthFinding, withFix } from '@rediacc/shared/services/machine/findings';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const GUID = '11111111-1111-4111-8111-111111111111';
const STRANGER = '22222222-2222-4222-8222-222222222222';

interface Call {
  functionName: string;
  machineName: string;
  params?: Record<string, unknown>;
}

const h = vi.hoisted(() => ({
  calls: [] as Call[],
  known: true,
  placement: {} as Record<string, string> | undefined,
  journal: vi.fn(),
}));

vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve({ state: { datastores: { fast: { attachedTo: 'home' } } } }),
    getLocalConfig: () => Promise.resolve({ machines: { home: {}, away: {} } }),
    getRepositoryGuidMap: () => Promise.resolve({ [GUID]: 'shop:latest' }),
    getRepository: () =>
      Promise.resolve(
        h.known ? { repositoryGuid: GUID, networkId: 2816, placement: h.placement } : undefined
      ),
  },
}));
vi.mock('../../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (call: Call) => {
      h.calls.push(call);
      return Promise.resolve({ success: true, exitCode: 0, stdout: '{"ran":1,"failed":0}' });
    },
  }),
}));
vi.mock('../../../services/machine/machine-connection.js', () => ({
  machineConnections: {
    acquire: () => Promise.resolve({ sftp: { exec: h.journal }, release: () => undefined }),
  },
}));

const { realDeps, runMachineRepair } = await import('../repair.js');

const finding = (code: string, repository = GUID): HealthFinding => ({
  ...withFix({ code, severity: 'warning', subject: `${code}-of-${repository}`, detail: code }),
  target: { repository, container: 'web' },
});
const DOWN = finding('container.unhealthy');
const ILL = finding('repo.health.warning');
const FULL = finding('datastore.usage.high');

async function repair(machine: string, findings: HealthFinding[], opts = {}) {
  const health = { healthy: false, exitCode: 1, message: '', details: {} as never, issues: [] };
  const readHealth = () => Promise.resolve({ ...health, findings });
  return await runMachineRepair(machine, undefined, opts, { ...realDeps(machine), readHealth });
}

const functions = () => h.calls.map(({ functionName }) => functionName);
const LEFT = {
  result: 'skipped',
  reason: 'commands.machine.repair.reasonNotItsPlace:{"repository":"shop:latest","machine":"away"}',
};

beforeEach(() => {
  h.calls.length = 0;
  h.journal.mockClear();
  h.known = true;
  h.placement = { machine: 'home' };
});

describe('what the config says nothing of', () => {
  it('is no reason to leave a repository, and a finding without one is not held up either', async () => {
    h.known = false;
    const { whyLeft } = await import('../repair-its-place.js');
    expect(await whyLeft('shop:latest', 'away')).toBeUndefined();
    expect(await whyLeft(undefined, 'away')).toBeUndefined();
  });
});

describe('a repository that lies on another machine than its own', () => {
  it('is left as it is and named, and the rest of the repair goes on', async () => {
    const { actions, exitCode } = await repair('away', [DOWN, ILL, FULL]);
    expect(actions).toMatchObject([LEFT, LEFT, { action: 'trim-prune', result: 'ok' }]);
    expect(functions()).toEqual(['repository_trim']);
    expect(exitCode).toBe(1);
    // Nothing was done to it, so the journal of the machine has the trim alone.
    expect(h.journal).toHaveBeenCalledTimes(1);
  });

  it('is not backed up either', async () => {
    const { actions } = await repair('away', [ILL], { withBackup: true });
    expect(actions).toMatchObject([LEFT]);
    expect(h.calls).toEqual([]);
  });

  it('a preview does not say that its fix would run', async () => {
    const { actions } = await repair('away', [DOWN, FULL], { dryRun: true });
    expect(actions).toMatchObject([LEFT, { result: 'planned' }]);
  });

  it('is left as it is when the config does not say where its place is', async () => {
    h.placement = undefined;
    expect((await repair('away', [DOWN])).actions).toMatchObject([LEFT]);
    expect(h.calls).toEqual([]);
  });
});

describe('a repository at its own place', () => {
  it.each([[{ machine: 'home' }], [{ datastore: 'fast' }]])('%o is repaired', async (placement) => {
    h.placement = placement as Record<string, string>;
    const { actions } = await repair('home', [DOWN, ILL], { withBackup: true });
    expect(actions.map(({ result }) => result)).toEqual(['ok', 'ok']);
    expect(functions()).toEqual(['container_restart', 'backup_snapshot', 'repository_repair']);
  });

  it('one that the config does not have is told as such', async () => {
    const { actions } = await repair('away', [finding('container.unhealthy', STRANGER)]);
    expect(actions).toMatchObject([
      { result: 'failed', detail: 'commands.machine.repair.reasonNoRepository' },
    ]);
  });
});
