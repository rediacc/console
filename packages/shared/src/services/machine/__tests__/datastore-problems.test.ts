import { describe, expect, it } from 'vitest';
import { getMachineHealth } from '../parsing-health.js';

const health = (problems: unknown) =>
  getMachineHealth({
    vaultStatus: JSON.stringify({
      network: {},
      services: [],
      containers: { containers: [] },
      system_containers: [],
      block_devices: [],
      repositories: [],
      datastore_problems: problems,
    }),
  } as unknown as Parameters<typeof getMachineHealth>[0]);

describe('a datastore that is not as it should be', () => {
  it('is an error with the text that says what to do', () => {
    const text =
      'datastore "shop" is still mounted here, but belongs to machine two. Restart this machine';
    const result = health([{ datastore: 'shop', problem: text }]);
    expect(result.exitCode).toBe(2);
    expect(result.issues).toEqual([text]);
    expect(result.findings).toEqual([
      expect.objectContaining({ code: 'datastore.problem', severity: 'error', subject: 'shop' }),
    ]);
  });

  it('control: nothing is said without one, and for an older renet', () => {
    expect(health([]).exitCode).toBe(0);
    expect(health(undefined).exitCode).toBe(0);
  });
});
