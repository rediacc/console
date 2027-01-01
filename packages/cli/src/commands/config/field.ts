/**
 * `rdc config field`, canonical pointer-addressed access to any config leaf.
 *
 * Subcommands:
 *   get <pointer>                          read a value (respects --reveal)
 *   set <pointer> --new <v> [--current]    mutate a value (gate-checked)
 *   unset <pointer> [--current]            delete a value (gate-checked)
 *   rotate <pointer> --new <v>             rotate a sensitive value without --current
 *   list [--sensitive] [--output json]     enumerate every registered pointer
 *
 * An edit is judged by what it changes, whatever pointer it names (services/config/field-gate.ts). Every typed
 * command (`config machine add`, `config storage add`, etc.) is encouraged to
 * delegate here so they inherit `--current` enforcement automatically.
 */

import { DEFAULTS } from '@rediacc/shared/config';
import {
  getByPointer,
  isSealed,
  listSensitivityTemplates,
  metaForPointer,
  type RdcConfig,
  SENSITIVITY_REGISTRY,
} from '@rediacc/shared/config-schema';
import type { Command } from 'commander';
import { t } from '../../i18n/index.js';
import { digestForPointer } from '../../schema/fingerprint.js';
import { assertAgentMayCoverMore } from '../../services/backup/strategy-cover-guard.js';
import { configService } from '../../services/config/config-resources.js';
import { type FieldProof, gateFieldEdit } from '../../services/config/field-gate.js';
import { redactedViewAtPointer } from '../../services/config/pointer-view.js';
import { updateConfigAtPointer } from '../../services/config/synced-write.js';
import { type AuditEventDraft, auditLog } from '../../services/core/audit-log.js';
import { PreconditionMismatchError } from '../../services/core/mutation-gate.js';
import { outputService } from '../../services/core/output.js';
import { currentRequestContext } from '../../services/core/request-context.js';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { getOutputFormat, handleError, ValidationError } from '../../utils/errors.js';
import { personOnlyValue } from '../../utils/person-only.js';
import { askPassword } from '../../utils/prompt.js';
import { readStdinValue } from '../../utils/stdin.js';

function configDir(): string {
  // configFileStorage exposes the directory via a private method indirectly ,
  // for audit log placement we use $XDG_CONFIG_HOME/rediacc (same convention).
  const xdg = process.env.XDG_CONFIG_HOME ?? `${process.env.HOME ?? ''}/.config`;
  return `${xdg}/rediacc`;
}

function emit(draft: AuditEventDraft): void {
  try {
    auditLog(configDir(), draft);
  } catch {
    /* audit-log failure must never block the user */
  }
}

/** The active config with its values in the clear: a sealed file loads with placeholders, which prove nothing. */
async function configToEdit(): Promise<RdcConfig> {
  const config = await configService.getCurrent();
  if (!config) throw new ValidationError(t('errors.config.noActiveConfig'));
  return isSealed(config) ? ((await configService.getDecryptedConfig()) ?? config) : config;
}

/** The two forms of a no to an edit: a wrong value, or one that only a person may give. */
const isRefusal = (err: unknown): err is Error =>
  err instanceof ValidationError || (err instanceof CliExitError && err.forPerson === true);

/** Judge an edit (services/config/field-gate.ts), write it, and record either outcome. */
async function writeField(
  command: string,
  config: RdcConfig,
  pointer: string,
  newValue: unknown,
  proof: FieldProof
): Promise<void> {
  // Judged on the config that is written, not only on the one read before: another device can have changed it since, and a
  // push that meets a newer version makes the edit again on that one.
  const judged = (cfg: RdcConfig) => gateFieldEdit(cfg, pointer, newValue, proof);
  try {
    const recheck = await assertAgentMayCoverMore(config, judged(config));
    await updateConfigAtPointer(configService.getCurrentName(), pointer, (cfg) => {
      const edited = judged(cfg);
      recheck(cfg, edited);
      return edited;
    });
  } catch (err) {
    const mismatch = err instanceof PreconditionMismatchError;
    if (!mismatch && !isRefusal(err)) throw err;
    emit({
      command,
      paths: [pointer],
      outcome: mismatch ? 'precondition_failed' : 'refused',
      reason: mismatch ? err.failures.map((f) => f.reason).join('; ') : err.message,
    });
    throw mismatch ? new ValidationError(err.message) : err;
  }

  emit({
    command,
    paths: [pointer],
    outcome: proof.rotate ? 'rotate_no_knowledge' : 'ok',
    configId: config.id,
    configVersion: config.version,
  });
}

