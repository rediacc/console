/**
 * The services an Enterprise order includes at no charge: read against the price list and the real estimate.
 */
import { existsSync, readFileSync } from 'node:fs';
import { NON_ENGLISH_LOCALES } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../../../../../private/account/src/pricing/catalog.default';
import { resolvePlan } from '../../../../../../private/account/src/pricing/plan-resolver';
import { toPublicCatalog } from '../../../../../../private/account/src/pricing/public-catalog';
import { extraLine, extrasFor, FREE_EXTRAS } from '../enterprise-extras';

const at = (floatingLicences: number) => {
  const { estimate } = resolvePlan(
    {
      floatingLicences,
      largestMachineCpus: 16,
      users: 20,
      repositories: 40,
      eligibility: { kind: 'organization', staffUnder50: false },
      term: 'y1',
    },
    toPublicCatalog(CATALOG)
  );
  const { included, more } = extrasFor(estimate?.tcv ?? 0);
  return [...included.map((extra) => extra.id), more ? 'more' : 'all'];
};

describe('the services included at no charge', () => {
  it('has the thresholds and list values of the price list', () => {
    const listed: unknown[][] = [];
    for (const [service, type] of Object.entries(CATALOG.services.serviceTypes)) {
      for (const { id, unlockThreshold, price, perPerson } of type.options) {
        if (unlockThreshold !== undefined) {
          listed.push([service, id, unlockThreshold, price, perPerson]);
        }
      }
    }
    const shown = FREE_EXTRAS.map(({ service, option, from, value, perSeat }) => [
      service,
      option,
      from,
      value,
      perSeat,
    ]);
    expect(new Set(shown.map((row) => JSON.stringify(row)))).toEqual(
      new Set(listed.map((row) => JSON.stringify(row)))
    );
    expect(shown).toHaveLength(listed.length);
  });

  it('names what the size reaches; the drills package holds the review', () => {
    expect(at(40)).toEqual(['more']);
    expect(at(55)).toEqual(['more']);
    expect(at(56)).toEqual(['review', 'more']);
    expect(at(120)).toEqual(['review', 'seats', 'more']);
    expect(at(400)).toEqual(['seats', 'drills', 'more']);
    expect(at(800)).toEqual(['seats', 'drills', 'support', 'all']);
  });

  it('says each in the agreed words, 24/7 support without an amount', () => {
    const en = JSON.parse(
      readFileSync(new URL('../../../i18n/translations/en.json', import.meta.url), 'utf8')
    ).pages.pricing.calculator.result.enterprise.free;
    const money = (usd: number) => `$${usd.toLocaleString('en-US')}`;
    expect(FREE_EXTRAS.map((extra) => extraLine(extra, en, money))).toEqual([
      'Included at no charge: Security review, list value $7,499',
      'Included at no charge: Every further seat in public group training, list value $1,000 a seat',
      'Included at no charge: Quarterly test drills, together with the security review, list value $19,999',
      'Included at no charge: 24/7 support',
    ]);
  });

  it('no language types a threshold or a total', () => {
    for (const lang of ['en', ...NON_ENGLISH_LOCALES]) {
      const file = new URL(`../../../i18n/translations/${lang}.json`, import.meta.url);
      const { free } = JSON.parse(readFileSync(file, 'utf8')).pages.pricing.calculator.result
        .enterprise;
      expect(Object.keys(free), lang).toHaveLength(8);
      expect(JSON.stringify(free), lang).not.toMatch(/\d{4}|\d[.,]\d{3}/);
    }
  });

  it('goes when the server says what an order includes', () => {
    const server = new URL(
      '../../../../../../private/account/src/pricing/included-services.ts',
      import.meta.url
    );
    expect(
      existsSync(server),
      'included-services.ts has landed: read `included` from the estimate in PricingCalculator.astro and delete enterprise-extras.ts'
    ).toBe(false);
  });
});
