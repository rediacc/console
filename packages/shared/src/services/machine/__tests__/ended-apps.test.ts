import { describe, expect, it } from 'vitest';
import { FINDING_TABLE } from '../findings.js';
import { getMachineHealth } from '../parsing-health.js';

/** As a machine has listed a container that ended with code 1 beside two that run. The names are made up. */
const row = (name: string, state: string, status: string, more: object = {}) => ({
  id: `id-${name}`,
  name,
  image: 'example:1',
  command: "docker-entrypoint.sh sh -c 'exit 1'",
  created: '2026-12-01 09:00:00 +0000 UTC',
  status,
  state,
  ports: '',
  port_mappings: [],
  repository: 'app-1',
  ...more,
});
const RUNNING = [row('db', 'running', 'Up 24 minutes'), row('web', 'running', 'Up 24 minutes')];
const ended = (code: number, more: object = {}) =>
  row('worker', 'exited', `Exited (${code}) 1 second ago`, more);

const health = (listing: object) =>
  getMachineHealth({
    machineName: 'm1',
    vaultStatus: JSON.stringify({
      network: {},
      services: [],
      containers: { containers: [] },
      system_containers: [],
      block_devices: [],
      repositories: [],
      ...listing,
    }),
  });
const containers = (...rows: object[]) => ({ containers: { containers: [...RUNNING, ...rows] } });
const app = (more: object = {}) => ({ name: 'app-1', mounted: true, network_id: 5, ...more });

describe('a container that has ended', () => {
  it('is a warning that names the app and the container', () => {
    const result = health(containers(ended(1)));
    const text = 'Container app-1/worker has ended with an error: Exited (1) 1 second ago';
    expect(result).toMatchObject({ exitCode: 1, healthy: false, issues: [text] });
    expect(result.findings).toEqual([
      {
        code: 'container.ended',
        severity: 'warning',
        subject: 'app-1/worker',
        detail: text,
        target: { container: 'worker', repository: 'app-1' },
      },
    ]);
  });

  it.each([2, 126, 127, 139, 255])('counts with code %d', (code) => {
    expect(health(containers(ended(code))).exitCode).toBe(1);
  });

  it.each([0, 130, 143, 137])('does not count with code %d', (code) => {
    expect(health(containers(ended(code)))).toMatchObject({ exitCode: 0, issues: [] });
  });

  it('is left out when renet has put it aside, beside one that a new start has left down', () => {
    const aside = (name: string) => row(name, 'exited', 'Exited (255) 19 minutes ago');
    const found = health(
      containers(ended(1), aside('job-aside-20261201'), aside('job-aside-20261201-2'))
    );
    expect(found.findings.map(({ subject }) => subject)).toEqual(['app-1/worker']);
    // Control: a name that only looks alike is one of the app's own.
    for (const own of [
      'job-aside',
      'job-aside-2026',
      'job-aside-20261201-1',
      'job-aside-20261201-b',
    ]) {
      expect(health(containers(aside(own))).exitCode, own).toBe(1);
    }
  });

  it('is left out while a command works on its app, and only then', () => {
    const job = { repo_guid: 'app-1', state: 'running' };
    const during = (...jobs: object[]) => health({ ...containers(ended(1)), jobs }).exitCode;
    expect(during(job)).toBe(0);
    expect(during({ ...job, state: 'failed' })).toBe(1);
    expect(during({ ...job, repo_guid: 'app-2' })).toBe(1);
  });
});

describe('an app whose last start failed', () => {
  it('is one line with the reason, first, and none for each of its containers', () => {
    const result = health({
      ...containers(ended(1), row('other', 'exited', 'Exited (1)', { repository: 'app-2' })),
      repositories: [app({ start_error: 'port 80 is in use\n', start_failures: 3 })],
    });
    expect(result.exitCode).toBe(1);
    expect(result.issues).toEqual([
      'The last start of app-1 did not end well: port 80 is in use. Its containers run, but not worker',
      'Container app-2/other has ended with an error: Exited (1)',
    ]);
    expect(result.findings[0]).toMatchObject({
      code: 'repo.start-failed',
      severity: 'warning',
      subject: 'app-1',
      target: { repository: 'app-1', networkId: 5 },
    });
  });

  it('says whether its containers run, so that nobody starts a running app again for nothing', () => {
    const said = (...rows: object[]) =>
      health({
        containers: { containers: rows },
        repositories: [app({ start_error: 'no space.' })],
      }).issues;
    const start = 'The last start of app-1 did not end well: no space';
    const aside = row('db-aside-20261201', 'exited', 'Exited (255) 19 minutes ago');
    expect(said(...RUNNING, ended(0), aside)).toEqual([`${start}. Its containers run`]);
    expect(said(...RUNNING, ended(143), row('mail', 'created', 'Created'))).toEqual([
      `${start}. Its containers run, but not worker, mail`,
    ]);
    expect(said(ended(1))).toEqual([start]);
    expect(said(row('db', 'running', 'Up 1 minute', { repository: 'app-2' }))).toEqual([start]);
  });

  it('control: an app without a reason is no finding, whatever it has counted', () => {
    expect(health({ repositories: [app({ start_failures: 3 })] }).exitCode).toBe(0);
  });
});

it('nothing starts by itself for one of the two', () => {
  expect(FINDING_TABLE['container.ended']).not.toHaveProperty('fix');
  expect(FINDING_TABLE['repo.start-failed']).not.toHaveProperty('fix');
});
