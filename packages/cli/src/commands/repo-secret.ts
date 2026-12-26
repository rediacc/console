/**
 * Per-repo secrets CLI surface (`rdc repo secret …`).
 *
 * **Write-only model (V2).** Mirrors GitHub Actions secrets:
 *   - `set` / `unset` write or delete.
 *   - `list` returns names + modes (never values, never digests).
 *   - `get` returns `{ key, mode, digest }` (an agent gets `{ key, mode }`), the plaintext value is
 *     never returned to anyone (human or agent). Use `--current` to verify
 *     a value you already know via passwd-style precondition.
 *
 * **Symmetric mutation gate.** Humans and agents both need `--current`
 * matching the previous value to overwrite or unset. Either can use
 * `--rotate-secret` to skip the precondition (audited as a rotation).
 *
 * **Per-key audit (PLAN-fu-secrets FK3).** Every set, rotation and unset records a
 * `console.secret.changed` event: the key name and its change counter, never the
 * value or a digest, and the audit row of a refused change drops the digest
 * prefixes the mutation gate's message carries.
 *
 * **Per-key fork policy (PLAN-fu-secrets FK4, ruling F8').** `set --fork none|placeholder|test-value`
 * (`none` when absent) decides what a fork of the repo gets for the key: nothing, a marker value, or the
 * `--test-value`. The parent's value never reaches a fork; `registerFork` applies the policy.
 *
 * **No `grandGuard`.** With write-only there's no plaintext read attack to
 * gate. Mutation-gate is the actual safety property; the fork-isolation
 * invariant from V1 holds: `registerFork` never copies the parent's value, and a fork's `secrets` hold only the
 * keys whose fork policy opts in (`placeholder` or `test-value`, via `forkSecrets`).
 *
 * **Addressing (reshape P4).** Every verb takes a positional `<ref>` and
 * resolves the repo through `resolveRepoRefLocal`. Secret ops are config-local
 * (no remote round-trip, no machine dispatch), so they resolve the family/tag
 * WITHOUT deriving a placement machine, that keeps them working on a repo whose
 * datastore is detached or whose placement is not yet reconciled. The composite
 * `name:tag` key the flat-view store indexes by is rebuilt from the resolved
 * `name` + `tag` (the flattened repositories map is always keyed that way).
 */

import { createHash } from 'node:crypto';
import { type ConsoleSecretChangedData, consoleSecretChangedData } from '@rediacc/shared';
import { POLICY_DEFAULTS } from '@rediacc/shared/config/defaults';
import {
  canonicalJson,
  SECRET_FORK_POLICIES,
  SecretEntrySchema,
  type SecretForkPolicy,
  secretForkPolicy,
} from '@rediacc/shared/config-schema';
import { type Command, Option } from 'commander';
import { t } from '../i18n/index.js';
import { shortFingerprint } from '../schema/fingerprint.js';
import { configService } from '../services/config/config-resources.js';
import { type AuditEventDraft, auditLog, readAuditLog } from '../services/core/audit-log.js';
import {
  evaluateMutations,
  type MutationEntry,
  PreconditionMismatchError,
} from '../services/core/mutation-gate.js';
import { outputService } from '../services/core/output.js';
import {
  deleteRepositorySecret,
  listRepositorySecretKeyModes,
  readRepositorySecret,
  writeRepositorySecret,
} from '../services/repo/repo-secrets-store.js';
import type { NextAction } from '../types/errors.js';
import type { SecretMode } from '../types/index.js';
import { isAgentEnvironment } from '../utils/agent-guard.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { excludes, rulesOn } from '../utils/command-rules.js';
import {
  getOutputFormat,
  handleError,
  PreconditionValidationError,
  ValidationError,
} from '../utils/errors.js';
import { resolveRepoRefLocal } from '../utils/repo-ref-local.js';
import { readStdinValue } from '../utils/stdin.js';

function auditDir(): string {
  const xdg = process.env.XDG_CONFIG_HOME ?? `${process.env.HOME ?? ''}/.config`;
  return `${xdg}/rediacc`;
}

