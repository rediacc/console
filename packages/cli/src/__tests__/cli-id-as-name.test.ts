/**
 * The id of an app in the place of its name, for every command that takes one. renet knows ids only, so a command that it prints
 * has an id where rdc has always wanted a name. What the first check of a command sees has to be the name already.
 */
import { CLI_CONTRACT, type ContractCommand } from '@rediacc/shared/cli-contract';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface Seen {
  processed: unknown[];
  args: string[];
  options: Record<string, unknown>;
}
const judged = vi.hoisted((): { last?: unknown } => ({}));
vi.mock('../utils/command-policy.js', async (original) => ({
  ...(await original<typeof import('../utils/command-policy.js')>()),
  enforceRootCommand: (_path: string, _entry: unknown, action: Command) => {
    judged.last = seenIn(action);
    return Promise.resolve();
  },
}));
vi.mock('../utils/command-rules.js', async (original) => ({
  ...(await original<typeof import('../utils/command-rules.js')>()),
  checkCommandRules: () => undefined,
}));

import { getCommand } from '@rediacc/shared/cli-contract';
import { createCli } from '../cli.js';
import { configService } from '../services/config/config-resources.js';
import { nameIdsOfInput } from '../utils/ids-as-names.js';

const seenIn = (action: Command): Seen => ({
  processed: [...action.processedArgs],
  args: [...action.args],
  options: { ...action.opts() },
});

const SHOP = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const TEST = '33333333-3333-4333-8333-333333333333';
const MAIL = '44444444-4444-4444-8444-444444444444';
const COMMIT = '55555555-5555-4555-8555-555555555555';
const STRANGER = '99999999-9999-4999-8999-999999999999';
const CONFIG = {
  id: 'c',
  version: 1,
  resources: {
    machines: { m1: { ip: '10.1.1.1', user: 'root' }, m2: { ip: '10.1.1.2', user: 'root' } },
    repositories: {
      shop: {
        grand: 'latest',
        placement: { machine: 'm1' },
        tags: {
          latest: { repositoryGuid: SHOP },
          test: { repositoryGuid: TEST, grandGuid: SHOP, parentGuid: SHOP },
        },
      },
      mail: {
        grand: 'latest',
        placement: { machine: 'm1' },
        tags: { latest: { repositoryGuid: MAIL } },
      },
      [COMMIT]: {
        grand: 'latest',
        placement: { machine: 'm1' },
        tags: { latest: { repositoryGuid: COMMIT, grandGuid: SHOP, immutable: true } },
      },
    },
  },
} as unknown as RdcConfig;

const REF_KINDS = new Set<string>(['repo-ref', 'artifact-ref', 'target']);
const PLAIN = new Set(['backup download', 'repo route reset', 'repo route switch']);
const commands: ContractCommand[] = Object.values(CLI_CONTRACT.commands);
const takesRef = commands.filter(
  ({ pathKey, positionals }) =>
    PLAIN.has(pathKey) || positionals.some(({ kind }) => REF_KINDS.has(kind))
);
const optionRefs = commands.flatMap(({ pathKey, options }) =>
  options.filter(({ kinds }) => kinds?.includes('repo')).map(({ long }) => [pathKey, long] as const)
);

function commandOf(root: Command, path: string): Command {
  return path.split(' ').reduce((at, word) => {
    const next = at.commands.find((one) => one.name() === word);
    if (!next) throw new Error(`no command ${path}`);
    return next;
  }, root);
}

// One tree for all: Commander takes the option values anew for every parse, and building the tree is the slow part.
const cli = createCli();

/** The command line with `ref` in the place of the app, and something for all else that must be there. */
async function run(path: string, ref: string, option?: string): Promise<Seen> {
  const entry = getCommand(path) as ContractCommand;
  const action = commandOf(cli, path);
  let ran: Seen | undefined;
  action.action(() => {
    ran = seenIn(action);
  });
  const words = entry.positionals.flatMap(({ name, kind, required }) => {
    const isRef = REF_KINDS.has(kind) || (PLAIN.has(path) && name !== 'image-file');
    if (isRef && option === undefined) return [ref];
    return required ? ['word'] : [];
  });
  const options = entry.options.flatMap(({ long, mandatory, choices, valueTaking }) => {
    if (long === option) return [`--${long}`, ref];
    if (!mandatory) return [];
    return valueTaking ? [`--${long}`, choices?.[0] ?? '1'] : [`--${long}`];
  });
  await cli.parseAsync(['node', 'rdc', ...path.split(' '), ...words, ...options]);
  expect(ran, path).toEqual(judged.last);
  return ran as Seen;
}

