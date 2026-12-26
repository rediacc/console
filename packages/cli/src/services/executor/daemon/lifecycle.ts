/**
 * Executor-daemon runtime paths, identity, permissions, and spawn plumbing.
 *
 * The I/O-adjacent bits the server and client both need, kept separate from the
 * pure protocol so the protocol stays testable without touching the filesystem.
 */

import { spawn } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { getConfigDir } from '@rediacc/shared/paths';
import { isSEA } from '../../../utils/platform.js';
import { VERSION } from '../../../version.js';
import { configService } from '../../config/config-resources.js';

/** The daemon runs only where a unix-domain socket is the natural transport. */
export function isDaemonPlatform(): boolean {
  return process.platform === 'linux' || process.platform === 'darwin';
}

/** Idle ceiling: a daemon with no work for this long exits and cleans up. */
export const IDLE_TIMEOUT_MS = 5 * 60 * 1000;

const SOCKET_NAME = 'executor-daemon.sock';

/**
 * The daemon executes with ITS OWN config view, so a daemon is only valid for
 * clients sharing the same config CONTEXT: the config directory AND the
 * selected config name (`--config production` is a different universe than
 * the default `rediacc`). A per-UID socket alone let a daemon spawned under
 * one HOME serve clients running under another (observed live: a real-HOME
 * daemon executed a scratch-HOME tutorial's template apply against a config
 * with no such repo, renet fell back to a name-keyed mount path and failed).
 * Scoping the socket per (dir, name) gives each context its own daemon; the
 * client and server each derive the suffix from their own environment, so a
 * mismatch is structurally impossible rather than a checked error.
 *
 * The `REDIACC_*` environment is part of the context too (`environmentIdentity`):
 * a daemon executes with the environment it was spawned under, so a client with
 * another token, account server or agent-mode switch gets a daemon of its own
 * rather than one that acts as somebody else, and two such clients running at
 * once each keep theirs instead of evicting each other's (review b3e07699.1).
 */
function effectiveConfigName(): string {
  // Defensive: unit tests mock config-resources with partial shapes, and path derivation must never crash a caller that will route direct anyway.
  return typeof configService.getEffectiveConfigName === 'function'
    ? configService.getEffectiveConfigName()
    : 'rediacc';
}

function configScopeSuffix(): string {
  const scope = `${getConfigDir()}:${effectiveConfigName()}:${environmentIdentity()}`;
  return crypto.createHash('sha256').update(scope).digest('hex').slice(0, 12);
}

function currentUid(): number {
  return process.getuid?.() ?? 0;
}

/**
 * The per-user runtime directory holding the socket and token. Prefers
 * `$XDG_RUNTIME_DIR/rediacc` (a tmpfs the kernel reaps on logout), falling back
 * to a uid-scoped dir under the system temp dir when it is unset (macOS).
 */
function daemonRuntimeDir(): string {
  const xdg = process.env.XDG_RUNTIME_DIR;
  if (xdg) return path.join(xdg, 'rediacc');
  return path.join(os.tmpdir(), `rediacc-${currentUid()}`);
}

export function daemonSocketPath(): string {
  return path.join(daemonRuntimeDir(), `${configScopeSuffix()}-${SOCKET_NAME}`);
}

/** The token file that sits beside a given socket. */
export function tokenPathFor(socketPath: string): string {
  return path.join(path.dirname(socketPath), `${path.basename(socketPath, '.sock')}.token`);
}

function daemonTokenPath(): string {
  return tokenPathFor(daemonSocketPath());
}

/** Create `dir` 0700 (owner-only) if it does not exist. */
export function ensureDir(dir: string): string {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  // mkdir honours the umask, so re-assert the mode on an existing dir.
  fs.chmodSync(dir, 0o700);
  return dir;
}

/** Mint a fresh auth token and write it 0600 at `tokenPath`. */
export function writeToken(tokenPath: string = daemonTokenPath()): string {
  const token = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(tokenPath, token, { mode: 0o600 });
  fs.chmodSync(tokenPath, 0o600);
  return token;
}

