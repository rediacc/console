import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetConnectionVaults = vi.fn();

vi.mock('../state.js', () => ({
  getStateProvider: vi.fn(() => ({
    vaults: {
      getConnectionVaults: mockGetConnectionVaults,
    },
  })),
}));

vi.mock('../config/config-resources.js', () => ({
  configService: {
    getRepository: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) => {
    if (params) {
      let result = key;
      for (const [k, v] of Object.entries(params)) {
        result += ` ${k}=${v}`;
      }
      return result;
    }
    return key;
  },
}));

import { WK_DATASTORE_PATH, WK_RUNTIME_DIR } from '@rediacc/shared/config/well-known.generated';
import { getSSHConnectionDetails } from '../machine/ssh-connection.js';

const baseMachineVault = {
  ip: '10.0.0.1',
  port: 22,
  known_hosts: 'ssh-ed25519 AAAA...',
  datastore: WK_DATASTORE_PATH,
  universalUser: 'rediacc',
};

const baseTeamVault = {
  SSH_PRIVATE_KEY: '-----BEGIN OPENSSH PRIVATE KEY-----\ntest\n-----END OPENSSH PRIVATE KEY-----',
};

const baseRepoVault = {
  path: '/home/my-app',
  networkId: '7104',
  networkMode: 'bridge',
  tag: 'latest',
  workingDirectory: `${WK_DATASTORE_PATH}/mounts/guid-1234`,
};

