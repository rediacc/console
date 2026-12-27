/**
 * The member's SSH pass (PLAN-config-unlock-security Design F1, box F4).
 *
 * A pass is an OpenSSH user certificate (`ssh-ed25519-cert-v01@openssh.com`, about 8 hours) an org
 * admin pre-signs for the member's pass key. Each config holds one pass key, generated once on this
 * host and kept beside the config files:
 *
 *   <config dir>/ssh-pass/<config>/id_ed25519           private key, 0600 (dir 0700)
 *   <config dir>/ssh-pass/<config>/id_ed25519.pub       public key line
 *   <config dir>/ssh-pass/<config>/id_ed25519-cert.pub  the current pass
 *   <config dir>/ssh-pass/<config>/pass.json            { passKeyId, publicKey }
 *
 * The public key is registered with the account server once (`PUT /configs/ssh/cli/pass-key`), and
 * the pass is fetched (`GET /configs/ssh/cli/pass`) when the cached one is missing, unreadable, for
 * another key, or within 15 minutes of its end. The loaded pass is recorded with
 * rememberPassCertificate, so every transport presents the certificate with the key.
 *
 * Lives under services/account rather than remote/ssh: the config service loads it, and remote/ssh
 * is a machine-plane marker for check:ci-command-planes.
 */

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { getConfigDir } from '@rediacc/shared/paths';
import {
  MEMBER_PASSES_UNAVAILABLE_TEXT,
  memberPassesOffered,
  parseCertificate,
  parsePublicKeyLine,
} from '@rediacc/shared/ssh-ca';
import { rememberPassCertificate } from '../../remote/utils/sshPassCertificates.js';
import { generateSSHKeyPair } from '../../utils/ssh-keygen.js';
import { accountServerFetch } from './account-client.js';
import { inContainerDispatch } from './executor-principal.js';
import { getSubscriptionTokenState } from './subscription-auth.js';

/** The reason shown when the server's refusal carries no message. */
const REFUSAL_FALLBACK = 'not a member of the organization';

/** A pass this close to its end is replaced before use. */
export const PASS_REFRESH_MARGIN_MS = 15 * 60_000;

/** The server's 404 code when no admin has pre-signed a pass for the current window. */
export const SSH_PASS_NONE = 'SSH_PASS_NONE';

export const PASS_KEY_PATH = '/account/api/v1/configs/ssh/cli/pass-key';
export const PASS_PATH = '/account/api/v1/configs/ssh/cli/pass';

const KEY_FILE = 'id_ed25519';
const META_FILE = 'pass.json';

export interface PassResponse {
  certificate: string;
  validAfter: string;
  validBefore: string;
  authorityPublicKey: string;
}

/** The two account routes a pass needs; a seam for tests. */
export interface PassServer {
  registerKey(publicKey: string, label: string): Promise<string>;
  fetchPass(passKeyId: string): Promise<PassResponse>;
}

export interface MemberPass {
  privateKey: string;
  publicKey: string;
  certificate: string;
  validBefore: Date;
  directory: string;
}

/** No pass could be loaded; `code` is the server's code when it gave one. */
export class SshPassUnavailableError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'SshPassUnavailableError';
    this.code = code;
  }
}

/** The pass directory of a config. Path separators and other odd characters in the name are replaced. */
export function passDirectory(configName: string, configDir: string = getConfigDir()): string {
  const safe = configName.replaceAll(/[^A-Za-z0-9._@+-]/g, '_').replace(/^\.+/, '_');
  return join(configDir, 'ssh-pass', safe || '_');
}

/** Read the pass key of `dir`, generating it (dir 0700, key 0600) on first use. */
export function ensurePassKey(dir: string): { privateKey: string; publicKey: string } {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  const keyPath = join(dir, KEY_FILE);
  if (existsSync(keyPath) && existsSync(`${keyPath}.pub`)) {
    return {
      privateKey: readFileSync(keyPath, 'utf8'),
      publicKey: readFileSync(`${keyPath}.pub`, 'utf8').trim(),
    };
  }
  const pair = generateSSHKeyPair(`rediacc-pass@${hostname()}`);
  writeFileSync(keyPath, pair.privateKey, { mode: 0o600 });
  chmodSync(keyPath, 0o600);
  writeFileSync(`${keyPath}.pub`, `${pair.publicKey.trim()}\n`, { mode: 0o644 });
  return { privateKey: pair.privateKey, publicKey: pair.publicKey.trim() };
}

/**
 * The validBefore of `certificateLine` when it is a verified pass for `publicKey` that stays valid
 * past `now + PASS_REFRESH_MARGIN_MS`; undefined when it must be fetched again (missing,
 * unparsable, for another key, or expiring).
 */
