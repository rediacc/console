import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Root } from 'mdast';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { remarkResolveTranslations } from '../remark-resolve-translations.js';
import { hasTranslationKeys, replaceTranslationKeys, slotText } from '../translation-keys.mjs';

let dir: string;
let roots: { cli: string; site: string };

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'slots-'));
  const cli = path.join(dir, 'cli', 'en', 'cli.json');
  const site = path.join(dir, 'site');
  for (const lang of ['en', 'de']) mkdirSync(path.join(dir, 'cli', lang), { recursive: true });
  mkdirSync(site);
  const write = (file: string, value: unknown) => writeFileSync(file, JSON.stringify(value));
  write(cli, { commands: { up: 'Start an app' } });
  // An old translated file of rdc beside the English one, which no page may read.
  write(path.join(dir, 'cli', 'de', 'cli.json'), { commands: { up: 'Eine App starten' } });
  write(path.join(site, 'en.json'), {
    cliReference: { flag: 'Flag', only: 'x' },
    home: { a: 'A' },
  });
  write(path.join(site, 'de.json'), { cliReference: { flag: 'Parameter' }, home: { a: 'A' } });
  writeFileSync(path.join(site, 'fr.json'), '{ not json');
  roots = { cli, site };
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const fill = (text: string, lang: string) => replaceTranslationKeys(text, lang, 'page.md', roots);

describe('where the text of a slot comes from', () => {
  it('a text of rdc is English on a German page, even beside an old German file', () => {
    expect(fill('{{t:cli.commands.up}}', 'de')).toBe('Start an app');
  });

  it('a text of the page frame follows the language of the page', () => {
    expect(fill('{{t:cliReference.flag}}', 'de')).toBe('Parameter');
    expect(fill('{{t:cliReference.flag}}', 'en')).toBe('Flag');
  });

  it('control: text without a slot passes unchanged, in any language', () => {
    expect(fill('plain `code` {{limit:x}}', 'xx')).toBe('plain `code` {{limit:x}}');
    expect(hasTranslationKeys('plain {{limit:x}}')).toBe(false);
  });
});

describe('a slot without a text stops the build', () => {
  it.each([
    ['a frame text that one language lacks', '{{t:cliReference.only}}', 'de'],
    ['a text of rdc that English lacks', '{{t:cli.commands.down}}', 'de'],
    ['a language without a catalog', '{{t:cliReference.flag}}', 'xx'],
    ['a branch instead of a text', '{{t:cli.commands}}', 'en'],
    ['a namespace nobody owns, though the website catalog has the section', '{{t:home.a}}', 'en'],
    ['a name every object inherits', '{{t:constructor.name}}', 'en'],
    ['a key in a wrong form', '{{t:cli.commands up}}', 'en'],
    ['a namespace alone', '{{t:cli}}', 'en'],
  ])('%s', (_name, slot, lang) => {
    expect(hasTranslationKeys(slot)).toBe(true);
    expect(() => fill(`a ${slot} b`, lang)).toThrow(slot);
  });

  it('names every missing slot, the language and the page in one error', () => {
    expect(() => fill('{{t:cli.a}} {{t:cli.commands.up}} {{t:cli.b}}', 'de')).toThrow(
      "no text for {{t:cli.a}}, {{t:cli.b}} in language 'de' (page.md)"
    );
  });

  it('a catalog that is not JSON is an error that names the file', () => {
    expect(() => slotText('cliReference.flag', 'fr', roots)).toThrow(/fr\.json/);
  });

  it('the plugin of the rendered page passes the error on', () => {
    const run = (value: string) => {
      const tree: Root = {
        type: 'root',
        children: [{ type: 'paragraph', children: [{ type: 'text', value }] }],
      };
      remarkResolveTranslations()(tree, {
        data: { astro: { frontmatter: { language: 'de' } } },
      });
      return JSON.stringify(tree);
    };
    expect(() => run('{{t:cliReference.noSuchText}}')).toThrow('cliReference.noSuchText');
    expect(run('{{t:cliReference.optionLabels.yes}}')).toContain('"Ja"');
  });
});
