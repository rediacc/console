/**
 * The comparison section (#without-rediacc): its words come from the shared list, an old price is not printed, and it is
 * left out in the languages that may not name a competitor. The other pages with a comparison are covered by
 * config/__tests__/comparison-hidden.test.ts.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PLAN_PRICING } from '@rediacc/shared/subscription';
import { describe, expect, it } from 'vitest';
import { HIDE_PRICE_DAYS } from '../../../data/market/age';
import { COMPARISONS, type ComparisonId } from '../../../data/market/comparisons';
import { FACTS } from '../../../data/market/facts';
import { PRICES } from '../../../data/market/prices';
import { COMPARISON_HIDDEN_IN, isComparisonShown } from '../../../data/market/restrictions';
import { comparisonTable } from '../../../data/market/table';
import en from '../../../i18n/translations/en.json';
import { createTranslator } from '../../../i18n/utils';
import { buildPlans } from '../../pricing-plans';
import {
  amountText,
  factWords,
  priceWords,
  providerCheaperWords,
  sourceHref,
} from '../market-words';
import { formattersFor } from '../plan-table-render';

const read = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
const READ_ON = new Date('2026-12-23T12:00:00Z');
const daysLater = (days: number) => new Date(READ_ON.getTime() + days * 86_400_000);
const { t } = createTranslator('en');
const fmt = formattersFor('en');

describe('the tables', () => {
  it.each(Object.keys(COMPARISONS) as ComparisonId[])('%s is filled, and says no once', (id) => {
    const table = comparisonTable(id, READ_ON);
    for (const row of table.rows) {
      expect(row.cells[0].subject).toBe('rediacc');
      expect(row.cells).toHaveLength(table.tools.length + 1);
    }
    const cells = table.rows.flatMap((row) => row.cells);
    for (const words of cells.map(({ fact, source }) => factWords(fact, source, t, fmt)))
      expect(Object.values(words).filter(Boolean).join(' ')).not.toMatch(/^$|market\.|\{\{/);
    expect(table.rows.some((row) => row.cells[0].fact.value === 'no')).toBe(true);
    for (const { lines } of table.prices) expect(lines.length).toBeGreaterThan(0);
    for (const line of table.prices.flatMap(({ lines }) => lines))
      expect(priceWords(line, 'en', t, fmt)).not.toMatch(/market\.|\{\{/);
  });

  it("points to the vendor's page instead of an old price", () => {
    const [{ lines }] = comparisonTable('pricing-provider', daysLater(HIDE_PRICE_DAYS + 1)).prices;
    expect(priceWords(lines[0], 'en', t, fmt)).toBe("See the price on Hetzner's page.");
  });

  it('prints each amount in its own currency', () => {
    expect(amountText(PRICES['hetzner-snapshot'], 'en')).toBe('€0.0143');
    expect(amountText(PRICES['do-snapshot'], 'en')).toBe('$0.06');
    expect(amountText(PRICES['ploi-pro'], 'en')).toBe('€13');
    expect(amountText(PRICES['do-backup-daily'], 'en')).toBe('30%');
  });

  it("puts Rediacc's own pages under the reader's language", () => {
    const own = comparisonTable('pricing-provider', READ_ON).rows[0].cells[0].source;
    expect(sourceHref(own, 'ar')).toBe(`/ar${own.url}`);
  });
});

describe('what it must say', () => {
  it("names Veeam's free edition wherever it names the paid price", () => {
    const [veeam] = comparisonTable('pricing-backup', READ_ON).prices;
    const words = veeam.lines.map((line) => priceWords(line, 'en', t, fmt)).join(' ');
    expect(words).toContain('$1,550');
    expect(words).toContain('free for up to 10 workloads');
  });

  it('names what AWS charges for restoring single files, in the currency of the price', () => {
    const lines = comparisonTable('pricing-provider', READ_ON).prices.flatMap((p) => p.lines);
    const all = [
      ...lines,
      ...comparisonTable('pricing-backup', READ_ON).prices.flatMap((p) => p.lines),
    ];
    const disk = all.find(({ price }) => price.noteAmount !== undefined);
    expect(disk?.price).toBe(PRICES['aws-backup-disk']);
    if (!disk) return;
    expect(priceWords(disk, 'en', t, fmt)).toContain('costs $0.03 per GB');
    const german = createTranslator('de');
    expect(priceWords(disk, 'de', german.t, formattersFor('de'))).toMatch(/0,03\s\$/);
  });

  it('gives the delayed deletion the account server uses', () => {
    // private/account is a submodule every lane checks out (portal-links.contract.test.ts), so a missing file fails.
    const ledger = read('../../../../../../private/account/src/services/backup-ledger.ts');
    const constant = (name: string) => Number(new RegExp(`${name} = (\\d+);`).exec(ledger)?.[1]);
    const fact = FACTS.find((f) => f.tool === 'rediacc' && f.capability === 'locked-backups');
    expect(fact?.params?.days).toBe(constant('BACKUP_IMMUTABLE_DEFAULT_DAYS'));
    expect(fact?.params?.max).toBe(constant('BACKUP_IMMUTABLE_MAX_DAYS'));
  });
});

describe('where others cost less', () => {
  const professional = PLAN_PRICING.PROFESSIONAL.monthlyPriceCents / 100;
  const backupShares = [PRICES['hetzner-backup'], PRICES['do-backup-weekly']];

  it('the page names the two sums at which a backup share of the server price reaches one license', () => {
    for (const { amount } of backupShares) expect(amount).toBe(20);
    const plan = buildPlans().find(({ id }) => id === 'professional');
    const license = { monthly: plan?.monthly ?? 0, annual: plan?.annual ?? 0 };
    const { text, usd } = providerCheaperWords(license, 'en', t, fmt);
    expect(text).toContain('20%');
    expect(text).toContain(`$${license.monthly * 5}`);
    expect(text).toContain('$229');
    // What the script says in another price list: the price of a license there, times the same factor.
    expect(usd?.amounts).toEqual([license.monthly, license.annual]);
    expect(usd?.times?.[0]).toBe(5);
    expect(text).not.toMatch(/\{\{|NaN|Infinity/);
    expect(read('../PricingWithoutRediacc.astro')).toContain('cheaper: providerCheaperWords(');
  });

  it('every Laravel Forge and Ploi plan is below Professional, so the sentence holds', () => {
    const plans = Object.values(PRICES).filter(({ tool }) =>
      ['laravel-forge', 'ploi'].includes(tool)
    );
    expect(plans).toHaveLength(7);
    // Ploi charges in euros: a third off leaves room for any rate of the last twenty years.
    for (const { amount, currency } of plans)
      expect(amount).toBeLessThan(currency === 'USD' ? professional : professional * 0.67);
  });
});

describe('where it is left out', () => {
  const page = read('../../../pages/[lang]/pricing.astro');

  it('is not drawn in Turkish, and every locale on the list has its reason', () => {
    expect(isComparisonShown('tr')).toBe(false);
    expect(isComparisonShown('en')).toBe(true);
    for (const reason of Object.values(COMPARISON_HIDDEN_IN))
      expect(reason?.length).toBeGreaterThan(20);
    expect(page).toContain('{isComparisonShown(lang) && <PricingWithoutRediacc lang={lang} />}');
  });

  it('nothing links to it unconditionally, so no link dangles there', () => {
    expect(page).not.toContain('#without-rediacc"');
    expect(page).not.toContain("'#without-rediacc'");
    expect(JSON.stringify(en.pages.pricing)).not.toContain('#without-rediacc');
  });
});
