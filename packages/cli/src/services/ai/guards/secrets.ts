/**
 * The `placeholder` slot of the guard pipeline (SC5 of PLAN-sma-secrets, R21, Design 4): a
 * `⟦secret:<label>⟧` the model carries into a tool input is replaced by its value only at
 * dispatch, only in a field the contract marks sensitive, and only for a call the user approved on
 * a card the executor wrote. A placeholder in any other field, inside longer text, or one the
 * reverse map does not know is refused, and nothing runs.
 *
 * The card is built here from the resolver (the label, the field, the command and the target), so
 * nothing the model wrote around the call is in it. The call itself keeps the placeholder: the
 * card, the approval token and the history all carry it, and the value exists only in the argv
 * {@link substitutedCommand} builds for the dispatcher.
 */

import { isSensitiveParam } from '@rediacc/shared/cli-contract/mask';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import {
  CommandRejected,
  type PreparedCommand,
  prepareCommand,
} from '../../serve/command-dispatch.js';
import { type PlaceholderResolver, placeholderLabelsIn } from '../secret-placeholders.js';
import type { GuardCall, GuardModule, GuardStop } from './pipeline.js';

/** A placeholder in a field the contract does not mark sensitive: nothing runs. */
export const PLACEHOLDER_FIELD = 'SECRET_PLACEHOLDER_FIELD';
/** A placeholder with other text around it in its field: only a whole value is replaced. */
export const PLACEHOLDER_WHOLE_VALUE = 'SECRET_PLACEHOLDER_WHOLE_VALUE';
/** A placeholder the reverse map does not hold (unknown, expired, or a host with no map). */
export const PLACEHOLDER_UNKNOWN = 'SECRET_PLACEHOLDER_UNKNOWN';
/** The hold of a call whose placeholder waits for the user's card. */
export const PLACEHOLDER_APPROVAL = 'SECRET_PLACEHOLDER_APPROVAL';

/** One field of a call that carries a placeholder. */
interface PlaceholderField {
  bag: 'params' | 'positionals';
  key: string;
  value: unknown;
  labels: string[];
}

function carries(value: unknown): string[] {
  if (typeof value === 'string') return placeholderLabelsIn(value);
  if (Array.isArray(value) || (value !== null && typeof value === 'object')) {
    return Object.values(value).flatMap(carries);
  }
  return [];
}

/** Every field of the command that carries at least one placeholder, at any depth. */
function placeholderFields(command: AiApprovalCommand): PlaceholderField[] {
  const found: PlaceholderField[] = [];
  for (const bag of ['params', 'positionals'] as const) {
    for (const [key, value] of Object.entries(command[bag])) {
      const labels = carries(value);
      if (labels.length > 0) found.push({ bag, key, value, labels });
    }
  }
  return found;
}

/** The whole-value label of a field, or undefined when the field is anything but one placeholder. */
function wholeLabel(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const labels = placeholderLabelsIn(value);
  return labels.length === 1 && value === `⟦secret:${labels[0]}⟧` ? labels[0] : undefined;
}

function refuse(code: string, reason: string): GuardStop {
  return { verdict: 'refused', code, reason };
}

/** The card's text, from the resolver alone: `label -> field of command on target`. */
function cardOf(call: GuardCall, fields: readonly PlaceholderField[]): string {
  const { target, entry } = call;
  const place = [
    target.repo ? `repo ${target.repo.name}` : undefined,
    target.machine ? `machine ${target.machine}` : undefined,
  ]
    .filter(Boolean)
    .join(' on ');
  const names = fields.map((field) => {
    const label = wholeLabel(field.value) as string;
    const name = field.bag === 'params' ? `--${field.key}` : `<${field.key}>`;
    return `⟦secret:${label}⟧ -> ${name}`;
  });
  return `Put the secret value into ${names.join(', ')} of rdc ${entry.pathKey}${place ? ` on ${place}` : ''}? The model never reads the value.`;
}

/** Not frozen: the pipeline's tests spy on every slot's `check`, as on the pass-throughs. */
export const secretsGuard: GuardModule = {
  slot: 'placeholder',
  check(call) {
    const fields = placeholderFields(call.command);
    if (fields.length === 0) return null;
    for (const field of fields) {
      if (!isSensitiveParam(call.entry, field.key)) {
        return refuse(PLACEHOLDER_FIELD, fieldRefusal(field));
      }
      const label = wholeLabel(field.value);
      if (label === undefined) {
        return refuse(
          PLACEHOLDER_WHOLE_VALUE,
          `The ${field.key} field holds a secret placeholder inside other text. A placeholder is replaced only when it is the whole value.`
        );
      }
      if (call.placeholders?.valueOf(label) === undefined) {
        return refuse(
          PLACEHOLDER_UNKNOWN,
          `The placeholder ⟦secret:${label}⟧ is not known to this session or has expired, so the call was not run.`
        );
      }
    }
    if (call.grantSpent || call.gate?.takeGrant(call.command)) {
      call.grantSpent = true;
      return null;
    }
    return { verdict: 'held', code: PLACEHOLDER_APPROVAL, reason: cardOf(call, fields) };
  },
};

function fieldRefusal(field: PlaceholderField): string {
  return `The ${field.key} field is not a secret field, so a secret placeholder cannot go into it. Nothing was run.`;
}

/**
 * The prepared command with every whole-value placeholder replaced by its value, for the
 * dispatcher after the guard let the call through; or the reason it cannot be built. A call that
 * carries no placeholder comes back as it is.
 */
export function substitutedCommand(
  prepared: PreparedCommand,
  command: AiApprovalCommand,
  resolver: PlaceholderResolver | undefined
): PreparedCommand | { reason: string } {
  const fields = placeholderFields(command);
  if (fields.length === 0) return prepared;
  let missing = false;
  const swap = (bag: Record<string, unknown>): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries(bag).map(([key, value]) => {
        const label = wholeLabel(value);
        if (label === undefined) return [key, value];
        const known = resolver?.valueOf(label);
        if (known === undefined) missing = true;
        return [key, known ?? value];
      })
    );
  try {
    const built = prepareCommand(
      prepared.entry.pathKey,
      swap(command.params),
      swap(command.positionals)
    );
    return missing
      ? { reason: 'A secret placeholder expired before the call ran, so it was not run.' }
      : built;
  } catch (error) {
    if (!(error instanceof CommandRejected)) throw error;
    return {
      reason: 'The secret value does not fit the field it was put into, so the call was not run.',
    };
  }
}
