import { describe, expect, it } from 'vitest';
import { hasLegalBranch } from '../../i18n/legal-branches';
import type { TranslationCatalog } from '../../i18n/translator';
import { orderedKeys, titleNumber } from '../legal-order';

describe('titleNumber', () => {
  it('reads a section and a subsection number', () => {
    expect(titleNumber('10. Changes')).toEqual([10]);
    expect(titleNumber('2.4 Cookies')).toEqual([2, 4]);
    expect(titleNumber('Introduction')).toBeNull();
    expect(titleNumber(undefined)).toBeNull();
  });
});

describe('orderedKeys', () => {
  it('orders by number, not by key order, and moves unnumbered keys to the end in their original order', () => {
    const entries = {
      z: { title: '10. Last' },
      a: { title: 'No number' },
      m: { title: '2. Second' },
      b: { title: '1. First' },
      c: { title: 'Also none' },
    };
    expect(orderedKeys(entries)).toEqual(['b', 'm', 'z', 'a', 'c']);
  });

  it('puts 2.10 after 2.9', () => {
    expect(orderedKeys({ x: { title: '2.10 Ten' }, y: { title: '2.9 Nine' } })).toEqual(['y', 'x']);
  });

  // Every locale of every legal page, ordered by the English numbering: its own titles then read 1..n, and each section's subsections n.1..n.m, so a stale number in a translation fails here.
  const LOCALES = Object.fromEntries(
    Object.entries(
      import.meta.glob('../../i18n/translations/*.json', { eager: true, import: 'default' })
      // A language without the legal texts shows the English ones.
    ).filter(([, file]) => hasLegalBranch(file as TranslationCatalog, 'pages.termsOfService'))
  );
  const PAGES = [
    'privacyPolicy',
    'cookiePolicy',
    'termsOfService',
    'refundPolicy',
    'telemetryPolicy',
  ] as const;
  /** Parts without a number, which stand after the last numbered section. */
  const UNNUMBERED: Partial<Record<(typeof PAGES)[number], string[]>> = {
    termsOfService: ['consumers', 'withdrawal'],
  };
  type Titled = Record<string, { title: string; subsections?: Record<string, { title: string }> }>;

  it('covers every locale with legal texts', () => {
    expect(Object.keys(LOCALES).length).toBeGreaterThanOrEqual(13);
  });

  const EN = LOCALES['../../i18n/translations/en.json'] as {
    pages: Record<string, { sections: Titled }>;
  };

  function expectNumbered(sections: Titled, enSections: Titled, key: string): void {
    const subs = sections[key].subsections;
    if (!subs) return;
    const sectionNumber = titleNumber(sections[key].title)?.[0];
    const ordered = orderedKeys(subs, enSections[key]?.subsections);
    expect(ordered.map((s) => titleNumber(subs[s].title)?.join('.'))).toEqual(
      ordered.map((_, i) => `${sectionNumber}.${i + 1}`)
    );
  }

  for (const [path, file] of Object.entries(LOCALES)) {
    for (const page of PAGES) {
      it(`orders ${page} in ${path.split('/').pop()}`, () => {
        const sections = (file as typeof EN).pages[page].sections;
        const enSections = EN.pages[page].sections;
        const all = orderedKeys(sections, enSections);
        const plain = UNNUMBERED[page] ?? [];
        const keys = all.slice(0, all.length - plain.length);
        expect(all.slice(keys.length)).toEqual(plain);
        for (const key of plain) expect(titleNumber(sections[key].title)).toBeNull();
        expect(keys.map((k) => titleNumber(sections[k].title)?.[0])).toEqual(
          keys.map((_, i) => i + 1)
        );
        for (const key of keys) expectNumbered(sections, enSections, key);
      });
    }
  }
});