describe('getSSHConnectionDetails', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns machine-only connection details when no repository specified', async () => {
    mockGetConnectionVaults.mockResolvedValue({
      machineVault: baseMachineVault,
      teamVault: baseTeamVault,
    });

    const result = await getSSHConnectionDetails('team1', 'server-1');

    expect(result.host).toBe('10.0.0.1');
    expect(result.port).toBe(22);
    expect(result.user).toBe('rediacc');
    expect(result.datastore).toBe(WK_DATASTORE_PATH);
    expect(result.universalUser).toBe('rediacc');
    expect(result.environment).toEqual({
      REDIACC_TEAM: 'team1',
      REDIACC_MACHINE: 'server-1',
      REDIACC_DATASTORE_PATH: WK_DATASTORE_PATH,
      REDIACC_DATASTORE_USER: 'rediacc',
    });
    expect(result.workingDirectory).toBe(WK_DATASTORE_PATH);
    expect(result.repositoryPath).toBeUndefined();
    expect(result.networkId).toBeUndefined();
  });

  it('returns full repository connection details', async () => {
    mockGetConnectionVaults.mockResolvedValue({
      machineVault: baseMachineVault,
      teamVault: baseTeamVault,
      repositoryVault: baseRepoVault,
    });

    const result = await getSSHConnectionDetails('team1', 'server-1', 'my-app');

    expect(result.host).toBe('10.0.0.1');
    expect(result.datastore).toBe(WK_DATASTORE_PATH);
    expect(result.universalUser).toBe('rediacc');
    expect(result.repositoryPath).toBe('/home/my-app');
    expect(result.networkId).toBe('7104');
    expect(result.workingDirectory).toBe(`${WK_DATASTORE_PATH}/mounts/guid-1234`);
    expect(result.environment).toMatchObject({
      REDIACC_TEAM: 'team1',
      REDIACC_MACHINE: 'server-1',
      REDIACC_REPOSITORY: 'my-app',
      REDIACC_NETWORK_ID: '7104',
      REDIACC_WORKING_DIR: `${WK_DATASTORE_PATH}/mounts/guid-1234`,
      // Spelled out: the per-network directory layout is the contract with renet's runpaths.
      DOCKER_SOCKET: `${WK_RUNTIME_DIR}/net-7104/docker-7104.sock`,
      DOCKER_HOST: `unix://${WK_RUNTIME_DIR}/net-7104/docker-7104.sock`,
      REDIACC_DATASTORE_PATH: WK_DATASTORE_PATH,
      // renet creates the universal user rediacc as uid 7111 (config.RediaccUID).
      UNIVERSAL_USER_ID: '7111',
    });
    // REDIACC_DATASTORE names a datastore on the machine; a path never travels under it.
    expect(result.environment).not.toHaveProperty('REDIACC_DATASTORE');
  });

  it('uses sshUser from vault when available', async () => {
    mockGetConnectionVaults.mockResolvedValue({
      machineVault: { ...baseMachineVault, user: 'admin' },
      teamVault: baseTeamVault,
    });

    const result = await getSSHConnectionDetails('team1', 'server-1');
    expect(result.user).toBe('admin');
  });

  it('throws when machine has no IP address', async () => {
    mockGetConnectionVaults.mockResolvedValue({
      machineVault: { ...baseMachineVault, ip: undefined, host: undefined },
      teamVault: baseTeamVault,
    });

    await expect(getSSHConnectionDetails('team1', 'server-1')).rejects.toThrow(
      'errors.ssh.noIpAddress'
    );
  });

  it('throws when team has no SSH private key', async () => {
    mockGetConnectionVaults.mockResolvedValue({
      machineVault: baseMachineVault,
      teamVault: {},
    });

    await expect(getSSHConnectionDetails('team1', 'server-1')).rejects.toThrow(
      'errors.ssh.noPrivateKey'
    );
  });

  it('throws when machine has no known hosts', async () => {
    mockGetConnectionVaults.mockResolvedValue({
      machineVault: { ...baseMachineVault, known_hosts: '' },
      teamVault: baseTeamVault,
    });

    await expect(getSSHConnectionDetails('team1', 'server-1')).rejects.toThrow(
      'errors.ssh.noHostKey'
    );
  });

  it('falls back to host field when ip is not set', async () => {
    mockGetConnectionVaults.mockResolvedValue({
      machineVault: { ...baseMachineVault, ip: undefined, host: 'server.example.com' },
      teamVault: baseTeamVault,
    });

    const result = await getSSHConnectionDetails('team1', 'server-1');
    expect(result.host).toBe('server.example.com');
  });

  it('refuses a repository session with no network id instead of using the system Docker socket', async () => {
    mockGetConnectionVaults.mockResolvedValue({
      machineVault: baseMachineVault,
      teamVault: baseTeamVault,
      repositoryVault: undefined,
    });

    await expect(getSSHConnectionDetails('team1', 'server-1', 'my-app')).rejects.toThrow(
      'errors.ssh.noNetworkId repository=my-app'
    );
  });

  it('keeps the socket the vault resolved when the repository has one', async () => {
    mockGetConnectionVaults.mockResolvedValue({
      machineVault: {
        ...baseMachineVault,
        dockerSocket: `${WK_RUNTIME_DIR}/net-7104/docker-7104.sock`,
        dockerHost: `unix://${WK_RUNTIME_DIR}/net-7104/docker-7104.sock`,
      },
      teamVault: baseTeamVault,
      repositoryVault: baseRepoVault,
    });

    const result = await getSSHConnectionDetails('team1', 'server-1', 'my-app');
    expect(result.environment?.DOCKER_SOCKET).toBe(`${WK_RUNTIME_DIR}/net-7104/docker-7104.sock`);
  });

  it('env-mode secrets from repositoryVault.environment splat into the SSH env', async () => {
    mockGetConnectionVaults.mockResolvedValue({
      machineVault: baseMachineVault,
      teamVault: baseTeamVault,
      repositoryVault: {
        ...baseRepoVault,
        environment: {
          REDIACC_SECRET_STRIPE_KEY: 'sk_live_x',
          REDIACC_SECRET_DB_URL: 'postgres://h/d',
        },
      },
    });

    const result = await getSSHConnectionDetails('team1', 'server-1', 'my-app');
    expect(result.environment?.REDIACC_SECRET_STRIPE_KEY).toBe('sk_live_x');
    expect(result.environment?.REDIACC_SECRET_DB_URL).toBe('postgres://h/d');
  });

  it('says whether the key is the one of the repository, and leaves that one out when asked to', async () => {
    mockGetConnectionVaults.mockResolvedValue({
      machineVault: baseMachineVault,
      teamVault: baseTeamVault,
      repositoryVault: baseRepoVault,
    });
    const { configService } = await import('../config/config-resources.js');
    const details = (options?: { withMachineKey: boolean }) =>
      getSSHConnectionDetails('team1', 'server-1', 'my-app', options);

    const without = await details();
    expect(without.ownKey).toBe(false);

    vi.mocked(configService.getRepository).mockResolvedValue({
      repositoryGuid: 'guid-1234',
      sshPrivateKey: 'OWN',
    } as never);
    try {
      expect(await details()).toMatchObject({ ownKey: true, privateKey: 'OWN' });
      expect(await details({ withMachineKey: true })).toMatchObject({
        ownKey: false,
        privateKey: without.privateKey,
      });
    } finally {
      vi.mocked(configService.getRepository).mockResolvedValue(undefined);
    }
  });

  it('file-mode secretFiles do NOT propagate into the SSH session env', async () => {
    // secretFiles ride the vault stdin to renet (Step 6) so they reach a tmpfs file via Docker compose secrets, they must NEVER leak into the interactive shell, where they would be visible to docker exec, ps, and accidental shell logging.
    mockGetConnectionVaults.mockResolvedValue({
      machineVault: baseMachineVault,
      teamVault: baseTeamVault,
      repositoryVault: {
        ...baseRepoVault,
        environment: {},
        secretFiles: [{ name: 'STRIPE', value: 'sk_live_should_not_appear' }],
      },
    });

    const result = await getSSHConnectionDetails('team1', 'server-1', 'my-app');
    const envJson = JSON.stringify(result.environment);
    expect(envJson).not.toContain('sk_live_should_not_appear');
    expect(envJson).not.toContain('STRIPE');
  });
});
