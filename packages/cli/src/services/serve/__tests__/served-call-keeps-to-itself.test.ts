/**
 * A served call has the global options that its dispatch set, whatever its words are, and leaves the process as it was.
 * The dispatch, the command tree and its root hook are the real ones; nothing goes out of this process.
 */
import { CLI_CONTRACT, type ContractCommand } from '@rediacc/shared/cli-contract';
import { Command, type Option } from 'commander';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCli } from '../../../cli.js';
import { EXIT_CODES } from '../../../types/index.js';
import { getEffectiveConfigName, setConfigNameOverride } from '../../config/config-name.js';
import { yesGiven } from '../../core/request-context.js';
import { type DispatchArgs, dispatchCommand } from '../command-dispatch.js';
import { changedBetween, processSettings } from './process-settings.js';

const ADDRESS = 'http://stand-in.invalid';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const scratch = mkdtempSync(`${tmpdir()}/rdc-served-call-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
  process.env.REDIACC_TOKEN = 'a-stand-in';
  process.env.REDIACC_ACCOUNT_SERVER = 'http://account.invalid';
});

interface Reached {
  root: Record<string, unknown>;
  confirmed: boolean;
  config: string;
}
const seen: { reached: Reached[]; runs: boolean } = { reached: [], runs: false };

/** The leaves of the tree note what they were given in place of their work, unless a test wants the work itself. */
function note(root: Command): void {
  const walk = (command: Command) => {
    for (const child of command.commands) {
      for (const option of child.options) option.parseArg = undefined;
      if ((child as unknown as { _actionHandler: unknown })._actionHandler) {
        child.action(() => {
          seen.reached.push({
            root: { ...root.opts() },
            confirmed: yesGiven(),
            config: getEffectiveConfigName(),
          });
        });
      }
      walk(child);
    }
  };
  walk(root);
}

const parse = Command.prototype.parseAsync;
vi.spyOn(Command.prototype, 'parseAsync').mockImplementation(function (this: Command, ...given) {
  if (!seen.runs) note(this);
  return parse.apply(this, given);
});

/** Every global option there is, as a word of a call. */
const wordOf = (option: Option): string => {
  if (!option.required) return String(option.long);
  const values: Record<string, string> = { '--proxy': ADDRESS, '--output': 'yaml', '--lang': 'de' };
  return `${option.long}=${values[String(option.long)] ?? 'stand-in'}`;
};
const GLOBALS = createCli().options.filter(({ long }) => long !== '--version');
const WORDS = GLOBALS.map(wordOf);

const SERVED = CLI_CONTRACT.commands.filter(({ proxyCapable }) => proxyCapable);
const freeOptions = (entry: ContractCommand) =>
  entry.options.filter(({ valueTaking, choices }) => valueTaking && choices === undefined);

/** One call per free field, with every global option as a word beside the value of the field. */
function callsOf(entry: ContractCommand): { field: string; argv: string[] }[] {
  const needed = entry.options
    .filter(({ mandatory }) => mandatory)
    .flatMap(({ long, valueTaking, choices }) =>
      valueTaking ? [`--${long}=${choices?.[0] ?? 'x'}`] : [`--${long}`]
    );
  const names = entry.positionals.map(({ name }) => name);
  return [
    ...names.map((field) => ({
      field,
      argv: [
        ...entry.path,
        ...names.flatMap((name) => (name === field ? [...WORDS, 'x'] : ['x'])),
        ...needed,
      ],
    })),
    ...freeOptions(entry).map(({ long }) => ({
      field: long,
      argv: [...entry.path, ...names.map(() => 'x'), ...needed, `--${long}`, ...WORDS, 'x'],
    })),
  ];
}

const CONFIG = {
  schemaVersion: 3,
  id: 'c',
  version: 1,
  credentials: { ssh: { privateKey: 'KEY' } },
  resources: {
    machines: { x: { ip: '10.9.9.9', user: 'u', port: 22 } },
    repositories: {
      x: {
        grand: 'latest',
        placement: { machine: 'x' },
        tags: { latest: { repositoryGuid: '11111111-1111-4111-8111-111111111111' } },
      },
    },
  },
  state: {},
};

function call(entry: ContractCommand, words: string[], isConfirmed = false) {
  const argv = ['--output', 'json', ...(isConfirmed ? ['--yes'] : []), ...words];
  return dispatchCommand({
    prepared: { entry, argv },
    config: structuredClone(CONFIG) as unknown as DispatchArgs['config'],
    executor: {
      execute: ({ functionName, machineName }) => {
        ran.push(`${functionName} on ${machineName}`);
        return Promise.reject(new Error('no machine is here'));
      },
    },
    onEvent: () => undefined,
  });
}

const commandOf = (pathKey: string): ContractCommand => {
  const entry = SERVED.find((one) => one.pathKey === pathKey);
  if (!entry) throw new Error(`${pathKey} is not served`);
  return entry;
};

const asked: string[] = [];
/** The machine calls that came to the executor of the dispatch. */
const ran: string[] = [];
/** The fields whose call has a rule of its command against it (utils/command-rules.ts), so that its work is not reached. */
const againstARule: string[] = [];
let settings: Awaited<ReturnType<typeof processSettings>>;

beforeAll(async () => {
  vi.stubGlobal('fetch', (url: unknown) => {
    asked.push(String(url instanceof Request ? url.url : url));
    return Promise.resolve(Response.json({ mode: 'daemon' }));
  });
  settings = await processSettings();
}, 120_000);
afterAll(() => {
  vi.unstubAllGlobals();
});
beforeEach(() => {
  seen.reached = [];
  seen.runs = false;
  asked.length = 0;
  ran.length = 0;
});

const reached = (): Reached | undefined => seen.reached.at(-1);

it('the contract has served commands with free fields, and rdc has global options', () => {
  expect(SERVED.length).toBeGreaterThan(100);
  expect(SERVED.flatMap(callsOf).length).toBeGreaterThan(300);
  expect(WORDS).toEqual(
    expect.arrayContaining(['--config=stand-in', `--proxy=${ADDRESS}`, '--accept-terms', '--yes'])
  );
});

describe('the words of a served call are none of the global options', () => {
  it.each(SERVED.map((entry) => [entry.pathKey, entry] as const))('%s', async (_, entry) => {
    const calls = callsOf(entry);
    expect(entry.positionals.length + freeOptions(entry).length).toBe(calls.length);
    for (const { field, argv } of calls) {
      const before = { ...process.env };
      const { result } = await call(entry, argv);
      expect(process.env, field).toEqual(before);
      expect(getEffectiveConfigName(), field).toBe('rediacc');
      if (seen.reached.length === 0 && result.exitCode === EXIT_CODES.INVALID_ARGUMENTS) {
        againstARule.push(`${entry.pathKey} ${field}`);
        continue;
      }
      expect(seen.reached, `${field}: ${result.error}`).toEqual([
        { root: { output: 'json' }, confirmed: false, config: 'rediacc' },
      ]);
      seen.reached = [];
    }
    expect(asked.filter((url) => url.startsWith(ADDRESS))).toEqual([]);
  });
});

it('nearly every field was read up to the work of its command', () => {
  expect(againstARule.length).toBeLessThan(SERVED.flatMap(callsOf).length / 8);
});

it('the dispatch gives the output format and the confirmation, and each call has its own', async () => {
  const entry = commandOf('machine status');
  await call(entry, [...entry.path, 'x'], true);
  expect(reached()).toEqual({
    root: { output: 'json', yes: true },
    confirmed: true,
    config: 'rediacc',
  });
  await call(entry, [...entry.path, 'x', ...WORDS]);
  await call(entry, [...entry.path, 'x']);
  expect(reached()).toEqual({ root: { output: 'json' }, confirmed: false, config: 'rediacc' });
});

it.each([
  ['one word', [`--proxy=${ADDRESS}`]],
  ['two words', ['--proxy', ADDRESS]],
])(
  'a call with an address in %s runs where its dispatch runs it, and nowhere else',
  async (_, words) => {
    const entry = commandOf('machine status');
    seen.runs = true;
    await call(entry, [...entry.path, 'x']);
    const here = ran.splice(0);
    expect(here.length).toBeGreaterThan(0);
    asked.length = 0;
    await call(entry, [...entry.path, 'x', ...words]);
    expect(ran).toEqual(here);
    expect(asked.filter((url) => url.startsWith(ADDRESS))).toEqual([]);
  }
);

describe('a served call leaves the process as it was', () => {
  /** The numbers that every call moves on, whatever its words are. */
  const COUNTED = new Set(['cli.ts: spanSequence', 'services/jobs/attach.ts: processMinter']);
  const left = (before: Record<string, string>) =>
    changedBetween(before, settings.read()).filter((name) => !COUNTED.has(name));

  it('the reader sees what a module keeps', () => {
    const before = settings.read();
    expect(settings.changeable.length).toBeGreaterThan(50);
    expect(settings.changeable.filter((name) => !(name in before))).toEqual([]);
    setConfigNameOverride('stand-in');
    expect(changedBetween(before, settings.read())).toEqual([
      'services/config/config-name.ts: runtimeOverride',
    ]);
    setConfigNameOverride(null);
    expect(changedBetween(before, settings.read())).toEqual([]);
  });

  it.each([
    ['a call that notes its words', 'machine status', false],
    ['a call that reads the config', 'repo list', true],
    ['a call for a machine', 'machine status', true],
  ])('%s', async (_, pathKey, runs) => {
    const entry = commandOf(pathKey);
    const names = entry.positionals.map(() => 'x');
    seen.runs = runs;
    await call(entry, [...entry.path, ...names]);
    const before = settings.read();
    await call(entry, [...entry.path, ...names]);
    expect(left(before)).toEqual([]);
    const debug = entry.options.some(({ long }) => long === 'debug') ? ['--debug'] : [];
    await call(entry, [...entry.path, ...names, ...debug, ...WORDS]);
    expect(left(before)).toEqual([]);
  });
});
