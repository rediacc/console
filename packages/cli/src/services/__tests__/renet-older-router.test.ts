/**
 * A router that runs an older engine than the installed one is restarted by the next command that may do it, also when that
 * command uploads nothing: an earlier one can have been told to leave the router alone.
 */

import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  /** What earlier processes remember about the machine. */
  remembered: null as { hash: string; arch: string; verifiedAt: number } | null,
}));
vi.mock('../core/output.js', () => ({
  outputService: { info: h.info, warn: h.warn, error: vi.fn() },
}));
vi.mock('../core/embedded-assets.js', () => ({
  isSEA: () => true,
  getEmbeddedRenetBinary: () => Buffer.from('new'),
  computeSha256: () => 'NEW',
}));
vi.mock('../renet/provision-state.js', () => ({
  getFreshProvisionEntry: () => Promise.resolve(h.remembered),
  recordProvisionVerified: () => {
    h.remembered = { hash: 'NEW', arch: 'amd64', verifiedAt: Date.now() };
    return Promise.resolve();
  },
  dropProvisionEntry: () => {
    h.remembered = null;
    return Promise.resolve();
  },
}));
vi.mock('../renet/renet-upload-decision.js', async (actual) => ({
  ...(await actual<object>()),
  renetMayUpload: (access: string) => access === 'provision',
  renetHold: () => null,
}));

/** The machine: whether a router is there, whether it runs an older engine, and whether it can be restarted. */
const machine = {
  router: 'old' as 'old' | 'current' | 'none',
  hub: 'none' as 'old' | 'current' | 'none',
  canRestart: true,
  restarts: 0,
  hubRestarts: 0,
  /** Whether the machine has noted that the hub was restarted for this engine. */
  hubTried: false,
  /** Whether anybody may see which engine a process runs. */
  canLook: true,
  /** Whether `renet proxy install` fails for a router that is on the installed engine already. */
  unitStays: false,
  /** Whether `renet daemons upgrade` can restart a router that `renet proxy install` could not renew. */
  upgradeCan: false,
};

function refresh(): string {
  if (machine.router === 'none') return '';
  const { canRestart } = machine as { canRestart: boolean };
  if (!canRestart) return 'RESTART_FAILED\n';
  machine.router = 'current';
  machine.restarts += 1;
  return 'RESTARTED\n';
}

/** `renet daemons upgrade`: it restarts what runs an older engine, router and hub, and says what it did. */
function upgrade(): string {
  const { canRestart, upgradeCan, router, hub } = machine as Record<string, unknown>;
  const processes: object[] = [];
  const add = (unit: string, done: unknown) =>
    processes.push({ pid: 7, unit, exe: 'x', action: done ? 'restarted' : 'failed' });
  if (router === 'old') {
    if (upgradeCan) machine.router = 'current';
    add('rediacc-router.service', upgradeCan);
  }
  if (hub === 'old') {
    if (canRestart) machine.hub = 'current';
    machine.hubRestarts += 1;
    add('rediacc-hub.service', canRestart);
  }
  return JSON.stringify({ processes });
}

function whenCurrent(): string {
  return (machine as { unitStays: boolean }).unitStays ? 'UNIT_STAYS\n' : '';
}

/** A restart that was put off asks first whether the router runs the installed engine by now. */
function asked(command: string): string {
  const asks = command.startsWith('engine_exe=');
  const { canLook, router } = machine as { canLook: boolean; router: string };
  return asks && canLook && router === 'current' ? whenCurrent() : refresh();
}

