/**
 * What a command's telemetry span carries of its inputs: the names of the options, and a value only
 * where the option is on the list of sent values and the value is one of the option's fixed choices or
 * a number. Every other value, and every positional argument, is masked.
 */

import { CLI_CONTRACT, type ContractCommand, getCommand } from '@rediacc/shared/cli-contract';
import { describe, expect, it } from 'vitest';
import { cleanText, telemetryArgs, telemetryOptions } from '../command-span-inputs.js';

const CANARY = 'S3NTINEL-span-value';
const camelOf = (long: string) => long.replace(/-([a-z0-9])/g, (_m, c: string) => c.toUpperCase());

/** The options of a command, and its arguments, whose typed text would be sent. */
function leaksOf(command: ContractCommand): string[] {
  const shapes = [CANARY, [CANARY], { a: CANARY }];
  const leaks = (sent: unknown) => JSON.stringify(sent).includes(CANARY);
  const options = command.options
    .filter((option) => option.valueTaking)
    .map((option) => option.long)
    .filter((long) =>
      shapes.some((value) =>
        leaks(telemetryOptions(command.pathKey, { [long]: value, [camelOf(long)]: value }))
      )
    );
  // Three words more than the contract names, for the arguments that take the rest of the line.
  const args = Array.from({ length: command.positionals.length + 3 }, () => CANARY);
  return [...options, ...(leaks(telemetryArgs(args)) ? ['arguments'] : [])].map(
    (name) => `${command.pathKey}: ${name}`
  );
}

describe('the telemetry span inputs', () => {
  it('sends no typed text of any option or argument of any command', () => {
    expect(CLI_CONTRACT.commands.length).toBeGreaterThan(200);
    expect(CLI_CONTRACT.commands.flatMap(leaksOf)).toEqual([]);
  });

  it('masks a remote command, given as an option or as the words after --', () => {
    const typed = 'mysql -pS3NTINEL -e "select 1"';
    for (const name of ['term connect', 'ops ssh']) {
      expect(telemetryOptions(name, { command: typed })).toEqual({ command: '[REDACTED]' });
    }
    const words = telemetryArgs(['shop', 'mysql', '-pS3NTINEL', '--', 'select']);
    expect(words).toEqual(Array(5).fill('[REDACTED]'));
  });

  it('keeps flags, numbers and fixed choices', () => {
    const option = getCommand('repo up')?.options.find((o) => o.long === 'concurrency');
    expect(option?.format).toBe('integer');
    expect(telemetryOptions('repo up', { concurrency: '3', debug: true })).toEqual({
      concurrency: '3',
      debug: true,
    });
    expect(telemetryOptions('server bundle', { arch: 'arm64' })).toEqual({ arch: 'arm64' });
  });

  it('masks text in an option that expects a number or a fixed choice', () => {
    expect(telemetryOptions('repo up', { concurrency: CANARY })).toEqual({
      concurrency: '[REDACTED]',
    });
    expect(telemetryOptions('server bundle', { arch: CANARY })).toEqual({ arch: '[REDACTED]' });
  });

  it('masks the values of a command or option the contract does not know', () => {
    expect(telemetryOptions('no such command', { new: 'x', on: true })).toEqual({
      new: '[REDACTED]',
      on: true,
    });
    expect(telemetryOptions('repo up', { nosuch: '12' })).toEqual({ nosuch: '[REDACTED]' });
  });
});

describe('cleanText', () => {
  const inputs = {
    args: ['shop', 'mysql', '-phunter2', 'db://root:pw-4711@10.0.0.4/x'],
    options: { message: 'quarterly numbers of ACME', concurrency: '3' },
  };

  it('removes the typed values and their words, whatever the case', () => {
    const text = cleanText(
      'exec on Shop failed: password hunter2 refused, pw 4711, note "acme"; code 3',
      'repo up',
      inputs
    );
    expect(text).not.toMatch(/shop|hunter2|4711|acme/i);
    expect(text).toContain('failed');
    expect(text).toContain('code 3');
  });

  it('removes a typed value of two characters as a word, and leaves longer words whole', () => {
    const typed = { args: ['ai'], options: {} };
    expect(cleanText('no route to AI: the mail daemon failed', 'repo up', typed)).toBe(
      'no route to <input>: the mail daemon failed'
    );
  });

  it('scrubs secrets and addresses that nobody typed', () => {
    const text = cleanText(
      'token=abc123 for a.person@example.com at https://u:p@host.example.com/x',
      'repo up',
      inputs
    );
    expect(text).not.toMatch(/abc123|a\.person|u:p|host\.example/);
  });

  it('keeps the address scrub working when a typed value shares the URL scheme', () => {
    const typed = { args: [], options: { server: 'https://one.example.com' } };
    expect(cleanText('GET https://u:secretpw@two.example.com/x', 'auth login', typed)).not.toMatch(
      /secretpw|two\.example/
    );
  });
});
