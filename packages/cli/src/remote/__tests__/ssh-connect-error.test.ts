import { generateKeyPairSync } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { createServer, type Server } from 'node:net';
import type { Client as SSHClient } from 'ssh2';
import { afterEach, describe, expect, it } from 'vitest';
import { seamedSftpClient } from '../../__tests__/sftp-client-seam.js';
import { EXIT_CODES } from '../../types/index.js';
import { forgetLearnedIpv6, resolveWithin, type SFTPClient } from '../sftp/client.js';
import {
  classifySshConnectFailure,
  SshConnectError,
  type SshConnectFailureInput,
  type SshConnectFailureKind,
} from '../sftp/connect-error.js';

const privateKey = generateKeyPairSync('rsa', { modulusLength: 2048 })
  .privateKey.export({ type: 'pkcs1', format: 'pem' })
  .toString();

/** A stand-in for the ssh2 client: emits what the test scripts when connect() is called. */
function plantedClient(script: (emitter: EventEmitter) => void): () => SSHClient {
  return () => {
    const emitter = new EventEmitter() as EventEmitter & { connect: () => void; end: () => void };
    emitter.connect = () => setImmediate(() => script(emitter));
    emitter.end = () => undefined;
    return emitter as unknown as SSHClient;
  };
}

const timeoutError = () =>
  Object.assign(new Error('Timed out while waiting for handshake'), { level: 'client-timeout' });

async function connectError(client: SFTPClient): Promise<SshConnectError> {
  const error = await client.connect().then(
    () => undefined,
    (e: unknown) => e
  );
  expect(error).toBeInstanceOf(SshConnectError);
  return error as SshConnectError;
}

const base = { host: '192.0.2.10', port: 22, username: 'u', privateKey, timeout: 300 };

describe('classifySshConnectFailure', () => {
  const cases: [SshConnectFailureInput, SshConnectFailureKind][] = [
    [{ level: 'client-timeout', tcpConnected: false }, 'unreachable'],
    [{ level: 'client-timeout', tcpConnected: true }, 'handshake-timeout'],
    [{ level: 'client-socket', code: 'ETIMEDOUT', tcpConnected: false }, 'unreachable'],
    [{ level: 'client-socket', code: 'ECONNREFUSED', tcpConnected: false }, 'refused'],
    [{ level: 'client-socket', code: 'ENOTFOUND', tcpConnected: false }, 'other'],
    [{ level: 'client-authentication', tcpConnected: true }, 'auth'],
    [{ level: 'protocol', tcpConnected: true }, 'other'],
    [{ tcpConnected: false }, 'other'],
  ];
  it.each(cases)('%j -> %s', (input, kind) => {
    expect(classifySshConnectFailure(input)).toBe(kind);
  });
});

describe('SshConnectError', () => {
  const make = (kind: SshConnectFailureKind) =>
    new SshConnectError({ kind, host: 'h', port: 22, timeoutMs: 10000, cause: 'boom' });

  it('carries the code, exit code and retryability per kind', () => {
    expect(make('unreachable')).toMatchObject({
      errorCode: 'EGRESS_UNREACHABLE',
      exitCode: EXIT_CODES.NETWORK_ERROR,
      retryable: true,
    });
    expect(make('refused')).toMatchObject({
      errorCode: 'SSH_REFUSED',
      exitCode: 6,
      retryable: true,
    });
    expect(make('handshake-timeout')).toMatchObject({
      errorCode: 'SSH_HANDSHAKE_TIMEOUT',
      exitCode: 6,
      retryable: true,
    });
    expect(make('auth')).toMatchObject({
      errorCode: 'SSH_AUTH_FAILED',
      exitCode: 1,
      retryable: false,
    });
    const other = make('other');
    expect(other.errorCode).toBeUndefined();
    expect(other.exitCode).toBe(1);
    expect(other.message).toBe('SSH connection error: boom');
  });

  it('names the cause of an unreachable target', () => {
    const msg = make('unreachable').message;
    expect(msg).toContain('h:22 never answered the TCP connection attempt within 10 s');
    expect(msg).toContain('a firewall may be dropping the traffic');
    expect(make('unreachable').name).toBe('SshConnectError');
  });
});

