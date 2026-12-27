/**
 * MachineConnectionManager - refcounted SSH/SFTP connection pool.
 *
 * This is the only module in the CLI allowed to construct an SFTPClient; the
 * `custom/no-direct-sftp-client` ESLint rule enforces that. Everything else takes
 * a lease:
 *
 *   const lease = await machineConnections.acquireFor(machine, sshPrivateKey);
 *   try { ... lease.sftp ... } finally { lease.release(); }
 *
 * Connections are keyed by host:port:user plus a fingerprint of the credentials
 * they were opened with, and are shared across concurrent callers via leases. The
 * first acquire opens the connection, subsequent acquires reuse it (concurrent
 * connects are deduped on a shared promise), and the last release() closes it.
 * Dead sessions are evicted and replaced with a fresh SFTPClient instance, because
 * an ended ssh2 client is never reused.
 */

import { createHash } from 'node:crypto';
import { DEFAULTS } from '@rediacc/shared/config';
import { SFTPClient, type SFTPClientConfig } from '../../remote/sftp/index.js';
import type { MachineConfig } from '../../types/index.js';
import { configService } from '../config/config-resources.js';
import { readSSHKey } from './ssh-key.js';

/**
 * A refcounted handle on a shared SSH/SFTP connection, acquired from raw connect
 * options. Internal: config-based callers go through withPooledSftp, which owns
 * the lease for them. Machine-based callers get a MachineConnectionLease.
 */
interface SftpConnectionLease {
  /** Live SFTP client (replaced transparently after a dead-session evict). */
  readonly sftp: SFTPClient;
  /** Re-check liveness, reconnecting if the session died. Returns the live client. */
  ensure(): Promise<SFTPClient>;
  /** Drop this lease's reference. The last release closes the connection. */
  release(): void;
}

/** A lease acquired for a configured machine, carrying the resolved machine and key. */
export interface MachineConnectionLease {
  /** Live SFTP client (replaced transparently after a dead-session evict). */
  readonly sftp: SFTPClient;
  /** Re-check liveness, reconnecting if the session died. Returns the live client. */
  ensure(): Promise<SFTPClient>;
  /** Drop this lease's reference. The last release closes the connection. */
  release(): void;
  readonly machine: MachineConfig;
  readonly sshPrivateKey: string;
}

/** How long a caller waits for a connect: a time, a signal that ends it, or both. */
export interface ConnectLimit {
  withinMs?: number;
  signal?: AbortSignal;
}

interface ConnectionEntry {
  key: string;
  clientConfig: SFTPClientConfig;
  sftp: SFTPClient;
  refCount: number;
  /** How many of them wait for the connect only up to a limit. */
  hurried: number;
  /** In-flight connect/reconnect, shared so concurrent acquires dedupe. */
  connectPromise: Promise<void> | null;
  /** Pending idle close, cancelled when the entry is re-acquired. */
  lingerTimer: NodeJS.Timeout | null;
}

/**
 * How long a released connection lingers before closing (0 = historical
 * close-at-refcount-zero, the DEFAULT).
 *
 * OFF by default on purpose: an open SSH socket is a ref'd libuv handle, so a
 * lingering connection prevents a short-lived CLI process from exiting until
 * the linger elapses (observed live, `machine setup` hung for minutes after
 * completing; unref'ing the TIMER does not unref the SOCKET). Only a
 * long-lived process wants this, and exactly one exists: the executor daemon,
 * whose server sets REDIACC_SSH_LINGER_MS for its own process at startup so
 * re-acquires within the window skip the ~300ms SSH handshake.
 */
function idleLingerMs(): number {
  const raw = process.env.REDIACC_SSH_LINGER_MS;
  if (raw !== undefined) {
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 0) return parsed;
  }
  return 0;
}

/**
 * Sessions to the same host:port:user opened with different credentials are not
 * interchangeable: a per-repo key (which the remote authorizes with a `command=`
 * sandbox) must never be served out of a session opened with the team key, and a
 * session opened without host-key pinning must not satisfy a caller that asked
 * for it. Fold the credentials into the pool key so those are separate entries.
 */
function credentialFingerprint(config: SFTPClientConfig): string {
  // JSON encoding keeps the three fields unambiguously separated.
  const material = JSON.stringify([
    config.privateKey,
    config.passphrase ?? '',
    config.knownHosts ?? '',
  ]);
  return createHash('sha256').update(material).digest('hex').slice(0, 16);
}

