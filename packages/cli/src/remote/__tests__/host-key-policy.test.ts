/**
 * Inside a container executor (REDIACC_EXECUTOR_ORG_ID set) SSH reaches only a machine whose host
 * key is pinned: the SFTP connect and the rsync transport both refuse an unpinned one before any
 * socket opens. A laptop keeps connecting to an unpinned machine (a first `machine setup`).
 */
import type { Client as SSHClient } from 'ssh2';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { seamedSftpClient } from '../../__tests__/sftp-client-seam.js';
import { buildDeltaSshOptions } from '../../services/renet/renet-binary-transfer.js';
import {
  assertHostKeyPinned,
  HOST_KEY_UNPINNED_CODE,
  HostKeyUnpinnedError,
  requiresPinnedHostKey,
} from '../host-key-policy.js';

const EXECUTOR = { REDIACC_EXECUTOR_ORG_ID: 'org-1' };
const PINNED =
  '10.0.0.5 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAICrdYxwn02/Fqco8Pn6DTkW6dG2yogjIOe4K1bxuw06f';

/** An ssh2 client that records whether a connect was attempted, then fails it as unreachable would. */
function plantedClient(): { client: SSHClient; connects: unknown[] } {
  const connects: unknown[] = [];
  const handlers = new Map<string, (arg?: unknown) => void>();
  const client = {
    on(event: string, handler: (arg?: unknown) => void) {
      handlers.set(event, handler);
      return client;
    },
    connect(config: unknown) {
      connects.push(config);
      queueMicrotask(() => handlers.get('error')?.(Object.assign(new Error('refused'), {})));
      return client;
    },
    end() {
      return client;
    },
    removeAllListeners() {
      return client;
    },
  } as unknown as SSHClient;
  return { client, connects };
}

function sftp(knownHosts?: string) {
  const planted = plantedClient();
  const client = seamedSftpClient(
    {
      host: '10.0.0.5',
      port: 22,
      username: 'root',
      privateKey: 'k',
      machineName: 'hostinger',
      ...(knownHosts ? { knownHosts } : {}),
      timeout: 1000,
    },
    () => planted.client,
    () => Promise.resolve(undefined)
  );
  return { client, connects: planted.connects };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('assertHostKeyPinned', () => {
  it('refuses an unpinned machine inside an executor, naming the fix', () => {
    expect(() => assertHostKeyPinned({ host: 'h', port: 22, machineName: 'm1' }, EXECUTOR)).toThrow(
      HostKeyUnpinnedError
    );
    try {
      assertHostKeyPinned({ host: 'h', port: 22, machineName: 'm1' }, EXECUTOR);
    } catch (error) {
      expect((error as HostKeyUnpinnedError).code).toBe(HOST_KEY_UNPINNED_CODE);
      expect((error as Error).message).toContain('rdc machine scan-keys m1');
    }
  });

  it('admits a pinned machine inside an executor, and any machine on a laptop (controls)', () => {
    expect(() =>
      assertHostKeyPinned({ host: 'h', port: 22, knownHosts: PINNED }, EXECUTOR)
    ).not.toThrow();
    expect(() => assertHostKeyPinned({ host: 'h', port: 22 }, {})).not.toThrow();
    expect(requiresPinnedHostKey({ REDIACC_EXECUTOR_ORG_ID: '  ' })).toBe(false);
  });
});

describe('SFTPClient in an executor', () => {
  it('refuses an unpinned machine before any connect', async () => {
    vi.stubEnv('REDIACC_EXECUTOR_ORG_ID', 'org-1');
    const { client, connects } = sftp();
    await expect(client.connect()).rejects.toMatchObject({ code: HOST_KEY_UNPINNED_CODE });
    expect(connects).toHaveLength(0);
  });

  it('dials a pinned machine, with host-key verification installed (control)', async () => {
    vi.stubEnv('REDIACC_EXECUTOR_ORG_ID', 'org-1');
    const { client, connects } = sftp(PINNED);
    await expect(client.connect()).rejects.not.toBeInstanceOf(HostKeyUnpinnedError);
    expect(connects).toHaveLength(1);
    expect((connects[0] as { hostVerifier?: unknown }).hostVerifier).toBeTypeOf('function');
  });
});

describe('the rsync transport in an executor', () => {
  it('refuses the unchecked transport for an unpinned machine', () => {
    expect(() =>
      buildDeltaSshOptions({ host: '10.0.0.5', port: 22 }, '/k', null, EXECUTOR)
    ).toThrow(HostKeyUnpinnedError);
  });

  it('keeps strict checking for a pinned machine (control)', () => {
    const opts = buildDeltaSshOptions({ host: '10.0.0.5', port: 22 }, '/k', '/kh', EXECUTOR);
    expect(opts).toContain('StrictHostKeyChecking=yes');
  });
});