function emit(draft: AuditEventDraft): void {
  try {
    auditLog(auditDir(), draft);
  } catch {
    /* audit-log failure must never block the user */
  }
}

const SECRET_CHANGE_COMMANDS = new Set(['repo secret set', 'repo secret unset']);
const SECRET_CHANGE_OUTCOMES = new Set(['ok', 'rotate_no_knowledge']);

/**
 * The key's change counter for the change about to be recorded: one more than the changes the hash-chained audit log
 * already holds for this config and pointer (the live file and its one rotation). A refused change is not counted.
 */
function nextSecretChange(configId: string | undefined, pointer: string): number {
  let prior = 0;
  try {
    const log = `${auditDir()}/audit.log.jsonl`;
    for (const entry of [...readAuditLog(`${log}.1`), ...readAuditLog(log)]) {
      if (
        entry.configId === configId &&
        SECRET_CHANGE_COMMANDS.has(entry.command) &&
        SECRET_CHANGE_OUTCOMES.has(entry.outcome) &&
        entry.paths.includes(pointer)
      ) {
        prior++;
      }
    }
  } catch {
    /* an unreadable log starts the count again; the counter never blocks the change */
  }
  return prior + 1;
}

/** The timestamp of each key's latest recorded change (set, rotation or unset), by pointer, for one config. */
function lastChangedByPointer(configId: string | undefined): Map<string, string> {
  const latest = new Map<string, string>();
  try {
    const log = `${auditDir()}/audit.log.jsonl`;
    for (const entry of [...readAuditLog(`${log}.1`), ...readAuditLog(log)]) {
      if (
        entry.configId === configId &&
        SECRET_CHANGE_COMMANDS.has(entry.command) &&
        SECRET_CHANGE_OUTCOMES.has(entry.outcome)
      ) {
        for (const path of entry.paths) latest.set(path, entry.ts);
      }
    }
  } catch {
    /* an unreadable log leaves the field out; the listing never fails on it */
  }
  return latest;
}

/**
 * Record one change of one key (PLAN-fu-secrets FK3, ruling F11): the audit row, then the per-key event with the key
 * name and its change counter. The event is built through the shared strict schema, so no value or digest can ride
 * it; JSON and YAML output print it as `{ type: 'console.secret.changed', data }`, the shape the console audit takes.
 */
function recordSecretChange(
  draft: AuditEventDraft,
  event: Omit<ConsoleSecretChangedData, 'change'>,
  pointer: string
): void {
  const change = nextSecretChange(draft.configId, pointer);
  emit(draft);
  const data = consoleSecretChangedData.parse({ ...event, change });
  const format = getOutputFormat();
  if (format !== 'table') {
    outputService.print({ type: 'console.secret.changed', data }, format);
  }
}

/** A precondition reason without the digest prefixes the gate puts in its message: audit rows carry no digest. */
function auditReason(reason: string): string {
  return reason.replace(/\s*\(expected [^)]*\)/g, '');
}

/** The repo name and tag of a composite `name:tag` key. */
function splitRepoKey(repoKey: string): { repository: string; tag: string } {
  const colon = repoKey.indexOf(':');
  return colon === -1
    ? { repository: repoKey, tag: 'latest' }
    : { repository: repoKey.slice(0, colon), tag: repoKey.slice(colon + 1) };
}

const TEST_VALUE_POLICY_MESSAGE = 'A test value is only kept under --fork test-value.';

interface SecretGetOptions {
  key: string;
}

interface SecretSetOptions {
  key: string;
  value: string;
  mode?: SecretMode;
  fork?: SecretForkPolicy;
  /** `--fork` was typed; without a word it is `none`. */
  isForkGiven?: boolean;
  testValue?: string;
  current?: string;
  rotateSecret?: boolean;
}

interface SecretUnsetOptions {
  key: string;
  current?: string;
  rotateSecret?: boolean;
}

function hashValue(s: string): string {
  return createHash('sha256').update(canonicalJson(s)).digest('hex');
}

