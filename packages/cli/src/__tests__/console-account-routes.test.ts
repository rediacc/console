/**
 * No command the web console offers makes an account call that the executor cannot make.
 *
 * WHY. The console offers what the contract marks `proxyCapable`, and a served command reaches the account server only through the route table (packages/shared/src/subscription/executor-account-routes.ts). Nothing held the two against each other: `feedback list` was offered for weeks and could only fail there.
 *
 * HOW. The account paths come from the sources (lib/account-calls.ts), the commands from the real command tree (lib/command-actions.ts), and what a command can reach from a call graph (lib/call-graph.ts). Every path is either in the table or in lib/account-routes-not-served.ts, and a command that reaches one of the latter may not be offered. That list names the tests that prove its guards at run time.
 */
import { join } from 'node:path';
import { CLI_CONTRACT } from '@rediacc/shared/cli-contract';
import { describe, expect, it } from 'vitest';
import { createCli } from '../cli.js';
import { type AccountCall, accountCalls } from './lib/account-calls.js';
import { type Never, NOT_SERVED, type NotServed } from './lib/account-routes-not-served.js';
import { CallGraph, pathTo, type Unit } from './lib/call-graph.js';
import { commandActions } from './lib/command-actions.js';
import { isServed, servedWithoutQuery } from './lib/served.js';

/** What runs before and after every command: the hooks of the root command. */
const EVERY_COMMAND = 'every command';

const graph = new CallGraph(join(import.meta.dirname, '..'));
const calls = accountCalls(graph);
const actions = commandActions(graph, createCli);
const offered = new Set(
  CLI_CONTRACT.commands.filter((command) => command.proxyCapable).map(({ pathKey }) => pathKey)
);

/** The name a call has in the list. The query is part of it only where the table lists the path without that query. */
const nameOf = (call: AccountCall): string =>
  servedWithoutQuery(call) ? `${call.key}?${call.query.join(',')}` : call.key;

interface Use {
  call: AccountCall;
  command: string;
  path: string[];
}

const isOffered = (command: string): boolean => command === EVERY_COMMAND || offered.has(command);

const roots = [
  ...actions,
  [EVERY_COMMAND, graph.modules.get('cli.ts')?.units.get('createCli')],
].flatMap(([command, unit]) => (unit ? [{ command: command as string, unit: unit as Unit }] : []));

/** Which command makes which of the open calls, and every unit an offered command reaches. */
function usesOf(open: readonly AccountCall[], never: readonly Never[]) {
  const cut = new Set(never.filter(({ call }) => !call).map(({ unit }) => unit));
  const skipped = new Set(never.map(({ unit, call }) => `${unit} ${call}`));
  const reached = new Set<string>();
  const uses = roots.flatMap(({ command, unit }): Use[] => {
    const seen = graph.closure([unit], cut);
    if (isOffered(command)) for (const id of seen.keys()) reached.add(id);
    return open
      .filter((call) => seen.has(call.unit) && !cut.has(call.unit))
      .filter((call) => !isOffered(command) || !skipped.has(`${call.unit} ${call.key}`))
      .map((call) => ({ call, command, path: pathTo(seen, call.unit) }));
  });
  return { uses, reached };
}

const offeredProblems = (uses: readonly Use[]): string[] =>
  uses
    .filter(({ command }) => isOffered(command))
    .map(
      ({ call, command, path }) =>
        `${command}: offered in the console and can call ${nameOf(call)}, which is not served (${path.join(' > ')}). Serve the route (table, egress copy, executor router), or take the command out of the console.`
    );

function listProblems(list: readonly NotServed[], open: readonly AccountCall[]): string[] {
  const listed = new Set(list.flatMap(({ calls: names }) => names));
  const written = new Set(open.map(nameOf));
  return [
    ...open
      .filter((call) => !listed.has(nameOf(call)))
      .map((call) => `${nameOf(call)} (${call.at}): neither served nor listed with a reason.`),
    ...[...listed]
      .filter((name) => !written.has(name))
      .map((name) => `${name}: listed, but no source calls it unserved.`),
  ];
}

function commandProblems({ reason, calls: names, commands }: NotServed, uses: readonly Use[]) {
  const users = uses.filter(
    ({ call, command }) => names.includes(nameOf(call)) && !isOffered(command)
  );
  const found = new Set(users.map(({ command }) => command));
  return [
    ...[...found]
      .filter((command) => !commands.includes(command))
      .map((command) => `${command}: makes a call of "${reason}" and is not named there.`),
    ...commands
      .filter((command) => !found.has(command))
      .map((command) => `${command}: named under "${reason}", but makes none of its calls.`),
  ];
}

