import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { englishAnchorsFor } from '../heading-anchors.mjs';

const CONTENT = join(import.meta.dirname, '../../content');
const LINK = /\]\((?:\/([\w-]+)\/(docs|blog)\/([a-z0-9-]+))?(?:#([^)\s]+))?\)/g;

const fileOf = (kind: string, language: string, slug: string) =>
  [`${slug}.md`, `${slug}.mdx`].find((name) => existsSync(join(CONTENT, kind, language, name)));

/** What is wrong with the links of one text: a mark that no heading has, or an English page where the reader has an own one. */
function problemsOf(text: string, kind: string, language: string, self: string): string[] {
  return [...text.matchAll(LINK)].flatMap(([link, to, toKind = kind, slug = self, mark]) => {
    const english = fileOf(toKind, 'en', slug);
    if (!english) return [];
    if (to === 'en' && language !== 'en' && fileOf(toKind, language, slug)) return [link];
    if (!mark) return [];
    // Headings keep the English ids in every language, and a page can set an id of its own.
    const id = decodeURIComponent(mark);
    const known =
      englishAnchorsFor(toKind, english).some((heading) => heading.id === id) ||
      readFileSync(join(CONTENT, toKind, 'en', english), 'utf8').includes(` id="${id}"`);
    return known ? [] : [link];
  });
}

/** Every page of a kind, in every language. */
const pagesOf = (kind: string) =>
  readdirSync(join(CONTENT, kind))
    .filter((language) => statSync(join(CONTENT, kind, language)).isDirectory())
    .flatMap((language) =>
      readdirSync(join(CONTENT, kind, language))
        .filter((file) => /\.mdx?$/.test(file))
        .map((file) => ({ language, file }))
    );

function problemsOfPage(kind: string, { language, file }: { language: string; file: string }) {
  const text = readFileSync(join(CONTENT, kind, language, file), 'utf8');
  const self = file.replace(/\.mdx?$/, '');
  return problemsOf(text, kind, language, self).map((link) => `${language}/${file} ${link}`);
}

describe('links between the pages', () => {
  it('control: a translated mark and an English page are found', () => {
    const of = (text: string) => problemsOf(text, 'docs', 'de', 'hub');
    expect(of('[a](/de/docs/installation#gesperrte-länder)')).toHaveLength(1);
    expect(of('[a](/en/docs/hub)')).toHaveLength(1);
    expect(of('[a](/de/docs/installation#closed-countries) [b](#set-up-a-hub)')).toEqual([]);
  });

  it.each(['docs', 'blog'])('%s: every link leads to a heading that is there', (kind) => {
    const pages = pagesOf(kind);
    expect(pages.length).toBeGreaterThan(20);
    const found = pages.flatMap((page) => problemsOfPage(kind, page));
    expect(found).toEqual([]);
  });
});
