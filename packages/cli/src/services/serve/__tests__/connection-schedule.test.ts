/** A connection holds no backup strategy, so what it changes leaves the backup units of a machine as they are. */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { scopedPointers, wireSections } from '@rediacc/shared/config-slices';
import { beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-connection-schedule-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

const machine = vi.hoisted(() => ({ reached: 0 }));
vi.mock('../../machine/machine-connection.js', () => {
  const lease = () => {
    machine.reached += 1;
    return Promise.reject(new Error('the machine was reached'));
  };
  return { machineConnections: { acquire: lease, acquireFor: lease } };
});

import {
  pushBackupSchedule,
  reconcileSchedulesAfterRepoChange,
} from '../../backup/backup-schedule.js';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../../core/request-context.js';
import { AgentGrantSessions } from '../agent-grant-session.js';
import { EXECUTOR_TOKEN, fakeAccount, makeGrant, ORG_ID } from './agent-grant-harness.js';

const app = (n: string, home: string) => ({
  grand: 'latest',
  placement: { machine: home },
  tags: { latest: { repositoryGuid: `${n.repeat(8)}-1111-4111-8111-${n.repeat(12)}` } },
});

function configWith(strategies: Record<string, object>): RdcConfig {
  const at = (ip: string) => ({ ip, user: 'u', port: 22 });
  return {
    schemaVersion: 3,
    id: 'cfg-o',
    version: 1,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: {
      machines: {
        m1: { ...at('10.9.9.9'), backupStrategies: Object.keys(strategies) },
        m2: at('10.9.9.8'),
      },
      repositories: { shop: app('1', 'm1'), blog: app('2', 'm1'), other: app('3', 'm2') },
      backupStrategies: strategies,
    },
    state: { repos: {} },
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
}

interface Limits {
  machines?: string[];
  repos?: string[];
}

/** Runs `act` on the document of a connection, cut as a new connection cuts it. */
async function overConnection<T>(config: RdcConfig, limits: Limits, act: () => Promise<T>) {
  const grant = await makeGrant({
    grantId: 'g_1',
    configId: 'cfg-o',
    machine: 'm1',
    config,
    scope: { readOnly: false, ...limits },
    pointers: () => scopedPointers(wireSections(config), limits),
  });
  const sessions = new AgentGrantSessions({
    accountUrl: 'https://account.test',
    executorToken: EXECUTOR_TOKEN,
    orgId: ORG_ID,
    fetchImpl: fakeAccount([grant]).fetch,
  });
  const { config: held } = await sessions.acquire(grant.grantId, grant.secret);
  const stderr: string[] = [];
  const context = {
    output: createOutputState(),
    stdout: [],
    stderr,
    config: createRequestConfigScope(held),
  };
  const answer = await runInRequestContext(context, act);
  return { answer, said: stderr.join('') };
}

const EACH_NIGHT = { schedule: '0 3 * * *', destinations: [{ storage: 's' }] };
const ALL_APPS = { nightly: EACH_NIGHT, weekly: { ...EACH_NIGHT, schedule: '0 4 * * 0' } };
const BY_NAME = {
  nightly: { ...EACH_NIGHT, include: ['shop'] },
  weekly: { ...EACH_NIGHT, include: ['blog'] },
};

describe.each<[string, Limits]>([
  ['limited to a machine', { machines: ['m1'] }],
  ['limited to an app', { repos: ['shop'] }],
  ['without limits', {}],
])('the backup units of a machine and a connection %s', (_which, limits) => {
  beforeEach(() => {
    machine.reached = 0;
  });

  it.each([
    ['of all apps', ALL_APPS],
    ['of named apps', BY_NAME],
  ])('stay as they are after a change of an app, with strategies %s', async (_what, strategies) => {
    const { answer, said } = await overConnection(configWith(strategies), limits, () =>
      reconcileSchedulesAfterRepoChange('m1')
    );
    expect(answer).toBe(false);
    expect(said).toContain('/backupStrategies/nightly, /backupStrategies/weekly');
    expect(machine.reached).toBe(0);
  });

  it('are not written by backup schedule', async () => {
    const push = overConnection(configWith(ALL_APPS), limits, () => pushBackupSchedule('m1'));
    await expect(push).rejects.toThrow('/backupStrategies/nightly, /backupStrategies/weekly');
    expect(machine.reached).toBe(0);
  });
});
