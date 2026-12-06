/**
 * Option rules declared on a command (PLAN-sma-command-knowledge.md Design 5, D-02).
 *
 * A command file states the rules its flags obey next to the flags themselves:
 *
 *   rules(cmd, [oneOf(['machine', 'datastore'], { required: true }), requires('to', 'path')])
 *
 * The rules are stored on the Command, the contract generator exports them as `ContractCommand.rules`, and the root `preAction` hook (cli.ts) refuses a call that breaks one before the handler runs, with one of the generic `errors.rules.*` messages. A name is an option's long flag without dashes (`health-window`) or a positional's name (`artifact-ref`).
 *
 * Only rules that depend on the flags alone belong here. A refusal that reads stored state (a fork, a Kubernetes datastore, a ticket) stays in the handler.
 */

import { parseRef as sharedParseRef } from '@rediacc/shared/ref';
import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { ValidationError } from './errors.js';

/** One rule. The contract's `ContractRule` (packages/shared/src/cli-contract/types.ts) has the same shape; the generator assigns one to the other, so the compiler keeps them equal. */
export type CommandRule =
  | { kind: 'oneOf'; names: string[]; required: boolean; unless?: string }
  | { kind: 'anyOf'; names: string[] }
  | { kind: 'requires'; name: string; needs: string[] }
  | { kind: 'excludes'; name: string; conflicts: string[] }
  | { kind: 'shape'; name: string; shape: 'place' };

const declared = new WeakMap<Command, CommandRule[]>();

/** Attach rules to a command; returns the command so a registration chain can end with it. Rules accumulate across calls. */
export function rules<C extends Command>(cmd: C, list: CommandRule[]): C {
  declared.set(cmd, [...(declared.get(cmd) ?? []), ...list]);
  return cmd;
}

/** Attach rules to the subcommand `name` of `parent`, for a registration chain that does not keep its command. */
export function rulesOn(parent: Command, name: string, list: CommandRule[]): Command {
  const cmd = parent.commands.find((c) => c.name() === name);
  if (!cmd) throw new Error(`rules: "${parent.name()} ${name}" is not registered`);
  return rules(cmd, list);
}

/** The rules declared on a command, in declaration order (empty when none). */
export function commandRules(cmd: Command): CommandRule[] {
  return declared.get(cmd) ?? [];
}

/** At most one of `names`; with `required`, exactly one, unless the `unless` argument is given (then at most one). */
export function oneOf(
  names: string[],
  opts: { required?: boolean; unless?: string } = {}
): CommandRule {
  return {
    kind: 'oneOf',
    names,
    required: opts.required ?? false,
    ...(opts.unless ? { unless: opts.unless } : {}),
  };
}

/** At least one of `names`; a single name makes that argument required. */
export function anyOf(names: string[]): CommandRule {
  return { kind: 'anyOf', names };
}

/** `name`, when given, needs every one of `needs`. */
export function requires(name: string, needs: string | string[]): CommandRule {
  return { kind: 'requires', name, needs: Array.isArray(needs) ? needs : [needs] };
}

/** `name`, when given, cannot be combined with any of `conflicts`. */
export function excludes(name: string, conflicts: string | string[]): CommandRule {
  return {
    kind: 'excludes',
    name,
    conflicts: Array.isArray(conflicts) ? conflicts : [conflicts],
  };
}

/** The value of `name` must have the stated shape (`place`: a ref that ends in `@place`). */
export function shape(name: string, kind: 'place'): CommandRule {
  return { kind: 'shape', name, shape: kind };
}

/** How a parsed command answers "was this argument given, and with what". */
export interface ArgumentReader {
  given(name: string): boolean;
  value(name: string): unknown;
  /** The name as the operator types it: `--flag` for an option, `<name>` for a positional. */
  display(name: string): string;
}

