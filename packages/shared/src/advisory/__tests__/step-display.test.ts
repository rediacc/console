/** The display class of a step slot (PLAN-cli-approval-tap AP17, display ruling ASKED:2026-12-17T06:54Z). */
import { describe, expect, it } from 'vitest';
import { CLI_CONTRACT, getCommand } from '../../cli-contract/index.js';
import type { ContractCommand, ContractOption } from '../../cli-contract/types.js';
import { checkContractInvariants } from '../../cli-contract/validation.js';
import { slotDisplay } from '../step-display.js';

function option(over: Partial<ContractOption> & { long: string }): ContractOption {
  return {
    flags: `--${over.long} <v>`,
    valueTaking: true,
    variadic: false,
    mandatory: false,
    defaultValue: null,
    tier: 'common',
    descriptionKey: null,
    label: '',
    ...over,
  };
}

function command(options: ContractOption[]): Pick<ContractCommand, 'options' | 'positionals'> {
  return {
    options,
    positionals: [
      {
        name: 'ref',
        kind: 'repo-ref',
        required: true,
        variadic: false,
        descriptionKey: null,
        label: '',
      },
      {
        name: 'path',
        kind: 'file',
        required: true,
        variadic: false,
        descriptionKey: null,
        label: '',
      },
    ],
  };
}

describe('slotDisplay', () => {
  const entry = command([
    option({ long: 'machine' }),
    option({ long: 'force', valueTaking: false, flags: '--force' }),
    option({ long: 'mode', choices: ['a', 'b'] }),
    option({ long: 'target', kinds: ['machine', 'repo'] }),
    option({ long: 'name' }),
    option({ long: 'password', sensitive: true, valueTaking: false }),
    option({ long: 'label', display: 'readable' } as Partial<ContractOption> & { long: string }),
    option({ long: 'team', sensitive: true }),
  ]);

  it('reads bound resources, booleans and enums; hashes paths and free-form names', () => {
    expect(slotDisplay(entry, 'params', 'machine')).toBe('readable');
    expect(slotDisplay(entry, 'params', 'force')).toBe('readable');
    expect(slotDisplay(entry, 'params', 'mode')).toBe('readable');
    expect(slotDisplay(entry, 'params', 'target')).toBe('readable');
    expect(slotDisplay(entry, 'positionals', 'ref')).toBe('readable');
    expect(slotDisplay(entry, 'params', 'name')).toBe('hashed');
    expect(slotDisplay(entry, 'positionals', 'path')).toBe('hashed');
  });

  it('a row opts in, a sensitive row never reads, and an unknown slot or command is hashed', () => {
    expect(slotDisplay(entry, 'params', 'label')).toBe('readable');
    expect(slotDisplay(entry, 'params', 'password')).toBe('hashed');
    expect(slotDisplay(entry, 'params', 'team')).toBe('hashed');
    expect(slotDisplay(entry, 'params', 'unknown')).toBe('hashed');
    expect(slotDisplay(undefined, 'params', 'machine')).toBe('hashed');
  });

  it('the live contract: repo delete reads its ref, config field rotate hashes its values', () => {
    expect(slotDisplay(getCommand('repo delete'), 'positionals', 'ref')).toBe('readable');
    expect(slotDisplay(getCommand('config field rotate'), 'params', 'new')).toBe('hashed');
  });

  it('the contract invariant refuses a sensitive row that opts in', () => {
    const contract = structuredClone(CLI_CONTRACT);
    const row = contract.commands.find((c) => c.pathKey === 'config field rotate');
    const secret = row?.options.find((o) => o.long === 'new');
    if (!secret) throw new Error('the contract lost config field rotate --new');
    expect(checkContractInvariants(contract)).toEqual([]);
    Object.assign(secret, { sensitive: true, display: 'readable' });
    expect(checkContractInvariants(contract)).toContain(
      'config field rotate: --new is sensitive and cannot be display: readable'
    );
  });
});
