/**
 * After a binary update the provisioner moves the renet daemons onto the new binary (C2), and machine
 * status / health can say which renet processes still run a replaced one (C4).
 *
 * The incident: `machine setup` on hostinger (2026-10-15) replaced renet and restarted the router,
 * while 21 renet processes (hub, plugins, per-repo supervisors) kept running the deleted binary with
 * nothing anywhere saying so.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { info, warn } = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn() }));
vi.mock('../core/output.js', () => ({ outputService: { info, warn, error: vi.fn() } }));

const {
  buildRenetProcessProbeCommand,
  parseDaemonUpgradeJson,
  parseStaleRenetProcesses,
  reportDaemonUpgrade,
  reposDown,
  upgradeDaemons,
} = await import('../renet/renet-daemons.js');
const { configService } = await import('../config/config-resources.js');
const { REMOTE_RENET_PATH, renetProvisioner } = await import('../renet/renet-provisioner.js');

const CUR = '/usr/lib/rediacc/renet/0.9.2/renet';

/** Probe output as captured from a real run of the probe script (pid, unit, exe, current). */
const PROBE = [
  `101\trediacc-hub.service\t/usr/lib/rediacc/renet/0.9.1/renet (deleted)\t${CUR}`,
  `202\trediacc-docker-64.service\t/usr/lib/rediacc/renet/0.9.1/renet\t${CUR}`,
  `303\trediacc-router.service\t${CUR}\t${CUR}`,
  '',
].join('\n');

function fakeSftp(responses: Record<string, string | Error>) {
  const calls: string[] = [];
  return {
    calls,
    exec: (cmd: string): Promise<string> => {
      calls.push(cmd);
      for (const [needle, out] of Object.entries(responses)) {
        if (cmd.includes(needle))
          return out instanceof Error ? Promise.reject(out) : Promise.resolve(out);
      }
      return Promise.reject(new Error(`unexpected: ${cmd}`));
    },
  };
}

beforeEach(() => {
  info.mockClear();
  warn.mockClear();
});

describe('stale renet process probe (C4)', () => {
  it('flags a deleted binary and a binary other than current, not the current one', () => {
    expect(parseStaleRenetProcesses(PROBE)).toEqual([
      {
        pid: 101,
        unit: 'rediacc-hub.service',
        exe: '/usr/lib/rediacc/renet/0.9.1/renet (deleted)',
      },
      { pid: 202, unit: 'rediacc-docker-64.service', exe: '/usr/lib/rediacc/renet/0.9.1/renet' },
    ]);
  });

  it('with no current link, only a deleted binary counts', () => {
    expect(parseStaleRenetProcesses('7\t-\t/opt/renet (deleted)\t\n8\t-\t/opt/renet\t\n')).toEqual([
      { pid: 7, unit: '-', exe: '/opt/renet (deleted)' },
    ]);
  });

  it('reads /proc through sudo sh, never through renet itself', () => {
    const cmd = buildRenetProcessProbeCommand(REMOTE_RENET_PATH);
    expect(cmd.startsWith('sudo sh -c ')).toBe(true);
    expect(cmd).toContain('/proc/[0-9]*');
    expect(cmd).toContain('readlink -f /usr/lib/rediacc/renet/current/renet');
  });
});