function connectionKey(config: SFTPClientConfig): string {
  const port = config.port ?? DEFAULTS.SSH.PORT;
  return `${config.host}:${port}:${config.username}:${credentialFingerprint(config)}`;
}

/**
 * The canonical SFTP connect options for a configured machine.
 *
 * Pass `machineName` whenever the caller has it: a host-key mismatch names it
 * in its remedy (`rdc machine scan-keys <name>`), which takes a machine name,
 * never an IP. Without it the remedy carries a `<machine-name>` placeholder.
 */
export function sftpConfigForMachine(
  machine: MachineConfig,
  sshPrivateKey: string,
  machineName?: string
): SFTPClientConfig {
  return {
    host: machine.ip,
    port: machine.port ?? DEFAULTS.SSH.PORT,
    username: machine.user,
    privateKey: sshPrivateKey,
    ...(machineName ? { machineName } : {}),
    ...(machine.knownHosts ? { knownHosts: machine.knownHosts } : {}),
    // The machine's public IPv6 (`machine infra set --public-ipv6`) is the retry target when IPv4 never answers.
    ...(machine.infra?.publicIPv6 ? { ipv6: machine.infra.publicIPv6 } : {}),
  };
}

class MachineConnectionManager {
  private readonly entries = new Map<string, ConnectionEntry>();

  /**
   * Resolve the machine and team SSH key from the active config, then
   * acquire a pooled connection lease for it. `limit` bounds the wait
   * for an answer. A caller that waits without a limit for the same connect keeps it going.
   */
  async acquire(machineName: string, limit?: ConnectLimit): Promise<MachineConnectionLease> {
    const config = await configService.getLocalConfig();
    const machine = await configService.getLocalMachine(machineName);
    const sshPrivateKey = config.sshPrivateKey ?? (await readSSHKey(config.ssh.privateKeyPath));
    if (!sshPrivateKey) {
      throw new Error(
        `No SSH key available for machine "${machineName}": config has neither sshPrivateKey nor a readable ssh.privateKeyPath`
      );
    }
    return this.acquireFor(machine, sshPrivateKey, machineName, limit);
  }

  /** Acquire a pooled connection lease for an already-resolved machine. */
  async acquireFor(
    machine: MachineConfig,
    sshPrivateKey: string,
    machineName?: string,
    limit?: ConnectLimit
  ): Promise<MachineConnectionLease> {
    const entry = await this.acquireEntry(
      sftpConfigForMachine(machine, sshPrivateKey, machineName),
      limit
    );
    const lease = this.createLease(entry);
    return {
      get sftp() {
        return lease.sftp;
      },
      machine,
      sshPrivateKey,
      ensure: lease.ensure,
      release: lease.release,
    };
  }

  /**
   * Acquire a pooled connection lease from raw connect options, for callers that
   * hold connection details rather than a MachineConfig (repo sync resolves a
   * per-repo key and host keys from the vault, renet provisioning takes a config).
   */
  async acquireForConfig(config: SFTPClientConfig): Promise<SftpConnectionLease> {
    return this.createLease(await this.acquireEntry(config));
  }

  /** Reserve a reference on the (possibly new) entry for these connect options. */
  private async acquireEntry(
    config: SFTPClientConfig,
    limit?: ConnectLimit
  ): Promise<ConnectionEntry> {
    const key = connectionKey(config);
    let entry = this.entries.get(key);
    // Nobody waits any more: only a connect under way or a live connection is shared, and none is opened.
    if (!(entry?.connectPromise || entry?.sftp.isConnected())) limit?.signal?.throwIfAborted();
    if (!entry) {
      entry = this.createEntry(key, config);
      this.entries.set(key, entry);
    } else if (entry.lingerTimer) {
      // Re-acquired within the idle window: keep the warm session.
      clearTimeout(entry.lingerTimer);
      entry.lingerTimer = null;
    }
    // Reserve the lease BEFORE awaiting the shared connect: with two concurrent first acquires, the early waiter could otherwise acquire, release, and close the entry while the late waiter is still awaiting connectPromise, handing the late waiter a closed session.
    entry.refCount += 1;
    try {
      await (limit === undefined ? this.ensureLive(entry) : this.liveWithin(entry, limit));
    } catch (error) {
      entry.refCount -= 1;
      // A failed connect with no holders leaves nothing worth caching.
      if (entry.refCount === 0 && this.entries.get(key) === entry) {
        this.entries.delete(key);
      }
      throw error;
    }
    return entry;
  }

