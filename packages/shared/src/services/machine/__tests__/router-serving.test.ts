import { describe, expect, it } from 'vitest';
import { FINDING_TABLE } from '../findings.js';
import { getMachineHealth } from '../parsing-health.js';

const health = (more: object) =>
  getMachineHealth({
    vaultStatus: JSON.stringify({
      network: {},
      services: [],
      containers: { containers: [] },
      system_containers: [],
      block_devices: [],
      repositories: [],
      ...more,
    }),
  } as unknown as Parameters<typeof getMachineHealth>[0]);

describe('a router that does not serve', () => {
  it('is an error in the words of the machine', () => {
    const text = 'The router is set up and does not serve. Its log says nothing about it';
    const result = health({ router_not_serving_text: text });
    expect(result.exitCode).toBe(2);
    expect(result.issues).toEqual([text]);
    expect(result.findings).toEqual([
      { code: 'router.not-serving', severity: 'error', subject: 'router', detail: text },
    ]);
  });

  it('offers no fix: the reason decides what to do', () => {
    expect(FINDING_TABLE['router.not-serving']).not.toHaveProperty('fix');
  });

  it.each([[{}], [{ router_not_serving_text: '' }]])(
    'control: nothing is said of a router that serves, and for an older renet: %j',
    (answer) => {
      expect(health(answer).exitCode).toBe(0);
      expect(health(answer).findings).toEqual([]);
    }
  );
});
