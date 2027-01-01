import { describe, expect, it } from 'vitest';
import { FINDING_TABLE } from '../findings.js';
import { getMachineHealth } from '../parsing-health.js';

const health = (wait: object) =>
  getMachineHealth({
    vaultStatus: JSON.stringify({
      network: {},
      services: [],
      containers: { containers: [] },
      system_containers: [],
      block_devices: [],
      repositories: [],
      ...wait,
    }),
  } as unknown as Parameters<typeof getMachineHealth>[0]);

const text =
  'the apps run, but their addresses are not reachable: docker.service waits for its start, and systemd still works on cloud-init-network.service (since 2026-12-26T22:00:00Z). To look at it: systemctl list-jobs';

describe('the Docker of the machine waits for its start', () => {
  it.each([[['cloud-init-network.service']], [[]]])(
    'is an error in the words of the machine, %j',
    (waits_for) => {
      const wait = { unit: 'docker.service', waits_for, since: '2026-12-26T22:00:00Z', text };
      const result = health({ docker_wait: wait });
      expect(result.exitCode).toBe(2);
      expect(result.issues).toEqual([text]);
      expect(result.findings).toEqual([
        { code: 'docker.start-waits', severity: 'error', subject: 'docker.service', detail: text },
      ]);
    }
  );

  it('offers no fix: a start by hand could come before the firewall or a disk', () => {
    expect(FINDING_TABLE['docker.start-waits']).not.toHaveProperty('fix');
  });

  it('control: nothing is said while nothing waits, and for an older renet', () => {
    expect(health({}).exitCode).toBe(0);
    expect(health({}).findings).toEqual([]);
  });
});