/** Read presence off a parsed Commander command: an option counts when its value did not come from a default; a positional when it holds a value. */
export function commanderReader(cmd: Command): ArgumentReader {
  const optionOf = (name: string) => cmd.options.find((o) => o.long === `--${name}`);
  const positionalIndex = (name: string) =>
    cmd.registeredArguments.findIndex((a) => a.name() === name);
  const value = (name: string): unknown => {
    const option = optionOf(name);
    if (option) return cmd.getOptionValue(option.attributeName());
    const index = positionalIndex(name);
    return index < 0 ? undefined : (cmd.processedArgs[index] as unknown);
  };
  return {
    value,
    given(name) {
      const option = optionOf(name);
      if (option) {
        const source = cmd.getOptionValueSource(option.attributeName());
        return source !== undefined && source !== 'default';
      }
      const held = value(name);
      return held !== undefined && !(Array.isArray(held) && held.length === 0);
    },
    display: (name) => (optionOf(name) ? `--${name}` : `<${name}>`),
  };
}

function hasPlace(value: unknown): boolean {
  if (typeof value !== 'string') return true;
  try {
    return Boolean(sharedParseRef(value).place);
  } catch {
    // A ref the grammar refuses is the handler's to report, with the grammar's own message.
    return true;
  }
}

function list(read: ArgumentReader, names: string[]): string {
  return names.map((n) => read.display(n)).join(', ');
}

function oneOfMessage(
  rule: Extract<CommandRule, { kind: 'oneOf' }>,
  read: ArgumentReader
): string | undefined {
  const count = rule.names.filter((n) => read.given(n)).length;
  const required = rule.required && !(rule.unless && read.given(rule.unless));
  if (count > 1 || (required && count === 0)) {
    const names = list(read, rule.names);
    return required
      ? t('errors.rules.exactlyOne', { names })
      : t('errors.rules.atMostOne', { names });
  }
  return undefined;
}

function anyOfMessage(
  rule: Extract<CommandRule, { kind: 'anyOf' }>,
  read: ArgumentReader
): string | undefined {
  if (rule.names.some((n) => read.given(n))) return undefined;
  return rule.names.length === 1
    ? t('errors.rules.required', { name: read.display(rule.names[0]) })
    : t('errors.rules.atLeastOne', { names: list(read, rule.names) });
}

/** The message of the first rule the call breaks, or undefined when it keeps them all. */
export function ruleViolation(ruleList: CommandRule[], read: ArgumentReader): string | undefined {
  for (const rule of ruleList) {
    const message = violationOf(rule, read);
    if (message) return message;
  }
  return undefined;
}

function requiresMessage(
  rule: Extract<CommandRule, { kind: 'requires' }>,
  read: ArgumentReader
): string | undefined {
  if (!read.given(rule.name)) return undefined;
  const missing = rule.needs.filter((n) => !read.given(n));
  if (missing.length === 0) return undefined;
  return t('errors.rules.requires', { name: read.display(rule.name), needs: list(read, missing) });
}

function excludesMessage(
  rule: Extract<CommandRule, { kind: 'excludes' }>,
  read: ArgumentReader
): string | undefined {
  if (!read.given(rule.name)) return undefined;
  const clash = rule.conflicts.find((n) => read.given(n));
  if (clash === undefined) return undefined;
  return t('errors.rules.excludes', {
    name: read.display(rule.name),
    conflict: read.display(clash),
  });
}

function violationOf(rule: CommandRule, read: ArgumentReader): string | undefined {
  switch (rule.kind) {
    case 'oneOf':
      return oneOfMessage(rule, read);
    case 'anyOf':
      return anyOfMessage(rule, read);
    case 'requires':
      return requiresMessage(rule, read);
    case 'excludes':
      return excludesMessage(rule, read);
    case 'shape':
      if (!read.given(rule.name) || hasPlace(read.value(rule.name))) return undefined;
      return t('errors.rules.place', { name: read.display(rule.name) });
  }
}

/** The generic check the root preAction hook runs: refuses the first broken rule of the command about to run. */
export function checkCommandRules(cmd: Command): void {
  const ruleList = commandRules(cmd);
  if (ruleList.length === 0) return;
  const message = ruleViolation(ruleList, commanderReader(cmd));
  if (message) throw new ValidationError(message);
}
