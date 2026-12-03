import { describe, expect, it } from 'vitest';
import en from '../../i18n/translations/en.json';
import { CATEGORY_CONTACT_MAP, SOLUTION_PAGES, solutionBottomCtaHrefs } from '../solution-pages';

type Content = { bottomCta?: { primaryCta?: string } };
const solutionContent = (en as any).pages.solutionPages as Record<string, Content>;

const trialPages = Object.entries(SOLUTION_PAGES).filter(([, config]) => {
  const primary = solutionContent[config.contentKey]?.bottomCta?.primaryCta ?? '';
  return config.sections.includes('bottomCta') && /trial/i.test(primary);
});

describe('solution bottom CTA', () => {
  it('covers the pages whose primary label promises a trial', () => {
    expect(trialPages.length).toBeGreaterThan(0);
  });

  it.each(trialPages.map(([slug, config]) => [slug, config] as const))(
    '%s resolves its trial primary to the checkout intent',
    (_slug, config) => {
      expect(solutionBottomCtaHrefs(config).primary).toMatch(/^\/account\/\?checkout=/);
    }
  );

  it.each(Object.entries(CATEGORY_CONTACT_MAP))(
    'category %s keeps a contact route as secondary',
    (category, href) => {
      expect(href).toMatch(/^\/contact\?interest=/);
      const hrefs = solutionBottomCtaHrefs({
        category: category as keyof typeof CATEGORY_CONTACT_MAP,
      });
      expect(hrefs.secondary).toBe(href);
    }
  );

  it('has a shared secondary label in English', () => {
    expect((en as any).solutions.bottomCta.secondary).toBe('Talk to us');
  });
});