/** The answers by a part of the command; the first that fits. `look` is what the check of the router prints, if it is there. */
const ANSWERS: [string, (look: string, command: string) => string][] = [
  [
    '| sudo tee /run/rediacc-hub.restarted-for',
    () => {
      machine.hubTried = true;
      return '';
    },
  ],
  [
    'is-active --quiet rediacc-router',
    (_look, command) => `${asked(command)}${older().join('\n')}\n`,
  ],
  ['daemons upgrade', upgrade],
  ['flock -w 120', (look) => `VERIFIED ${look}\n`],
  ['SLOT_HASH', (look) => `SLOT_HASH NEW\nCURRENT_HASH NEW\n${look}\n`],
  ['uname -m', () => 'x86_64\n'],
  ['', () => 'NEW\n0.0.0\n'],
];
const older = (): string[] => {
  const { router, hub, hubTried } = machine as { router: string; hub: string; hubTried: boolean };
  const word = hubTried ? 'HUB_STAYS' : 'HUB_OLD';
  return [...(router === 'old' ? ['ROUTER_OLD'] : []), ...(hub === 'old' ? [word] : [])];
};
const sftp = {
  exec: vi.fn((command: string): Promise<string> => {
    const old = command.includes('ROUTER_OLD') ? older() : [];
    const [, answer] = ANSWERS.find(([part]) => command.includes(part)) ?? [];
    const look = old.join(command.includes('SLOT_HASH') ? '\n' : ' ');
    return Promise.resolve(answer?.(look, command) ?? '');
  }),
};

/** One rdc command: a process of its own unless `same` continues the last one. */
let acquire: typeof import('../renet/renet-execution.js').acquireRemoteRenet;
async function command(
  options: { skipRouterRestart?: boolean; deferRouterRefresh?: boolean } = {},
  {
    access = 'provision',
    same = false,
  }: { access?: 'provision' | 'read-only'; same?: boolean } = {}
) {
  if (!same) {
    vi.resetModules();
    ({ acquireRemoteRenet: acquire } = await import('../renet/renet-execution.js'));
  }
  return acquire(
    access,
    { renetPath: '' },
    { ip: '192.0.2.1', user: 'u' },
    'key',
    { machineName: 'web', ...options },
    sftp as never
  );
}

/** The last step of a `machine setup` that has put the restart off. */
async function endOfSetup(routerRefreshDue = true): Promise<void> {
  const { convergeAfterSetup } = await import('../../commands/machine/converge.js');
  const session = { sftp, remoteRenetPath: '/r/renet', routerRefreshDue, host: '192.0.2.1:22' };
  await convergeAfterSetup('web', session, { converge: false });
}

const restartLines = () => h.info.mock.calls.filter(([l]) => /Restarted rediacc-router/.test(l));
const warnings = () => h.warn.mock.calls.map(([l]) => String(l));
/** The warning with the command. Why a restart has failed is a line of its own. */
const named = () => warnings().filter((line) => line.includes('still runs an older engine'));

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.REDIACC_SKIP_ROUTER_RESTART;
  h.remembered = null;
  Object.assign(machine, {
    ...{
      router: 'old',
      hub: 'none',
      canRestart: true,
      restarts: 0,
      hubRestarts: 0,
      hubTried: false,
      canLook: true,
      unitStays: false,
      upgradeCan: false,
    },
  });
});
afterEach(() => {
  delete process.env.REDIACC_SKIP_ROUTER_RESTART;
});

