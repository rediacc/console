/**
 * How the contract and the AI surface see the first login: the password is a secret, the terminal-only
 * options are marked, no tool carries any of them, and no tool runs `machine fingerprint`.
 */
import { Command, type Option } from 'commander';
import { describe, expect, it } from 'vitest';
import { toContractOption } from '../../../../scripts/lib/contract-options.js';
import {
  collectClassificationProblems,
  resolveSlotReadable,
} from '../../../../scripts/lib/option-classification.js';
import { COMMAND_METADATA } from '../../../config/command-metadata.js';
import { commandRules } from '../../../utils/command-rules.js';
import { registerAdd } from '../add.js';

const program = new Command();
registerAdd(program.command('machine'), program);
const add = program.commands[0].commands[0];
const resolver = { findDescriptionKey: () => null } as unknown as Parameters<
  typeof toContractOption
>[1];
const contract = add.options.map((option: Option) =>
  toContractOption(option, resolver, 'machine add')
);
const optionOf = (long: string) => contract.find((option) => option.long === long);

describe('machine add in the contract', () => {
  it('the password is the one sensitive option, and it can be served', () => {
    expect(contract.filter((option) => option.sensitive).map((o) => o.long)).toEqual(['password']);
    expect(optionOf('password')).not.toHaveProperty('proxyCapable');
  });

  it('exactly the two terminal options are marked as not served', () => {
    expect(
      contract.filter((option) => option.proxyCapable === false).map((option) => option.long)
    ).toEqual(['ask-password', 'password-env']);
  });

  it('an approval shows the machine, address, port, user and fingerprint, and never the password', () => {
    const readable = contract.filter((option) => option.display === 'readable').map((o) => o.long);
    expect(readable).toEqual(['ip', 'user', 'port', 'host-key']);
    expect(resolveSlotReadable('machine add', '<name>')).toBe(true);
    expect(resolveSlotReadable('machine remove', '<name>')).toBe(false);
  });

  it('at most one source of a password is accepted', () => {
    expect(commandRules(add)).toEqual([
      { kind: 'oneOf', names: ['password', 'password-env', 'ask-password'], required: false },
    ]);
  });

  it('a terminal-only mark that names no option is reported', () => {
    const without = contract.filter((option) => option.long !== 'ask-password');
    const problems = (options: typeof contract) =>
      collectClassificationProblems([{ pathKey: 'machine add', options }]).filter(
        (problem) => problem.includes('TERMINAL_ONLY_OPTIONS') && problem.includes('machine add')
      );
    expect(problems(without)).toHaveLength(1);
    expect(problems(contract)).toEqual([]);
  });
});

describe('the AI tools', () => {
  it('machine add carries none of the first login options', () => {
    expect(COMMAND_METADATA['machine add'].mcp?.excludeOptions).toEqual([
      'password',
      'password-env',
      'ask-password',
      'host-key',
    ]);
  });

  it('machine fingerprint is no tool', () => {
    expect(COMMAND_METADATA['machine fingerprint'].mcpSurface).toBeUndefined();
    expect(COMMAND_METADATA['machine fingerprint'].mcpExcludeReason).toBeTruthy();
  });
});
