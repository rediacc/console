import { describe, expect, it } from 'vitest';
import { FINDING_TABLE } from '../findings.js';
import { getMachineHealth } from '../parsing-health.js';

const health = (said: object) =>
  getMachineHealth({
    vaultStatus: JSON.stringify({
      network: {},
      services: [],
      containers: { containers: [] },
      system_containers: [],
      block_devices: [],
      repositories: [],
      ...said,
    }),
  } as unknown as Parameters<typeof getMachineHealth>[0]);

const text =
  "The interface docker0 of the machine's own Docker is missing: containers on its default network have no connection, and new ones there do not start. To make it again, run on the machine: systemctl restart docker.service. No container runs in that Docker now";

describe("the interface of the machine's own Docker is missing", () => {
  it('is information in the words of the machine, and the exit code stays', () => {
    const result = health({
      docker_bridge: { interface: 'docker0', live_restore: false, running: 0, text },
    });
    expect(result).toMatchObject({ exitCode: 0, healthy: true, issues: [text] });
    expect(result.findings).toEqual([
      { code: 'docker.bridge-missing', severity: 'info', subject: 'docker0', detail: text },
    ]);
  });

  it('offers no fix: the new start can stop containers', () => {
    expect(FINDING_TABLE['docker.bridge-missing']).not.toHaveProperty('fix');
  });

  it('control: nothing is said while it is there, and for an older renet', () => {
    expect(health({})).toMatchObject({ exitCode: 0, issues: [], findings: [] });
  });
});
