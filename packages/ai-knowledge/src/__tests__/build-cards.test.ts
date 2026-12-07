import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildCards,
  DEFAULT_CONTRACT,
  GENERATED_HEADER,
  measureTokens,
} from '../../scripts/build-cards.js';

let dir: string;
let cardsDir: string;
let contractPath: string;
let retiredPath: string;

const cmd = (path: string[], extra: Record<string, unknown> = {}) => ({
  pathKey: path.join(' '),
  path,
  hasSubcommands: false,
  proxyCapable: true,
  options: [],
  positionals: [],
  ...extra,
});

const card = (over: Record<string, unknown> = {}) => ({
  purpose: 'Starts a repo (up).',
  for: ['start a repo'],
  notFor: [],
  questions: ['how do I start it', 'bring it up', 'start my app', 'run the repo', 'turn it on'],
  heldOut: [0],
  aiDescription: 'Starts a repo.',
  cliOnly: null,
  sources: [{ file: 'package.json', symbol: 'name' }],
  review: { by: 't', at: '2026-12-07', sourceHash: 'x' },
  ...over,
});

const writeCards = (domain: string, cards: Record<string, unknown>) =>
  writeFileSync(join(cardsDir, `${domain}.json`), JSON.stringify(cards));

const build = () =>
  buildCards({ cardsDir, contractPath, retiredPath, repoRoot: join(__dirname, '../../../..') });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'build-cards-'));
  cardsDir = join(dir, 'cards');
  mkdirSync(cardsDir);
  contractPath = join(dir, 'contract.json');
  retiredPath = join(dir, 'retired.json');
  writeFileSync(
    contractPath,
    JSON.stringify({
      commands: [
        cmd(['repo'], { hasSubcommands: true, proxyCapable: false }),
        cmd(['repo', 'up'], {
          options: [{ long: 'no-start' }],
          positionals: [{ name: 'repo-ref' }],
        }),
        cmd(['repo', 'down']),
      ],
    })
  );
  writeFileSync(retiredPath, JSON.stringify({ terms: [{ id: 'rclone', pattern: 'rclone' }] }));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('buildCards', () => {
  it('builds a valid card into a deterministic generated file', () => {
    writeCards('repo', {
      'repo up': card({ aiDescription: 'Starts a repo; set no_start to skip the start.' }),
    });
    const a = build();
    expect(a.problems).toEqual([]);
    const parsed = JSON.parse(a.output);
    expect(parsed.$comment).toBe(GENERATED_HEADER);
    expect(parsed.cards['repo up'].sourcesHash).toMatch(/^[0-9a-f]{64}$/);
    expect(build().output).toBe(a.output);
  });

  it('refuses the hyphenated spelling of an option key (C1)', () => {
    writeCards('repo', {
      'repo up': card({ aiDescription: 'Starts a repo; pass no-start to skip it.' }),
    });
    expect(build().problems.join('\n')).toContain('names "no-start", the key is "no_start"');
  });

  it('refuses an aiDescription that names a key the contract lacks', () => {
    writeCards('repo', { 'repo up': card({ aiDescription: 'Starts a repo with no_such_key.' }) });
    expect(build().problems.join('\n')).toContain('"no_such_key", which is no key or tool');
  });

  it('refuses a card whose key is no leaf', () => {
    writeCards('repo', { 'repo up': card(), 'repo sideways': card() });
    expect(build().problems.join('\n')).toContain('card "repo sideways": not a contract leaf');
  });

  it('refuses a card filed under a group path', () => {
    writeCards('repo', { repo: card() });
    expect(build().problems.join('\n')).toContain(
      'card "repo": not a contract leaf (a group path)'
    );
  });

  it('refuses a notFor.use that names a group path or a non-leaf', () => {
    writeCards('repo', {
      'repo up': card({
        notFor: [
          { use: 'repo', when: 'to stop' },
          { use: 'repo gone', when: 'to stop' },
        ],
      }),
    });
    const p = build().problems.join('\n');
    expect(p).toContain('notFor.0.use "repo" is a group path, not a leaf');
    expect(p).toContain('notFor.1.use "repo gone" is not a contract leaf');
  });

  it('accepts a notFor.use that names a leaf', () => {
    writeCards('repo', { 'repo up': card({ notFor: [{ use: 'repo down', when: 'to stop it' }] }) });
    expect(build().problems).toEqual([]);
  });

  it('refuses a retired term and a missing source file', () => {
    writeCards('repo', {
      'repo up': card({
        purpose: 'Starts a repo through rclone.',
        sources: [{ file: 'nope/missing.ts', symbol: 'x' }],
      }),
    });
    const p = build().problems.join('\n');
    expect(p).toContain('names the retired term "rclone"');
    expect(p).toContain('sources file "nope/missing.ts" does not exist');
  });

  it('reports an em dash through the loader', () => {
    writeCards('repo', { 'repo up': card({ purpose: 'Starts — a repo.' }) });
    expect(build().problems.join('\n')).toContain('em dash');
  });

  it('judges the shipped contract: the real no-start option is spelled no_start', () => {
    writeCards('repo', {
      'repo up': card({ aiDescription: 'Starts a repo; pass no-start to skip it.' }),
    });
    const r = buildCards({
      cardsDir,
      contractPath: DEFAULT_CONTRACT,
      retiredPath,
      repoRoot: join(__dirname, '../../../..'),
    });
    expect(r.problems.join('\n')).toContain('the key is "no_start"');
    writeCards('repo', {
      'repo up': card({ aiDescription: 'Starts a repo; pass no_start to skip it.' }),
    });
    expect(
      buildCards({
        cardsDir,
        contractPath: DEFAULT_CONTRACT,
        retiredPath,
        repoRoot: join(__dirname, '../../../..'),
      }).problems
    ).toEqual([]);
  });
});

describe('measureTokens', () => {
  it('refuses an aiDescription above the token cap', async () => {
    writeCards('repo', { 'repo up': card() });
    const { cards } = build();
    expect(await measureTokens(cards, async () => 61)).toEqual([
      'card "repo up": aiDescription is 61 tokens, the cap is 60',
    ]);
    expect(await measureTokens(cards, async () => 60)).toEqual([]);
  });
});
