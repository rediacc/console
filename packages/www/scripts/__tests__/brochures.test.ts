import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  type Block,
  type Brochure,
  brochureNames,
  inline,
  readBrochure,
  readPdf,
  renderHtml,
  sourceStamp,
} from '../lib/brochure-render.js';
import { pdfFindings, statements, textFindings } from '../lib/brochure-rules.js';

const SOURCE = {
  id: 'law',
  title: 'A law',
  publisher: 'A state',
  year: '2020',
  url: 'https://example.com/law',
  read: '2026-12-25',
};

function brochure(blocks: Block[], more: Partial<Brochure> = {}): Brochure {
  return {
    title: 'A title',
    subtitle: 'A subtitle',
    audience: 'For readers',
    date: '2026-12-25',
    language: 'en',
    cover: { heading: 'In short', points: ['A law says so. [^law]'] },
    pages: [{ title: 'A page', blocks: [...blocks, { type: 'sources' }] }],
    sources: [SOURCE],
    facts: [],
    ...more,
  };
}

const judge = (text: string, more: Partial<Brochure> = {}): string[] =>
  textFindings('topic-cto', brochure([{ type: 'text', text: [text] }], more));

describe('the rules for brochures', () => {
  it('accepts a plain text', () => {
    expect(judge('Ask who has the key.')).toEqual([]);
  });

  it('wants a source mark in the sentence of the number, not in the one beside it', () => {
    expect(judge('It took 90 days. [^law]')).toEqual([]);
    expect(judge('It took 90 days. A law says so. [^law]')).toHaveLength(1);
    expect(judge('Most companies pay.')).toHaveLength(1);
  });

  it('judges a row of a table and a number card as one statement', () => {
    const table = (cell: string): Block => ({
      type: 'table',
      caption: 'Laws',
      head: ['Text', 'Meaning'],
      rows: [['Article 32', cell]],
    });
    expect(textFindings('topic-cto', brochure([table('Protect data. [^law]')]))).toEqual([]);
    expect(textFindings('topic-cto', brochure([table('Protect data.')]))).toHaveLength(1);
  });

  it('accepts a product fact only while its place still says it', () => {
    const fact = (quote: string) => ({
      facts: [
        { text: '30 days', place: 'packages/www/src/content/docs/en/leaving-rediacc.md', quote },
      ],
    });
    const text = 'You can download them for 30 days.';
    expect(judge(text, fact('Restore and download work for 30 days'))).toEqual([]);
    expect(judge(text, fact('Nobody wrote these 30 words'))).toHaveLength(1);
    expect(judge(text, fact('Restore and download work'))).toHaveLength(1);
    expect(judge('No number.', fact('Restore and download work for 30 days'))).toHaveLength(1);
  });

  it('fills every shared address from the registry, so no reader sees its name', () => {
    for (const name of brochureNames()) expect(renderHtml(readBrochure(name))).not.toMatch(/WK_/);
  });

  it('wants every source used, every mark known, and the source complete', () => {
    expect(judge('Text.', { sources: [SOURCE, { ...SOURCE, id: 'spare' }] })).toHaveLength(1);
    expect(judge('Text. [^nobody]')).toHaveLength(1);
    expect(judge('Text.', { sources: [{ ...SOURCE, read: 'today' }] })).toHaveLength(1);
  });

  it.each([
    'This is zero-knowledge.',
    'Rediacc never sees it.',
    'It cannot be reached.',
    'You are compliant.',
    'We are certified.',
    'We guarantee it.',
    'This fulfils Schrems II.',
    'Better than Veeam.',
    'A dash \u2014 here.',
  ])('refuses "%s"', (text) => {
    expect(judge(text).length).toBeGreaterThan(0);
  });

  it('checks every rdc command with its options', () => {
    const commands = (...lines: string[]): string[] =>
      textFindings('topic-cto', brochure([{ type: 'commands', lines }]));
    expect(commands('rdc repo create my-app -m server-1 \\', '  --size 10G')).toEqual([]);
    expect(commands('rdc keygen production')).not.toEqual([]);
    expect(commands('rdc repo create my-app --encrypt')).toHaveLength(1);
    expect(commands('rdc repo create')).toHaveLength(1);
    expect(judge('Use `rdc repo create` for this.')).toEqual([]);
    expect(judge('Use `rdc repo invent` for this.')).toHaveLength(1);
  });

  it('holds the number of pages', () => {
    const pages = (n: number): Partial<Brochure> => ({
      pages: [
        ...Array.from({ length: n - 2 }, () => ({ title: 'A page', blocks: [] })),
        { title: 'Last', blocks: [{ type: 'sources' as const }] },
      ],
    });
    expect(textFindings('topic-exec', brochure([], pages(4)))).toEqual([]);
    expect(textFindings('topic-exec', brochure([], pages(5)))).toHaveLength(1);
    expect(textFindings('topic-cto', brochure([], pages(6)))).toEqual([]);
    expect(textFindings('topic-cto', brochure([], pages(7)))).toHaveLength(1);
  });

  it('knows a PDF of another text', () => {
    const b = brochure([]);
    expect(pdfFindings('topic-cto', b, { stamp: sourceStamp(b), pages: 2 })).toEqual([]);
    expect(pdfFindings('topic-cto', b, { stamp: 'old', pages: 2 })).toHaveLength(1);
    expect(pdfFindings('topic-cto', b, { stamp: sourceStamp(b), pages: 3 })).toHaveLength(1);
    expect(pdfFindings('topic-cto', b, null)).toHaveLength(1);
  });
});

