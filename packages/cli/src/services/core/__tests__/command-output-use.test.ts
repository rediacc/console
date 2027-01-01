/** Which commands end with the reader of their output, told from the shipped contract. */
import { CLI_CONTRACT, getCommand } from '@rediacc/shared/cli-contract';
import { Command } from 'commander';
import { describe, expect, it } from 'vitest';
import { outputUseOf } from '../command-output-use.js';

/** The use of `path` run with `args`, which are parsed as boolean options of the same names. */
function useOf(path: string, args: string[] = [], background = false) {
  const command = new Command('x').option('--sync-certs').option('--restore-test').option('--deep');
  command.parse(args, { from: 'user' });
  return outputUseOf(getCommand(path), command, background);
}

describe('the use of the output', () => {
  it.each(['repo list', 'repo logs', 'job logs', 'machine status', 'config audit tail'])(
    '%s reads',
    (path) => expect(useOf(path)).toBe('reads')
  );

  it.each([
    'repo up',
    'backup restore',
    'repo delete',
    'machine setup',
    'config set',
    'config edit',
    'job wait',
    'repo exec',
    'mcp serve',
    'executor-daemon run',
    'a command nobody knows',
  ])('%s changes', (path) => expect(useOf(path)).toBe('changes'));

  it('an option that raises the level of the run makes it a change', () => {
    expect(useOf('machine status', ['--sync-certs'])).toBe('changes');
    expect(useOf('backup verify', ['--restore-test'])).toBe('changes');
    expect(useOf('backup verify', ['--deep'])).toBe('reads');
  });

  it('a job started in the background is a change', () => {
    expect(useOf('repo list', [], true)).toBe('changes');
  });

  it('of the commands that never return by themselves and change nothing, only those named here end with their reader', () => {
    // Severity `none` alone does not prove that such a command changes nothing: a new one is read first, then named here.
    const found = CLI_CONTRACT.commands.filter((e) => e.severity === 'none' && e.interactive);
    expect(found.map((e) => e.pathKey)).toEqual(['config audit tail']);
  });

  it('no command the contract calls costly or destructive ever counts as reading', () => {
    const reading = CLI_CONTRACT.commands.filter((entry) => useOf(entry.pathKey) === 'reads');
    expect(reading.length).toBeGreaterThan(20);
    expect(reading.filter((e) => e.severity !== 'none' || e.destructive === true)).toEqual([]);
  });
});