describe('a router that runs an older engine', () => {
  it.each([
    ['nothing is remembered about the machine', null],
    [
      'the machine is remembered as current',
      { hash: 'NEW', arch: 'amd64', verifiedAt: Date.now() },
    ],
  ])('is restarted once, with one line, when %s', async (_name, remembered) => {
    h.remembered = remembered;
    await command();
    expect(machine.restarts).toBe(1);
    expect(restartLines()).toHaveLength(1);
    const calls = sftp.exec.mock.calls.length;
    h.info.mockClear();
    await command();
    await command({}, { same: true });
    expect(machine.restarts).toBe(1);
    expect(h.info).not.toHaveBeenCalled();
    expect(warnings()).toEqual([]);
    // The look costs no call of its own: a remembered machine takes one, as before.
    expect(sftp.exec.mock.calls.length).toBe(calls + 1);
  });

  it.each([true, false])(
    'is restarted at the end of `machine setup`, or named with its command (can be restarted: %s)',
    async (canRestart) => {
      const { routerRefreshDue } = await command({ deferRouterRefresh: true });
      expect(routerRefreshDue).toBe(true);
      expect(machine.restarts).toBe(0);
      Object.assign(machine, { canRestart });
      await endOfSetup();
      expect([machine.restarts, restartLines().length]).toEqual(canRestart ? [1, 1] : [0, 0]);
      expect(named()).toHaveLength(canRestart ? 0 : 1);
    }
  );

  it.each(['flag', 'variable'])(
    'stays with the skip %s, with a warning and its command, and the next command restarts it',
    async (how) => {
      if (how === 'variable') process.env.REDIACC_SKIP_ROUTER_RESTART = '1';
      await command(how === 'flag' ? { skipRouterRestart: true } : {});
      expect(machine.restarts).toBe(0);
      expect(warnings()).toHaveLength(1);
      expect(warnings()[0]).toContain('rdc machine restart-services web');
      delete process.env.REDIACC_SKIP_ROUTER_RESTART;
      // A long-lived process has to look again as well.
      await command({}, { same: true });
      expect(machine.restarts).toBe(1);
    }
  );

  it('that cannot be restarted is a warning with the command, and nothing fails', async () => {
    machine.canRestart = false;
    await expect(command()).resolves.toMatchObject({ uploaded: false });
    expect(restartLines()).toEqual([]);
    expect(named()).toHaveLength(1);
    expect(named()[0]).toContain('rdc machine restart-services web');
    machine.canRestart = true;
    await command({}, { same: true });
    expect(machine.restarts).toBe(1);
  });

  it('is healed by the setup that follows a refresh of the licences by an rdc without this repair', async () => {
    // That rdc has installed the engine, restarted nothing, and remembers the machine as current.
    h.remembered = { hash: 'NEW', arch: 'amd64', verifiedAt: Date.now() };
    const { routerRefreshDue } = await command({ deferRouterRefresh: true });
    await endOfSetup(routerRefreshDue === true);
    expect([machine.restarts, restartLines().length]).toEqual([1, 1]);
  });

  it('is seen after a command that only reads has remembered the machine in this process', async () => {
    await command({}, { access: 'read-only' });
    await command({}, { same: true });
    expect(machine.restarts).toBe(1);
  });

  it('is seen when the restart that a command put off was never done', async () => {
    const put = await command({ deferRouterRefresh: true });
    expect(put.routerRefreshDue).toBe(true);
    await command({}, { same: true });
    expect(machine.restarts).toBe(1);
    await command({}, { same: true });
    expect(machine.restarts).toBe(1);
  });

  it.each([
    ['in the same process', true],
    ['in the background process', false],
  ])('is restarted once by a setup whose own job provisions %s', async (_name, same) => {
    await command({ deferRouterRefresh: true });
    await command({}, { same });
    await endOfSetup();
    expect([machine.restarts, restartLines().length]).toEqual([1, 1]);
  });

  it('is restarted at the end of a setup when nobody can tell which engine it runs', async () => {
    await command({ deferRouterRefresh: true });
    Object.assign(machine, { router: 'current', canLook: false });
    await endOfSetup();
    expect(machine.restarts).toBe(1);
  });

  it('whose unit cannot be written is no warning when the restart of the daemons has helped', async () => {
    Object.assign(machine, { canRestart: false, upgradeCan: true });
    await command();
    expect(warnings()).toEqual([]);
    expect(h.info.mock.calls.flat()).toEqual([
      expect.stringMatching(/Restarted renet daemons .*rediacc-router/),
    ]);
  });

  it('that the machine itself has restarted since is left alone, without a word', async () => {
    // renet looks at it every few minutes too, and can be first, also between a put off restart and its turn.
    await command({ deferRouterRefresh: true });
    machine.router = 'current';
    await endOfSetup();
    await command();
    expect(machine.restarts).toBe(0);
    expect([...restartLines(), ...warnings()]).toEqual([]);
  });

  it('that the machine has restarted, and whose unit cannot be written anew, is one line with what repeats it', async () => {
    await command({ deferRouterRefresh: true });
    Object.assign(machine, { router: 'current', unitStays: true });
    await endOfSetup();
    await endOfSetup();
    expect(machine.restarts).toBe(0);
    expect(warnings()).toEqual([
      expect.stringMatching(
        // The engine that was tried, by its path: a bare `renet` can be another one.
        /unit of rediacc-router on web could not be written anew, so it can still be.*rdc term connect web -c "sudo \/r\/renet proxy install && /
      ),
    ]);
  });

  it('is no matter for a command that only reads', async () => {
    await command({}, { access: 'read-only' });
    expect(sftp.exec.mock.calls.some(([c]) => c.includes('ROUTER_OLD'))).toBe(false);
    expect(machine.restarts).toBe(0);
  });
});

