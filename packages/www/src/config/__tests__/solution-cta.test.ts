import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import en from "../../i18n/translations/en.json";
import {
  CATEGORY_CONTACT_MAP,
  opensCheckout,
  SOLUTION_PAGES,
  SOLUTION_TRIAL_HREF,
  solutionBottomCtaHrefs,
} from "../solution-pages";

const read = (rel: string): string =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

type Content = { bottomCta?: { primaryCta?: string } };
const solutionContent = (en as unknown as { pages: { solutionPages: unknown } })
  .pages.solutionPages as Record<string, Content>;

const trialPages = Object.entries(SOLUTION_PAGES).filter(([, config]) => {
  const primary =
    solutionContent[config.contentKey]?.bottomCta?.primaryCta ?? "";
  return config.sections.includes("bottomCta") && /trial/i.test(primary);
});

describe("solution bottom CTA", () => {
  it("covers the pages whose primary label promises a trial", () => {
    expect(trialPages.length).toBeGreaterThan(0);
  });

  it.each(trialPages.map(([slug, config]) => [slug, config] as const))(
    "%s resolves its trial primary to the checkout intent",
    (_slug, config) => {
      expect(solutionBottomCtaHrefs(config).primary).toMatch(
        /^\/account\/\?checkout=/,
      );
    },
  );

  it("wires the bottom CTA href through solutionBottomCtaHrefs in SolutionPage.astro", () => {
    const page = read("../../components/solution-pages/SolutionPage.astro");
    expect(page).toMatch(
      /const bottomHrefs = solutionBottomCtaHrefs\(config\)/,
    );
    expect(page).toMatch(/<SPBottomCta[^>]*ctaHref=\{bottomHrefs\.primary\}/);
  });

  it.each(Object.entries(CATEGORY_CONTACT_MAP))(
    "category %s keeps a contact route as secondary",
    (category, href) => {
      expect(href).toMatch(/^\/contact\?interest=/);
      const hrefs = solutionBottomCtaHrefs({
        category: category as keyof typeof CATEGORY_CONTACT_MAP,
      });
      expect(hrefs.secondary).toBe(href);
    },
  );

  it("has a shared secondary label in English", () => {
    expect(
      (en as unknown as { solutions: { bottomCta: { secondary: string } } })
        .solutions.bottomCta.secondary,
    ).toBe("Talk to us");
  });

  it("hands the page primary to SPBottomCta from solutionBottomCtaHrefs", () => {
    const page = read("../../components/solution-pages/SolutionPage.astro");
    expect(page).toMatch(
      /const bottomHrefs = solutionBottomCtaHrefs\(config\)/,
    );
    expect(page).toMatch(/<SPBottomCta[^>]*ctaHref=\{bottomHrefs\.primary\}/);
  });

  it("fires checkout_start only for a primary that opens the checkout", () => {
    expect(opensCheckout(SOLUTION_TRIAL_HREF)).toBe(true);
    expect(opensCheckout("/contact?interest=data-security")).toBe(false);
    expect(opensCheckout("/pricing")).toBe(false);
    const cta = read("../../components/solution-pages/SPBottomCta.astro");
    expect(cta).toMatch(/const isTrial = opensCheckout\(ctaHref\)/);
    expect(cta).toMatch(
      /isTrial \? \(\s*<AccountLink[^>]*trackEvent="checkout_start"/,
    );
  });
});