/** Gate --reveal for a sensitive field: refuse agents and non-TTY. */
function checkFieldReveal(pointer: string): void {
  if (isAgentEnvironment()) {
    emit({
      command: 'config field get --reveal',
      paths: [pointer],
      outcome: 'refused',
      reason: 'agent environment: use --digest for a safe fingerprint',
    });
    throw new ValidationError(t('errors.agent.fieldReveal', { pointer }));
  }
  // Use process.stdout.isTTY, not isatty(fd): the fd can be undefined in worker threads or stream wrappers, where isatty() would throw a TypeError.
  if (!process.stdout.isTTY) {
    throw new ValidationError(t('errors.agent.revealRequiresTty'));
  }
  emit({ command: 'config field get', paths: [pointer], outcome: 'reveal_granted' });
}

/**
 * Print the value at a pointer. Every non-public value at or below the pointer is redacted unless
 * --reveal is set, so a parent pointer (`/credentials`, `/resources`, the root) never prints a
 * secret its leaf pointer would redact. --reveal is the one deliberate way to see them, gated to a
 * human at a TTY by checkFieldReveal.
 */
function printFieldValue(config: unknown, pointer: string, reveal: boolean | undefined): void {
  const view = redactedViewAtPointer(config, pointer);
  if (view === undefined) {
    throw new ValidationError(t('errors.config.pointerNotFound', { pointer }));
  }

  if (view.sensitive && !reveal) {
    outputService.print({ pointer, value: view.redacted }, getOutputFormat());
    emit({ command: 'config field get', paths: [pointer], outcome: 'ok' });
    return;
  }

  if (view.sensitive && reveal) {
    checkFieldReveal(pointer);
  }

  outputService.print({ pointer, value: getByPointer(config, pointer) }, getOutputFormat());
}

/** The `--current` knowledge proof: `-` reads it from stdin, so the old secret stays off argv too. */
async function proofFromArgs(current: string | undefined): Promise<FieldProof> {
  if (current === undefined) return {};
  return { current: { value: parseValue(current === '-' ? await readStdinValue() : current) } };
}

/**
 * A rotation proves no knowledge of the old value, so it is for a person at a terminal. An AI and a served request are refused. With
 * `--new -` the value can come from a pipe, and stderr is the terminal then.
 */
function assertPersonRotates(given: string): void {
  const isPerson = !isAgentEnvironment() && !currentRequestContext();
  const isAtTerminal = process.stdin.isTTY || (given === '-' && process.stderr.isTTY);
  if (isPerson && isAtTerminal) return;
  throw personOnlyValue(t('errors.agent.rotateRequiresTty'));
}

/** The new value of a rotation. `-` reads a pipe to its end, and at a terminal it asks and does not show what is typed. */
async function rotatedValue(given: string, pointer: string): Promise<string> {
  if (given !== '-') return given;
  return process.stdin.isTTY
    ? await askPassword(t('commands.config.field.rotate.promptNew', { pointer }))
    : await readStdinValue();
}