describe('a hub that runs an older engine', () => {
  const hubLines = () => h.info.mock.calls.filter(([l]) => /rediacc-hub/.test(l));
  beforeEach(() => void Object.assign(machine, { router: 'current', hub: 'old' }));

  it('is restarted once, and the router stays as it is', async () => {
    for (const same of [false, false, true]) await command({ deferRouterRefresh: true }, { same });
    expect([machine.hubRestarts, machine.restarts, hubLines().length]).toEqual([1, 0, 1]);
    expect(warnings()).toEqual([]);
  });

  it('is restarted with the router when both are older', async () => {
    machine.router = 'old';
    await command();
    await command();
    expect([machine.hubRestarts, machine.restarts]).toEqual([1, 1]);
  });

  it('is not restarted again and again while the router cannot be restarted', async () => {
    Object.assign(machine, { router: 'old', canRestart: false });
    for (let i = 0; i < 4; i += 1) await command();
    await command({ deferRouterRefresh: true });
    await endOfSetup();
    expect(machine.hubRestarts).toBe(1);
  });

  it('is a warning with the command when it is left alone or cannot be restarted', async () => {
    await command({ skipRouterRestart: true });
    expect(machine.hubRestarts).toBe(0);
    machine.canRestart = false;
    // Its restart signs everybody out, so one that did not help is not repeated: each command says it instead.
    for (let i = 0; i < 3; i += 1) await command();
    expect(machine.hubRestarts).toBe(1);
    const hub = named().filter((l) => /rediacc-hub on web .*restart-services web/.test(l));
    expect(hub).toHaveLength(4);
  });
});

it.each(['none', 'current'] as const)(
  'a machine whose router is %s hears nothing',
  async (router) => {
    machine.router = router;
    await command();
    await command({ skipRouterRestart: true });
    expect(machine.restarts).toBe(0);
    expect([...restartLines(), ...warnings()]).toEqual([]);
  }
);

