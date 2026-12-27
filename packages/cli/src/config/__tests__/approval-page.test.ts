/**
 * The help page that names every command which asks for a passkey, held against the rule itself: a command that starts or
 * stops asking turns this red until the page says so.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gateReasons } from '@rediacc/shared/approval';
import { runNeedsApproval } from '@rediacc/shared/auth';
import { CLI_CONTRACT, type ContractCommand } from '@rediacc/shared/cli-contract';
import { describe, expect, it } from 'vitest';
import { contractReversibility } from '../command-reversibility.js';

const PAGE = join(
  import.meta.dirname,
  '../../../../www/src/content/docs/en/security-model-approvals.md'
);

const commands: ContractCommand[] = CLI_CONTRACT.commands.map((command) => ({
  ...command,
  reversibility: contractReversibility(command),
}));

function asks(command: ContractCommand, repo: string, extra: Record<string, unknown> = {}) {
  const { preview } = command;
  const acting = preview?.polarity === 'default' ? { [preview.flag]: true } : {};
  const refs = command.positionals.filter(({ kind }) => kind === 'repo-ref');
  return runNeedsApproval(command, {
    params: { ...acting, ...extra },
    positionals: Object.fromEntries(refs.map(({ name }) => [name, repo])),
  });
}

const options = (command: ContractCommand) =>
  (command.reversibility?.optionLevels ?? []).flatMap((level) => level.options);

const sorted = (names: string[]) => names.sort((a, b) => a.localeCompare(b));

const page = readFileSync(PAGE, 'utf8');
const section = page.split('## Which commands ask for a passkey')[1]?.split(/\n###? /)[0] ?? '';
const [table = '', cases = ''] = section.split('Some commands ask in certain cases only:');
const named = (text: string) =>
  sorted([...text.matchAll(/`([a-z][^`]*)`/g)].map(([, name = '']) => name));

describe('the help page on passkeys', () => {
  it('names every command that always asks, and no other', () => {
    const always = commands.filter((c) => asks(c, 'shop') && asks(c, 'shop:test'));
    expect(named(table)).toEqual(sorted(always.map(({ pathKey }) => pathKey)));
  });

  it('names every case that asks only sometimes, and no other', () => {
    const sometimes = commands.flatMap((command) => {
      if (asks(command, 'shop:test')) return [];
      const original = asks(command, 'shop') ? [command.pathKey] : [];
      const raised = options(command).filter((o) => asks(command, 'shop:test', { [o]: 'given' }));
      return [...original, ...raised.map((option) => `${command.pathKey} --${option}`)];
    });
    expect(named(cases)).toEqual(sorted([...sometimes, 'machine add --password']));
  });

  it('names for the terminal the runs beyond that list, and that a local file never asks', () => {
    const terminal = page.split('### rdc in a terminal')[1]?.split(/\n##+ /)[0] ?? '';
    const beyond = commands.flatMap((command) =>
      command.options
        .filter(({ long }) => {
          const run = { params: { [long]: 'given' }, positionals: {} };
          return gateReasons(command, run).length > 0 && !runNeedsApproval(command, run);
        })
        .map(({ long }) => (long === 'reveal' ? '--reveal' : `${command.pathKey} --${long}`))
    );
    expect(beyond.length).toBeGreaterThan(0);
    expect([...new Set(beyond)].filter((name) => !terminal.includes(`\`${name}\``))).toEqual([]);
    expect(terminal).toContain('Only a config from the vault asks');
  });
});