describe('SFTPClient.connect classification', () => {
  const servers: Server[] = [];
  afterEach(() => {
    for (const s of servers.splice(0)) s.close();
  });

  it('a timeout with no connect event is unreachable', async () => {
    const client = seamedSftpClient(
      base,
      plantedClient((e) => e.emit('error', timeoutError()))
    );
    const error = await connectError(client);
    expect(error.kind).toBe('unreachable');
    expect(error.errorCode).toBe('EGRESS_UNREACHABLE');
    expect(error.message).toContain('192.0.2.10:22');
  });

  it('a timeout after the connect event is a handshake timeout', async () => {
    const client = seamedSftpClient(
      base,
      plantedClient((e) => {
        e.emit('connect');
        e.emit('error', timeoutError());
      })
    );
    expect((await connectError(client)).kind).toBe('handshake-timeout');
  });

  it('a real connect to a closed loopback port is refused', async () => {
    const probe = createServer();
    await new Promise<void>((r) => probe.listen(0, '127.0.0.1', r));
    const port = (probe.address() as { port: number }).port;
    await new Promise<void>((r) => probe.close(() => r()));
    const error = await connectError(seamedSftpClient({ ...base, host: '127.0.0.1', port }));
    expect(error.kind).toBe('refused');
    expect(error.errorCode).toBe('SSH_REFUSED');
  });

  it('a real listener that never sends a banner is a handshake timeout', async () => {
    const server = createServer(() => undefined);
    servers.push(server);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as { port: number }).port;
    const error = await connectError(seamedSftpClient({ ...base, host: '127.0.0.1', port }));
    expect(error.kind).toBe('handshake-timeout');
    expect(error.errorCode).toBe('SSH_HANDSHAKE_TIMEOUT');
  });
});