export function registerFieldCommands(parent: Command, _program: Command): void {
  const field = parent
    .command('field')
    .summary(t('commands.config.field.descriptionShort'))
    .description(t('commands.config.field.description'));

  field
    .command('get')
    .summary(t('commands.config.field.get.descriptionShort'))
    .description(t('commands.config.field.get.description'))
    .requiredOption('--pointer <pointer>', t('commands.config.field.get.optionPointer'))
    .option('--reveal', t('commands.config.field.get.optionReveal'))
    .option('--digest', t('commands.config.field.get.optionDigest'))
    .action(async (options: { pointer: string; reveal?: boolean; digest?: boolean }) => {
      try {
        const { pointer } = options;
        const config = await configService.getCurrent();
        if (!config) throw new ValidationError(t('errors.config.noActiveConfig'));

        if (options.digest) {
          const digest = digestForPointer(config, pointer);
          if (digest === undefined)
            throw new ValidationError(t('errors.config.pointerNotFound', { pointer }));
          outputService.print({ pointer, digest }, getOutputFormat());
          emit({ command: 'config field get', paths: [pointer], outcome: 'ok' });
          return;
        }

        printFieldValue(config, pointer, options.reveal);
      } catch (error) {
        handleError(error);
      }
    });

  field
    .command('set')
    .summary(t('commands.config.field.set.descriptionShort'))
    .description(t('commands.config.field.set.description'))
    .requiredOption('--pointer <pointer>', t('commands.config.field.set.optionPointer'))
    .requiredOption('--new <value>', t('commands.config.field.set.optionNew'))
    .option('--current <value>', t('commands.config.field.set.optionCurrent'))
    .action(async (options: { pointer: string; new: string; current?: string }) => {
      try {
        const { pointer } = options;
        const config = await configToEdit();

        // `--new -` and `--current -` read the value from stdin, which keeps a secret off argv (utils/stdin.ts); stdin holds one value, so not both.
        if (options.new === '-' && options.current === '-') {
          throw new ValidationError(t('errors.config.stdinTwice'));
        }
        const newValue = parseValue(options.new === '-' ? await readStdinValue() : options.new);
        const proof = await proofFromArgs(options.current);
        await writeField('config field set', config, pointer, newValue, proof);

        outputService.success(t('commands.config.field.set.success', { pointer }));
      } catch (error) {
        handleError(error);
      }
    });

  field
    .command('unset')
    .summary(t('commands.config.field.unset.descriptionShort'))
    .description(t('commands.config.field.unset.description'))
    .requiredOption('--pointer <pointer>', t('commands.config.field.unset.optionPointer'))
    .option('--current <value>', t('commands.config.field.unset.optionCurrent'))
    .action(async (options: { pointer: string; current?: string }) => {
      try {
        const { pointer } = options;
        const config = await configToEdit();
        if (getByPointer(config, pointer) === undefined) {
          throw new ValidationError(t('errors.config.pointerNotFound', { pointer }));
        }
        const proof = await proofFromArgs(options.current);
        await writeField('config field unset', config, pointer, undefined, proof);

        outputService.success(t('commands.config.field.unset.success', { pointer }));
      } catch (error) {
        handleError(error);
      }
    });

  field
    .command('rotate')
    .summary(t('commands.config.field.rotate.descriptionShort'))
    .description(t('commands.config.field.rotate.description'))
    .requiredOption('--pointer <pointer>', t('commands.config.field.rotate.optionPointer'))
    .requiredOption('--new <value>', t('commands.config.field.rotate.optionNew'))
    .action(async (options: { pointer: string; new: string }) => {
      try {
        const { pointer } = options;
        const config = await configToEdit();

        assertPersonRotates(options.new);

        const meta = metaForPointer(pointer);
        if (!meta || meta.kind === 'public') {
          throw new ValidationError(t('errors.agent.rotateNotSensitive', { pointer }));
        }

        const raw = await rotatedValue(options.new, pointer);
        if (raw === '') throw new ValidationError(t('errors.repo.secret.emptyValue'));
        const newValue = parseValue(raw);
        await writeField('config field rotate', config, pointer, newValue, {
          rotate: true,
          valueFromStdin: options.new === '-',
        });

        outputService.success(t('commands.config.field.rotate.success', { pointer }));
      } catch (error) {
        handleError(error);
      }
    });

  field
    .command('list')
    .summary(t('commands.config.field.list.descriptionShort'))
    .description(t('commands.config.field.list.description'))
    .option('--sensitive', t('commands.config.field.list.optionSensitive'))
    .option('--output <format>', t('commands.config.field.list.optionOutput'), 'table')
    .action((options: { sensitive?: boolean; output?: string }) => {
      try {
        const templates = listSensitivityTemplates();
        const rows = templates
          .map((pointer) => ({ pointer, ...SENSITIVITY_REGISTRY.get(pointer)! }))
          .filter((row) => !options.sensitive || row.kind !== 'public')
          .sort((a, b) => (a.pointer < b.pointer ? -1 : 1));
        outputService.print(
          rows,
          (options.output ?? DEFAULTS.CONTEXT.FIELD_LIST_OUTPUT) as 'json' | 'table'
        );
      } catch (error) {
        handleError(error);
      }
    });
}

/** Parse a CLI argument as JSON if it looks like JSON; otherwise treat as string. */
function parseValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (
    trimmed === 'null' ||
    trimmed === 'true' ||
    trimmed === 'false' ||
    /^-?\d+(\.\d+)?$/.test(trimmed) ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[') ||
    trimmed.startsWith('"')
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      // fallthrough to string
    }
  }
  return raw;
}
