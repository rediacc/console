import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SITE_LOCALES } from '@rediacc/locales';
import matter from 'gray-matter';
import { describe, expect, it } from 'vitest';
import { scanHeadings } from '../../src/plugins/heading-anchors.mjs';
import { resolveDocBody } from '../../src/utils/resolve-doc-body.js';

const read = (rel: string) =>
  fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf-8');

/** The page of one language as a reader sees it, slots filled. */
function page(lang: string) {
  const { data, content } = matter(read(`../../src/content/docs/${lang}/cli-application.md`));
  return { data, body: resolveDocBody(content, lang, `${lang}/cli-application`) };
}
const cliTexts = JSON.parse(read('../../../cli/src/i18n/locales/en/cli.json'));
const anchorsOf = (body: string) => body.match(/<a id="[^"]+"><\/a>/g) ?? [];
const linksOf = (body: string) => body.match(/\]\([^)]+\)/g) ?? [];
const tableHeadsOf = (body: string) =>
  new Set(body.split('\n').filter((_, i, all) => /^\|-+\|/.test(all[i + 1] ?? '')));

describe('the command reference in 13 languages: a translated frame around English command texts', () => {
  it('German: title, headings and table heads are German', () => {
    const { data, body } = page('de');
    expect(data.title).toBe('CLI-Anwendung');
    expect(body).toContain('# Rediacc CLI-Referenz\n');
    expect(body).toMatch(/^## \d+\. Repository-Lebenszyklus$/m);
    expect(body).toContain('## Häufige Fehlermeldungen\n');
    const english = tableHeadsOf(page('en').body);
    const german = tableHeadsOf(body);
    expect(german.size).toBe(english.size);
    expect(english.size).toBeGreaterThan(1);
    for (const head of german) expect(english).not.toContain(head);
  });

  it('German: command, option and error texts are the English ones', () => {
    const { body } = page('de');
    expect(body).toContain(cliTexts.commands.repo.up.description);
    expect(body).toContain(`| \`--output\` | ${cliTexts.options.output} |`);
    expect(body).toContain(`| ${cliTexts.errors.authRequired} | Sie müssen sich zuerst anmelden |`);
  });

  it.each(SITE_LOCALES)(
    '%s: no raw slot, and the anchors and links of the English page',
    (lang) => {
      const en = page('en');
      const { data, body } = page(lang);
      expect(`${data.title}${data.description}${body}`).not.toContain('{{t:');
      expect(anchorsOf(body)).toEqual(anchorsOf(en.body));
      expect(linksOf(body)).toEqual(linksOf(en.body));
      const depths = (text: string) => scanHeadings(text).map((h) => h.depth);
      expect(depths(body)).toEqual(depths(en.body));
    }
  );

  it('no text of the page shows a reader a raw {{value}} that rdc would have filled', () => {
    const raw = page('en').body.match(/\{\{\s*\w+\s*\}\}/g) ?? [];
    expect(raw).toEqual([]);
  });

  it('control: the English page has anchors and links to compare', () => {
    const { body } = page('en');
    expect(anchorsOf(body).length).toBeGreaterThan(300);
    expect(linksOf(body).length).toBeGreaterThan(0);
  });

  it('the German search index shows the same mix', () => {
    const index: { page: string; content: string; body?: string }[] = JSON.parse(
      read('../../public/search-index-de.json')
    );
    const entries = index.filter((entry) => entry.page === '/de/docs/cli-application');
    expect(entries.some((e) => /Repository-Lebenszyklus$/.test(e.content))).toBe(true);
    const text = entries.map((e) => e.body ?? '').join('\n');
    expect(text).toContain(cliTexts.commands.repo.fork.description.slice(0, 30));
  });
});
