import { describe, expect, it } from 'vitest';
import { getMachineHealth } from '../parsing-health.js';

function machineWithLicenses(statuses: unknown[]) {
  return {
    vaultStatus: JSON.stringify({
      network: {},
      services: [],
      containers: { containers: [] },
      system_containers: [],
      block_devices: [],
      repositories: [],
      license_statuses: statuses,
    }),
  } as unknown as Parameters<typeof getMachineHealth>[0];
}

const missing = (repositoryGuid: string) => ({
  repositoryGuid,
  status: 'missing',
  installed: false,
  runtimeValid: false,
});

describe('license health judges the repos the config tracks', () => {
  it('is not red when only untracked repos are unlicensed, and notes them', () => {
    const health = getMachineHealth(machineWithLicenses([missing('u1'), missing('u2')]), {
      trackedRepoGuids: new Set(['t1']),
    });
    expect(health.exitCode).toBe(0);
    expect(health.healthy).toBe(true);
    expect(health.issues.join(' ')).toContain('2 repo(s) on this machine are not tracked');
    expect(health.issues.join(' ')).not.toContain('missing');
    expect(health.details.licenses.total).toBe(0);
  });

  it('stays red for a tracked repo without a license', () => {
    const health = getMachineHealth(machineWithLicenses([missing('t1'), missing('u1')]), {
      trackedRepoGuids: new Set(['t1']),
    });
    expect(health.exitCode).toBe(2);
    expect(health.issues).toContain('All repo licenses are missing');
  });

  it('judges every repo when the tracked set is not supplied', () => {
    const health = getMachineHealth(machineWithLicenses([missing('u1')]));
    expect(health.exitCode).toBe(2);
  });
});