function buildSecretPointer(repoKey: string, secretKey: string): string {
  // RFC 6901: escape `~` → `~0`, `/` → `~1` in segment values. v3 keys repositories by name into families of structural tags, so the composite `name:tag` key splits into the `<name>/tags/<tag>` path.
  const escape = (s: string) => s.replaceAll('~', '~0').replaceAll('/', '~1');
  const colon = repoKey.indexOf(':');
  const base = colon === -1 ? repoKey : repoKey.slice(0, colon);
  const tag = colon === -1 ? 'latest' : repoKey.slice(colon + 1);
  return `/resources/repositories/${escape(base)}/tags/${escape(tag)}/secrets/${escape(secretKey)}/value`;
}

/**
 * The flat-view store key (`name:tag`) for a resolved ref. The flattened
 * repositories map is always composite-keyed (`${base}:${tag}`), and the
 * store helpers index it directly, so a bare ref must be rebuilt with its
 * resolved tag before it can touch the map.
 */
async function resolveSecretRepoKey(ref: string): Promise<{ name: string; repoKey: string }> {
  // Config-local: secret ops read/write the config only (secrets are injected at up() time, never set on a machine), so resolve the family/tag WITHOUT deriving a placement machine. This keeps secret get/list/set/unset working on a repo whose datastore is detached or whose placement is not yet reconciled.
  const { name, tag } = await resolveRepoRefLocal(ref);
  return { name, repoKey: `${name}:${tag}` };
}

/** The rest of a refused `set`, without any value. */
interface SetAgain {
  args: string;
  /** The key has a test value for forks, a third value that stdin cannot take. A fork gets nothing then, and the text says so. */
  losesTestValue: boolean;
}

/** A refused `set` once more: what a fork gets stays as the command said it, or as the entry has it now. */
function setAgain(mode: SecretMode, fork: SecretForkPolicy): SetAgain {
  const forks = fork === 'placeholder' ? ' --fork placeholder' : '';
  return { args: `--value - --mode ${mode}${forks}`, losesTestValue: fork === 'test-value' };
}

/** What a refused change was, for the commands that its refusal offers. */
interface RefusedChange {
  repoKey: string;
  key: string;
  set?: SetAgain;
  /** The key has a value now. */
  exists: boolean;
}

/**
 * The structured next-action hint for a precondition failure. A person looks at the digest again, or rotates, which is not
 * honoured for an agent. An agent states the current value. No offered command has a place for a value: on a command line it
 * would be in the process list and in the transcript, so each one is read from stdin. That holds one value, so an agent
 * overwrites in two commands.
 */
function buildPreconditionNext({ repoKey, key, set, exists }: RefusedChange): NextAction {
  const target = `${repoKey} --key ${key}`;
  const unsetRun = `rdc repo secret unset ${target}`;
  const setRun = `rdc repo secret set ${target} ${set?.args}`;
  if (isAiAsking()) {
    const current = {
      description: t('errors.precondition.next.options.current.description'),
      run: `${unsetRun} --current -`,
    };
    const fresh = {
      description: set?.losesTestValue
        ? t('errors.precondition.next.options.freshNoTestValue.description')
        : t('errors.precondition.next.options.fresh.description'),
      run: `${setRun} --current ""`,
    };
    return {
      summary: t('errors.precondition.next.agentSummary'),
      options: [...(exists ? [current] : []), ...(set === undefined ? [] : [fresh])],
    };
  }
  return {
    summary: t('errors.precondition.next.summary'),
    options: [
      {
        description: t('errors.precondition.next.options.confirm.description'),
        run: t('errors.precondition.next.options.confirm.run', { repository: repoKey, key }),
      },
      {
        description: t('errors.precondition.next.options.rotate.description'),
        run: `${set === undefined ? unsetRun : setRun} --rotate-secret`,
      },
    ],
  };
}

