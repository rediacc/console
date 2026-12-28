import { SITE_LOCALES } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';
import { calmHeadings, factsFirst, termsFirst } from '../page-culture';

describe('what differs by language', () => {
  it('moves and calms blocks only where a reader expects it', () => {
    expect(SITE_LOCALES.filter(factsFirst).sort()).toEqual(['de', 'et', 'fi', 'ja', 'zh']);
    expect(SITE_LOCALES.filter(calmHeadings).sort()).toEqual(['da', 'de', 'et', 'fi', 'ja']);
    expect(SITE_LOCALES.filter(termsFirst)).toEqual(['ja']);
  });
});
