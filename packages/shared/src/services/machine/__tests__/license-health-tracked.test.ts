import { describe, expect, it } from 'vitest';
import { getMachineHealth } from '../parsing-health.js';

function machineWithLicenses(statuses: unknown[], repositories: unknown[] = []) {
  return {
    vaultStatus: JSON.stringify({
      network: {},
      services: [],
      containers: { containers: [] },
      system_containers: [],
      block_devices: [],
      repositories,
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

describe('a repository without a license is judged by whether it is in use here (PLAN-license-machines B28)', () => {
  // As renet lists them: `name` holds the GUID and `repo_name` the name a person gave.
  const [SHOP, WEB] = ['1', '2'].map((c) => `${c.repeat(8)}-1111-4111-8111-111111111111`);
  const names: Record<string, string> = { [SHOP]: 'shop', [WEB]: 'web' };
  const repo = (guid: string, over: object) => ({
    name: guid,
    repo_name: names[guid],
    mounted: false,
    autostart: false,
    ...over,
  });
  const licenses = (health: ReturnType<typeof getMachineHealth>) =>
    health.findings.filter((f) => f.code.startsWith('license.')).map((f) => f.code);

  it('a machine that only stores copies nobody started is healthy, and they are noted', () => {
    const health = getMachineHealth(
      machineWithLicenses([missing(SHOP), missing(WEB)], [repo(SHOP, {}), repo(WEB, {})])
    );
    expect(health.exitCode).toBe(0);
    expect(licenses(health)).toEqual(['license.not-started']);
    expect(health.details.licenses).toMatchObject({ total: 0, missing: 0, notStarted: 2 });
  });

  it.each([
    ['it runs', { mounted: true }],
    ['it is meant to run', { autostart: true }],
  ])('one without a license stays red when %s, beside such a copy', (_name, over) => {
    const health = getMachineHealth(
      machineWithLicenses([missing(SHOP), missing(WEB)], [repo(SHOP, over), repo(WEB, {})])
    );
    expect(health.exitCode).toBe(2);
    expect(licenses(health)).toEqual(['license.missing', 'license.not-started']);
  });

  it('control: an expired license of a stopped repository is still said', () => {
    const health = getMachineHealth(
      machineWithLicenses([{ ...missing(SHOP), status: 'expired' }], [repo(SHOP, {})])
    );
    expect(licenses(health)).toEqual(['license.expired']);
  });
});