describe('renet daemons upgrade (C2)', () => {
  it('parses restarted, stale and failed processes', () => {
    const report = parseDaemonUpgradeJson(
      JSON.stringify({
        processes: [
          { pid: 101, unit: 'rediacc-hub.service', exe: 'x (deleted)', action: 'restarted' },
          { pid: 202, unit: 'rediacc-docker-64.service', exe: 'x', action: 'stale' },
          {
            pid: 303,
            unit: 'rediacc-hub-2.service',
            exe: 'x',
            action: 'failed',
            error: 'no /health',
          },
          { pid: 404, unit: 'rediacc-router.service', exe: CUR, action: 'current' },
        ],
      })
    );
    expect(report.restarted.map((p) => p.pid)).toEqual([101]);
    expect(report.stale.map((p) => p.pid)).toEqual([202]);
    expect(report.failed).toEqual([
      { pid: 303, unit: 'rediacc-hub-2.service', exe: 'x', error: 'no /health' },
    ]);
  });

  it('keeps the reason a unit was left stale after an earlier unit failed', () => {
    const report = parseDaemonUpgradeJson(
      JSON.stringify({
        processes: [
          {
            pid: 505,
            unit: 'rediacc-docker-2880.service',
            exe: 'x (deleted)',
            action: 'stale',
            error: 'not restarted: rediacc-docker-2816.service failed first',
          },
        ],
      })
    );
    expect(report.stale).toEqual([
      {
        pid: 505,
        unit: 'rediacc-docker-2880.service',
        exe: 'x (deleted)',
        reason: 'not restarted: rediacc-docker-2816.service failed first',
      },
    ]);
  });

  it('refreshRouter restarts the router AND runs daemons upgrade, saying what it restarted and what is stale', async () => {
    const sftp = fakeSftp({
      'systemctl is-active --quiet rediacc-router': 'RESTARTED\n',
      'daemons upgrade --json': JSON.stringify({
        processes: [
          { pid: 101, unit: 'rediacc-hub.service', exe: 'x (deleted)', action: 'restarted' },
          { pid: 202, unit: 'rediacc-docker-64.service', exe: 'x', action: 'stale' },
        ],
      }),
    });
    expect(await renetProvisioner.refreshRouter(sftp, CUR, { name: 'web', host: 'h:22' })).toBe(
      true
    );
    expect(sftp.calls[1]).toBe(`sudo '${CUR}' daemons upgrade --json 2>/dev/null`);
    expect(info).toHaveBeenCalledWith(expect.stringContaining('rediacc-hub.service (pid 101)'));
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('rediacc-docker-64.service (pid 202)')
    );
  });

  it('refreshRouter names the app that does not run after the restart', async () => {
    const guid = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
    vi.spyOn(configService, 'getRepositoryGuidMap').mockResolvedValue({ [guid]: 'shop:latest' });
    const unit = 'rediacc-docker-3000.service';
    const error = `start it with rdc repo up ${guid}`;
    const repos = [{ unit, network_id: 3000, healthy: false, error, containers: [] }];
    const sftp = fakeSftp({
      'systemctl is-active --quiet rediacc-router': 'RESTARTED\n',
      'daemons upgrade --json': JSON.stringify({ processes: [], repos }),
    });
    await renetProvisioner.refreshRouter(sftp, CUR, { name: 'web', host: 'h:22' });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('start it with rdc repo up shop '));
  });

  it('an older renet without the verb still reports what is stale, from /proc', async () => {
    const sftp = fakeSftp({
      'systemctl is-active --quiet rediacc-router': 'RESTARTED\n',
      'daemons upgrade --json': new Error('exit 1: unknown command "daemons"'),
      'sudo sh -c': PROBE,
    });
    const report = await upgradeDaemons(sftp, CUR, REMOTE_RENET_PATH);
    expect(report.ran).toBe(false);
    expect(report.stale.map((p) => p.pid)).toEqual([101, 202]);
    await renetProvisioner.refreshRouter(sftp, CUR, { name: 'web', host: 'h:22' });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('has no `daemons upgrade`'));
  });

  it('a router that is not active still gets its daemons upgraded', async () => {
    const sftp = fakeSftp({
      'systemctl is-active --quiet rediacc-router': '',
      'daemons upgrade --json': JSON.stringify({ processes: [] }),
    });
    expect(await renetProvisioner.refreshRouter(sftp, CUR, { name: 'web', host: 'h:22' })).toBe(
      false
    );
    expect(sftp.calls.some((c) => c.includes('daemons upgrade --json'))).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('per-repo health after a supervisor restart (C3)', () => {
  beforeEach(() => {
    info.mockReset();
    warn.mockReset();
  });

  // The rediacc21 finding: a supervisor restart left the repo's container Exited (255). renet now
  // starts the containers that were running and reports each repository's health.
  const UNHEALTHY = 'network 2880: containers not running and healthy within 2m0s: web exited/none';
  const REPORT = {
    processes: [
      { pid: 101, unit: 'rediacc-docker-2816.service', exe: CUR, action: 'restarted' },
      {
        pid: 102,
        unit: 'rediacc-docker-2880.service',
        exe: CUR,
        action: 'failed',
        error: UNHEALTHY,
      },
    ],
    repos: [
      {
        unit: 'rediacc-docker-2816.service',
        network_id: 2816,
        healthy: true,
        containers: [{ id: 'aaa', name: 'app', state: 'running', health: 'healthy' }],
      },
      {
        unit: 'rediacc-docker-2880.service',
        network_id: 2880,
        healthy: false,
        error: UNHEALTHY,
        containers: [{ id: 'bbb', name: 'web', state: 'exited', health: 'none' }],
      },
    ],
  };

  it('carries each repository and its containers into the report', () => {
    const report = parseDaemonUpgradeJson(JSON.stringify(REPORT));
    expect(report.repos).toEqual([
      {
        unit: 'rediacc-docker-2816.service',
        networkId: 2816,
        healthy: true,
        containers: [{ id: 'aaa', name: 'app', state: 'running', health: 'healthy' }],
      },
      {
        unit: 'rediacc-docker-2880.service',
        networkId: 2880,
        healthy: false,
        error: UNHEALTHY,
        containers: [{ id: 'bbb', name: 'web', state: 'exited', health: 'none' }],
      },
    ]);
    expect(report.failed.map((p) => p.pid)).toEqual([102]);
  });

  it('a renet that predates the repo report yields no repos', () => {
    expect(parseDaemonUpgradeJson(JSON.stringify({ processes: [] })).repos).toEqual([]);
  });

  it('names the healthy repositories and warns on the unhealthy one', () => {
    reportDaemonUpgrade({ ran: true, ...parseDaemonUpgradeJson(JSON.stringify(REPORT)) });
    expect(info).toHaveBeenCalledWith(
      expect.stringContaining('rediacc-docker-2816.service (1 container)')
    );
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(UNHEALTHY));
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('rediacc-docker-2880.service (containers: web exited/none)')
    );
  });

  it('warns on an unhealthy repository that no failed process entry names, with its containers', () => {
    const report = parseDaemonUpgradeJson(
      JSON.stringify({
        processes: [],
        repos: [
          {
            unit: 'rediacc-docker-3000.service',
            network_id: 3000,
            healthy: false,
            error: 'db not healthy',
            containers: [{ id: 'c', name: 'db', state: 'running', health: 'unhealthy' }],
          },
        ],
      })
    );
    reportDaemonUpgrade({ ran: true, ...report });
    expect(warn).toHaveBeenCalledWith(
      'Repository not healthy after the restart: rediacc-docker-3000.service: db not healthy (containers: db running/unhealthy)'
    );
  });

  it('tells an app that did not run before from one that the restart has lost', () => {
    const app = (network: number, more: object) => ({
      unit: `rediacc-docker-${network}.service`,
      network_id: network,
      healthy: false,
      error: `app ${network} does not run`,
      containers: [],
      ...more,
    });
    const repos = [app(3000, { was_down: true }), app(3064, { was_down: false }), app(3128, {})];
    const report = parseDaemonUpgradeJson(JSON.stringify({ processes: [], repos }));
    expect(report.repos.map((repo) => repo.wasDown)).toEqual([true, undefined, undefined]);
    // The restart did its work for the first one, so that one is a note.
    expect(reposDown(report.repos).map((repo) => repo.networkId)).toEqual([3064, 3128]);
    reportDaemonUpgrade({ ran: true, ...report });
    const notes = info.mock.calls.map(([line]) => String(line)).join('\n');
    expect(notes).toContain(
      'Did not run before the restart either: rediacc-docker-3000.service: app 3000 does not run'
    );
    const lost = 'Repository not healthy after the restart: rediacc-docker';
    expect(warn.mock.calls.map(([line]) => line)).toEqual([
      `${lost}-3064.service: app 3064 does not run (containers: none)`,
      `${lost}-3128.service: app 3128 does not run (containers: none)`,
    ]);
  });

  it('one app named twice, the second time without a word on before: one note, and not down', () => {
    const entry = {
      unit: 'rediacc-docker-3000.service',
      network_id: 3000,
      healthy: false,
      containers: [],
    };
    const repos = [
      { ...entry, was_down: true, error: 'did not run' },
      { ...entry, error: 'does not run' },
    ];
    const report = parseDaemonUpgradeJson(JSON.stringify({ processes: [], repos }));
    expect(reposDown(report.repos)).toEqual([]);
    reportDaemonUpgrade({ ran: true, ...report });
    expect(warn).not.toHaveBeenCalled();
    // Control: a word on one app says nothing of another one.
    const other = { ...entry, network_id: 3064, unit: 'rediacc-docker-3064.service' };
    const both = parseDaemonUpgradeJson(
      JSON.stringify({ processes: [], repos: [repos[0], other] })
    );
    expect(reposDown(both.repos).map((repo) => repo.networkId)).toEqual([3064]);
  });

  it('skips null entries instead of throwing away the whole report', () => {
    const report = parseDaemonUpgradeJson(
      JSON.stringify({
        processes: [null, { pid: 1, unit: 'rediacc-hub.service', exe: CUR, action: 'restarted' }],
        repos: [null, { unit: 'u', network_id: 1, healthy: true, containers: [null] }],
      })
    );
    expect(report.restarted.map((p) => p.unit)).toEqual(['rediacc-hub.service']);
    expect(report.repos).toEqual([{ unit: 'u', networkId: 1, healthy: true, containers: [] }]);
  });

  it('files a failed entry whose error is empty without an error key', () => {
    const report = parseDaemonUpgradeJson(
      JSON.stringify({ processes: [{ pid: 7, unit: 'u', exe: CUR, action: 'failed', error: '' }] })
    );
    expect(report.failed).toEqual([{ pid: 7, unit: 'u', exe: CUR }]);
  });
});