beforeEach(() => {
  judged.last = undefined;
  vi.spyOn(configService, 'getCurrent').mockResolvedValue(CONFIG);
});
afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = 0;
});

describe('a command that takes the name of an app takes its id', () => {
  it('has the commands of the contract', () => {
    expect(takesRef.length).toBeGreaterThan(80);
    expect(optionRefs.length).toBeGreaterThan(10);
  });

  // The two that refuse a name which more than one entry has get the exact one.
  const exact = ['repo delete', 'repo promote'];
  it.each(takesRef.map(({ pathKey }) => pathKey))('%s', async (path) => {
    const original = exact.includes(path) ? 'shop:latest' : 'shop';
    for (const [id, name] of [
      [SHOP, original],
      [TEST, 'shop:test'],
      [MAIL, 'mail'],
    ]) {
      expect(await run(path, id)).toEqual(await run(path, name));
      expect(await run(path, `${id}@m1`)).toEqual(await run(path, `${name}@m1`));
    }
  });

  it.each(optionRefs)('%s --%s', async (path, option) => {
    expect(await run(path, SHOP, option)).toEqual(await run(path, 'shop', option));
    expect(await run(path, TEST, option)).toEqual(await run(path, 'shop:test', option));
  });
});

describe('a family of two originals', () => {
  const OTHER = '66666666-6666-4666-8666-666666666666';
  it.each([
    ['of its own', { repositoryGuid: OTHER }],
    ['restored from another app', { repositoryGuid: OTHER, grandGuid: STRANGER }],
  ])('an id is never the bare name, with one under `latest` %s', async (_what, latest) => {
    const desk = {
      grand: 'live',
      placement: { machine: 'm1' },
      tags: { live: { repositoryGuid: SHOP }, latest },
    };
    vi.spyOn(configService, 'getCurrent').mockResolvedValue({
      ...CONFIG,
      resources: { ...CONFIG.resources, repositories: { desk } },
    } as unknown as RdcConfig);

    expect((await run('backup purge', SHOP)).processed[0]).toBe('desk:live');
    expect((await run('backup purge', OTHER)).processed[0]).toBe('desk:latest');
  });
});

describe('what is no id of an app of this config stays as it was typed', () => {
  it.each([
    ['another id', STRANGER],
    ['the beginning of one', SHOP.slice(0, 8)],
    ['all but the last sign', SHOP.slice(0, -1)],
    ['one with a tag', `${SHOP}:test`],
    ['capital letters', SHOP.toUpperCase()],
    ['a commit, whose id is its name', COMMIT],
  ])('%s', async (_what, ref) => {
    expect((await run('repo down', ref)).processed[0]).toBe(ref);
  });

  it('two entries with one id: neither is taken', async () => {
    const twice = structuredClone(CONFIG);
    twice.resources!.repositories!.mail.tags.latest.repositoryGuid = SHOP;
    vi.mocked(configService.getCurrent).mockResolvedValue(twice);
    expect((await run('repo down', SHOP)).processed[0]).toBe(SHOP);
  });

  it('a delete with another machine than that of the app means the disk there', async () => {
    expect((await run('repo delete', `${SHOP}@m2`)).processed[0]).toBe(`${SHOP}@m2`);
    // Any other command says that the app does not live there, by its name.
    expect((await run('repo down', `${SHOP}@m2`)).processed[0]).toBe('shop@m2');
  });

  it('a config that cannot be read', async () => {
    vi.mocked(configService.getCurrent).mockRejectedValue(new Error('locked'));
    expect((await run('repo down', SHOP)).processed[0]).toBe(SHOP);
  });

  it('a word for the app is no ref', async () => {
    const action = commandOf(cli, 'repo exec');
    action.action(() => undefined);
    await cli.parseAsync(['node', 'rdc', 'repo', 'exec', SHOP, 'echo', TEST]);
    expect((judged.last as Seen).args).toEqual(['shop', 'echo', TEST]);
  });
});

describe('the input of a tool call', () => {
  const merge = getCommand('repo merge') as ContractCommand;
  it('gets names in the fields that name an app, and in no other', () => {
    const input = { ref: `${SHOP}@m1`, from: TEST, base: SHOP };
    expect(nameIdsOfInput(merge, input, CONFIG)).toEqual({
      ref: 'shop@m1',
      from: 'shop:test',
      base: SHOP,
    });
  });
});
