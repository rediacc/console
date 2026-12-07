import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  buildCommandPages,
  cliJsonPath,
  COMMAND_PAGE_KEYS,
  pageHref,
  ruleSentences,
  writePages,
} from '../generate-cli-command-pages.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cmd-pages-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const en = JSON.parse(fs.readFileSync(cliJsonPath('en'), 'utf8'));
const get = (obj: any, key: string) => key.split('.').reduce((n, p) => n?.[p], obj);

const leaf = (pathKey: string, extra: Record<string, unknown> = {}) => ({
  path: pathKey.split(' '),
  pathKey,
  hasSubcommands: false,
  proxyCapable: true,
  descriptionKey: 'commands.repo.fork.description',
  summaryKey: 'commands.repo.fork.descriptionShort',
  options: [
    { flags: '--tag <name>', long: 'tag', mandatory: true, defaultValue: null, descriptionKey: 'commands.repo.fork.tagOption' },
    { flags: '--up', long: 'up', mandatory: false, defaultValue: null, descriptionKey: 'commands.repo.fork.upOption' },
    { flags: '--immutable', long: 'immutable', mandatory: false, defaultValue: null, descriptionKey: 'commands.repo.fork.immutableOption' },
  ],
  positionals: [{ name: 'ref', required: true, variadic: false }],
  rules: [{ kind: 'excludes', name: 'immutable', conflicts: ['up'] }],
  examples: [{ command: 'rdc repo fork shop --tag t', descriptionKey: 'commands.repo.fork.description' }],
  ...extra,
});

const card = {
  purpose: 'Makes a copy of a repo (fork).',
  for: ['copy a repo'],
  notFor: [{ use: 'repo up', when: 'To start a repo use repo up.' }],
  questions: ['CARD-QUESTION-1', 'q2', 'q3', 'q4', 'q5'],
  aiDescription: 'x',
};

function fixture() {
  const contract = path.join(tmp, 'contract.json');
  fs.writeFileSync(
    contract,
    JSON.stringify({ commands: [{ pathKey: 'repo', path: ['repo'], hasSubcommands: true }, leaf('repo fork'), leaf('repo up')] })
  );
  const cards = path.join(tmp, 'cards.json');
  fs.writeFileSync(cards, JSON.stringify({ schema: 1, cards: { 'repo fork': card } }));
  return { contractPath: contract, cardsPath: cards, languages: ['en', 'de'] };
}

describe('generate-cli-command-pages', () => {
  it('makes one page per leaf and none for a group', () => {
    const { pages } = buildCommandPages(fixture());
    expect(pages.map((p) => p.pathKey)).toEqual(['repo fork', 'repo up']);
  });

  it('routes by the path key with dashes, the llms.txt link form', () => {
    const { pages } = buildCommandPages(fixture());
    expect(pages[0].slug).toBe('repo-fork');
    expect(pageHref('en', 'repo fork')).toBe('/en/docs/commands/repo-fork');
  });

  it('keeps card prose on the English page only', () => {
    const { pages } = buildCommandPages(fixture());
    const fork = pages[0].langs;
    expect(fork.en.markdown).toContain('CARD-QUESTION-1');
    expect(fork.en.markdown).toContain('To start a repo use repo up.');
    expect(fork.de.markdown).not.toContain('CARD-QUESTION-1');
    expect(fork.de.markdown).not.toContain('To start a repo use repo up.');
    expect(fork.de.markdown).not.toContain('Makes a copy of a repo');
    // control: the locale page still links the related command with a translated summary key
    expect(fork.de.markdown).toContain('(/de/docs/commands/repo-up): {{t:cli.commands.repo.fork.descriptionShort}}');
  });

  it('words rules from the locale errors.rules templates', () => {
    const [sentence] = ruleSentences(leaf('repo fork') as any, en);
    expect(sentence).toBe('`--immutable` cannot be combined with `--up`.');
  });

  it('lists the usage, option table, tool name and examples', () => {
    const md = buildCommandPages(fixture()).pages[0].langs.en.markdown;
    expect(md).toContain('rdc repo fork <ref> [options]');
    expect(md).toContain('| `--tag <name>` |');
    expect(md).toContain('`repo_fork`');
    expect(md).toContain('rdc repo fork shop --tag t');
    expect(md).not.toContain('— ');
  });

  it('exports the new docs keys English still lacks', () => {
    const { newDocsKeys } = buildCommandPages(fixture());
    expect(newDocsKeys.length).toBeGreaterThan(0);
    for (const k of newDocsKeys) expect(COMMAND_PAGE_KEYS).toContain(k);
  });

  it('writes to a directory and refuses src/content', () => {
    const result = buildCommandPages(fixture());
    expect(writePages(result, path.join(tmp, 'out'))).toBe(4);
    expect(fs.existsSync(path.join(tmp, 'out/de/repo-up.md'))).toBe(true);
    const content = path.resolve(__dirname, '../../src/content/docs');
    expect(() => writePages(result, content)).toThrow(/src\/content/);
  });

  it('resolves every referenced key for every real leaf in English (control: the real contract)', () => {
    const real = buildCommandPages({ languages: ['en'] });
    expect(real.pages.length).toBeGreaterThan(200);
    const missing: string[] = [];
    for (const p of real.pages) {
      for (const k of p.langs.en.keys) {
        if (typeof get(en, k) !== 'string' && !COMMAND_PAGE_KEYS.includes(k)) missing.push(`${p.pathKey}: ${k}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
