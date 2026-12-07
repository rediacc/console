import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SITE_LOCALES } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';

const read = (rel: string) =>
  fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf-8');
const { cards } = JSON.parse(read('../../../ai-knowledge/generated/command-cards.generated.json'));
const cardCount = Object.keys(cards).length;

describe('committed cli-application pages carry every command card (R60)', () => {
  it('has cards to render', () => {
    expect(cardCount).toBeGreaterThan(0);
  });
  for (const lang of SITE_LOCALES) {
    it(`${lang}: one anchored card section per card`, () => {
      const page = read(`../../src/content/docs/${lang}/cli-application.md`);
      const anchors = page.match(/<a id="cli-local-[a-z0-9-]+-card"><\/a>/g) ?? [];
      expect(anchors.length).toBe(cardCount);
    });
  }
});
