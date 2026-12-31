/** Which container `repo tunnel` takes. A bare name and a fork under `latest` read the same, so the GUID decides. */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ open: vi.fn(), list: vi.fn(), entries: vi.fn(), ownKey: vi.fn() }));
vi.mock('../../services/repo/repo-ssh-tunnel.js', () => ({ openRepoTunnel: m.open }));
vi.mock('../../services/repo/repo-mount-check.js', () => ({ assertRepoMountedOnMachine: vi.fn() }));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({ openRepoKey: vi.fn() }));
vi.mock('../../services/renet/renet-execution.js', () => ({
  acquireRemoteRenet: vi.fn(),
  readSSHKey: vi.fn(),
}));
vi.mock('../../services/machine/machine-status.js', () => ({ fetchMachineStatus: m.list }));
vi.mock('../../services/machine/ssh-connection.js', () => ({
  getSSHConnectionDetails: () => Promise.resolve({ host: 'h', port: 22, ownKey: m.ownKey() }),
}));
vi.mock('../../remote/ssh/index.js', () => ({
  testSSHConnectivity: () => Promise.resolve({ success: true }),
}));
vi.mock('../../utils/spinner.js', () => ({
  withSpinner: (_text: string, run: () => unknown) => run(),
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: (repoKey: string) => Promise.resolve({ repoKey, machineName: 'm1' }),
}));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

const APP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COPY = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const MAIL = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const app = { repositoryGuid: APP };
const copy = { repositoryGuid: COPY, grandGuid: APP, parentGuid: APP };
/** The original under `live`, and a fork under `latest`. */
const DESK = [
  { name: 'desk:latest', config: copy },
  { name: 'desk:live', config: app },
  { name: 'mail:latest', config: { repositoryGuid: MAIL } },
];
const GRANDS: Record<string, string> = { desk: 'desk:live', shop: 'shop:latest' };
const keyOf = (ref: string): string => GRANDS[ref] ?? ref;
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    listRepositories: m.entries,
    getRepositoryKey: (ref: string) => Promise.resolve(keyOf(ref)),
    getRepository: async (ref: string) =>
      ((await m.entries()) as typeof DESK).find(({ name }) => name === keyOf(ref))?.config,
    getLocalConfig: () => Promise.resolve({ machines: { m1: {} }, sshPrivateKey: 'K', ssh: {} }),
  },
}));

const { registerRepoTunnelCommand } = await import('../repo-tunnel.js');

const box = (repository: string, name: string, ip: string, state = 'running') => ({
  repository,
  name,
  state,
  labels: { 'rediacc.service_ip': ip, 'rediacc.service_port': '80' },
});
const OPENED = new Error('opened');

/** The address that the tunnel goes to, or what was said instead. */
async function tunnel(ref: string, ...argv: string[]): Promise<unknown> {
  const repo = new Command('repo').exitOverride();
  registerRepoTunnelCommand(repo);
  const end = await repo
    .parseAsync(['tunnel', ref, ...argv], { from: 'user' })
    .catch((error: unknown) => error);
  return end === OPENED ? (m.open.mock.calls[0][0] as { remoteIP: string }).remoteIP : end;
}
const run = (...containers: unknown[]) => m.list.mockResolvedValue({ containers: { containers } });

beforeEach(() => {
  m.open.mockReset().mockRejectedValue(OPENED);
  m.entries.mockReset().mockResolvedValue(DESK);
});

describe('repo tunnel', () => {
  it.each([
    ['desk', '127.0.1.1'],
    ['desk:live', '127.0.1.1'],
    ['desk:latest', '127.0.2.2'],
  ])('%s goes to its own container while both run', async (ref, ip) => {
    run(box(COPY, 'web', '127.0.2.2'), box(APP, 'web', '127.0.1.1'));
    expect(await tunnel(ref)).toBe(ip);
    m.open.mockClear();
    expect(await tunnel(ref, '-c', 'web')).toBe(ip);
  });

  it('says once that it goes with the key of the machine, for an app without its own', async () => {
    run(box(APP, 'web', '127.0.1.1'));
    const said = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const lines = () =>
      said.mock.calls.filter(([text]) => String(text).includes('uses the key of m1'));
    m.ownKey.mockReturnValue(false);
    await tunnel('desk', '--url-only');
    expect(lines()).toHaveLength(1);
    said.mockClear();
    m.ownKey.mockReturnValue(true);
    await tunnel('desk');
    expect(lines()).toHaveLength(0);
    said.mockRestore();
  });

  it('says that the original does not run, with the command for the fork that does', async () => {
    run(
      box(APP, 'web', '127.0.1.1', 'exited'),
      box(COPY, 'web', '127.0.2.2'),
      box(MAIL, 'smtp', '127.0.3.3')
    );
    expect(
      await tunnel('desk', '-c', 'web', '--port', '81', '--local', '82', '--url-only')
    ).toMatchObject({
      message: 'No running containers found for repository "desk"',
      next: {
        summary: expect.stringContaining('"desk:live" does not run there') as string,
        options: [{ run: 'rdc repo tunnel desk:latest -c web --port 81 --local 82 --url-only' }],
      },
    });
    expect(await tunnel('desk', '-c', 'db')).toMatchObject({
      next: { options: [{ run: 'rdc repo tunnel desk:latest' }] },
    });
    expect(m.open).not.toHaveBeenCalled();
  });

  it('never names the original for a fork that does not run', async () => {
    run(box(APP, 'web', '127.0.1.1'));
    const end = await tunnel('desk:latest');
    expect(end).toEqual(new Error('No running containers found for repository "desk:latest"'));
    expect(end).not.toHaveProperty('next');
  });

  it('offers no other fork in the place of a fork', async () => {
    const qa = { repositoryGuid: MAIL, grandGuid: APP, parentGuid: APP };
    m.entries.mockResolvedValue([...DESK.slice(0, 2), { name: 'desk:qa', config: qa }]);
    run(box(MAIL, 'web', '127.0.4.4'));
    const end = await tunnel('desk:latest');
    expect(end).toEqual(new Error('No running containers found for repository "desk:latest"'));
    expect(end).not.toHaveProperty('next');
  });

  it('says only that nothing runs when no fork does', async () => {
    run(box(MAIL, 'smtp', '127.0.3.3'));
    const end = await tunnel('desk');
    expect(end).toEqual(new Error('No running containers found for repository "desk"'));
    expect(end).not.toHaveProperty('next');
  });

  it('goes by the name for a container that comes without an id', async () => {
    m.entries.mockResolvedValue([
      { name: 'shop:latest', config: app },
      { name: 'shop:qa', config: copy },
    ]);
    run(box('shop:qa:qa', 'web', '127.0.2.2'), box('shop', 'web', '127.0.1.1'));
    expect(await tunnel('shop')).toBe('127.0.1.1');
    m.open.mockClear();
    expect(await tunnel('shop:qa')).toBe('127.0.2.2');
    m.open.mockClear();
    run(box('shop:latest', 'web', '127.0.1.1'));
    expect(await tunnel('shop')).toBe('127.0.1.1');
  });
});