describe('SFTPClient.connect IPv6 retry', () => {
  // Each test starts with nothing learned: a successful IPv6 retry is remembered for the process.
  afterEach(() => forgetLearnedIpv6());
  const v4 = '192.0.2.10';
  const v6 = '2001:db8::22';
  type Outcome = 'unreachable' | 'refused' | 'auth' | 'ready';

  const socketError = (message: string, code: string) =>
    Object.assign(new Error(message), { level: 'client-socket', code });
  const authError = () =>
    Object.assign(new Error('All configured authentication methods failed'), {
      level: 'client-authentication',
    });

  const OUTCOME_EVENTS: Record<Outcome, [string, unknown?][]> = {
    unreachable: [['error', timeoutError()]],
    refused: [['error', socketError('connect ECONNREFUSED', 'ECONNREFUSED')]],
    auth: [['connect'], ['error', authError()]],
    ready: [['connect'], ['ready']],
  };

  function emitOutcome(emitter: EventEmitter, outcome: Outcome): void {
    for (const [event, payload] of OUTCOME_EVENTS[outcome]) emitter.emit(event, payload);
  }

  /** A planted ssh2 client per connect, scripted by the host it is asked to reach; records every host tried. */
  function byHost(outcomes: Record<string, Outcome>) {
    const tried: string[] = [];
    const create = () => {
      const emitter = new EventEmitter() as EventEmitter & {
        connect: (c: { host: string }) => void;
        end: () => void;
        destroy: () => void;
        sftp: (cb: (err: Error | undefined, sftp: unknown) => void) => void;
      };
      emitter.connect = ({ host }) => {
        tried.push(host);
        setImmediate(() => emitOutcome(emitter, outcomes[host] ?? 'unreachable'));
      };
      emitter.end = () => undefined;
      emitter.destroy = () => undefined;
      emitter.sftp = (cb) => cb(undefined, { end: () => undefined });
      return emitter as unknown as SSHClient;
    };
    return { tried, create };
  }

  const noAaaa = () => Promise.resolve(undefined);

  it('an unreachable IPv4 host is retried over the configured IPv6 address', async () => {
    const { tried, create } = byHost({ [v4]: 'unreachable', [v6]: 'ready' });
    const client = seamedSftpClient({ ...base, host: v4, ipv6: v6 }, create, noAaaa);
    await client.connect();
    expect(client.isConnected()).toBe(true);
    expect(tried).toEqual([v4, v6]);
  });

  it('an unreachable hostname is retried over its AAAA record', async () => {
    const { tried, create } = byHost({ 'm.example.test': 'unreachable', [v6]: 'ready' });
    const asked: string[] = [];
    const client = seamedSftpClient({ ...base, host: 'm.example.test' }, create, (h) => {
      asked.push(h);
      return Promise.resolve(v6);
    });
    await client.connect();
    expect(client.isConnected()).toBe(true);
    expect(asked).toEqual(['m.example.test']);
    expect(tried).toEqual(['m.example.test', v6]);
  });

  it('with no IPv6 address the original EGRESS_UNREACHABLE surfaces', async () => {
    const { tried, create } = byHost({ [v4]: 'unreachable' });
    const resolver = () => Promise.reject(new Error('an IP literal host must not be resolved'));
    const error = await connectError(seamedSftpClient({ ...base, host: v4 }, create, resolver));
    expect(error.errorCode).toBe('EGRESS_UNREACHABLE');
    expect(error.host).toBe(v4);
    expect(error.ipv6Attempt).toBeUndefined();
    expect(tried).toEqual([v4]);
  });

  it('a hostname without an AAAA record surfaces EGRESS_UNREACHABLE after one attempt', async () => {
    const { tried, create } = byHost({});
    const error = await connectError(
      seamedSftpClient({ ...base, host: 'm.example.test' }, create, noAaaa)
    );
    expect(error.errorCode).toBe('EGRESS_UNREACHABLE');
    expect(tried).toEqual(['m.example.test']);
  });

  it('a failed IPv6 retry keeps the primary error and names the retry', async () => {
    const { tried, create } = byHost({ [v4]: 'unreachable', [v6]: 'refused' });
    const error = await connectError(
      seamedSftpClient({ ...base, host: v4, ipv6: v6 }, create, noAaaa)
    );
    expect(error.errorCode).toBe('EGRESS_UNREACHABLE');
    expect(error.host).toBe(v4);
    expect(error.ipv6Attempt?.host).toBe(v6);
    expect(error.message).toContain(`The IPv6 address ${v6} was tried next and failed too`);
    expect(tried).toEqual([v4, v6]);
  });

  it.each<Outcome>(['refused', 'auth'])('a %s failure never retries over IPv6', async (outcome) => {
    const { tried, create } = byHost({ [v4]: outcome, [v6]: 'ready' });
    const error = await connectError(
      seamedSftpClient({ ...base, host: v4, ipv6: v6 }, create, noAaaa)
    );
    expect(error.kind).toBe(outcome);
    expect(tried).toEqual([v4]);
  });

  it('a late ready from the replaced client never takes over the IPv6 session', async () => {
    const clients: (EventEmitter & { sftpCalls?: number; ended?: number })[] = [];
    const { create } = byHost({ [v4]: 'unreachable', [v6]: 'ready' });
    const tracking = () => {
      const c = create() as unknown as EventEmitter & {
        sftp: (cb: (err: Error | undefined, sftp: unknown) => void) => void;
        end: () => void;
        sftpCalls?: number;
        ended?: number;
      };
      const sftp = c.sftp;
      c.sftpCalls = 0;
      c.ended = 0;
      c.sftp = (cb) => {
        c.sftpCalls = (c.sftpCalls ?? 0) + 1;
        sftp(cb);
      };
      c.end = () => {
        c.ended = (c.ended ?? 0) + 1;
      };
      clients.push(c);
      return c as unknown as SSHClient;
    };
    const client = seamedSftpClient({ ...base, host: v4, ipv6: v6 }, tracking, noAaaa);
    await client.connect();
    const endedBefore = clients[0]?.ended ?? 0;
    clients[0]?.emit('ready');
    expect(clients[0]?.sftpCalls).toBe(0);
    expect(clients[0]?.ended).toBe(endedBefore + 1);
    expect(clients[1]?.sftpCalls).toBe(1);
    expect(client.isConnected()).toBe(true);
  });

  it.each(['192.0.2.99', 'not-an-address'])(
    'a configured ipv6 that is no IPv6 literal (%s) is never a retry target',
    async (bogus) => {
      const { tried, create } = byHost({ [v4]: 'unreachable' });
      const error = await connectError(
        seamedSftpClient({ ...base, host: v4, ipv6: bogus }, create, noAaaa)
      );
      expect(error.errorCode).toBe('EGRESS_UNREACHABLE');
      expect(error.ipv6Attempt).toBeUndefined();
      expect(tried).toEqual([v4]);
    }
  );

  it('a hung AAAA resolver answers undefined once its time is up', async () => {
    const started = Date.now();
    const hung = () => new Promise<string | undefined>(() => undefined);
    await expect(resolveWithin(hung, 'm.example.test', 50)).resolves.toBeUndefined();
    expect(Date.now() - started).toBeLessThan(2_000);
    await expect(resolveWithin(() => Promise.resolve(v6), 'm', 50)).resolves.toBe(v6);
    await expect(resolveWithin(() => Promise.reject(new Error('x')), 'm', 50)).resolves.toBe(
      undefined
    );
  });

  it('the IPv6 retry runs with the same readyTimeout as the first attempt', async () => {
    const timeouts: number[] = [];
    const { create } = byHost({ [v4]: 'unreachable', [v6]: 'unreachable' });
    const recording = () => {
      const c = create() as unknown as {
        connect: (cfg: { host: string; readyTimeout: number }) => void;
      };
      const connect = c.connect;
      c.connect = (cfg) => {
        timeouts.push(cfg.readyTimeout);
        connect(cfg);
      };
      return c as unknown as SSHClient;
    };
    await connectError(seamedSftpClient({ ...base, host: v4, ipv6: v6 }, recording, noAaaa));
    expect(timeouts).toEqual([base.timeout, base.timeout]);
  });

  it('a late close from the replaced client leaves the IPv6 session connected', async () => {
    const clients: EventEmitter[] = [];
    const { create } = byHost({ [v4]: 'unreachable', [v6]: 'ready' });
    const tracking = () => {
      const c = create();
      clients.push(c as unknown as EventEmitter);
      return c;
    };
    const client = seamedSftpClient({ ...base, host: v4, ipv6: v6 }, tracking, noAaaa);
    await client.connect();
    clients[0]?.emit('close');
    expect(client.isConnected()).toBe(true);
  });

  // A warm container executor (eu-bench's, 2026-11-27) reaches hostinger only over IPv6: every connect used to pay the full readyTimeout on the dead IPv4 first.
  describe('the learned IPv6 address', () => {
    it('reports the address the session connected over', async () => {
      const { create } = byHost({ [v4]: 'unreachable', [v6]: 'ready' });
      const client = seamedSftpClient({ ...base, host: v4, ipv6: v6 }, create, noAaaa);
      expect(client.dialedHost).toBe(v4);
      await client.connect();
      expect(client.dialedHost).toBe(v6);
    });

    it('is dialed first by a later connect to the same host, with no IPv4 attempt', async () => {
      const first = byHost({ [v4]: 'unreachable', [v6]: 'ready' });
      await seamedSftpClient({ ...base, host: v4, ipv6: v6 }, first.create, noAaaa).connect();
      const second = byHost({ [v4]: 'unreachable', [v6]: 'ready' });
      const client = seamedSftpClient({ ...base, host: v4, ipv6: v6 }, second.create, noAaaa);
      await client.connect();
      expect(second.tried).toEqual([v6]);
      expect(client.dialedHost).toBe(v6);
    });

    it('is forgotten once it stops answering, and the configured host is dialed again', async () => {
      await seamedSftpClient(
        { ...base, host: v4, ipv6: v6 },
        byHost({ [v4]: 'unreachable', [v6]: 'ready' }).create,
        noAaaa
      ).connect();
      const later = byHost({ [v4]: 'ready', [v6]: 'unreachable' });
      const client = seamedSftpClient({ ...base, host: v4, ipv6: v6 }, later.create, noAaaa);
      await client.connect();
      expect(later.tried).toEqual([v6, v4]);
      expect(client.dialedHost).toBe(v4);
      const third = byHost({ [v4]: 'ready' });
      await seamedSftpClient({ ...base, host: v4, ipv6: v6 }, third.create, noAaaa).connect();
      expect(third.tried).toEqual([v4]);
    });

    it('stays learned when a dial to it is given up, and no other address is tried', async () => {
      await seamedSftpClient(
        { ...base, host: v4, ipv6: v6 },
        byHost({ [v4]: 'unreachable', [v6]: 'ready' }).create,
        noAaaa
      ).connect();
      const ended = byHost({ [v4]: 'ready', [v6]: 'unreachable' });
      const client = seamedSftpClient({ ...base, host: v4, ipv6: v6 }, ended.create, noAaaa);
      const connecting = client.connect();
      client.giveUp();
      await expect(connecting).rejects.toBeInstanceOf(SshConnectError);
      expect(ended.tried).toEqual([v6]);
      const later = byHost({ [v6]: 'ready' });
      await seamedSftpClient({ ...base, host: v4, ipv6: v6 }, later.create, noAaaa).connect();
      expect(later.tried).toEqual([v6]);
    });

    it('a machine down on both addresses costs two dials, not three', async () => {
      await seamedSftpClient(
        { ...base, host: v4, ipv6: v6 },
        byHost({ [v4]: 'unreachable', [v6]: 'ready' }).create,
        noAaaa
      ).connect();
      const down = byHost({ [v4]: 'unreachable', [v6]: 'unreachable' });
      const client = seamedSftpClient({ ...base, host: v4, ipv6: v6 }, down.create, noAaaa);
      const error = await client.connect().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(SshConnectError);
      expect(down.tried).toEqual([v6, v4]);
      // The learned IPv6 failure rides on the thrown error (withIpv6Attempt), not only the dial order (review a3d0b476.1).
      expect((error as SshConnectError).ipv6Attempt?.host).toBe(v6);
      expect((error as SshConnectError).message).toContain(v6);
    });

    it('is dropped when the recorded IPv6 changed since it was learned', async () => {
      await seamedSftpClient(
        { ...base, host: v4, ipv6: v6 },
        byHost({ [v4]: 'unreachable', [v6]: 'ready' }).create,
        noAaaa
      ).connect();
      const moved = '2001:db8::99';
      const later = byHost({ [v4]: 'unreachable', [moved]: 'ready' });
      const client = seamedSftpClient({ ...base, host: v4, ipv6: moved }, later.create, noAaaa);
      await client.connect();
      expect(later.tried).toEqual([v4, moved]);
      expect(client.dialedHost).toBe(moved);
    });

    it('is not learned for another port of the same host', async () => {
      await seamedSftpClient(
        { ...base, host: v4, ipv6: v6 },
        byHost({ [v4]: 'unreachable', [v6]: 'ready' }).create,
        noAaaa
      ).connect();
      const other = byHost({ [v4]: 'ready' });
      await seamedSftpClient({ ...base, host: v4, port: 2222 }, other.create, noAaaa).connect();
      expect(other.tried).toEqual([v4]);
    });
  });

  it('an unreachable IPv4 with no IPv6 address names how to record one', async () => {
    const { create } = byHost({ [v4]: 'unreachable' });
    const error = await connectError(seamedSftpClient({ ...base, host: v4 }, create, noAaaa));
    expect(error.errorCode).toBe('EGRESS_UNREACHABLE');
    expect(error.message).toContain('--public-ipv6');
    const hostname = await connectError(
      seamedSftpClient({ ...base, host: 'm.example.test' }, byHost({}).create, noAaaa)
    );
    expect(hostname.message).not.toContain('--public-ipv6');
  });
});
