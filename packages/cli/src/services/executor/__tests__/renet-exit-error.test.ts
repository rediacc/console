import { describe, expect, it } from 'vitest';
import { createJobOutputCollector, jobStatusToExecuteResult } from '../job-client.js';
import { buildRenetExitError } from '../renet-output.js';

describe('buildRenetExitError', () => {
  it("surfaces renet's cobra Error line", () => {
    expect(buildRenetExitError(1, 'Error: repository x is not mounted\n', '')).toBe(
      'renet exited with code 1: repository x is not mounted'
    );
  });

  it('answers a flag the remote renet does not know with the version-skew message (C12)', () => {
    const stderr = 'Error: unknown flag: --datastore\nUsage:\n  renet list [flags]\n';
    expect(buildRenetExitError(1, stderr, '', 'hermes')).toBe(
      'renet on hermes is older than this CLI; run machine setup directly, without --proxy, since an executor never uploads renet'
    );
  });

  it('finds the flag rejection on stdout too, where the bridge relays it', () => {
    expect(
      buildRenetExitError(1, '', "[backup_verify] Error: unknown shorthand flag: 'x' in -x", 'm1')
    ).toBe(
      'renet on m1 is older than this CLI; run machine setup directly, without --proxy, since an executor never uploads renet'
    );
  });

  it('keeps the cobra line when no machine name is known', () => {
    expect(buildRenetExitError(1, 'Error: unknown flag: --datastore\n', '')).toBe(
      'renet exited with code 1: unknown flag: --datastore'
    );
  });

  it('leaves every other failure alone with a machine name given', () => {
    expect(buildRenetExitError(2, 'Error: disk full\n', '', 'm1')).toBe(
      'renet exited with code 2: disk full'
    );
  });
});

/** The error of `repo up` when the start of the app's Docker is given up. The reason stands at its end. */
describe('a start that is given up', () => {
  const units = [
    'cloud-init-network.service',
    'systemd-networkd-wait-online.service',
    'mnt-rediacc.mount',
    'network-online.target',
    'cloud-final.service',
  ].join(', ');
  const last = `rediacc-docker-2816 did not start within 3m30s: systemd still waits for ${units}; the start is taken back, so the unit stays stopped until it is started again`;
  const line = `failed to start infrastructure: SafeStartup: failed to start Docker: failed to start Docker daemon: failed to start service for network 2816: ${last}`;

  it('is whole in the error of a call', () => {
    expect(buildRenetExitError(1, `Error: ${line}\n`, '')).toBe(
      `renet exited with code 1: ${line}`
    );
  });

  it.each([0, 30])('is whole in the error output of a job, %i lines before its end', (after) => {
    const collector = createJobOutputCollector();
    collector.consume({ type: 'log', level: 'error', msg: line });
    for (let i = 0; i < after; i++)
      collector.consume({ type: 'log', level: 'info', msg: `l ${i}` });
    const status = { job_id: 'j', state: 'failed', exit_code: 1, error: line, started_at: '' };
    const result = jobStatusToExecuteResult(status as never, 10, collector);
    expect(result.stderr?.split('\n').filter((l) => l === line)).toHaveLength(1);
    expect(result.stderr).not.toContain('…');
    expect(result.error).toBe(line);
  });

  it('control: an error without an end is still cut', () => {
    expect(buildRenetExitError(1, `Error: ${'x'.repeat(5000)}\n`, '').length).toBeLessThan(1100);
  });
});
