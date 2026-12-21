/**
 * The plan table's row labels, the merged runs and strips of the fold, the AI models tip, the
 * annual saving and the plan-ending windows.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { subset } from '@rediacc/locales';
import { CREDIT_USD } from '@rediacc/shared/ai-credits';
import { planDisplayName } from '@rediacc/shared/subscription';
import {
  FREE_PROFESSIONAL_LIMITS,
  FREE_PROFESSIONAL_MACHINES_AT_ONCE,
  FREE_PROFESSIONAL_SPECIAL_USER_CAP,
  PLAN_CAPS,
  PLAN_FLOATING_LICENCES,
  PLAN_LIMITS,
} from '@rediacc/shared/subscription/constants';
import { describe, expect, it } from 'vitest';
import { annualSavingsPercent, buildPlans, pricedPlans } from '../../pricing-plans';
import {
  COLUMN_DEFS,
  creditsPerUsd,
  FOLD_COLUMNS,
  freeProfessionalFacts,
  MAIN_COLUMNS,
  MAIN_ROWS,
  SERVICE_TERMS,
  workedExample,
} from '../plan-table';
import { FOLD_SECTIONS, mergeRun } from '../plan-table-facts';
import {
  formattersFor,
  mergeBand,
  renderCell,
  rowLabel,
  type Translate,
} from '../plan-table-render';
import { BARE_ZERO_OR_DASH, en, GIB, lines, t, words } from '../plan-table-test-kit';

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
  it('lists servers, GPU, backup storage, AI key and identity provider in one section', () => {
    expect([...FOLD_SECTIONS.byo].sort((a, b) => a.localeCompare(b))).toEqual([
      'byoAiKey',
      'byoBackup',
      'byoGpu',
      'byoServers',
      'orgSso',
    ]);
    expect(FOLD_COLUMNS.map((col) => renderCell('byoServers', col, t, en).type)).toEqual(
      Array(6).fill('yes')
    );
    expect(FOLD_COLUMNS.map((col) => renderCell('byoGpu', col, t, en).type)).toEqual(
      Array(6).fill('yes')
    );
    expect(words('byoBackup', 'free')).toBe('Local storage only');
    expect(words('byoBackup', 'community')).toBe('Any S3-compatible bucket');
    expect(lines('byoAiKey', 'free')).toEqual(['Local rdc and MCP']);
    for (const col of FOLD_COLUMNS.filter((c) => c !== 'free')) {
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

describe('merged runs in the fold', () => {
  const fullRows = ['byoServers', 'byoGpu'] as const;
  const tailRows = ['byoAiKey', 'byoBackup', 'checkpoints'] as const;

  it('never merges a row where every plan has the same fact: each cell shows its own check', () => {
    for (const row of fullRows) {
      expect(mergeRun(row, FOLD_COLUMNS), row).toBeNull();
      expect(mergeBand(row, FOLD_COLUMNS, t, en), row).toBeNull();
      for (const col of FOLD_COLUMNS) expect(words(row, col), col).toBe('Included');
    }
  });

  it('merges every column but No account where those agree, and shows the value only', () => {
    for (const row of tailRows) {
      expect(mergeRun(row, FOLD_COLUMNS), row).toEqual({ from: 1, span: 5 });
      const band = mergeBand(row, FOLD_COLUMNS, t, en);
      expect(band?.mark, row).toBe(false);
      expect(band?.label, row).toBe(words(row, 'community'));
    }
  });

  it('never merges a staircase row, and the six visible rows never merge', () => {
    // Snapshots kept, the lapse terms, the console size, backup storage, machines, hosted agents.
    for (const row of [
      'retention',
      'grace',
      'console',
      'backupStorage',
      'machines',
      'agents',
    ] as const) {
      expect(mergeRun(row, FOLD_COLUMNS), row).toBeNull();
    }
    for (const row of MAIN_ROWS) {
      expect(mergeRun(row, FOLD_COLUMNS), row).toBeNull();
      expect(mergeRun(row, MAIN_COLUMNS), row).toBeNull();
    }
  });

  it('merges exactly the three tail rows of the fold (own AI key, backup storage, checkpoints)', () => {
    const merged = Object.values(FOLD_SECTIONS)
      .flat()
      .filter((row) => mergeRun(row, FOLD_COLUMNS) !== null);
    expect([...merged].sort((a, b) => a.localeCompare(b))).toEqual(
      [...tailRows].sort((a, b) => a.localeCompare(b))
    );
  });

  it('gives every cell in a run the same non-empty words', () => {
    for (const row of Object.values(FOLD_SECTIONS).flat()) {
      const run = mergeRun(row, FOLD_COLUMNS);
      if (!run) continue;
      const texts = FOLD_COLUMNS.slice(run.from, run.from + run.span).map((col) => words(row, col));
      expect(texts[0], row).not.toMatch(BARE_ZERO_OR_DASH);
      expect(new Set(texts).size, row).toBe(1);
    }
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
      machines: FREE_PROFESSIONAL_MACHINES_AT_ONCE,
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

describe('the annual saving (operator decision 2026-12-17)', () => {
  it('is one whole percent from PLAN_PRICING: the smallest saving among the priced plans', () => {
    const savings = pricedPlans(buildPlans()).map((p) => (1 - p.annual / (p.monthly * 12)) * 100);
    expect(savings.length).toBeGreaterThan(1);
    expect(annualSavingsPercent()).toBe(Math.round(Math.min(...savings)));
    expect(annualSavingsPercent()).toBe(13);
  });

  it('the toggle badge and the billing FAQ read it, and no one recomputes it from the markup', () => {
    const read = (rel: string) =>
      readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
    const toggle = read('../../BillingToggle.astro');
    expect(toggle).toContain('annualSavingsPercent()');
    expect(toggle).not.toContain('MONTHLY_BILLING_MARKUP');
    expect(read('../../../pages/[lang]/pricing.astro')).toContain(
      'percent: annualSavingsPercent(allPlans)'
    );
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

  it('soft landing and the repository license tail', () => {
    expect(
      existsSync(servicePath),
      `private/account is not checked out: ${servicePath} is missing (git submodule update --init private/account)`
    ).toBe(true);
    const service = readFileSync(servicePath, 'utf8');
    expect(service).toContain(`SOFT_LANDING_DAYS = ${SERVICE_TERMS.lapse.softLandingDays};`);
    expect(service).toContain(`+ ${SERVICE_TERMS.lapse.repoLicenseAfterEndDays} * day;`);
  });
});
