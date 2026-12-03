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
 * The gate check uses MutationGate (services/mutation-gate.ts). Every typed
 * command (`config machine add`, `config storage add`, etc.) is encouraged to
 * delegate here so they inherit `--current` enforcement automatically.
 */

import { createHash } from 'node:crypto';
import { DEFAULTS } from '@rediacc/shared/config';
import {
  canonicalJson,
  getByPointer,
  listSensitivityTemplates,
  metaForPointer,
  SENSITIVITY_REGISTRY,
} from '@rediacc/shared/config-schema';
import type { Command } from 'commander';
import { t } from '../../i18n/index.js';
import { digestForPointer } from '../../schema/fingerprint.js';
import { configService } from '../../services/config/config-resources.js';
import { redactedViewAtPointer } from '../../services/config/pointer-view.js';
import { updateConfigAtPointer } from '../../services/config/synced-write.js';
import { type AuditEventDraft, auditLog } from '../../services/core/audit-log.js';
import {
  evaluateMutations,
  type MutationEntry,
  PreconditionMismatchError,
} from '../../services/core/mutation-gate.js';
import { outputService } from '../../services/core/output.js';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { getOutputFormat, handleError, ValidationError } from '../../utils/errors.js';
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

/**
 * Apply a JSON-Pointer mutation to the in-memory config, returning the new
 * config. Operates on the v2 shape via getByPointer/setByPointer semantics.
 *
 * Set/unset/rotate are persisted by the caller via updateConfigAtPointer (pushed for a remote
 * config unless the pointer is device-local); MutationGate validates first.
 */
function applyMutation(config: unknown, pointer: string, newValue: unknown): unknown {
  if (pointer === '') return newValue;
  const segments = pointer
    .split('/')
    .slice(1)
    .map((s) => s.replaceAll('~1', '/').replaceAll('~0', '~'));
  const clone = JSON.parse(JSON.stringify(config)) as Record<string, unknown>;
  let cursor: Record<string, unknown> = clone;
  for (let i = 0; i < segments.length - 1; i++) {
    const segment = segments[i];
    cursor[segment] ??= {};
    cursor = cursor[segment] as Record<string, unknown>;
  }
  const last = segments[segments.length - 1];
  if (newValue === undefined) delete cursor[last];
  else cursor[last] = newValue;
  return clone;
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
async function currentFromArgs(current: string | undefined): Promise<string | undefined> {
  return current === '-' ? await readStdinValue() : current;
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
        const config = await configService.getCurrent();
        if (!config) throw new ValidationError(t('errors.config.noActiveConfig'));

        // `--new -` and `--current -` read the value from stdin, which keeps a secret off argv (utils/stdin.ts); stdin holds one value, so not both.
        if (options.new === '-' && options.current === '-') {
          throw new ValidationError(t('errors.config.stdinTwice'));
        }
        const newValue = parseValue(options.new === '-' ? await readStdinValue() : options.new);
        const current = await currentFromArgs(options.current);
        const previousValue = getByPointer(config, pointer);

        const knowledge: Record<string, string> = {};
        if (current !== undefined) {
          const claim = parseValue(current);
          knowledge[pointer] = createHash('sha256').update(canonicalJson(claim)).digest('hex');
        }

        try {
          evaluateMutations([{ pointer, previousValue, newValue }] as MutationEntry[], {
            previousConfig: config,
            knowledge,
          });
        } catch (err) {
          if (err instanceof PreconditionMismatchError) {
            emit({
              command: 'config field set',
              paths: [pointer],
              outcome: 'precondition_failed',
              reason: err.failures.map((f) => f.reason).join('; '),
            });
            throw new ValidationError(err.message);
          }
          throw err;
        }

        const configName = configService.getCurrentName();
        await updateConfigAtPointer(
          configName,
          pointer,
          (cfg) => applyMutation(cfg, pointer, newValue) as typeof cfg
        );

        emit({
          command: 'config field set',
          paths: [pointer],
          outcome: 'ok',
          configId: config.id,
          configVersion: config.version,
        });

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
        const config = await configService.getCurrent();
        if (!config) throw new ValidationError(t('errors.config.noActiveConfig'));

        const previousValue = getByPointer(config, pointer);
        if (previousValue === undefined) {
          throw new ValidationError(t('errors.config.pointerNotFound', { pointer }));
        }

        const current = await currentFromArgs(options.current);
        const knowledge: Record<string, string> = {};
        if (current !== undefined) {
          const claim = parseValue(current);
          knowledge[pointer] = createHash('sha256').update(canonicalJson(claim)).digest('hex');
        }

        try {
          evaluateMutations([{ pointer, previousValue, newValue: undefined }] as MutationEntry[], {
            previousConfig: config,
            knowledge,
          });
        } catch (err) {
          if (err instanceof PreconditionMismatchError) {
            emit({
              command: 'config field unset',
              paths: [pointer],
              outcome: 'precondition_failed',
              reason: err.failures.map((f) => f.reason).join('; '),
            });
            throw new ValidationError(err.message);
          }
          throw err;
        }

        const configName = configService.getCurrentName();
        await updateConfigAtPointer(
          configName,
          pointer,
          (cfg) => applyMutation(cfg, pointer, undefined) as typeof cfg
        );

        emit({
          command: 'config field unset',
          paths: [pointer],
          outcome: 'ok',
          configId: config.id,
          configVersion: config.version,
        });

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
        const config = await configService.getCurrent();
        if (!config) throw new ValidationError(t('errors.config.noActiveConfig'));

        if (!process.stdin.isTTY) {
          throw new ValidationError(t('errors.agent.rotateRequiresTty'));
        }

        const meta = metaForPointer(pointer);
        if (!meta || meta.kind === 'public') {
          throw new ValidationError(t('errors.agent.rotateNotSensitive', { pointer }));
        }

        const newValue = parseValue(options.new);
        const previousValue = getByPointer(config, pointer);

        evaluateMutations([{ pointer, previousValue, newValue }] as MutationEntry[], {
          previousConfig: config,
          rotateAcknowledged: new Set([pointer]),
        });

        const configName = configService.getCurrentName();
        await updateConfigAtPointer(
          configName,
          pointer,
          (cfg) => applyMutation(cfg, pointer, newValue) as typeof cfg
        );

        emit({
          command: 'config field rotate',
          paths: [pointer],
          outcome: 'rotate_no_knowledge',
          configId: config.id,
          configVersion: config.version,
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
