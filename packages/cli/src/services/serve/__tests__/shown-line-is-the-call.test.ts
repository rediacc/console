/**
 * The line that a person reads and says yes to is the call that runs: a shell reads the same words from it, for every
 * served command and every free field. The argv is the one of the dispatch, the lines are those of a card and of the
 * approve page.
 */
import { spawnSync } from 'node:child_process';
import { cliLineOf } from '@rediacc/shared/ai/suggestion';
import { summaryCommandLine } from '@rediacc/shared/approval';
import { CLI_CONTRACT, type ContractCommand } from '@rediacc/shared/cli-contract';
import { MASKED } from '@rediacc/shared/cli-contract/mask';
import { expect, it } from 'vitest';
import { requestOf } from '../../ai/tools/request.js';
import { buildArgv, CommandRejected } from '../command-dispatch.js';

const TEXTS = [
  '',
  'plain',
  'two  words',
  "it's",
  '$HOME',
  '$(id)',
  '`id`',
  'back\\slash\\',
  'line\nbreak',
  'tab\there',
  '-x',
  '--yes',
  '--config=other',
  '--',
  '#none',
  '*',
  'größe',
  'bell\u0007 and \u001b[0m',
  'zero\u200bwidth',
] as const;

type Bag = Record<string, unknown>;

interface Shown {
  what: string;
  line: string;
  argv: string[];
}

function shownOf(entry: ContractCommand, field: string, text: string): Shown[] {
  const positionals: Bag = Object.fromEntries(entry.positionals.map(({ name }) => [name, 'x']));
  const params: Bag = Object.fromEntries(
    entry.options
      .filter(({ mandatory }) => mandatory)
      .map(({ long, valueTaking, choices }) => [long, valueTaking ? (choices?.[0] ?? 'x') : true])
  );
  if (field in positionals) positionals[field] = text;
  else params[field] = text;
  let argv: string[];
  try {
    argv = ['rdc', ...buildArgv(entry, params, positionals, undefined, false).slice(2)];
  } catch (error) {
    if (error instanceof CommandRejected) return [];
    throw error;
  }
  const step = { pathKey: entry.pathKey, params, positionals };
  const what = `${entry.pathKey} ${field}: ${JSON.stringify(text)}`;
  const page = summaryCommandLine(entry, step);
  return [
    { what, line: cliLineOf(step), argv },
    ...(page.includes(MASKED) ? [] : [{ what: `${what} (approve page)`, line: page, argv }]),
  ];
}

const SHOWN = CLI_CONTRACT.commands
  .filter(({ proxyCapable }) => proxyCapable)
  .flatMap((entry) =>
    [
      ...entry.positionals.map(({ name }) => name),
      ...entry.options.filter((one) => one.valueTaking && !one.choices).map(({ long }) => long),
    ].flatMap((field) => TEXTS.flatMap((text) => shownOf(entry, field, text)))
  );

it('a shell reads from every line the words that run', { timeout: 60_000 }, () => {
  expect(SHOWN.length).toBeGreaterThan(5000);
  expect(SHOWN.filter(({ what }) => what.endsWith('(approve page)')).length).toBeGreaterThan(500);
  // printf ends each word with a zero byte, and a one stands between two lines.
  const script = SHOWN.map(({ line }) => `printf '%s\\0' ${line} $'\\001'`).join('\n');
  const { stdout, status, stderr } = spawnSync('/bin/bash', [], {
    input: script,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { PATH: '/nowhere', LC_ALL: 'C.UTF-8' },
    cwd: '/',
  });
  expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
  const read = stdout.split('\u0001\0').map((words) => words.split('\0').slice(0, -1));
  const wrong = SHOWN.filter(({ argv }, at) => argv.join('\0') !== read[at]?.join('\0'));
  expect(wrong.slice(0, 3)).toEqual([]);
});

it('the arguments of a call stand on its line in the order of the command', () => {
  const entry = CLI_CONTRACT.commands.find(({ pathKey }) => pathKey === 'repo exec');
  if (!entry) throw new Error('no repo exec');
  const tool = { name: 'repo_exec', command: 'repo exec' } as Parameters<typeof requestOf>[0];
  const { params, positionals } = requestOf(tool, entry, { cmd: 'ls', ref: 'shop' });
  expect(cliLineOf({ pathKey: entry.pathKey, params, positionals })).toBe('rdc repo exec shop ls');
  expect(
    summaryCommandLine(entry, { pathKey: 'repo exec', positionals: { cmd: 'ls', ref: 'shop' } })
  ).toBe('rdc repo exec shop ls');
});
