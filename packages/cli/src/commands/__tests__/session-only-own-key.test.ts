/**
 * Every session with the key of an app asks for this key alone, and a terminal is refused when the line of the key cannot be written. With the key of the machine nothing is asked for.
 */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConnectionDetails } from '../../services/machine/ssh-connection.js';

const h = vi.hoisted(() => ({
  opened: [] as { key: string; only: unknown }[],
  ownKey: true,
  place: vi.fn(),
  errors: [] as string[],
}));
const STOP = new Error('far enough');
vi.mock('../../remote/ssh/index.js', async (original) => ({
  ...(await original<object>()),
  testSSHConnectivity: () => Promise.resolve({ success: true }),
  SSHConnection: class {
    constructor(key: string, _hosts: string, options: { onlyThisKey?: boolean }) {
      h.opened.push({ key, only: options.onlyThisKey });
    }
    setup = () => Promise.reject(STOP);
    cleanup = () => Promise.resolve();
  },
}));
const details = (): ConnectionDetails =>
  ({
    ...{ host: '10.0.0.1', port: 22, user: 'op', known_hosts: 'k', datastore: '/d' },
    ...{ privateKey: h.ownKey ? 'APP' : 'MACHINE', ownKey: h.ownKey, environment: {} },
  }) as ConnectionDetails;
vi.mock('../../services/machine/ssh-connection.js', () => ({
  getSSHConnectionDetails: () => Promise.resolve(details()),
}));
vi.mock('../../services/repo/repo-key.js', () => ({ requireRepoKey: () => Promise.resolve() }));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  placeRepoKey: h.place,
  openRepoKey: h.place,
}));
vi.mock('../../services/repo/repo-mount-check.js', () => ({ assertRepoMountedOnMachine: vi.fn() }));
vi.mock('../../services/renet/renet-execution.js', () => ({
  acquireRemoteRenet: vi.fn(),
  readSSHKey: vi.fn(),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getLocalConfig: () => Promise.resolve({ machines: { m1: {} }, sshPrivateKey: 'MACHINE' }),
    getRepository: () => Promise.resolve({ repositoryGuid: 'g' }),
    getCurrent: () => Promise.resolve({}),
  },
}));
vi.mock('../../services/core/audit.js', () => ({ auditService: { recordOperation: vi.fn() } }));
vi.mock('../../utils/repo-target.js', async (original) => ({
  ...(await original<object>()),
  resolveConnectTarget: (target: string) =>
    Promise.resolve(
      target === 'm1'
        ? { kind: 'place', machineName: 'm1', label: 'm1' }
        : { kind: 'repo', repoKey: target, machineName: 'm1', label: 'm1' }
    ),
}));
vi.mock('../../utils/command-policy.js', async (original) => ({
  ...(await original<object>()),
  enforceResolvedTarget: () => Promise.resolve(),
}));
vi.mock('../../utils/agent-guard.js', async (original) => ({
  ...(await original<object>()),
  assertAgentMachineAccess: () => Promise.resolve(),
}));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  handleError: (error: Error) => void h.errors.push(error.message),
}));

const { registerTermCommands } = await import('../term.js');
const { setupRemoteEnvironment } = await import('../vscode.js');
const { openRepoTunnel, findFreeLocalPort } = await import(
  '../../services/repo/repo-ssh-tunnel.js'
);
const { detectServerPlatform, serverStatus } = await import(
  '../../services/core/vscode-server-remote.js'
);
const { getServerProvider } = await import('../../remote/vscode-server/index.js');

const term = async (target: string) => {
  const program = new Command().exitOverride();
  registerTermCommands(program);
  await program.parseAsync(['term', 'connect', target, '-c', 'ls'], { from: 'user' });
};
const SESSIONS: [string, () => Promise<unknown>][] = [
  ['a terminal', () => term('shop')],
  ['the environment of VS Code', () => setupRemoteEnvironment(details(), 'shop')],
  ['the browser server', () => serverStatus(getServerProvider(), details())],
  [
    'a tunnel',
    async () => {
      const localPort = await findFreeLocalPort();
      return openRepoTunnel({
        ...{ connectionDetails: details(), localPort },
        ...{ remoteIP: '127.0.1.1', remotePort: 80 },
      });
    },
  ],
];

beforeEach(() => {
  Object.assign(h, { opened: [], ownKey: true, errors: [] });
  h.place.mockReset().mockResolvedValue({ forwards: true });
  vi.spyOn(console, 'warn').mockReturnValue(undefined);
});

describe('a session with the key of the app', () => {
  it.each(SESSIONS)('%s offers this key alone', async (_name, open) => {
    await open().catch(() => undefined);
    expect(h.opened).toEqual([{ key: 'APP', only: true }]);
  });

  it('a terminal does not open when the line of the key was not written', async () => {
    h.place.mockRejectedValue(new Error('not written'));
    await term('shop');
    expect(h.errors).toEqual(['not written']);
    expect(h.opened).toEqual([]);
  });
});

describe('control: a session with the key of the machine', () => {
  it('goes as before', async () => {
    h.ownKey = false;
    await term('m1');
    expect(h.opened).toEqual([{ key: 'MACHINE', only: false }]);
    expect(h.place).not.toHaveBeenCalled();
  });

  it('is what installs the browser server, beside an app with its own key', async () => {
    await detectServerPlatform(details(), 'MACHINE').catch(() => undefined);
    expect(h.opened).toEqual([{ key: 'MACHINE', only: false }]);
  });
});
