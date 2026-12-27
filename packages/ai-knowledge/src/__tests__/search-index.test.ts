import { describe, expect, it } from 'vitest';
import {
  anchorOf,
  buildIndex,
  type ContractCommand,
  chunksOf,
  commandsOf,
  runOf,
} from '../../scripts/build-search-index.js';
import type { Card } from '../schema.js';

const card = (more: Partial<Card> = {}): Card => ({
  purpose: 'Freezes a repository.',
  for: ['stop writes for a while'],
  notFor: [],
  questions: ['freeze shop', 'pause writes', 'hold the repo', 'maintenance page', 'block changes'],
  heldOut: [1],
  aiDescription: 'Freezes a repository.',
  cliOnly: null,
  sources: [{ file: 'a.ts', symbol: 'a' }],
  review: { by: 'test', at: '2026-12-23', sourceHash: 'x' },
  ...more,
});
const command = (pathKey: string, more: Partial<ContractCommand> = {}): ContractCommand => ({
  pathKey,
  summary: `Summary of ${pathKey}`,
  positionals: [{ name: 'ref', required: true }],
  options: [
    { flags: '--max <duration>', long: 'max', mandatory: false },
    { flags: '--debug', long: 'debug', mandatory: false, tier: 'advanced' },
  ],
  ...more,
});
const NO_TOOLS = new Map<string, string>();

describe('what the chat can do with a command', () => {
  it('is its tool, the words of the card, or what the contract says, in that order', () => {
    const cliOnly = { line: 'rdc repo freeze shop', reason: 'It stops traffic.' };
    const tools = new Map([['repo freeze', 'repo_freeze']]);
    const freeze = command('repo freeze');
    expect(runOf(freeze, card({ cliOnly }), tools, 'repo freeze')).toEqual({
      kind: 'tool',
      tool: 'repo_freeze',
    });
    expect(runOf(freeze, card({ cliOnly }), NO_TOOLS, 'repo freeze')).toEqual({
      kind: 'handoff',
      ...cliOnly,
    });
    expect(runOf(freeze, card(), NO_TOOLS, 'repo freeze')).toMatchObject({
      kind: 'handoff',
      line: 'rdc repo freeze <ref> [--max <duration>]',
    });
    const never = command('repo commit', { reversibility: { aiAccess: 'never' } });
    expect(runOf(never, card(), NO_TOOLS, 'repo commit').kind).toBe('terminal');
  });

  it('hands over a line with everything the command cannot run without', () => {
    const resize = command('repo resize', {
      options: [
        { flags: '--size <size>', long: 'size', mandatory: true },
        { flags: '--debug', long: 'debug', mandatory: false, tier: 'advanced' },
      ],
    });
    const lineOf = (c: ContractCommand) => {
      const run = runOf(c, undefined, NO_TOOLS, c.pathKey);
      return run.kind === 'handoff' ? run.line : run.kind;
    };
    expect(lineOf(resize)).toBe('rdc repo resize <ref> --size <size>');
    // A command whose options are all optional and advanced still shows what it can be given.
    const retention = command('backup retention set', {
      options: [
        { flags: '--keep-daily <n>', long: 'keep-daily', mandatory: false, tier: 'advanced' },
        { flags: '--keep-weekly <n>', long: 'keep-weekly', mandatory: false, tier: 'advanced' },
        { flags: '--debug', long: 'debug', mandatory: false, tier: 'advanced' },
      ],
    });
    expect(lineOf(retention)).toBe(
      'rdc backup retention set <ref> [--keep-daily <n>] [--keep-weekly <n>]'
    );
    // The contract's own example is better, unless it leaves out what is required.
    const example = (line: string) => ({ ...resize, examples: [{ command: line }] });
    expect(lineOf(example('rdc repo resize shop --size 50G'))).toBe(
      'rdc repo resize shop --size 50G'
    );
    expect(lineOf(example('rdc repo resize shop'))).toBe('rdc repo resize <ref> --size <size>');
  });

  it('marks a line that takes a secret, and shows its form, never an example value', () => {
    const set = command('repo secret set', {
      options: [
        { flags: '--key <KEY>', long: 'key', mandatory: true },
        { flags: '--value <value>', long: 'value', mandatory: true, sensitive: true },
      ],
      examples: [{ command: 'rdc repo secret set shop --key A --value s3cr3t' }],
    });
    expect(runOf(set, undefined, NO_TOOLS, set.pathKey)).toMatchObject({
      kind: 'handoff',
      line: 'rdc repo secret set <ref> --key <KEY> --value <value>',
      secret: true,
    });
    expect(runOf(command('repo freeze'), undefined, NO_TOOLS, 'repo freeze')).not.toHaveProperty(
      'secret'
    );
  });

  it('is found by the everyday words of a command without a card, and a word for no command fails', () => {
    const words = { 'term connect': ['open a terminal'] };
    const [entry] = commandsOf([command('term connect')], [], new Map(), words);
    expect(entry?.terms).toContain('open a terminal');
    expect(() =>
      commandsOf([command('term connect')], [], new Map(), { 'term gone': ['x'] })
    ).toThrow(/term gone/);
    // A card has its own words: two sources for one command would drift apart.
    const cards = new Map([['term connect', card()]]);
    expect(() => commandsOf([command('term connect')], [], cards, words)).toThrow(
      /term connect.*card/
    );
  });

  it('fails the build for a card with neither a tool, nor words of its own, nor a command', () => {
    expect(() => runOf(undefined, card(), NO_TOOLS, 'repo gone')).toThrow(
      /repo gone.*no chat tool/
    );
    expect(() => commandsOf([], [], new Map([['repo gone', card()]]))).toThrow(/repo gone/);
  });
});