export async function usablePassUntil(
  certificateLine: string | undefined,
  publicKey: string,
  now: Date,
  trustedAuthority?: Uint8Array
): Promise<Date | undefined> {
  if (!certificateLine?.trim()) return undefined;
  try {
    const parsed = await parseCertificate(certificateLine, trustedAuthority);
    const subject = parsePublicKeyLine(publicKey);
    if (!sameBytes(parsed.subjectPublicKey, subject)) return undefined;
    if (parsed.validBefore.getTime() - now.getTime() <= PASS_REFRESH_MARGIN_MS) return undefined;
    return parsed.validBefore;
  } catch {
    return undefined;
  }
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.byteLength === b.byteLength && a.every((v, i) => v === b[i]);
}

function readMeta(dir: string): { passKeyId?: string; publicKey?: string } {
  try {
    const parsed = JSON.parse(readFileSync(join(dir, META_FILE), 'utf8')) as Record<
      string,
      unknown
    >;
    return {
      passKeyId: typeof parsed.passKeyId === 'string' ? parsed.passKeyId : undefined,
      publicKey: typeof parsed.publicKey === 'string' ? parsed.publicKey : undefined,
    };
  } catch {
    return {};
  }
}

function readCachedCertificate(dir: string): string | undefined {
  try {
    return readFileSync(join(dir, `${KEY_FILE}-cert.pub`), 'utf8').trim();
  } catch {
    return undefined;
  }
}

export interface LoadMemberPassOptions {
  configName: string;
  server: PassServer;
  now?: Date;
  configDir?: string;
  label?: string;
}

/** The member pass of a config: the cached one while usable, else a fresh one from the server. */
export async function loadMemberPass(opts: LoadMemberPassOptions): Promise<MemberPass> {
  const now = opts.now ?? new Date();
  const directory = passDirectory(opts.configName, opts.configDir);
  const { privateKey, publicKey } = ensurePassKey(directory);
  const certPath = join(directory, `${KEY_FILE}-cert.pub`);

  const cached = readCachedCertificate(directory);
  const cachedUntil = await usablePassUntil(cached, publicKey, now);
  if (cached && cachedUntil) {
    return { privateKey, publicKey, certificate: cached, validBefore: cachedUntil, directory };
  }

  const meta = readMeta(directory);
  let passKeyId = meta.publicKey === publicKey ? meta.passKeyId : undefined;
  if (!passKeyId) {
    passKeyId = await opts.server.registerKey(publicKey, opts.label ?? hostname());
    writeFileSync(join(directory, META_FILE), `${JSON.stringify({ passKeyId, publicKey })}\n`, {
      mode: 0o600,
    });
  }

  const issued = await opts.server.fetchPass(passKeyId);
  const certificate = issued.certificate.trim();
  // A self-consistency check, not the trust decision: the authority comes from the same answer as the pass. Trust is enforced by each machine's hand-installed `cert-authority` line, which refuses a pass from any other authority; the pass is public data presented with this host's own key, so a substituted authority can only make the login fail, never admit a third party.
  const authority = parsePublicKeyLine(issued.authorityPublicKey);
  const validBefore = await usablePassUntil(certificate, publicKey, now, authority);
  if (!validBefore) {
    throw new SshPassUnavailableError(
      'The account server returned a pass that does not certify this host’s pass key or expires within 15 minutes'
    );
  }
  writeFileSync(certPath, `${certificate}\n`, { mode: 0o600 });
  chmodSync(certPath, 0o600);
  return { privateKey, publicKey, certificate, validBefore, directory };
}

interface AccountErrorShape {
  status?: number;
  code?: string;
  message?: string;
}

/** Why no pass is there: nobody signs one while they are not offered, so no admin is named as the way out. */
function noPassText(): string {
  return memberPassesOffered()
    ? 'No SSH pass is issued for the current window: an org admin must sign in to the portal to issue passes'
    : MEMBER_PASSES_UNAVAILABLE_TEXT;
}

/** The pass routes over the CLI's api token (accountServerFetch), with the server's refusals named. */
export function accountPassServer(): PassServer {
  const explain = (error: unknown): never => {
    const e = (error ?? {}) as AccountErrorShape;
    if (e.status === 404 && e.code === SSH_PASS_NONE) {
      throw new SshPassUnavailableError(noPassText(), SSH_PASS_NONE, { cause: error });
    }
    if (e.status === 403) {
      throw new SshPassUnavailableError(
        `The account server refused an SSH pass: ${e.message ?? REFUSAL_FALLBACK}`,
        e.code,
        { cause: error }
      );
    }
    throw new SshPassUnavailableError(
      `Could not load an SSH pass: ${e.message ?? String(error)}`,
      e.code,
      { cause: error }
    );
  };
  return {
    async registerKey(publicKey, label) {
      const res = await accountServerFetch<{ passKeyId?: unknown }>(PASS_KEY_PATH, {
        method: 'PUT',
        body: { publicKey, label },
      }).catch(explain);
      if (typeof res.passKeyId !== 'string' || res.passKeyId === '') {
        throw new SshPassUnavailableError('The account server answered the pass key without an id');
      }
      return res.passKeyId;
    },
    async fetchPass(passKeyId) {
      const res = await accountServerFetch<Partial<PassResponse>>(
        `${PASS_PATH}?passKeyId=${encodeURIComponent(passKeyId)}`
      ).catch(explain);
      if (typeof res.certificate !== 'string' || typeof res.authorityPublicKey !== 'string') {
        throw new SshPassUnavailableError(
          'The account server answered the pass without a certificate'
        );
      }
      return {
        certificate: res.certificate,
        authorityPublicKey: res.authorityPublicKey,
        validAfter: String(res.validAfter ?? ''),
        validBefore: String(res.validBefore ?? ''),
      };
    },
  };
}

