/**
 * The services an Enterprise order includes at no charge: the words of the page against the price list and the server's
 * own answer.
 */
import { readFileSync } from 'node:fs';
import { NON_ENGLISH_LOCALES } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../../../../../private/account/src/pricing/catalog.default';
import { resolvePlan } from '../../../../../../private/account/src/pricing/plan-resolver';
import { toPublicCatalog } from '../../../../../../private/account/src/pricing/public-catalog';
import {
  DRILLS_LIMIT,
  SERVICE_START,
} from '../../../../../../private/account/src/pricing/service-start';
import { visitorResolution } from '../../../../../../private/account/src/pricing/visitor-resolution';
import { type IncludedService, includedLines } from '../included-at-no-charge';

const textsOf = (lang: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../i18n/translations/${lang}.json`, import.meta.url), 'utf8')
  ).pages.pricing.calculator.result.enterprise.free;
const en = textsOf('en');
const money = (usd: number) => `$${usd.toLocaleString('en-US')}`;

const at = (floatingLicences: number) => {
  const { included = [] } = visitorResolution(
    resolvePlan(
      {
        floatingLicences,
        largestMachineCpus: 16,
        users: 20,
        repositories: 40,
        eligibility: { kind: 'organization', staffUnder50: false },
        term: 'y1',
      },
      toPublicCatalog(CATALOG)
    )
  ) as { included?: IncludedService[] };
  return includedLines(included, en, money);
};
/** Every option of the price list that comes by itself from some size on. */
function servicesAtNoCharge(): IncludedService[] {
  const free: IncludedService[] = [];
  for (const [catalogItem, { options }] of Object.entries(CATALOG.services.serviceTypes)) {
    for (const { id, unlockThreshold } of options) {
      if (unlockThreshold !== undefined) free.push({ catalogItem, optionId: id });
    }
  }
  return free;
}
const REVIEW = 'Included at no charge: Security review, list value $7,499';
const SEATS =
  'Included at no charge: Every further seat in public group training, list value $1,000 a seat';
const DRILLS =
  'Included at no charge: Quarterly test drills, together with the security review, list value $19,999';

describe('the services included at no charge', () => {
  it('names what the size reaches, 24/7 support without an amount', () => {
    expect(at(40)).toEqual({ lines: [], more: true });
    expect(at(56)).toEqual({ lines: [REVIEW], more: true });
    expect(new Set(at(120).lines)).toEqual(new Set([REVIEW, SEATS]));
    expect(new Set(at(400).lines)).toEqual(new Set([SEATS, DRILLS]));
    const all = at(800);
    expect(new Set(all.lines)).toEqual(
      new Set([SEATS, DRILLS, 'Included at no charge: 24/7 support'])
    );
    expect(all.more).toBe(false);
  });

  it('has words for every service of the price list that comes at no charge', () => {
    const free = servicesAtNoCharge();
    expect(free.length).toBeGreaterThan(0);
    for (const service of free) {
      expect(includedLines([service], en, money).lines, JSON.stringify(service)).toHaveLength(1);
    }
    expect(includedLines([{ catalogItem: 'support', optionId: 'other' }], en, money).lines).toEqual(
      []
    );
  });

  it('no language types a threshold or a total', () => {
    for (const lang of ['en', ...NON_ENGLISH_LOCALES]) {
      const free = textsOf(lang);
      expect(Object.keys(free), lang).toHaveLength(8);
      expect(JSON.stringify(free), lang).not.toMatch(/\d{4}|\d[.,]\d{3}/);
    }
  });

  it('starts on the day of the signed contract, in the words of the price list', () => {
    const { pages } = JSON.parse(
      readFileSync(new URL('../../../i18n/translations/en.json', import.meta.url), 'utf8')
    );
    const { faq, calculator, professionalServices } = pages.pricing;
    const enterprise = faq.items.find((item: { id: string }) => item.id === 'enterprise');
    const drills = professionalServices.categories.items.find(
      (item: { id: string }) => item.id === 'security'
    );
    for (const text of [enterprise.answer, calculator.result.enterprise.optional]) {
      expect(text).toContain(`${SERVICE_START} ${DRILLS_LIMIT}`);
    }
    expect(pages.professionalServices.packages.subtitle).toContain(SERVICE_START);
    expect(pages.disasterRecovery.ui.businessNote).toContain(SERVICE_START);
    expect(drills.description).toContain(DRILLS_LIMIT);
  });
});
