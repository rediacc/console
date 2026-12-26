/**
 * `rdc server`: the self-hosted account server (Elite) as a repo on one machine.
 *
 * Every step reaches the outside world through `ServerDeps`, so the tests script it: the child
 * `rdc` calls, the SSH channel to the box, HTTPS to the domain, DNS, the account server, the clock
 * and the terminal.
 */

export type TlsMethod = 'letsencrypt' | 'cloudflare' | 'byo';
/**
 * `auto` is the one mode that installs: the logged-in account's delegation cert. `free` stays a
 * choice only so the install can refuse it by name: the anonymous FREE licence never runs an
 * on-premise server (operator ruling 2026-11-23), which takes a registered account (COMMUNITY or up).
 */
export type LicenceMode = 'auto' | 'free';

/** The KV cache types `--ai-kv` admits (the sizing rule's KV element sizes). */
export const AI_KV_TYPES = ['f16', 'q8_0'] as const;

export const TLS_METHODS: readonly TlsMethod[] = ['letsencrypt', 'cloudflare', 'byo'] as const;
export const LICENCE_MODES: readonly LicenceMode[] = ['auto', 'free'] as const;

/** The architectures a bundle's renet and images are built for. */
export type BundleArch = 'amd64' | 'arm64';
export const BUNDLE_ARCHES: readonly BundleArch[] = ['amd64', 'arm64'] as const;
/** The architecture `rdc server bundle` packs when `--arch` is not given. */
export const DEFAULT_BUNDLE_ARCH: BundleArch = 'amd64';

/** The release channel the CLI binaries of a bundle come from (`<baseUrl>/v<version>/rdc-<platform>`). */
export interface ReleaseHost {
  /** The channel's base URL without a trailing slash: the configured releases origin plus `/cli`. */
  baseUrl(): string;
  /** GET `url` as text; throws a `ServerError` naming the URL when the host does not answer 2xx. */
  fetchText(url: string): Promise<string>;
  /** GET `url` into the file `dest` (mode 0o755 unless `mode` is given); throws a `ServerError` naming the URL when the host does not answer 2xx. */
  download(url: string, dest: string, mode?: number): Promise<void>;
  /**
   * GET `url` into `dest`, hashing as it streams and continuing a partial `dest` with a `Range` request when the host
   * honours one. A partial file already `expectedBytes` long (or longer) that does not hash to `expectedSha256` is
   * removed first, since a range past its end would answer 416 on every run. A continuation whose sha256 is not
   * `expectedSha256` is discarded and fetched once from the start.
   * Returns the sha256 of the file written; the caller refuses a mismatch.
   */
  downloadResume(
    url: string,
    dest: string,
    expectedSha256: string,
    expectedBytes: number
  ): Promise<string>;
}

export interface ProcResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** One HTTPS answer from the box. `sans` are the DNS names of the presented certificate. */
export interface BoxReply {
  status: number;
  body: unknown;
  cookie?: string;
  sans: string[];
}

export interface BoxTarget {
  domain: string;
  /** Connect here instead of resolving the domain (a LAN box, or DNS that has not caught up). */
  address?: string;
  /** PEM of a private CA that signed the box's certificate (bring-your-own TLS). */
  ca?: string;
}

/** What `POST /delegation/issue` answers, reduced to what the install keeps. */
export interface IssuedCert {
  certBase64: string;
  subscriptionId: string;
  autoRenewToken?: string;
  upstreamUrl?: string;
}

export type IssueOutcome =
  | { kind: 'issued'; cert: IssuedCert }
  | { kind: 'no-login' }
  | { kind: 'missing-scope' }
  | { kind: 'other-key'; certId: string; message: string };

/** One `bws secret list` row, as far as the backup reads it. */
export interface BwsRow {
  id?: string;
  key?: string;
  value?: string;
  projectId?: string;
}

/** One write `bws-write.ts` performs; the value travels on its stdin. */
export interface BwsWriteRequest {
  op: 'create' | 'edit';
  id?: string;
  key: string;
  value: string;
  note: string;
  projectIds: [string];
}

export interface ServerDeps {
  /** Run a child `rdc` with these arguments (the active `--config` is prepended by the caller). */
  rdc(argv: string[]): Promise<ProcResult>;
  /** Run `command` on the machine over SSH, feeding `stdin`; never through argv for a secret. */
  ssh(machine: string, command: string, stdin?: string): Promise<ProcResult>;
  /** One HTTPS request to the box. Status 0 when nothing answered. */
  box(
    target: BoxTarget,
    method: string,
    path: string,
    body?: unknown,
    cookie?: string
  ): Promise<BoxReply>;
  /** The A and AAAA answers for `host`; empty when it does not resolve. */
  resolve(host: string): Promise<string[]>;
  /** The Cloudflare token for the zones Rediacc owns, from the environment; undefined when unset. */
  ownedZoneToken(): string | undefined;
  /** Create or update one DNS-only record in a zone Rediacc owns. */
  writeDns(
    token: string,
    zone: string,
    type: 'A' | 'AAAA',
    name: string,
    value: string
  ): Promise<void>;
  /** `bws secret list` rows (Bitwarden Secrets Manager), under BWS_ACCESS_TOKEN. */
  bwsList(): Promise<BwsRow[]>;
  /** One value-carrying write through `bws-write.ts`, the value on stdin. */
  bwsWrite(request: BwsWriteRequest): Promise<void>;
  /** Whether the config holds a registered account's login (a subscription token with its subscription id). */
  hasAccountLogin(): boolean;
  /** `POST /delegation/issue` under the logged-in config's token. */
  issueCert(delegatedPublicKey: string): Promise<IssueOutcome>;
  /** Run a local program (`docker save` for `--local-image`); resolves to its exit code. */
  local(command: string, args: string[]): Promise<number>;
  /** Run a local program and capture its output (`docker image inspect`); code 127 when it cannot start. */
  localOut(command: string, args: string[]): Promise<ProcResult>;
  /** The sha256 (hex) of a local file, read as a stream: bundle tars are large. */
  sha256File(path: string): Promise<string>;
  /** Create a local directory and its parents. */
  makeDir(path: string): Promise<void>;
  /** Write this CLI's own renet binary for linux/`arch` to `dest` when given; always answers its sha256 and version. */
  renetAsset(arch: BundleArch, dest?: string): Promise<{ sha256: string; version: string }>;
  /** The release channel `rdc server bundle --with-cli` downloads the CLI binaries from. */
  release: ReleaseHost;
  /** Copy a local file to the machine (SFTP) at an absolute remote path. */
  uploadFile(machine: string, local: string, remote: string): Promise<void>;
  /** A fresh private temporary directory. */
  tempDir(): Promise<string>;
  /** Read a local file (a cert, a TLS pair, a CA). */
  readFile(path: string): Promise<string>;
  /** Write `text` to `path` at mode 0600. */
  writePrivate(path: string, text: string): Promise<void>;
  /** Write to stdout: data, the recovery bundle, `server backup`. */
  stdout(text: string): void;
  /** Whether stdin and stdout are a terminal: prompts and the one-time bundle need both. */
  isTTY(): boolean;
  sleep(ms: number): Promise<void>;
  now(): number;
  /** Random secret for the owner's first password. */
  secret(): string;
}
