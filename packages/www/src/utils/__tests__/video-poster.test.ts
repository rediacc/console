import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGUAGES } from '../../i18n/language-utils';
import { posterArt, VIDEO_POSTERS } from '../video-poster';

const SRC = fileURLToPath(new URL('../..', import.meta.url));
const catalog = (lang: string) =>
  JSON.parse(readFileSync(`${SRC}i18n/translations/${lang}.json`, 'utf8')) as unknown;
const at = (tree: unknown, key: string) =>
  key
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined,
      tree
    );

/** The poster's three lines hold about 110 characters of the widest script at its smallest size. */
const LONGEST = 110;

describe('video poster headlines', () => {
  const posters = Object.entries(VIDEO_POSTERS);

  it('there are 29, five of them written for the poster', () => {
    expect(posters.length).toBe(29);
    expect(posters.filter(([, p]) => p.own).map(([slug]) => slug)).toEqual([
      'home',
      'ai-pentesting',
      'infrastructure-costs',
      'retention-compliance',
      'safe-os-testing',
    ]);
  });

  it.each(SUPPORTED_LANGUAGES.map((l) => [l]))('%s: every headline is there and fits', (lang) => {
    const tree = catalog(lang);
    for (const [slug, { headline }] of posters) {
      const text = at(tree, headline);
      expect(typeof text, `${lang} ${slug}: ${headline}`).toBe('string');
      expect((text as string).trim().length, `${lang} ${slug}`).toBeGreaterThan(3);
      expect((text as string).length, `${lang} ${slug}: "${text}"`).toBeLessThanOrEqual(LONGEST);
    }
  });

  it('no headline carries a figure, which would stand there without its source, or a word the site never promises', () => {
    const en = catalog('en');
    for (const [slug, { headline }] of posters) {
      const text = at(en, headline) as string;
      expect(text, slug).not.toMatch(/\d/);
      expect(text, slug).not.toMatch(/\b(?:guaranteed?|trial|instant(?:ly)?)\b/i);
    }
  });

  it('a headline written for the poster is said nowhere else on its page, so it may describe the play button', () => {
    const en = JSON.stringify(catalog('en'));
    for (const [slug, { headline, own }] of posters) {
      if (!own) continue;
      const text = at(catalog('en'), headline) as string;
      expect(en.split(JSON.stringify(text)).length - 1, `${slug}: "${text}"`).toBe(1);
    }
  });
});

describe('posterArt', () => {
  it('takes the fixed size off the kit file and trims its box to the drawn part', () => {
    const art = posterArt(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="336" fill="none" style="display:block;width:100%;height:auto" viewBox="0 0 400 112"><g></g></svg>\n'
    );
    expect(art).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="10 10 380 92" preserveAspectRatio="xMidYMax meet"><g></g></svg>'
    );
  });
});
