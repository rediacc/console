/**
 * The value checks the contract declares for an option, applied before a command is built
 * (command-dispatch.ts `buildFlags`): a closed `choices` set, a `mandatory` option, and the
 * `format` hint of a free-form value. Every caller of `prepareCommand` gets them, so an AI tool
 * call, its approval card and a suggested command are refused with the same model-readable reason
 * before anything is shown or run, instead of reaching Commander or renet with a value either one
 * would reject later.
 *
 * A format is checked only where the CLI's own grammar is known: a size by renet's `ParseSize`
 * mirror, a rate by the `--bwlimit` grammar, a cron by the 5-field rule `backup strategy set`
 * enforces, and the numeric and address hints by their plain shape. A `path` is any text, so it is
 * not checked.
 */

import { isIP, isIPv4, isIPv6 } from 'node:net';
import type { ContractCommand, ContractOption, FormatHint } from '@rediacc/shared/cli-contract';
import { parseSize } from '@rediacc/shared/renet-contract/utils/validation';
import {
  bandwidthToBytesPerSecond,
  invalidCronReason,
} from '../backup/backup-strategy-validate.js';

const INTEGER = /^-?\d+$/;
const DECIMAL = /^\d+(\.\d+)?$/;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DURATION = /^(\d+(\.\d+)?(ns|us|µs|ms|s|m|h|d|w))+$/;
const DOMAIN_LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/i;

function inRange(text: string, pattern: RegExp, min: number, max: number): boolean {
  if (!pattern.test(text)) return false;
  const value = Number(text);
  return value >= min && value <= max;
}

function isRate(text: string): boolean {
  try {
    bandwidthToBytesPerSecond(text);
    return true;
  } catch {
    return false;
  }
}

function isCidr(text: string): boolean {
  const [address, prefix, ...rest] = text.split('/');
  if (rest.length > 0 || prefix === undefined || !/^\d{1,3}$/.test(prefix)) return false;
  const family = isIP(address);
  if (family === 0) return false;
  return Number(prefix) <= (family === 4 ? 32 : 128);
}

function isDomain(text: string): boolean {
  const labels = text.replace(/\.$/, '').split('.');
  return text.length <= 253 && labels.length >= 2 && labels.every((l) => DOMAIN_LABEL.test(l));
}

function isUrl(text: string): boolean {
  try {
    const url = new URL(text);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Each checked format: whether a value fits it, and how to name what it takes. */
const FORMAT_RULES: Partial<
  Record<FormatHint, { fits: (text: string) => boolean; takes: string }>
> = {
  size: {
    fits: (text) => parseSize(text).success,
    takes: 'a size such as 20G, 500M or 1T (a number with an optional K, M, G, T or P suffix)',
  },
  bandwidth: { fits: isRate, takes: 'a rate such as 12.5M, 12Mi or 100Mbps' },
  cron: {
    fits: (text) => invalidCronReason(text) === undefined,
    takes: 'a 5-field cron expression such as "0 3 * * *"',
  },
  duration: { fits: (text) => DURATION.test(text), takes: 'a duration such as 30s, 15m or 1h' },
  integer: { fits: (text) => INTEGER.test(text), takes: 'a whole number' },
  port: {
    fits: (text) => inRange(text, INTEGER, 1, 65535),
    takes: 'a port number from 1 to 65535',
  },
  percent: {
    fits: (text) => inRange(text.replace(/%$/, ''), DECIMAL, 0, 100),
    takes: 'a percentage from 0 to 100',
  },
  guid: {
    fits: (text) => GUID.test(text),
    takes: 'a GUID such as 0b6f3c2e-8d4a-4f1b-9c7e-2a5d6e8f9a01',
  },
  ip: { fits: (text) => isIP(text) !== 0, takes: 'an IPv4 or IPv6 address' },
  ipv4: { fits: isIPv4, takes: 'an IPv4 address such as 203.0.113.10' },
  ipv6: { fits: isIPv6, takes: 'an IPv6 address such as 2001:db8::10' },
  cidr: { fits: isCidr, takes: 'a network in CIDR form such as 10.0.0.0/24' },
  domain: { fits: isDomain, takes: 'a domain name such as example.com' },
  url: { fits: isUrl, takes: 'an http or https URL' },
};

/** Why one value of a value-taking option breaks what the contract declares for it, or undefined. */
export function optionValueProblem(option: ContractOption, text: string): string | undefined {
  if (option.choices && !option.choices.includes(text)) {
    return `--${option.long} takes one of: ${option.choices.join(', ')}. "${text}" is not one of them.`;
  }
  const rule = option.format ? FORMAT_RULES[option.format] : undefined;
  if (rule && !rule.fits(text.trim())) {
    return `--${option.long} takes ${rule.takes}. "${text}" is not one.`;
  }
  return undefined;
}

/**
 * Why a call leaves out an option the command will not run without, or undefined. An option
 * declared with `requiredOption()` and a default is satisfied by the default, so only one with no
 * default is required of the caller.
 */
export function missingMandatoryProblem(
  entry: ContractCommand,
  params: Record<string, unknown>
): string | undefined {
  const missing = entry.options.filter(
    (o) => o.mandatory && o.defaultValue === null && (params[o.long] ?? null) === null
  );
  if (missing.length === 0) return undefined;
  const flags = missing.map((o) => `--${o.long}${o.valueTaking ? ' <value>' : ''}`).join(', ');
  return `"rdc ${entry.pathKey}" needs ${flags}.`;
}
