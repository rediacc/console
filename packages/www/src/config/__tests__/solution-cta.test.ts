import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '../../i18n/translations/en.json';
import { ACCOUNT_PATH } from '../constants';
import {
  CATEGORY_CONTACT_MAP,
  opensAccountSignup,
  SOLUTION_PAGES,
  SOLUTION_SIGNUP_HREF,
  solutionBottomCtaHrefs,
} from '../solution-pages';

const read = (rel: string): string =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

type Content = { bottomCta?: { primaryCta?: string } };
const signupPages = Object.entries(SOLUTION_PAGES).filter(([, config]) =>
  config.sections.includes('bottomCta')
);

const collectPrimaries = (group: Record<string, Content>): string[] =>
  Object.values(group).flatMap((c) => (c.bottomCta?.primaryCta ? [c.bottomCta.primaryCta] : []));

describe('solution bottom CTA', () => {
  it('covers the pages that render a bottom CTA', () => {
    expect(signupPages.length).toBeGreaterThan(0);
  });

  it.each(signupPages.map(([slug, config]) => [slug, config] as const))(
    '%s resolves its primary to the free Community sign-up, not a checkout',
    (_slug, config) => {
      const { primary } = solutionBottomCtaHrefs(config);
      expect(primary).toBe(ACCOUNT_PATH);
      expect(primary).not.toContain('checkout=');
    }
  );

  it('offers a free account, never a trial, in every solution and persona bottom CTA label', () => {
    const pages = (en as unknown as { pages: Record<string, Record<string, Content>> }).pages;
    const labels = [
      ...collectPrimaries(pages.solutionPages),
      ...collectPrimaries(pages.personaPages),
    ];
    expect(labels.length).toBeGreaterThan(20);
    for (const label of labels) {
      expect(label).not.toMatch(/trial/i);
    }
  });

  it('wires the bottom CTA href through solutionBottomCtaHrefs in SolutionPage.astro', () => {
    const page = read('../../components/solution-pages/SolutionPage.astro');
    expect(page).toMatch(/const bottomHrefs = solutionBottomCtaHrefs\(config\)/);
    expect(page).toMatch(/<SPBottomCta[^>]*ctaHref=\{bottomHrefs\.primary\}/);
  });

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
    expect(
      (en as unknown as { solutions: { bottomCta: { secondary: string } } }).solutions.bottomCta
        .secondary
    ).toBe('Talk to us');
  });

  it('hands the page primary to SPBottomCta from solutionBottomCtaHrefs', () => {
    const page = read('../../components/solution-pages/SolutionPage.astro');
    expect(page).toMatch(/const bottomHrefs = solutionBottomCtaHrefs\(config\)/);
    expect(page).toMatch(/<SPBottomCta[^>]*ctaHref=\{bottomHrefs\.primary\}/);
  });

  it('tracks cta_click only for a primary that opens the account sign-up', () => {
    expect(opensAccountSignup(SOLUTION_SIGNUP_HREF)).toBe(true);
    expect(opensAccountSignup('/contact?interest=data-security')).toBe(false);
    expect(opensAccountSignup('/pricing')).toBe(false);
    const cta = read('../../components/solution-pages/SPBottomCta.astro');
    expect(cta).toMatch(/const isSignup = opensAccountSignup\(ctaHref\)/);
    expect(cta).toMatch(/isSignup \? \(\s*<AccountLink[^>]*trackEvent="cta_click"/);
  });
});