describe('the template', () => {
  it('escapes text and leaves code alone', () => {
    expect(inline('a < b `x **y**` **z** [^law]', [SOURCE])).toBe(
      'a &lt; b <code>x **y**</code> <span class="bold">z</span><sup><a href="#source-1" aria-label="Source 1">1</a></sup>'
    );
  });

  it('gives every brochure a language, a title and alt texts', () => {
    for (const name of brochureNames()) {
      const html = renderHtml(readBrochure(name));
      expect(html).toContain('<html lang="en">');
      expect(html).toContain(`<title>${readBrochure(name).title}</title>`);
      for (const [svg] of html.matchAll(/<svg [^>]*>/g))
        expect(svg).toMatch(/aria-hidden="true"|aria-label="[^"]{20,}"/);
    }
  });

  it('keeps a source mark with its sentence', () => {
    expect(statements(brochure([{ type: 'text', text: ['One 1. [^law] Two.'] }]))).toContain(
      'One 1. [^law]'
    );
  });
});

describe('the website that offers the brochures', () => {
  const folder = new URL('../../src/i18n/translations/', import.meta.url);
  const languages = fs.readdirSync(folder).filter((f) => /^[a-z]{2}(-[A-Z][a-z]+)?\.json$/.test(f));
  const pagesOf = (kind: string): number[] => [
    ...new Set(
      brochureNames()
        .filter((n) => n.endsWith(kind))
        .map((n) => readPdf(n)?.pages ?? 0)
    ),
  ];

  it('names the number of pages that the PDFs have, in every language', () => {
    const [long, ...otherLong] = pagesOf('-cto');
    const [short, ...otherShort] = pagesOf('-exec');
    expect([otherLong, otherShort]).toEqual([[], []]);
    expect(languages.length).toBeGreaterThan(1);
    for (const file of languages) {
      const { pages } = JSON.parse(fs.readFileSync(new URL(file, folder), 'utf8'));
      const briefs = Object.values(pages.resourcesBrief) as {
        hero: { eyebrow: string };
        toc: { intro: string };
        faq: { items: { a: string }[] };
      }[];
      expect(briefs, file).toHaveLength(6);
      const digits = (text: string) => (text.replace('A4', '').match(/\d+/g) ?? []).map(Number);
      for (const b of briefs) {
        expect(digits(b.hero.eyebrow), file).toEqual([long]);
        expect(digits(b.toc.intro), file).toEqual([long]);
        expect(digits(b.faq.items[1].a), file).toEqual([short]);
      }
      expect(digits(pages.solutionPages.leadMagnetButton.description), file).toEqual([long]);
      expect(digits(pages.solutionPages.downloadShort.description), file).toEqual([short]);
    }
  });
});