function neverProblems(
  never: readonly Never[],
  open: readonly AccountCall[],
  reached: ReadonlySet<string>
): string[] {
  const isNeeded = ({ unit, call }: Never): boolean =>
    reached.has(unit) && (!call || open.some((other) => other.unit === unit && other.key === call));
  return never
    .filter((entry) => !isNeeded(entry))
    .map(
      ({ unit, call }) =>
        `${unit}${call ? ` ${call}` : ''}: declared as never run, but nothing leads there.`
    );
}

/** Holds the calls against the table and a list, and says in full what is wrong. */
function judge(list: readonly NotServed[], isListed = isServed) {
  const open = calls.filter((call) => !isListed(call));
  const never = list.flatMap((group) => group.never ?? []);
  const { uses, reached } = usesOf(open, never);
  const problems = new Set([
    ...offeredProblems(uses),
    ...listProblems(list, open),
    ...list.flatMap((group) => commandProblems(group, uses)),
    ...neverProblems(never, open, reached),
  ]);
  return { problems: [...problems], uses };
}

describe('the account calls of the commands the console offers', () => {
  it('finds the source of every command, and enough of everything to mean something', () => {
    const unknown = [...actions].filter(([, unit]) => !unit).map(([command]) => command);
    expect(unknown).toEqual([]);
    expect([...offered].filter((command) => !actions.has(command))).toEqual([]);
    expect(roots.map(({ command }) => command)).toContain(EVERY_COMMAND);
    expect(offered.size).toBeGreaterThan(100);
    expect(calls.filter(isServed).length).toBeGreaterThan(40);
  });

  it('every call is served or listed, and no offered command makes a listed one', () => {
    expect(judge(NOT_SERVED).problems.join('\n')).toBe('');
  });
});

describe('the check finds what it is there for', () => {
  const FEEDBACK = /^(GET|POST) feedback$/;

  it('an offered command whose route is not in the table (feedback list, 2026-12-27)', () => {
    const { problems } = judge(NOT_SERVED, (call) => isServed(call) && !FEEDBACK.test(call.key));
    for (const command of ['feedback list', 'feedback show', 'feedback report']) {
      expect(problems.some((line) => line.startsWith(`${command}: offered in the console`))).toBe(
        true
      );
    }
    expect(problems.some((line) => line.startsWith('GET feedback ('))).toBe(true);
  });

  it('a new call that stands nowhere', () => {
    const [first, ...rest] = NOT_SERVED.map((group) =>
      group.calls.includes('GET notices')
        ? { ...group, calls: group.calls.filter((name) => name !== 'GET notices') }
        : group
    );
    const { problems } = judge([first as NotServed, ...rest]);
    expect(problems).toEqual([expect.stringMatching(/^GET notices \(commands\/.*neither served/)]);
  });

  it('an entry that is out of date: a call, a command, a guard', () => {
    const stale: NotServed = {
      reason: 'A stale entry',
      calls: ['GET gone', 'GET redeem/preview'],
      commands: ['auth status'],
      never: [{ unit: 'services/gone.ts#gone', because: 'It is gone.' }],
    };
    const { problems } = judge([...NOT_SERVED, stale]);
    expect(problems).toContain('GET gone: listed, but no source calls it unserved.');
    expect(problems).toContain(
      'auth status: named under "A stale entry", but makes none of its calls.'
    );
    expect(problems).toContain(
      'services/gone.ts#gone: declared as never run, but nothing leads there.'
    );
  });

  it('a guard that is taken off the list shows the commands behind it', () => {
    const { problems } = judge(NOT_SERVED.map((group) => ({ ...group, never: undefined })));
    expect(
      problems.filter((line) => line.includes('offered in the console')).length
    ).toBeGreaterThan(offered.size / 2);
  });

  it('a step a job plans by name is followed to its handler', () => {
    const RULES = 'GET backups/stores/replication';
    const { uses } = judge(NOT_SERVED, (call) => isServed(call) && call.key !== RULES);
    const [use, ...others] = uses.filter(({ call }) => call.key === RULES);
    expect(others).toEqual([]);
    expect(use?.command).toBe('backup restore');
    expect(use?.path).toContain('commands/backup-restore-own.ts#step:sayRulesLeftBehind');
  });
});