async function handleSecretGet(ref: string, options: SecretGetOptions): Promise<void> {
  // Read-only: derive the machine, skip step 5's remote round-trip.
  const { name, repoKey } = await resolveSecretRepoKey(ref);

  const entry = readRepositorySecret(await configService.getRepository(repoKey), options.key);
  if (!entry) {
    throw new ValidationError(
      t('commands.repo.secret.get.notFound', {
        key: options.key,
        repository: name,
      })
    );
  }

  // Write-only model: NEVER return the plaintext value, regardless of caller. Digest lets a person verify "is this still the expected value" via the --current ceremony on a subsequent `set`. An agent gets mode only: the digest is stable across reads and repos, so it would let an agent correlate secrets.
  const pointer = buildSecretPointer(repoKey, options.key);
  const view = isAgentEnvironment()
    ? { key: options.key, mode: entry.mode }
    : {
        key: options.key,
        mode: entry.mode,
        digest: shortFingerprint(entry.value),
      };
  // The fork policy is named only when the key opted in; the default `none` keeps the view as it was.
  if (secretForkPolicy(entry) !== 'none') Object.assign(view, { fork: secretForkPolicy(entry) });
  const format = getOutputFormat();
  if (format === 'table') {
    outputService.print([view], 'table');
  } else {
    outputService.print(view, format);
  }
  emit({ command: 'repo secret get', paths: [pointer], outcome: 'ok' });
}

async function handleSecretList(ref: string): Promise<void> {
  // Read-only + config-local: derive the key, no remote round-trip.
  const { repoKey } = await resolveSecretRepoKey(ref);

  const entries = listRepositorySecretKeyModes(await configService.getRepository(repoKey));
  const format = getOutputFormat();
  if (format !== 'table') {
    // `fork` comes from the store, `lastChanged` from the audit log's last change of the key. No source holds which
    // services read a key (the store has no consumer link), so `usedBy` is not reported rather than invented.
    const changed = lastChangedByPointer((await configService.getCurrent())?.id);
    const secrets = entries.map((entry) => {
      const lastChanged = changed.get(buildSecretPointer(repoKey, entry.key));
      return lastChanged === undefined ? entry : { ...entry, lastChanged };
    });
    outputService.print({ repository: repoKey, secrets }, format);
    return;
  }
  if (entries.length === 0) {
    outputService.info(t('commands.repo.secret.list.empty', { repository: repoKey }));
    return;
  }
  outputService.print(entries, 'table');
}

function runMutationGate(
  command: string,
  entry: MutationEntry,
  options: { current?: string; rotateSecret?: boolean; key: string },
  repoKey: string,
  config: NonNullable<Awaited<ReturnType<typeof configService.getCurrent>>>,
  set?: SetAgain
): void {
  const knowledge: Record<string, string> = {};
  if (options.current !== undefined) {
    knowledge[entry.pointer] = hashValue(options.current);
  }
  const rotateAcknowledged = options.rotateSecret ? new Set<string>([entry.pointer]) : undefined;

  try {
    evaluateMutations([entry], {
      previousConfig: config,
      knowledge,
      rotateAcknowledged,
    });
  } catch (err) {
    if (err instanceof PreconditionMismatchError) {
      emit({
        command,
        paths: [entry.pointer],
        outcome: 'precondition_failed',
        reason: err.failures.map((f) => auditReason(f.reason)).join('; '),
      });
      throw new PreconditionValidationError(
        err.message,
        buildPreconditionNext({
          repoKey,
          key: options.key,
          set,
          exists: entry.previousValue !== undefined,
        })
      );
    }
    throw err;
  }
}

/** `--current -` reads the prior value from stdin, so the old secret stays off argv like the new one. */
async function currentFromArgs<T extends { current?: string }>(options: T): Promise<T> {
  return options.current === '-' ? { ...options, current: await readStdinValue() } : options;
}

/** The entry `set` writes: the policy and test value ride only when given, and the shared schema refuses a mismatch. */
function secretEntryFromOptions(
  mode: SecretMode,
  value: string,
  options: SecretSetOptions
): {
  mode: SecretMode;
  value: string;
  fork?: SecretForkPolicy;
  testValue?: string;
} {
  const entry = {
    mode,
    value,
    ...(options.fork === undefined || options.fork === 'none' ? {} : { fork: options.fork }),
    ...(options.testValue === undefined ? {} : { testValue: options.testValue }),
  };
  // A test value is kept only under the test-value policy (the schema leaves it alone, `forkSecrets` ignores it).
  if (options.testValue !== undefined && options.fork !== 'test-value') {
    throw new ValidationError(TEST_VALUE_POLICY_MESSAGE);
  }
  const parsed = SecretEntrySchema.safeParse(entry);
  if (!parsed.success)
    throw new ValidationError(parsed.error.issues[0]?.message ?? POLICY_DEFAULTS.INVALID_SECRET);
  return entry;
}

