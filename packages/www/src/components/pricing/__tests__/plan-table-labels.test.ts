/**
 * The plan table's row labels, the bring-your-own and access rows, the machine rule, the strips of the fold,
 * the AI models tip, the annual saving and the plan-ending windows.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { subset } from '@rediacc/locales';
import { CREDIT_USD } from '@rediacc/shared/ai-credits';
import { planDisplayName } from '@rediacc/shared/subscription';
import {
  FREE_ACCOUNT_MACHINES,
  FREE_MONTHS_A_YEAR,
  FREE_PROFESSIONAL_LIMITS,
  FREE_PROFESSIONAL_MACHINES,
  FREE_PROFESSIONAL_SPECIAL_USER_CAP,
  MACHINES_PER_LICENSE,
  NEW_MACHINE_FREE_DAYS,
  NEW_MACHINES_AT_ONCE_MAX,
  PLAN_CAPS,
  PLAN_FLOATING_LICENCES,
  PLAN_LIMITS,
} from '@rediacc/shared/subscription/constants';
import { describe, expect, it } from 'vitest';
import enCatalog from '../../../i18n/translations/en.json';
import { buildPlans, pricedPlans } from '../../pricing-plans';
import {
  COLUMN_DEFS,
  creditsPerUsd,
  FOLD_COLUMNS,
  freeProfessionalFacts,
  machineRuleParams,
  SELF_SERVE_MACHINES,
  SERVICE_TERMS,
  workedExample,
} from '../plan-table';
import { FOLD_SECTIONS } from '../plan-table-facts';
import { formattersFor, rowLabel, type Translate } from '../plan-table-render';
import { en, GIB, lines, words } from '../plan-table-test-kit';

describe('row labels', () => {
  it('gives Repositories and Largest repository a visible example, and Repositories a picture caption', () => {
    const tt: Translate = (key) => key;
    const repos = rowLabel('repositories', tt, en);
    expect(repos.example).toBe('pages.pricing.table.rows.repositories.example');
    expect(repos.caption).toBe('pages.pricing.table.rows.repositories.caption');
    expect(rowLabel('repoSize', tt, en).example).toBe('pages.pricing.table.rows.repoSize.example');
    expect(rowLabel('users', tt, en).example).toBeUndefined();
  });
});

describe('bring your own', () => {
  it('lists the backup storage and AI key rows; servers and GPU, the same on every plan, are said once under the table', () => {
    expect([...FOLD_SECTIONS.byo].sort((a, b) => a.localeCompare(b))).toEqual([
      'byoAiKey',
      'byoBackup',
    ]);
    expect(words('byoBackup', 'free')).toBe('Local storage only');
    expect(words('byoBackup', 'community')).toBe('Any S3-compatible bucket');
    // Without the hosted console the key works on the user's own computer only.
    expect(lines('byoAiKey', 'free')).toEqual(['Local rdc and MCP']);
    expect(lines('byoAiKey', 'community')).toEqual(['Local rdc and MCP']);
    for (const col of FOLD_COLUMNS.filter((c) => c !== 'free' && c !== 'community')) {
      expect(lines('byoAiKey', col), col).toEqual(['Console, AI agents, local rdc and MCP']);
    }
    // "Never metered" and "no Rediacc charge" are said once, in the section note and the tips.
    for (const row of FOLD_SECTIONS.byo) {
      for (const col of FOLD_COLUMNS) {
        expect(words(row, col), `${row}/${col}`).not.toMatch(/metered|charge/i);
      }
    }
  });
});

describe('rows that say something', () => {
  it('has no row for the storage of forensic records, which is planned', () => {
    expect(Object.values(FOLD_SECTIONS).flat()).not.toContain('forensics');
  });

  it('keeps no fold row where every plan reads the same (an all-tick or all-dash row says nothing)', () => {
    for (const row of Object.values(FOLD_SECTIONS).flat()) {
      const texts = new Set(FOLD_COLUMNS.map((col) => words(row, col)));
      expect(texts.size, row).toBeGreaterThan(1);
    }
  });

  it('puts signing in with the identity provider beside requiring it for everyone (Sign-in and access)', () => {
    // Sign-in with an own identity provider is planned, so the table has no row for it.
    expect(FOLD_SECTIONS.access).not.toContain('orgSso');
    expect(FOLD_SECTIONS.access).not.toContain('domainsJit');
    // Nobody can turn on a sign-in for everyone or a directory sync yet, so the table has no row for it.
    expect(Object.values(FOLD_SECTIONS).flat()).not.toContain('ssoDirectory');
    expect(FOLD_SECTIONS.byo).not.toContain('orgSso');
  });
});

describe('the machine rule', () => {
  it('the machines row reads the constants: the free plans their own number, a paid plan a number per license', () => {
    expect(words('machines', 'community')).toBe(String(FREE_ACCOUNT_MACHINES));
    expect(words('machines', 'professionalFree')).toBe(String(FREE_PROFESSIONAL_MACHINES));
    for (const col of ['professional', 'business', 'enterprise'] as const) {
      expect(words('machines', col), col).toBe(`${MACHINES_PER_LICENSE} per license`);
    }
    // The operator's figures (2026-12-23).
    expect([words('machines', 'community'), words('machines', 'professionalFree')]).toEqual([
      '2',
      '3',
    ]);
    expect(SELF_SERVE_MACHINES).toBe(195);
  });

  it('every text that says a new machine is free stands with its limits, and no text types a figure', () => {
    const { machinesBand, faq } = enCatalog.pages.pricing;
    const counted = faq.items.find((item) => item.id === 'machines')?.answer ?? '';
    for (const text of [machinesBand.body, counted]) {
      expect(text).toContain('free for its first {{newDays}} days');
      expect(text).toContain('{{newMax}}');
    }
    expect(machinesBand.over).toContain('From the day after, a machine counts.');
    expect(machineRuleParams(String)).toMatchObject({
      perLicense: String(MACHINES_PER_LICENSE),
      newDays: String(NEW_MACHINE_FREE_DAYS),
      newMax: String(NEW_MACHINES_AT_ONCE_MAX),
    });
  });

  it('restoring your own data is never said to wait', () => {
    const { machinesBand, faq, trustSection } = enCatalog.pages.pricing;
    const limit = faq.items.find((item) => item.id === 'limit')?.answer ?? '';
    expect(machinesBand.over).toContain('Restoring your own data always works.');
    expect(limit).toContain('Restoring your own data always works');
    expect(trustSection.points[4].body).toContain('restoring your own data works');
  });
});

describe('repository ownership protection (PLAN-free-tier-org-binding.md R16)', () => {
  const OWNED =
    'Stays with your organization: no free account can take it over, and a paid one only as your security level allows.';

  it('sits with the security rows and says the same on every plan with an organization', () => {
    expect(FOLD_SECTIONS.access).toContain('repoOwnership');
    expect(words('repoOwnership', 'free')).toBe('Not applicable');
    for (const col of FOLD_COLUMNS.filter((c) => c !== 'free')) {
      expect(words('repoOwnership', col), col).toBe(OWNED);
    }
  });

  it('fills the objection windows of Standard and Hardened from SERVICE_TERMS (R15)', () => {
    let seen: Record<string, string | number> = {};
    const capture: Translate = (_key, params = {}) => {
      seen = params;
      return '';
    };
    rowLabel('repoOwnership', capture, en);
    expect(seen).toEqual({
      standardDays: String(SERVICE_TERMS.repositoryTakeover.standardObjectDays),
      hardenedDays: String(SERVICE_TERMS.repositoryTakeover.hardenedObjectDays),
    });
    expect(SERVICE_TERMS.repositoryTakeover).toEqual({
      standardObjectDays: 7,
      hardenedObjectDays: 30,
    });
  });

  it('states every level and the approval fallback in the English tip, with the windows as placeholders', () => {
    const tip = enCatalog.pages.pricing.table.rows.repoOwnership.tip as string;
    for (const part of [
      'first licensed it',
      'another free account cannot take it over',
      'Standard: proof of the repository',
      '{{standardDays}} days',
      'Hardened: the same, with {{hardenedDays}} days',
      'Strict: owner or support approval only',
      'no proof on record always needs owner or support approval',
      'Every move is logged',
      'security contact',
    ]) {
      expect(tip, part).toContain(part);
    }
    expect(tip).not.toMatch(/\d/);
    expect(enCatalog.pages.pricing.table.values.repoOwnership).toBe(OWNED);
  });
});

describe('the worked example and the strips', () => {
  it('multiplies the most self-serve Professional licences by the per-licence caps', () => {
    const max = PLAN_FLOATING_LICENCES.PROFESSIONAL.max ?? 0;
    expect(workedExample()).toEqual({
      licenses: max,
      repositories: (PLAN_CAPS.PROFESSIONAL.maxRepositories ?? 0) * max,
      setups: PLAN_LIMITS.PROFESSIONAL.maxRepoLicenseIssuancesPerMonth * max,
    });
    // The operator's example: 5 licenses = 500 repositories, 10,000 setups a month.
    expect(workedExample()).toEqual({
      licenses: 5,
      repositories: 500,
      setups: 10000,
    });
  });

  it('states the free Professional limits from FREE_PROFESSIONAL_LIMITS', () => {
    expect(freeProfessionalFacts()).toEqual({
      machines: FREE_PROFESSIONAL_MACHINES,
      users: FREE_PROFESSIONAL_LIMITS.maxUsers,
      specialUsers: FREE_PROFESSIONAL_SPECIAL_USER_CAP,
      repositories: FREE_PROFESSIONAL_LIMITS.maxRepositories,
      setups: FREE_PROFESSIONAL_LIMITS.maxRepoLicenseIssuancesPerMonth,
      storageGb: FREE_PROFESSIONAL_LIMITS.storageQuotaBytes / GIB,
    });
  });
});

describe('the column names', () => {
  // The page reads localized names from the catalog; the English ones must be the shared public names.
  it('match planDisplayName in the English catalog', () => {
    const en = JSON.parse(
      readFileSync(
        fileURLToPath(new URL('../../../i18n/translations/en.json', import.meta.url)),
        'utf8'
      )
    ).pages.pricing.plans;
    const shown = {
      free: en.free.short,
      community: en.community.short,
      professionalFree: en.professionalFree.name,
      professional: en.professional.name,
      business: en.business.name,
      enterprise: en.enterprise.name,
    };
    const short = new Set(['free', 'community']);
    for (const col of FOLD_COLUMNS) {
      const { code, basis } = COLUMN_DEFS[col];
      expect(shown[col], col).toBe(planDisplayName(code, basis, { short: short.has(col) }));
    }
    expect(en.professionalFree.short).toBe(
      planDisplayName('PROFESSIONAL', 'free-eligible', { short: true })
    );
    expect(en.free.name).toBe(planDisplayName('FREE'));
    expect(en.community.name).toBe(planDisplayName('COMMUNITY'));
  });
});

describe('the AI models tip (operator decision 2026-12-17)', () => {
  // The tip once read "1 credit = 0 USD": f.number rounds CREDIT_USD (a tenth of a cent) to two decimals.
  const tipParams = (lang: string) => {
    let seen: Record<string, string | number> = {};
    const capture: Translate = (_key, params = {}) => {
      seen = params;
      return '';
    };
    rowLabel('ai', capture, formattersFor(lang));
    return seen;
  };

  it('states whole credits per dollar, derived from CREDIT_USD', () => {
    expect(creditsPerUsd()).toBe(Math.round(1 / CREDIT_USD));
    expect(creditsPerUsd()).toBeGreaterThan(1);
    const params = tipParams('en');
    expect(params.credits).toBe(new Intl.NumberFormat('en-US').format(1 / CREDIT_USD));
    expect(params.usd).toBe('1');
    expect(`${params.credits} credits = ${params.usd} USD`).toBe('1,000 credits = 1 USD');
  });

  it('formats the credit count for the locale and never prints a zero rate', () => {
    expect(tipParams('de').credits).toBe(new Intl.NumberFormat('de').format(creditsPerUsd()));
    for (const lang of subset('plan-table-tip', ['en', 'de', 'fr', 'tr', 'ja', 'ar'])) {
      const { credits, usd } = tipParams(lang);
      expect(String(usd), lang).not.toMatch(/^0([.,]0*)?$/);
      expect(String(credits), lang).not.toMatch(/^0([.,]0*)?$/);
    }
  });
});

describe('the free months of a year (operator ruling 2026-12-24)', () => {
  it('are what every sold plan gives', () => {
    const plans = pricedPlans(buildPlans());
    expect(plans.length).toBeGreaterThan(1);
    for (const { monthly, annual } of plans) {
      expect(12 - annual / monthly).toBe(FREE_MONTHS_A_YEAR);
    }
  });

  it("every paid column's yearly line and the billing FAQ read them", () => {
    const read = (rel: string) =>
      readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
    expect(read('../PricingPlanTable.astro')).toContain('freeMonths: FREE_MONTHS_A_YEAR');
    expect(read('../pricing-faq.ts')).toContain('freeMonths: fmt.number(FREE_MONTHS_A_YEAR)');
  });
});

describe('the plan-ending windows mirror the account server', () => {
  // private/account is a submodule that every lane checks out; a missing one fails here instead of skipping.
  const servicePath = fileURLToPath(
    new URL(
      '../../../../../../private/account/src/services/subscription.service.ts',
      import.meta.url
    )
  );

  it('the repository license tail', () => {
    expect(
      existsSync(servicePath),
      `private/account is not checked out: ${servicePath} is missing (git submodule update --init private/account)`
    ).toBe(true);
    const service = readFileSync(servicePath, 'utf8');
    expect(service).toContain(`+ ${SERVICE_TERMS.lapse.repoLicenseAfterEndDays} * day;`);
  });
});