describe('the indexed commands', () => {
  it('hold every leaf, and never a held-out question', () => {
    const built = commandsOf(
      [command('repo freeze'), command('term connect'), command('repo', { hasSubcommands: true })],
      [],
      new Map([['repo freeze', card()]])
    );
    expect(built.map((c) => c.path)).toEqual(['repo freeze', 'term connect']);
    expect(built[0]?.terms).toContain('freeze shop');
    expect(built[0]?.terms).not.toContain('pause writes');
    expect(built[0]?.signature).toBe('<ref> [--max <duration>]');
    expect(built[1]?.purpose).toBe('Summary of term connect');
  });
});

describe('the docs chunks', () => {
  it('carry the page title, the heading and its anchor, and stay short', () => {
    const long = 'word '.repeat(200).trim();
    const source = `---\ntitle: "Secrets"\n---\n\n# Secrets\n\n${long}\n\n## Set one\n\n${long}\n\n${long}\n`;
    const chunks = chunksOf('repositories-secrets.md', source);
    expect(chunks.map((c) => c.url)).toEqual([
      '/en/docs/repositories-secrets',
      '/en/docs/repositories-secrets#set-one',
      '/en/docs/repositories-secrets#set-one',
    ]);
    expect(Math.max(...chunks.map((c) => c.text.length))).toBeLessThanOrEqual(1200);
    expect(anchorOf("What Rediacc doesn't isolate")).toBe('what-rediacc-doesnt-isolate');
  });
});

it('a docs chunk below another heading carries the headings above it, and the link keeps its own', () => {
  const words = (what: string) => `${what} ${'word '.repeat(120).trim()}.`;
  const page = [
    '---\ntitle: "Live Migration Rules"\n---',
    '# Live Migration Rules',
    words('Refused in this version.'),
    '## In a later version',
    '### Opt in with a label',
    words('The label.'),
    '### Checkpoint flows',
    words('Saves the memory.'),
    '## Related',
    words('Other pages.'),
  ].join('\n\n');
  const chunks = chunksOf('rules-of-rediacc-criu.md', page);
  expect(chunks.map(({ above, heading, url }) => [above, heading, url.split('#')[1]])).toEqual([
    [undefined, 'Live Migration Rules', undefined],
    ['In a later version', 'Opt in with a label', 'opt-in-with-a-label'],
    ['In a later version', 'Checkpoint flows', 'checkpoint-flows'],
    [undefined, 'Related', 'related'],
  ]);
  // A short section that is joined to the one before it says where it stands too.
  const short = chunksOf('t.md', '---\ntitle: T\n---\n\n## A\n\nOne.\n\n## B\n\n### C\n\nTwo.\n');
  expect(short.map(({ text }) => text)).toEqual(['One.\n\nB > C: Two.']);
});

it('a docs chunk leaves out the proof comment of a page, and keeps other braces', () => {
  const page = (comment: string) => `---\ntitle: T\n---\n\n## A\n${comment}\n\nText.\n`;
  const text = (comment: string) => chunksOf('t.mdx', page(comment)).map((c) => c.text);
  expect(text('{/* proof: a, b */}')).toEqual(['Text.']);
  expect(text('<!-- proof: a, b -->')).toEqual(['Text.']);
  expect(text('{/* a sample */}')).toEqual(['{/* a sample */}\n\nText.']);
});

it('the real index knows the commands the chat has no tool for', () => {
  const { commands, docs } = JSON.parse(buildIndex());
  const by = new Map(commands.map((c: { path: string }) => [c.path, c]));
  for (const path of ['repo freeze', 'repo secret set', 'term connect', 'backup retention set']) {
    expect(by.get(path)).toMatchObject({
      run: { kind: expect.stringMatching(/handoff|terminal/) },
    });
  }
  expect(docs.length).toBeGreaterThan(500);
});

it('leaves out a section that only leads elsewhere, and says once what the page is about', () => {
  const said = 'A section with something to say about the matter. '.repeat(14);
  const chunks = chunksOf(
    't.md',
    `---\ntitle: T\ndescription: "What T is."\n---\n\n## In this section\n\n- [One](/en/docs/one)\n- [Two](/en/docs/two)\n\n## A\n\n${said}\n\n## B\n\n${said}\n\n## Related\n\n- [One](/en/docs/one)\n`
  );
  expect(chunks.map(({ heading }) => heading)).toEqual(['A', 'B']);
  expect(chunks.map(({ about }) => about)).toEqual(['What T is.', undefined]);
});

it('keeps a short section that explains, also when all it has besides is a link or a picture', () => {
  const short = [
    'Only the owner pays. See [Plans](/en/docs/plans).',
    '![Two disks](/img/a.svg)\n\nIt is one disk.',
  ];
  for (const text of short) {
    const chunks = chunksOf('t.md', `---\ntitle: T\n---\n\n## A\n\n${text}\n`);
    expect(chunks.map((chunk) => chunk.text)).toEqual([text]);
  }
  const described = '- [One](/en/docs/one): what one is, in many words that still only lead there.';
  expect(chunksOf('t.md', `---\ntitle: T\n---\n\n## A\n\n${described}\n`)).toEqual([]);
});