/** Read the token the running daemon wrote, or undefined when there is none. */
export function readToken(tokenPath: string = daemonTokenPath()): string | undefined {
  try {
    return fs.readFileSync(tokenPath, 'utf-8').trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * This process's content identity. A running daemon honours a client only when
 * the two match, so a redeploy (SEA: a new VERSION) or a dev rebuild (same dev
 * VERSION but a fresh bundle stat) forces the old daemon out and a fresh one in.
 * In a SEA the immutable VERSION is enough; in dev the bundle changes under a
 * constant `0.0.0-dev`, so its (mtime,size) is folded in.
 */
export function processIdentity(): string {
  if (isSEA()) return VERSION;
  const bundle = process.argv[1];
  if (!bundle) return VERSION;
  try {
    const st = fs.statSync(bundle);
    return `${VERSION}:${Math.floor(st.mtimeMs)}:${st.size}`;
  } catch {
    return VERSION;
  }
}

/** The daemon's own plumbing, never part of the context: set on the daemon process itself (`REDIACC_SSH_LINGER_MS` before it derives its socket, `REDIACC_VIA_DAEMON` after), or a switch that decides only whether a client uses a daemon at all (`REDIACC_NO_DAEMON`). */
const DAEMON_LOCAL_ENV = new Set([
  'REDIACC_SSH_LINGER_MS',
  'REDIACC_VIA_DAEMON',
  'REDIACC_NO_DAEMON',
]);

/**
 * A digest of every `REDIACC_*` and `RDC_*` (`RDC_ACCEPT_TERMS`, `RDC_ALLOW_STORED_KEY`, `RDC_CONSENT_LANG`) variable but the daemon's own plumbing, folded
 * into the socket scope. A daemon executes with the environment it was spawned
 * under, so a client whose token, account server or agent-mode switches differ
 * must not reach it: a daemon
 * spawned under one `REDIACC_TOKEN` kept sending it after the client had moved to
 * another, and the server answered "Subscription not found" for a subscription
 * that token's re-seed had deleted (vm:check, 2026-10-15). A daemon spawned
 * without `REDIACC_AGENT` would likewise run an agent's command under the
 * operator's guards. `LANG` and `LC_ALL` are no part of it: the client reads them, chooses
 * the consent language and hands it over as `RDC_CONSENT_LANG`, so a person never meets the
 * Terms in the language of another terminal. Only the digest is kept, never a value.
 */
export function environmentIdentity(env: NodeJS.ProcessEnv = process.env): string {
  const lines = Object.keys(env)
    .filter((k) => (k.startsWith('REDIACC_') || k.startsWith('RDC_')) && !DAEMON_LOCAL_ENV.has(k))
    .sort((a, b) => Number(a > b) - Number(a < b))
    .map((k) => `${k}=${env[k] ?? ''}`);
  return crypto.createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 16);
}

/**
 * How to re-invoke THIS binary as `executor-daemon run`, mirroring how the
 * current process was launched: a SEA is its own executable, while a dev/npm run
 * is `node <execArgv> <bundle>`. execArgv is preserved so a tsx loader survives.
 *
 * The config name travels as `--config <name>`. A `--config` flag is a runtime
 * override that lives only in the client process, so a daemon spawned without it
 * resolved the default config instead: it derived another socket than the client
 * polls, and when the default config's token could not renew it exited 1 before
 * listening. Every `rdc --config eu-bench` run then waited the full spawn window,
 * twice per `machine health`, for a daemon that never came (#078b38dc).
 */
export function daemonSpawnArgv(): { command: string; args: string[] } {
  const tail = ['--config', effectiveConfigName(), 'executor-daemon', 'run'];
  if (isSEA()) {
    return { command: process.execPath, args: tail };
  }
  const bundle = process.argv[1];
  const prefix = bundle ? [...process.execArgv, bundle] : [...process.execArgv];
  return { command: process.execPath, args: [...prefix, ...tail] };
}

/** A just-spawned daemon: `exited` settles with a description if the process ends (or never starts). */
export interface SpawnedDaemon {
  exited: Promise<string>;
}

/** Fire-and-forget a detached daemon that outlives this invocation. */
export function spawnDaemon(): SpawnedDaemon {
  const { command, args } = daemonSpawnArgv();
  // cwd is the home directory: the daemon outlives the invocation, and inheriting the caller's directory would pin a checkout (and block moving that tree) for as long as it idles.
  const child = spawn(command, args, { detached: true, stdio: 'ignore', cwd: os.homedir() });
  // Neither listener holds this process open: unref() detaches the child from the event loop, and the listeners only let a waiting client stop early instead of polling a socket a dead daemon will never open. The 'error' listener also keeps a failed spawn (ENOENT) from surfacing as an uncaught exception.
  const exited = new Promise<string>((resolve) => {
    child.once('exit', (code, signal) =>
      resolve(signal ? `signal ${signal}` : `exit code ${String(code)}`)
    );
    child.once('error', (error) => resolve(`spawn failed: ${error.message}`));
  });
  child.unref();
  return { exited };
}

/**
 * Poll-connect to the socket until it accepts or the deadline passes. Resolves
 * with a live socket (the caller owns it) or null when the daemon never came up.
 *
 * `abandon`, once settled, ends the wait after one more attempt: the spawned
 * daemon has exited, so nothing new will listen. The extra attempt keeps the
 * case where the spawned daemon lost a start race and exited because another
 * daemon already holds the socket.
 */
export function waitForSocket(
  socketPath: string,
  timeoutMs: number,
  abandon?: Promise<unknown>
): Promise<net.Socket | null> {
  const deadline = Date.now() + timeoutMs;
  let abandoned = false;
  let pending: NodeJS.Timeout | undefined;
  return new Promise((resolve) => {
    const attempt = (): void => {
      pending = undefined;
      const lastTry = abandoned;
      const socket = net.connect(socketPath);
      const onError = (): void => {
        socket.destroy();
        if (lastTry || Date.now() >= deadline) {
          resolve(null);
          return;
        }
        pending = setTimeout(attempt, 50);
      };
      socket.once('error', onError);
      socket.once('connect', () => {
        socket.removeListener('error', onError);
        resolve(socket);
      });
    };
    void abandon?.then(() => {
      abandoned = true;
      // Cut a scheduled retry short. An attempt in flight still fails once more and schedules a retry; that retry, which
      // reads the flag when it starts, is the one more attempt (a start race may have been lost to a daemon now listening).
      if (pending) {
        clearTimeout(pending);
        attempt();
      }
    });
    attempt();
  });
}
