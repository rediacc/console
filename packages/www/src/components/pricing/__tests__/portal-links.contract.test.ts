/**
 * The contract between the site and the account portal (PLAN-pricing-audience-tabs.md PT12, R11): every portal link
 * the pricing page builds is parsed here with the portal's own parsers, private/account/web/src/lib/
 * application-intent.ts (the free Professional and Startup applications) and upgrade-intent.ts (a plan choice), and
 * must come back as the intent it was built for. A parameter renamed on either side fails this test. private/account
 * is a submodule that every lane checks out, so a missing portal module fails here instead of skipping.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { modeFromPath } from '../../RegionPickerModal';
import {
  FREE_PROFESSIONAL_APPLY_KINDS,
  freeProfessionalApplyHref,
  startupApplyHref,
} from '../free-professional-apply';
import { planUpgradeHref, type UpgradePlan, type UpgradeTerm } from '../plan-upgrade';

const lib = (file: string) =>
  fileURLToPath(new URL(`../../../../../../private/account/web/src/lib/${file}`, import.meta.url));
const APPLICATION = lib('application-intent.ts');
const UPGRADE = lib('upgrade-intent.ts');

// The portal modules are loaded by path, not by a literal specifier: the portal's own imports use its `@/` alias,
// which this package's type check does not resolve (at run time those imports are type-only and drop out).

/** The query of a site link, as the portal's router hands it to the parsers. */
const searchOf = (href: string) => {
  const url = new URL(href, 'https://portal.example');
  expect(url.pathname).toBe('/account/subscription');
  expect(url.hash).toBe('');
  return url.search;
};

describe('application links (application-intent.ts)', () => {
  it('reads the checked-out portal module', () => {
    expect(
      existsSync(APPLICATION),
      `private/account is not checked out: ${APPLICATION} is missing`
    ).toBe(true);
  });

  const load = async () => {
    const mod = (await import(/* @vite-ignore */ APPLICATION)) as {
      applicationIntentFromSearch: unknown;
    };
    return mod.applicationIntentFromSearch as (
      search: string
    ) => { program: string; kind: string | null; code: string | null } | null;
  };

  it('free Professional without a kind', async () => {
    const parse = await load();
    expect(parse(searchOf(freeProfessionalApplyHref()))).toEqual({
      program: 'free-professional',
      kind: null,
      code: null,
    });
  });

  it.each(FREE_PROFESSIONAL_APPLY_KINDS)('free Professional with kind %s', async (kind) => {
    const parse = await load();
    expect(parse(searchOf(freeProfessionalApplyHref(kind)))).toEqual({
      program: 'free-professional',
      kind,
      code: null,
    });
  });

  it('the parameter and program names are the portal constants', async () => {
    const mod = (await import(/* @vite-ignore */ APPLICATION)) as {
      APPLY_PARAM: string;
      APPLY_FREE_PROFESSIONAL: string;
      APPLY_STARTUP: string;
    };
    expect(new URLSearchParams(searchOf(freeProfessionalApplyHref())).get(mod.APPLY_PARAM)).toBe(
      mod.APPLY_FREE_PROFESSIONAL
    );
    expect(new URLSearchParams(searchOf(startupApplyHref())).get(mod.APPLY_PARAM)).toBe(
      mod.APPLY_STARTUP
    );
  });

  it('the Startup programme', async () => {
    const parse = await load();
    expect(parse(searchOf(startupApplyHref()))).toEqual({
      program: 'startup',
      kind: null,
      code: null,
    });
  });
});

describe('upgrade links (upgrade-intent.ts)', () => {
  it('reads the checked-out portal module', () => {
    expect(existsSync(UPGRADE), `private/account is not checked out: ${UPGRADE} is missing`).toBe(
      true
    );
  });

  const load = async () => {
    const mod = (await import(/* @vite-ignore */ UPGRADE)) as { parseUpgradeIntent: unknown };
    return mod.parseUpgradeIntent as (
      search: string
    ) => { plan: string; licences: number; term: string } | null;
  };
  const CODES: Record<UpgradePlan, string> = { professional: 'PROFESSIONAL', business: 'BUSINESS' };
  const cases: [UpgradePlan, number, UpgradeTerm][] = [];
  for (const plan of ['professional', 'business'] as const) {
    for (const licences of [1, 5, 39]) {
      for (const term of ['annual', 'monthly'] as const) cases.push([plan, licences, term]);
    }
  }

  it.each(cases)('%s, %i licenses, %s', async (plan, licences, term) => {
    const parse = await load();
    expect(parse(searchOf(planUpgradeHref(plan, licences, term)))).toEqual({
      plan: CODES[plan],
      licences,
      term,
    });
  });

  it('the term defaults to annual, on both sides', async () => {
    const parse = await load();
    expect(planUpgradeHref('business', 12)).toBe(
      '/account/subscription?upgrade=BUSINESS&licences=12&term=annual'
    );
    expect(parse(searchOf(planUpgradeHref('professional', 3)))).toEqual({
      plan: 'PROFESSIONAL',
      licences: 3,
      term: 'annual',
    });
  });

  it('the parameter names are the portal constants', async () => {
    const mod = (await import(/* @vite-ignore */ UPGRADE)) as {
      UPGRADE_PARAMS: readonly string[];
      UPGRADE_INTENT_PLANS: readonly string[];
      UPGRADE_INTENT_TERMS: readonly string[];
      UPGRADE_MAX_LICENCES: number;
    };
    const params = new URLSearchParams(searchOf(planUpgradeHref('professional', 2, 'monthly')));
    expect([...params.keys()]).toEqual([...mod.UPGRADE_PARAMS]);
    expect(mod.UPGRADE_PARAMS).toEqual(['upgrade', 'licences', 'term']);
    expect(mod.UPGRADE_INTENT_PLANS).toEqual(Object.values(CODES));
    expect(mod.UPGRADE_INTENT_TERMS).toEqual(['annual', 'monthly']);
    // The most licenses the site ever asks for (Business's ceiling) is inside the portal's bounds.
    expect(mod.UPGRADE_MAX_LICENCES).toBeGreaterThanOrEqual(39);
  });
});

describe('the region picker opens in sign-up mode for every plan and application link', () => {
  it('upgrade and apply links sign up; a bare account link signs in', () => {
    for (const href of [
      freeProfessionalApplyHref(),
      freeProfessionalApplyHref('individual'),
      startupApplyHref(),
      planUpgradeHref('professional', 1),
      planUpgradeHref('business', 39, 'monthly'),
    ]) {
      expect(modeFromPath(href), href).toBe('signup');
    }
    expect(modeFromPath('/account/')).toBe('login');
  });
});