describe('the look itself, in a real shell', () => {
  const dir = mkdtempSync(join(tmpdir(), 'router-look-'));
  const script = (name: string, body: string) => {
    writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  };
  /** `tried`: the machine has noted that both were restarted for this engine. */
  const look = async (pid: string, current: string, tried = false) => {
    const real = realpathSync(current);
    // Only root can read the note where root's umask is 077.
    script('cat', tried ? `[ -n "$AS_ROOT" ] && echo ${real}:${statSync(real).ino}` : 'exit 1');
    script('systemctl', `echo ${pid}`);
    script('sudo', 'AS_ROOT=1 exec "$@"');
    rmSync(join(dir, 'current'), { force: true });
    symlinkSync(current, join(dir, 'current'));
    const { olderEngineCheck } = await import('../renet/router-engine.js');
    const body = `set -eu; ${olderEngineCheck(join(dir, 'current'), (word) => `echo ${word}`)}; echo END`;
    const env = { PATH: `${dir}:/usr/bin:/bin` };
    return execFileSync('/bin/sh', ['-c', body], { env, encoding: 'utf-8' }).trim().split('\n');
  };

  it('compares the program of the running process with the one that current names', async () => {
    const own = String(process.pid);
    expect(await look(own, process.execPath)).toEqual(['END']);
    expect(await look(own, '/bin/sh')).toEqual(['ROUTER_OLD', 'HUB_OLD', 'END']);
    expect(await look(own, '/bin/sh', true)).toEqual(['ROUTER_STAYS', 'HUB_STAYS', 'END']);
    // No service, no unit, and a process that has just ended.
    for (const pid of ['0', '', '999999999']) expect(await look(pid, '/bin/sh')).toEqual(['END']);
  });

  it('restarts a running router only, and notes for which engine it did', async () => {
    const { buildRouterRefreshCommand } = await import('../renet/router-engine.js');
    const renet = join(dir, 'renet');
    script('sudo', 'exec "$@"');
    script('tee', `cat > ${join(dir, 'noted')}`);
    script('cat', 'exec /bin/cat "$@"');
    const refresh = (isActive: boolean, installs: boolean) => {
      script('systemctl', `[ "$1" = restart ] || exit ${isActive ? 0 : 3}`);
      script('renet', `exit ${installs ? 0 : 1}`);
      rmSync(join(dir, 'noted'), { force: true });
      const command = buildRouterRefreshCommand(renet, renet);
      const env = { PATH: `${dir}:/usr/bin:/bin` };
      const said = execFileSync('/bin/sh', ['-c', command], { env, encoding: 'utf-8' }).trim();
      return [said, existsSync(join(dir, 'noted'))];
    };
    expect(refresh(false, true)).toEqual(['', false]);
    expect(refresh(true, true)).toEqual(['RESTARTED', true]);
    expect(refresh(true, false)).toEqual(['RESTART_FAILED', false]);
  });

  it('a router that the machine has restarted by itself still gets its unit written anew', async () => {
    const { renewUnit } = await import('../renet/router-engine.js');
    const unit = join(dir, 'router.service');
    const renew = (after: string, installs = true) => {
      writeFileSync(unit, 'as before');
      script('sudo', 'exec "$@"');
      script('systemctl', 'exit 0');
      script('renet', installs ? `printf '%s' '${after}' > ${unit}` : 'exit 1');
      const env = { PATH: `${dir}:/usr/bin:/bin` };
      const command = `set -eu; ${renewUnit(join(dir, 'renet'), unit)}`;
      return execFileSync('/bin/sh', ['-c', command], { env, encoding: 'utf-8' }).trim();
    };
    expect(renew('as before')).toBe('');
    // Its text has changed, so the running router has the old one.
    expect(renew('another')).toBe('RESTARTED');
    expect(renew('another', false)).toBe('UNIT_STAYS');
  });

  it('a restart that was put off is left out only when the router is proven to be on the engine', async () => {
    const { unlessCurrent } = await import('../renet/router-engine.js');
    script('sudo', 'AS_ROOT=1 exec "$@"');
    script('cat', 'exit 1');
    const late = (pid: string, current: string) => {
      script('systemctl', `echo ${pid}`);
      rmSync(join(dir, 'current'), { force: true });
      symlinkSync(current, join(dir, 'current'));
      const command = `set -eu; ${unlessCurrent('rediacc-router', join(dir, 'current'), 'echo RUNS', ':')}`;
      const env = { PATH: `${dir}:/usr/bin:/bin` };
      return execFileSync('/bin/sh', ['-c', command], { env, encoding: 'utf-8' }).trim();
    };
    const own = String(process.pid);
    expect(late(own, process.execPath)).toBe('');
    expect(late(own, '/bin/sh')).toBe('RUNS');
    // No process, no right to look, and a `current` that leads nowhere: what it runs is unknown.
    for (const pid of ['0', '', '999999999']) expect(late(pid, '/bin/sh')).toBe('RUNS');
    expect(late('0', '/nowhere/x')).toBe('RUNS');
  });
});
