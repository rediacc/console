/**
 * The option values `prepareCommand` refuses before a command is built (contract-values.ts): a value
 * outside an option's `choices`, a `mandatory` option left out, and a value that breaks its
 * `format`. Each class has a control that the same command with a fitting value is built.
 */

import { type ContractOption, type FormatHint, getCommand } from '@rediacc/shared/cli-contract';
import { WK_PRODUCT_DOMAIN } from '@rediacc/shared/config/well-known.generated';
import { describe, expect, it } from 'vitest';
import { CommandRejected, prepareCommand } from '../command-dispatch.js';
import { missingMandatoryProblem, optionValueProblem } from '../contract-values.js';

function rejection(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof CommandRejected) return error.message;
    throw error;
  }
  throw new Error('the call was not refused');
}

describe('an option with choices', () => {
  it('refuses a value outside them, naming every choice', () => {
    const message = rejection(() =>
      prepareCommand('repo pull', { strategy: 'fastest' }, { ref: 'shop' })
    );
    expect(message).toBe(
      '--strategy takes one of: auto, physical, shared. "fastest" is not one of them.'
    );
  });

  it('control: builds the same call with a listed value', () => {
    const { argv } = prepareCommand('repo pull', { strategy: 'shared' }, { ref: 'shop' });
    expect(argv.slice(-2)).toEqual(['--strategy', 'shared']);
  });
});

describe('a mandatory option', () => {
  it('is refused when left out, or given as null', () => {
    for (const params of [{}, { tag: null }]) {
      expect(rejection(() => prepareCommand('repo fork', params, { ref: 'shop' }))).toBe(
        '"rdc repo fork" needs --tag <value>.'
      );
    }
  });

  it('control: builds the call once it is given', () => {
    const { argv } = prepareCommand('repo fork', { tag: 't1' }, { ref: 'shop' });
    expect(argv).toContain('--tag');
  });

  it('control: a mandatory option with a default is satisfied by the default', () => {
    const entry = getCommand('repo fork');
    if (!entry) throw new Error('repo fork is missing from the contract');
    const withDefault = {
      ...entry,
      options: entry.options.map((o) => (o.long === 'tag' ? { ...o, defaultValue: 'x' } : o)),
    };
    expect(missingMandatoryProblem(withDefault, {})).toBeUndefined();
  });
});

describe('an option with a format', () => {
  it('refuses a size renet would not parse through prepareCommand, and builds a valid one', () => {
    expect(
      rejection(() => prepareCommand('repo create', { size: '20X', machine: 'm1' }, { name: 'n' }))
    ).toBe(
      '--size takes a size such as 20G, 500M or 1T (a number with an optional K, M, G, T or P suffix). "20X" is not one.'
    );
    const { argv } = prepareCommand('repo create', { size: '20G', machine: 'm1' }, { name: 'n' });
    expect(argv).toContain('20G');
  });

  const option = (format: FormatHint): ContractOption => ({
    flags: '--value <value>',
    long: 'value',
    valueTaking: true,
    variadic: false,
    mandatory: false,
    defaultValue: null,
    format,
    tier: 'common',
    descriptionKey: null,
    label: '',
  });

  // Each format with values it refuses and values it takes (the control).
  const CASES: [FormatHint, string[], string[]][] = [
    ['size', ['20X', 'big', ''], ['20G', '500M', '1T', '1024', '1.5G']],
    ['bandwidth', ['fast', '100Mb'], ['12.5M', '12Mi', '100Mbps', '0']],
    ['cron', ['0 3 * *', 'daily'], ['0 3 * * *']],
    ['duration', ['soon', '1 h'], ['30s', '15m', '1h', '1h30m']],
    ['integer', ['1.5', 'ten', '3s'], ['0', '42', '-3']],
    ['port', ['0', '65536', 'http'], ['22', '65535']],
    ['percent', ['101', '-1', 'half'], ['0', '85', '100', '85%', '12.5']],
    ['guid', ['shop', '1234'], ['0b6f3c2e-8d4a-4f1b-9c7e-2a5d6e8f9a01']],
    ['ip', ['10.0.0', 'host'], ['10.0.0.1', '::1']],
    ['ipv4', ['::1', '300.1.1.1'], ['203.0.113.10']],
    ['ipv6', ['10.0.0.1', 'zz::1'], ['2001:db8::10']],
    ['cidr', ['10.0.0.0', '10.0.0.0/33', 'net/24'], ['10.0.0.0/24', '2001:db8::/64']],
    ['domain', ['localhost', '-bad.com', 'a..b'], ['example.com', `${WK_PRODUCT_DOMAIN}.`]],
    ['url', ['example.com', 'ftp://x.y'], ['https://example.com', 'http://10.0.0.1:8080/p']],
    ['path', [], ['/mnt/data', 'relative/dir', 'anything at all']],
  ];

  it.each(CASES)('%s: refuses the bad values and takes the good ones', (format, bad, good) => {
    for (const value of bad) {
      expect(optionValueProblem(option(format), value), `${format} "${value}"`).toMatch(
        new RegExp(
          `^--value takes .*"${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" is not one\\.$`
        )
      );
    }
    for (const value of good) {
      expect(optionValueProblem(option(format), value), `${format} "${value}"`).toBeUndefined();
    }
  });

  it('checks a value the model passed as a number by its text', () => {
    const { argv } = prepareCommand('repo create', { size: 1024, machine: 'm1' }, { name: 'n' });
    expect(argv).toContain('1024');
    expect(
      rejection(() => prepareCommand('repo create', { size: true, machine: 'm1' }, { name: 'n' }))
    ).toMatch(/^--size takes a size .*"true" is not one\.$/);
  });
});
