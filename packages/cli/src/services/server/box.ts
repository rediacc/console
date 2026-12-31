/**
 * The box side of every `rdc server` verb: where the repo lives on the machine, and the scripts run
 * there through the SSH channel.
 */

import { NETWORK_DEFAULTS } from '@rediacc/shared/config';
import { t } from '../../i18n/index.js';
import { recordedDatastoreMount } from '../../utils/repo-executor.js';
import { configService } from '../config/config-resources.js';
import { endingOfChild, type PassEnding } from '../renet/converge-ending.js';
import { REMOTE_RENET_PATH } from '../renet/renet-provisioner.js';
import { ENGINE_TOO_OLD, insideCommand } from '../repo/repo-inside-command.js';
import {
  BUNDLE_KEYS,
  ENSURE_STORE_KEY,
  envStdin,
  KEYGEN,
  missingKeys,
  PUBLIC_KEYS,
  parseEnvLines,
  readKeysScript,
  SET_ENV,
} from './box-scripts.js';
import type { ProcResult, ServerDeps } from './types.js';

export class ServerError extends Error {}

export const RENET_PATH = REMOTE_RENET_PATH;

/** Where the repo is mounted on its machine, and its id there. */
export interface RepoOnBox {
  machine: string;
  repo: string;
  dir: string;
  guid: string;
}

export async function locateRepo(repo: string, machine: string): Promise<RepoOnBox> {
  const config = await configService.getRepository(repo);
  if (!config?.repositoryGuid) {
    throw new ServerError(t('commands.server.errors.repoUnknown', { repo }));
  }
  const machineConfig = await configService.getLocalMachine(machine);
  const datastore =
    (await recordedDatastoreMount(repo)) ??
    machineConfig.datastore ??
    NETWORK_DEFAULTS.DATASTORE_PATH;
  return {
    machine,
    repo,
    dir: `${datastore}/mounts/${config.repositoryGuid}`,
    guid: config.repositoryGuid,
  };
}

/**
 * Runs a script in the repo's folder as root, `$1` its path. The stack writes in that folder too, so the script is confined to it (services/repo/repo-inside-command.ts).
 */
export async function shInRepo(
  deps: ServerDeps,
  where: RepoOnBox,
  script: string,
  stdin?: string
): Promise<ProcResult> {
  const program = ['sh', '-c', script, 'server', where.dir];
  const result = await deps.ssh(
    where.machine,
    insideCommand(RENET_PATH, where.dir, program),
    stdin
  );
  if (result.code === ENGINE_TOO_OLD) {
    throw new ServerError(t('commands.server.errors.engineTooOld', { machine: where.machine }));
  }
  return result;
}

export async function runOnBox(
  deps: ServerDeps,
  where: RepoOnBox,
  script: string,
  stdin?: string
): Promise<ProcResult> {
  const result = await shInRepo(deps, where, script, stdin);
  if (result.code !== 0) {
    throw new ServerError(
      t('commands.server.errors.boxScriptFailed', {
        machine: where.machine,
        code: result.code,
        detail: result.stderr.trim().split('\n').at(-1) ?? '',
      })
    );
  }
  return result;
}

/** Generate the stack's secrets on the box (a rerun keeps them) and return the Ed25519 public key. */
export async function generateKeys(deps: ServerDeps, where: RepoOnBox): Promise<string> {
  const result = await runOnBox(deps, where, KEYGEN);
  const key = parseEnvLines(result.stdout).ACCOUNT_ED25519_PUBLIC_KEY;
  if (!key) throw new ServerError(t('commands.server.errors.keygenNoKey'));
  return key;
}

/** Make the key for customers' own backup stores where the box has none; true when it was made now. */
export async function ensureBackupStoreKey(deps: ServerDeps, where: RepoOnBox): Promise<boolean> {
  const state = parseEnvLines((await runOnBox(deps, where, ENSURE_STORE_KEY)).stdout).store_key;
  if (state !== 'created' && state !== 'kept') {
    throw new ServerError(t('commands.server.errors.storeKeyNoAnswer'));
  }
  return state === 'created';
}

