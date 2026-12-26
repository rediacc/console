/** The shared list in words: a fact, a price or a source as one page draws it. No answer or amount is typed here. */
import { PLAN_LIMITS } from '@rediacc/shared/subscription';
import { PRICES } from '../../data/market/prices';
import type { PriceLine } from '../../data/market/table';
import type { Fact, FactValue, Price, PriceUnit, Source } from '../../data/market/types';
import { moneyFormatter } from '../../utils/money';
import { type ListSentence, withPart } from './list-sentence';
import { MACHINE_RULE } from './plan-table';
import type { Formatters, Translate } from './plan-table-render';

const ANSWERS: Readonly<Record<Exclude<FactValue, 'worded'>, string>> = {
  yes: 'market.answers.yes',
  no: 'market.answers.no',
  'not-stated': 'market.answers.notStated',
};

const UNITS: Readonly<Record<PriceUnit, string>> = {
  'gb-month': 'market.units.gbMonth',
  month: 'market.units.month',
  'from-month': 'market.units.fromMonth',
  'from-month-plus-machines': 'market.units.fromMonthPlusMachines',
  'month-one-server': 'market.units.monthOneServer',
  'from-gb-month': 'market.units.fromGbMonth',
  'servers-month': 'market.units.serversMonth',
  'instances-year': 'market.units.instancesYear',
  'percent-of-server': 'market.units.percentOfServer',
  free: 'market.units.free',
  'free-one-server': 'market.units.freeOneServer',
  'free-workloads': 'market.units.freeWorkloads',
};

/** Figures as the reader's language writes them. */
const figures = (params: Readonly<Record<string, number>> | undefined, fmt: Formatters) =>
  Object.fromEntries(Object.entries(params ?? {}).map(([name, n]) => [name, fmt.number(n)]));

export interface FactWords {
  /** "Yes", "No" or "We found no statement in the vendor's docs". */
  answer?: string;
  text?: string;
  limit?: string;
}

export function factWords(fact: Fact, source: Source, t: Translate, fmt: Formatters): FactWords {
  return {
    answer:
      fact.value === 'worded' ? undefined : t(ANSWERS[fact.value], { publisher: source.publisher }),
    text: fact.textKey && t(fact.textKey, figures(fact.params, fmt)),
    limit: fact.limitKey && t(fact.limitKey, figures(fact.params, fmt)),
  };
}

/** An amount in its own currency: whole where it is whole, with its cents or fractions where it has them. */
export function amountText(price: Price, lang: string): string {
  if (price.currency === 'percent') {
    return new Intl.NumberFormat(lang === 'en' ? 'en-US' : lang, { style: 'percent' }).format(
      price.amount / 100
    );
  }
  return moneyFormatter(lang, {
    currency: price.currency,
    minimumFractionDigits: Number.isInteger(price.amount) ? 0 : 2,
    maximumFractionDigits: 4,
  })(price.amount);
}

/** "Snapshots: $0.06 per GB a month", or a pointer to the vendor's page once the reading is too old to print. */
export function priceWords(line: PriceLine, lang: string, t: Translate, fmt: Formatters): string {
  const { price, source, shown } = line;
  if (!shown) return t('market.units.seeVendor', { publisher: source.publisher });
  const words = t(UNITS[price.unit], {
    item: t(price.itemKey),
    price: amountText(price, lang),
    perMachine: amountText({ ...price, amount: price.perMachine ?? 0 }, lang),
    count: fmt.number(price.count ?? 1),
  });
  if (!price.noteKey) return words;
  const note = figures(price.noteParams, fmt);
  if (price.noteAmount !== undefined)
    note.amount = amountText({ ...price, amount: price.noteAmount }, lang);
  return `${words} ${t(price.noteKey, note)}`;
}

/**
 * The sentence under the provider's tab: a provider charges a share of the server for its backups, so they cost less than
 * a license until the servers together cost the two sums named here, one for each way of paying.
 */
export function providerCheaperWords(
  license: { monthly: number; annual: number },
  lang: string,
  t: Translate,
  fmt: Formatters
): ListSentence {
  const share = PRICES['hetzner-backup'];
  // Each sum is the price of a license times a factor, which holds in every price list.
  const times = [100 / share.amount, 100 / share.amount / 12];
  const say = (limit: string, limitAnnual: string) =>
    t('pages.pricing.without.provider.cheaper', {
      percent: amountText(share, lang),
      limit,
      limitAnnual,
    });
  const template = say('{0}', '{1}');
  const sums = { limit: '{0}', limitAnnual: '{1}' };
  const templateYearly = withPart(
    template,
    t('pages.pricing.byPlace.serverLimit.usual', sums),
    t('pages.pricing.byPlace.serverLimit.yearly', sums)
  );
  const sum = (price: number, at: number) => fmt.money(Math.round(price * times[at]));
  return {
    text: say(sum(license.monthly, 0), sum(license.annual, 1)),
    usd: { template, templateYearly, amounts: [license.monthly, license.annual], times },
  };
}

/** What Rediacc costs, in the row of prices of the comparison. */
export function rediaccPriceWords(
  license: { monthly: number; annual: number },
  t: Translate,
  fmt: Formatters
): ListSentence {
  const say = (monthly: string, annual: string) =>
    t('pages.pricing.without.price.rediacc', {
      ...{ monthly, annual },
      perLicense: fmt.number(MACHINE_RULE.perLicense),
      proSize: fmt.number(PLAN_LIMITS.PROFESSIONAL.maxRepositorySizeGb),
      freeSize: fmt.number(PLAN_LIMITS.COMMUNITY.maxRepositorySizeGb),
    });
  const template = say('{0}', '{1}');
  const prices = { monthly: '{0}', annual: '{1}' };
  const templateYearly = withPart(
    template,
    t('pages.pricing.byPlace.compare.usual', prices),
    t('pages.pricing.byPlace.compare.yearly', prices)
  );
  return {
    text: say(fmt.money(license.monthly), fmt.money(license.annual)),
    usd: { template, templateYearly, amounts: [license.monthly, license.annual] },
  };
}

/** Rediacc's own pages live under the language root; a vendor's address is used as it is. */
export const sourceHref = (source: Source, lang: string): string =>
  source.url.startsWith('/') ? `/${lang}${source.url}` : source.url;

/** The address without its scheme, as the source list prints it. */
export const sourceLabel = (source: Source): string =>
  source.url.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '');