/** The refusals that need no stdin and no config: all run before anything is read. */
function assertSetOptions(options: SecretSetOptions): void {
  if (options.current !== undefined && options.rotateSecret) {
    throw new ValidationError(t('errors.repo.secret.mutuallyExclusive'));
  }
  // stdin holds one value: `-` on both --value and --current is refused before anything is read.
  const stdinUses = [options.value, options.current, options.testValue].filter((v) => v === '-');
  if (stdinUses.length > 1) {
    throw new ValidationError(t('errors.repo.secret.stdinTwice'));
  }
  // A test value rides only under the test-value policy: refuse before stdin is read for it (ff9781c5.1).
  if (options.testValue !== undefined && options.fork !== 'test-value') {
    throw new ValidationError(TEST_VALUE_POLICY_MESSAGE);
  }
}

async function handleSecretSet(ref: string, options: SecretSetOptions): Promise<void> {
  assertSetOptions(options);

  // Mutating verb: resolve through the addressing model without readOnly.
  const { repoKey } = await resolveSecretRepoKey(ref);
  const value = options.value === '-' ? await readStdinValue() : options.value;
  const gateOptions = await currentFromArgs(options);
  if (value.length === 0) {
    throw new ValidationError(t('errors.repo.secret.emptyValue'));
  }

  const mode: SecretMode = options.mode as SecretMode;
  const entry = secretEntryFromOptions(mode, value, {
    ...options,
    testValue: options.testValue === '-' ? await readStdinValue() : options.testValue,
  });
  const pointer = buildSecretPointer(repoKey, options.key);
  const previousEntry = readRepositorySecret(
    await configService.getRepository(repoKey),
    options.key
  );
  // Secret values are encrypted at rest (v3); the precondition gate needs the
  // decrypted config so digestForPointer sees the real stored value.
  const config = await configService.getDecryptedConfig();
  if (!config) throw new ValidationError(t('errors.config.noActiveConfig'));

  runMutationGate(
    'repo secret set',
    { pointer, previousValue: previousEntry?.value, newValue: value },
    gateOptions,
    repoKey,
    config,
    setAgain(mode, (options.isForkGiven && options.fork) || secretForkPolicy(previousEntry ?? {}))
  );

  await writeRepositorySecret(await configService.getResourceState(), repoKey, options.key, entry);

  recordSecretChange(
    {
      command: 'repo secret set',
      paths: [pointer],
      outcome: options.rotateSecret ? 'rotate_no_knowledge' : 'ok',
      configId: config.id,
      configVersion: config.version,
    },
    {
      ...splitRepoKey(repoKey),
      key: options.key,
      action: options.rotateSecret ? 'rotate' : 'set',
      mode,
    },
    pointer
  );

  outputService.success(
    t('commands.repo.secret.set.success', {
      key: options.key,
      mode,
      repository: repoKey,
    })
  );
}