/** Set these keys in the box's `secrets.env`; the values travel on stdin. */
export async function setBoxEnv(
  deps: ServerDeps,
  where: RepoOnBox,
  values: Record<string, string>
): Promise<void> {
  await runOnBox(deps, where, SET_ENV, envStdin(values));
}

export interface PublicFacts {
  values: Partial<Record<string, string>>;
  /** The deployed template's `VERSION`; 0 when the file is absent. */
  templateVersion: number;
}

export async function readPublicFacts(deps: ServerDeps, where: RepoOnBox): Promise<PublicFacts> {
  const result = await runOnBox(deps, where, readKeysScript(PUBLIC_KEYS));
  const values = parseEnvLines(result.stdout);
  const version = Number.parseInt(values.VERSION ?? '', 10);
  delete values.VERSION;
  return { values, templateVersion: Number.isFinite(version) ? version : 0 };
}

/** The recovery bundle as `KEY=value` lines, read from the box on purpose (`backup`, the one-time print). */
export async function readBundle(
  deps: ServerDeps,
  where: RepoOnBox,
  domain: string
): Promise<string> {
  const result = await runOnBox(deps, where, readKeysScript(BUNDLE_KEYS));
  const values = parseEnvLines(result.stdout);
  const missing = missingKeys(BUNDLE_KEYS, values);
  if (missing.length > 0) {
    throw new ServerError(
      t('commands.server.errors.bundleIncomplete', { keys: missing.join(', ') })
    );
  }
  const lines = [
    `# ${t('commands.server.bundle.header', { domain })}`,
    ...BUNDLE_KEYS.map((k) =>
      values[k] ? `${k}=${values[k]}` : `# ${t('commands.server.bundle.noStoreKey', { key: k })}`
    ),
  ];
  return `${lines.join('\n')}\n`;
}

const STDERR_TAIL_LINES = 6;
const STDERR_TAIL_CHARS = 600;
// The keyword must be the whole key (`token_count` is a counter and stays), optionally quoted (JSON form).
// The value is masked whole: a quoted string up to its closing quote, otherwise the rest of the line, so `Authorization: Bearer abc` loses the scheme and the credential alike.
const SECRET_LINE =
  /(["']?(?:pass(?:word|phrase)?|secret|token|api[-_]?key|authorization|credential|private[-_]?key)["']?)(\s*[=:]\s*)(?:"[^"]*"|'[^']*'|.+)/gi;

/** The last few lines of a child's stderr, secrets masked and the length bounded, for a failure message. */
export function stderrTail(stderr: string): string {
  const lines = stderr
    .split('\n')
    .map((line) => line.trim().replace(SECRET_LINE, '$1$2[redacted]'))
    .filter(Boolean)
    .slice(-STDERR_TAIL_LINES);
  const text = lines.join(' | ');
  return text.length > STDERR_TAIL_CHARS ? `...${text.slice(-STDERR_TAIL_CHARS)}` : text;
}

/** The failure of a child `rdc`: the verb, the exit code and the tail of its stderr. */
function rdcFailed(argv: string[], { code, stderr }: ProcResult): ServerError {
  const command = `rdc ${argv.slice(0, 4).join(' ')}`;
  const detail = stderrTail(stderr);
  return new ServerError(
    detail
      ? t('commands.server.errors.rdcFailedDetail', { command, code, detail })
      : t('commands.server.errors.rdcFailed', { command, code })
  );
}

/** A child `rdc` that must succeed. */
export async function rdcMust(deps: ServerDeps, argv: string[]): Promise<string> {
  const result = await deps.rdc(argv);
  if (result.code !== 0) throw rdcFailed(argv, result);
  return result.stdout;
}

/** `machine setup` by a child `rdc`. The answer is not null when the machine is set up and an app that ran before is not back. */
export async function setUpMachine(
  deps: ServerDeps,
  machine: string,
  more: string[]
): Promise<PassEnding | null> {
  const argv = ['machine', 'setup', machine, '--yes', ...more, '--output', 'json'];
  const result = await deps.rdc(argv);
  if (result.code === 0) return null;
  const ending = endingOfChild(result.stdout, machine);
  if (!ending) throw rdcFailed(argv, result);
  return ending;
}