/**
 * The member pass of `configName`, recorded for the transports, or undefined when the CLI holds no
 * api token for it (nothing to ask the server with) or serves a command for somebody else: a pass belongs to
 * the device of a member, and the executor is none. Throws SshPassUnavailableError when a token is
 * held but no pass can be loaded.
 */
export async function resolveMemberPass(
  configName: string,
  server: PassServer = accountPassServer(),
  now: Date = new Date()
): Promise<MemberPass | undefined> {
  if (inContainerDispatch() || getSubscriptionTokenState().kind !== 'ready') return undefined;
  const held = resolved.get(configName);
  if (held && held.until > now.getTime()) return held.pass;
  const pending = loadMemberPass({ configName, server, now }).then((pass) => {
    rememberPassCertificate(pass.privateKey, pass.certificate);
    return pass;
  });
  // One load per config per window: a pass is reused until its refresh margin, a refusal for a minute, so a command that resolves its machines many times asks the server once.
  resolved.set(configName, { pass: pending, until: now.getTime() + FAILURE_HOLD_MS });
  try {
    const pass = await pending;
    resolved.set(configName, {
      pass: pending,
      until: pass.validBefore.getTime() - PASS_REFRESH_MARGIN_MS,
    });
    return pass;
  } catch (error) {
    resolved.set(configName, { pass: pending, until: now.getTime() + FAILURE_HOLD_MS });
    throw error;
  }
}

const FAILURE_HOLD_MS = 60_000;
const resolved = new Map<string, { pass: Promise<MemberPass>; until: number }>();

export interface SshIdentity {
  /** Undefined when no source had a key. */
  privateKey?: string;
  publicKey?: string;
  /** Set when `privateKey` is the member pass key. */
  certificate?: string;
  /** Why the member pass could not be loaded, when it was tried and failed. */
  passFailure?: string;
}

export interface ResolveSshIdentityOptions {
  configName: string;
  /** The config's stored `credentials.ssh` (its `privateKey` is optional until box F7). */
  stored?: { privateKey?: string; publicKey?: string };
  /** The local default key, tried when neither a stored key nor a pass is available. */
  defaultKey?: () => Promise<{ privateKey: string; publicKey?: string } | undefined>;
  /** Test seam: the member pass loader. */
  pass?: (configName: string) => Promise<MemberPass | undefined>;
}

/**
 * The SSH identity a config logs in to its machines with: the stored key while the config still
 * carries one, else the member pass (key plus certificate), else the local default key. The pass
 * public key is not returned as `publicKey`: nothing may install it as a plain authorized key.
 */
export async function resolveSshIdentity(opts: ResolveSshIdentityOptions): Promise<SshIdentity> {
  const storedKey = opts.stored?.privateKey?.trim() ? opts.stored.privateKey : undefined;
  if (storedKey) return { privateKey: storedKey, publicKey: opts.stored?.publicKey };
  let passFailure: string | undefined;
  try {
    const pass = await (opts.pass ?? ((name: string) => resolveMemberPass(name)))(opts.configName);
    if (pass) return { privateKey: pass.privateKey, certificate: pass.certificate };
  } catch (error) {
    passFailure = error instanceof Error ? error.message : String(error);
  }
  const fallback = await opts.defaultKey?.();
  return fallback ? { ...fallback, passFailure } : { passFailure };
}

/** The standard local SSH key (~/.ssh/id_rsa, then id_ed25519), for a config with neither a stored key nor a pass. */
export async function readDefaultSshKey(): Promise<
  { privateKey: string; publicKey?: string } | undefined
> {
  const sshDir = join(homedir(), '.ssh');
  for (const name of ['id_rsa', 'id_ed25519']) {
    const keyPath = join(sshDir, name);
    try {
      const privateKey = await readFile(keyPath, 'utf-8');
      const publicKey = await readFile(`${keyPath}.pub`, 'utf-8').catch(() => undefined);
      return { privateKey, publicKey };
    } catch {
      // try the next default key
    }
  }
  return undefined;
}