  /** As ensureLive, but the connect is given up at the limit when nobody waits for it without one. */
  private async liveWithin(entry: ConnectionEntry, limit: ConnectLimit): Promise<void> {
    const { withinMs, signal } = limit;
    const giveUp = () => {
      if (entry.connectPromise !== null && entry.hurried === entry.refCount) entry.sftp.giveUp();
    };
    entry.hurried += 1;
    const timer = withinMs === undefined ? undefined : setTimeout(giveUp, withinMs);
    signal?.addEventListener('abort', giveUp, { once: true });
    try {
      if (signal?.aborted) giveUp();
      await this.ensureLive(entry);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', giveUp);
      entry.hurried -= 1;
    }
  }

  private createEntry(key: string, clientConfig: SFTPClientConfig): ConnectionEntry {
    const entry: ConnectionEntry = {
      key,
      clientConfig,
      sftp: new SFTPClient(clientConfig),
      refCount: 0,
      hurried: 0,
      connectPromise: null,
      lingerTimer: null,
    };
    entry.connectPromise = Promise.resolve(entry.sftp.connect()).finally(() => {
      entry.connectPromise = null;
    });
    return entry;
  }

  /**
   * Wait for any in-flight connect, then verify the session is alive.
   * A dead session is evicted: the old client is closed (best effort) and
   * a fresh SFTPClient replaces it. Concurrent callers share the reconnect.
   */
  private ensureLive(entry: ConnectionEntry): Promise<void> {
    if (entry.connectPromise !== null) return entry.connectPromise;
    if (entry.sftp.isConnected()) return Promise.resolve();
    try {
      entry.sftp.close();
    } catch {
      // Best effort: the session is already dead.
    }
    const fresh = new SFTPClient(entry.clientConfig);
    entry.sftp = fresh;
    entry.connectPromise = Promise.resolve(fresh.connect()).finally(() => {
      entry.connectPromise = null;
    });
    return entry.connectPromise;
  }

  private createLease(entry: ConnectionEntry): SftpConnectionLease {
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      this.releaseEntry(entry);
    };
    const ensure = async (): Promise<SFTPClient> => {
      if (released) {
        throw new Error('Machine connection lease was already released');
      }
      await this.ensureLive(entry);
      return entry.sftp;
    };
    return {
      get sftp() {
        return entry.sftp;
      },
      ensure,
      release,
    };
  }

  private releaseEntry(entry: ConnectionEntry): void {
    entry.refCount -= 1;
    if (entry.refCount > 0) return;
    const linger = idleLingerMs();
    if (linger > 0 && this.entries.get(entry.key) === entry) {
      // Keep the warm session for the idle window instead of closing at refcount zero. unref: never keeps a short-lived process alive.
      entry.lingerTimer = setTimeout(() => {
        entry.lingerTimer = null;
        if (entry.refCount === 0 && this.entries.get(entry.key) === entry) {
          this.closeEntry(entry);
        }
      }, linger);
      entry.lingerTimer.unref();
      return;
    }
    this.closeEntry(entry);
  }

  private closeEntry(entry: ConnectionEntry): void {
    if (this.entries.get(entry.key) === entry) {
      this.entries.delete(entry.key);
    }
    if (entry.lingerTimer) {
      clearTimeout(entry.lingerTimer);
      entry.lingerTimer = null;
    }
    try {
      entry.sftp.close();
    } catch {
      // Best effort: closing a dead session is fine.
    }
  }
}

export const machineConnections = new MachineConnectionManager();

/** Borrow a pooled connection for the duration of `fn`, releasing it afterwards. */
export async function withPooledSftp<T>(
  config: SFTPClientConfig,
  fn: (sftp: SFTPClient) => Promise<T>
): Promise<T> {
  const lease = await machineConnections.acquireForConfig(config);
  try {
    return await fn(lease.sftp);
  } finally {
    lease.release();
  }
}

/**
 * Run `fn` on a caller-supplied client when there is one, else on a pooled
 * connection held only for the duration of the call. Callers that already hold a
 * lease pass `lease.sftp` and keep owning its lifetime.
 */
export function withSharedOrPooledSftp<T>(
  sharedSftp: SFTPClient | undefined,
  config: SFTPClientConfig,
  fn: (sftp: SFTPClient) => Promise<T>
): Promise<T> {
  if (sharedSftp) return fn(sharedSftp);
  return withPooledSftp(config, fn);
}