async function handleSecretUnset(ref: string, options: SecretUnsetOptions): Promise<void> {
  if (options.current !== undefined && options.rotateSecret) {
    throw new ValidationError(t('errors.repo.secret.mutuallyExclusive'));
  }

  // Mutating verb: resolve through the addressing model without readOnly.
  const { name, repoKey } = await resolveSecretRepoKey(ref);
  const previousEntry = readRepositorySecret(
    await configService.getRepository(repoKey),
    options.key
  );
  if (!previousEntry) {
    throw new ValidationError(
      t('commands.repo.secret.get.notFound', {
        key: options.key,
        repository: name,
      })
    );
  }

  const pointer = buildSecretPointer(repoKey, options.key);
  const config = await configService.getDecryptedConfig();
  if (!config) throw new ValidationError(t('errors.config.noActiveConfig'));

  runMutationGate(
    'repo secret unset',
    { pointer, previousValue: previousEntry.value, newValue: undefined },
    await currentFromArgs(options),
    repoKey,
    config
  );

  await deleteRepositorySecret(await configService.getResourceState(), name, repoKey, options.key);

  recordSecretChange(
    {
      command: 'repo secret unset',
      paths: [pointer],
      outcome: options.rotateSecret ? 'rotate_no_knowledge' : 'ok',
      configId: config.id,
      configVersion: config.version,
    },
    { ...splitRepoKey(repoKey), key: options.key, action: 'unset', mode: null },
    pointer
  );

  outputService.success(
    t('commands.repo.secret.unset.success', {
      key: options.key,
      repository: repoKey,
    })
  );
}

export function registerRepoSecretCommands(repoCommand: Command): void {
  const secret = repoCommand
    .command('secret')
    .summary(t('commands.repo.secret.descriptionShort'))
    .description(t('commands.repo.secret.description'));

  secret
    .command('get')
    .summary(t('commands.repo.secret.get.descriptionShort'))
    .description(t('commands.repo.secret.get.description'))
    .argument('<ref>', t('options.repoRef'))
    .requiredOption('--key <KEY>', t('commands.repo.secret.keyOption'))
    .action(async (ref: string, options: SecretGetOptions) => {
      try {
        await handleSecretGet(ref, options);
      } catch (error) {
        handleError(error);
      }
    });

  secret
    .command('list')
    .summary(t('commands.repo.secret.list.descriptionShort'))
    .description(t('commands.repo.secret.list.description'))
    .argument('<ref>', t('options.repoRef'))
    .action(async (ref: string) => {
      try {
        await handleSecretList(ref);
      } catch (error) {
        handleError(error);
      }
    });

  secret
    .command('set')
    .summary(t('commands.repo.secret.set.descriptionShort'))
    .description(t('commands.repo.secret.set.description'))
    .argument('<ref>', t('options.repoRef'))
    .requiredOption('--key <KEY>', t('commands.repo.secret.keyOption'))
    .requiredOption('--value <value>', t('commands.repo.secret.valueOption'))
    .addOption(
      new Option('--mode <mode>', t('commands.repo.secret.modeOption'))
        .choices(['env', 'file'])
        .default('file')
    )
    .addOption(
      new Option('--fork <policy>', t('commands.repo.secret.forkOption'))
        .choices([...SECRET_FORK_POLICIES])
        .default('none')
    )
    .option('--test-value <value>', t('commands.repo.secret.testValueOption'))
    .option('--current <value>', t('commands.repo.secret.currentOption'))
    .option('--rotate-secret', t('commands.repo.secret.rotateOption'))
    .action(async (ref: string, options: SecretSetOptions, command: Command) => {
      try {
        const m = options.mode as string;
        if (m !== 'env' && m !== 'file') {
          throw new ValidationError(t('errors.repo.secret.badMode', { mode: m }));
        }
        await handleSecretSet(ref, {
          ...options,
          isForkGiven: command.getOptionValueSource('fork') === 'cli',
        });
      } catch (error) {
        handleError(error);
      }
    });

  secret
    .command('unset')
    .summary(t('commands.repo.secret.unset.descriptionShort'))
    .description(t('commands.repo.secret.unset.description'))
    .argument('<ref>', t('options.repoRef'))
    .requiredOption('--key <KEY>', t('commands.repo.secret.keyOption'))
    .option('--current <value>', t('commands.repo.secret.currentOption'))
    .option('--rotate-secret', t('commands.repo.secret.rotateOption'))
    .action(async (ref: string, options: SecretUnsetOptions) => {
      try {
        await handleSecretUnset(ref, options);
      } catch (error) {
        handleError(error);
      }
    });
  rulesOn(secret, 'set', [excludes('current', 'rotate-secret')]);
  rulesOn(secret, 'unset', [excludes('current', 'rotate-secret')]);
}
