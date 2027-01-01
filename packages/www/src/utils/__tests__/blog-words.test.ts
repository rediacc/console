/** The words around a blog post were English in all languages (2026-12-25): "By", "Published", the category, the date. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../../i18n/types';
import { createTranslator } from '../../i18n/utils';
import { BLOG_CATEGORIES, BLOG_WORDS, makeBlogWord, postDay } from '../blog-words';

const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8');

describe('the words around a blog post', () => {
  it('have a name for every category and tag', () => {
    const nameOf = makeBlogWord(createTranslator('en').t);
    for (const word of BLOG_WORDS) expect(nameOf(word), word).toMatch(/^[^.]+$/);
    expect(BLOG_CATEGORIES.map(nameOf)).toContain('Case study');
    expect(nameOf('nis2')).toBe('NIS2');
    expect(makeBlogWord((key) => `<${key}>`)('ai-agents')).toBe('<documentation.tags.aiAgents>');
  });

  it('write the day as the language does', () => {
    const day = new Date('2026-12-17T00:00:00Z');
    expect(postDay(day, 'en')).toBe('December 17, 2026');
    expect(postDay(day, 'de')).toBe('17. Dezember 2026');
    expect(postDay(day, 'ja')).toBe('2026年12月17日');
    // Thai counts years from another era by itself.
    expect(postDay(day, 'th')).toContain('2026');
    const days = LANGUAGES.filter((lang) => lang !== 'en').map((lang) => postDay(day, lang));
    for (const text of days) expect(text).not.toMatch(/^December/);
  });

  it('come from the catalog on every page that shows them', () => {
    const layout = read('layouts/ContentLayout.astro');
    const labels = [...layout.matchAll(/class="meta-label">([^<]*)</g)].map((found) => found[1]);
    expect(labels).toHaveLength(3);
    for (const label of labels) expect(label).toMatch(/^\{t\('pages\.blog\.post\.\w+'\)\}$/);
    for (const page of ['layouts/ContentLayout.astro', 'pages/[lang]/blog/index.astro']) {
      const source = read(page);
      expect(source).toContain('postDay(');
      expect(source).not.toMatch(/toLocaleDateString|'en-US'/);
      expect(source).not.toMatch(/>#?\{(?:\w+\.data\.category|frontmatter\.category|tag)\}/);
    }
  });
});
