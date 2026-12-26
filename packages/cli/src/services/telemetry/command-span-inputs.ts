/**
 * What telemetry may carry of a command's inputs, and of the texts that can repeat them.
 *
 * The rule is an allowlist. The names of the options are sent. A value is sent only when it is a flag,
 * or when the option is on SENT_OPTION_VALUES and the value is one of the option's fixed choices or a
 * number. Every other value and every positional argument is masked, so a command, a message, a path or
 * a name never reaches the exporter, whether or not anything marks it as sensitive.
 */

import { homedir } from 'node:os';
import { scrubText } from '@rediacc/shared';
import { type ContractOption, getCommand } from '@rediacc/shared/cli-contract';
import { SENT_OPTION_VALUES } from './telemetry-input-decisions.js';

const MASK = '[REDACTED]';
const REMOVED = '<input>';

/** The contract formats whose values are plain numbers. */
const NUMBER_FORMATS: ReadonlySet<string> = new Set(['integer', 'percent', 'port']);
const NUMBER = /^-?\d{1,12}(?:\.\d{1,6})?$/;

/** A command's inputs as Commander parsed them. `globals` are the root options: never sent, only removed from texts. */
export interface CommandInputs {
  args: readonly string[];
  options: Readonly<Record<string, unknown>>;
  globals?: Readonly<Record<string, unknown>>;
  /** Names in the config (machines, repositories, teams): never sent, only removed from texts. */
  names?: readonly string[];
}

/** Commander's key for an option: the camelCase of its long name (`cf-dns-token` -> `cfDnsToken`). */
const camelOf = (long: string): string =>
  long.replace(/-([a-z0-9])/g, (_match, c: string) => c.toUpperCase());

/** Whether the contract limits the option's value to fixed choices or to a number. */
export function hasClosedValue(option: ContractOption): boolean {
  if (option.sensitive === true) return false;
  return !!option.choices?.length || NUMBER_FORMATS.has(option.format ?? '');
}

function isSendable(option: ContractOption | undefined, value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (option?.sensitive === true) return false;
  if (typeof value === 'boolean') return true;
  if (!option || !SENT_OPTION_VALUES.has(option.long) || !hasClosedValue(option)) return false;
  if (Array.isArray(value)) return value.every((item) => isSendable(option, item));
  if (typeof value !== 'string' && typeof value !== 'number') return false;
  const text = String(value);
  return option.choices?.length ? option.choices.includes(text) : NUMBER.test(text);
}

/** A command's parsed options with every value masked that is not known to be harmless. */
export function telemetryOptions(
  commandName: string,
  options: Readonly<Record<string, unknown>>
): Record<string, unknown> {
  const known = getCommand(commandName)?.options ?? [];
  return Object.fromEntries(
    Object.entries(options).map(([key, value]) => {
      const option = known.find((o) => o.long === key || camelOf(o.long) === key);
      return [key, isSendable(option, value) ? value : MASK];
    })
  );
}

/** A command's positional arguments, all masked: the span shows how many there were. */
export function telemetryArgs(args: readonly string[]): string[] {
  return args.map(() => MASK);
}

function stringsIn(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  if (value !== null && typeof value === 'object') return Object.values(value).flatMap(stringsIn);
  return [];
}

/** The texts the user typed, without the option values that may be sent. */
function typedValues(commandName: string, inputs: CommandInputs): string[] {
  const sent = telemetryOptions(commandName, inputs.options);
  return [
    ...inputs.args,
    ...Object.entries(inputs.options)
      .filter(([key, value]) => sent[key] !== value)
      .flatMap(([, value]) => stringsIn(value)),
    ...stringsIn(inputs.globals ?? {}),
    ...(inputs.names ?? []),
  ];
}

const LETTER_OR_DIGIT = '[\\p{L}\\p{N}]';
/** From this length on a value is also removed inside a longer word. */
const INSIDE_WORD_LENGTH = 6;

function removeAll(text: string, values: readonly string[], minLength: number): string {
  const patterns = [...new Set(values)]
    .filter((value) => value.length >= minLength)
    .sort((a, b) => b.length - a.length)
    .map((value) => {
      const literal = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return value.length >= INSIDE_WORD_LENGTH
        ? literal
        : `(?<!${LETTER_OR_DIGIT})${literal}(?!${LETTER_OR_DIGIT})`;
    });
  return patterns.length === 0
    ? text
    : text.replace(new RegExp(patterns.join('|'), 'giu'), REMOVED);
}

/**
 * A text for telemetry (an error message, a stack trace) without secrets, addresses and the user's own
 * inputs. Whole values and words go first, while they still read as typed; then the shared scrubber;
 * the parts of a word go last, because removing `https` earlier would hide a URL from the scrubber.
 */
export function cleanText(text: string, commandName = '', inputs?: CommandInputs): string {
  const values = inputs ? typedValues(commandName, inputs) : [];
  const words = values.flatMap((value) => value.split(/\s+/));
  // `-psecret`: the value sits directly behind the short option.
  const attached = words.filter((word) => /^-[^-]./.test(word)).map((word) => word.slice(2));
  const parts = [...words, ...attached].flatMap((word) => word.split(/[^\p{L}\p{N}_]+/u));
  // A whole typed value goes from two characters on: `on` or `ai` may be the name of a customer or a project, and a sentence with a word too few is the smaller loss.
  const whole = removeAll(removeAll(text, values, 2), [...words, ...attached], 3);
  return removeAll(scrubText(whole, { homeDir: homedir() }), parts, 3);
}

let processCommand: { commandName: string; read: () => CommandInputs } | undefined;

/** The one command this process runs, for a text that leaves by another way than a span (services/core/audit.ts). */
export function setProcessCommand(commandName: string, read: () => CommandInputs): void {
  processCommand = { commandName, read };
}

/** `cleanText` with the inputs of the command this process runs, and with `given`, what a step of it was given. */
export function cleanProcessText(
  text: string,
  given: Readonly<Record<string, unknown>> = {}
): string {
  const inputs = processCommand?.read() ?? { args: [], options: {} };
  return cleanText(text, processCommand?.commandName, {
    ...inputs,
    args: [...inputs.args, ...stringsIn(given)],
  });
}
