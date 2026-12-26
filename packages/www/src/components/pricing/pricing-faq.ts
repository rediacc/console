/**
 * The answers of the price page's questions, with the figures that they name from the constants: the machine rule, the grace
 * of a moved machine (renet's, by way of LICENSE_RULE_VALUES: 40 days, 72 hours on a never-paid free plan), Professional's
 * prices and Enterprise's first license count. A module of the build only.
 */
import {
  FREE_MONTHS_A_YEAR,
  MACHINE_ID_GRACE_PERIOD_DAYS,
} from '@rediacc/shared/subscription/constants';
import { LICENSE_RULE_VALUES } from '@rediacc/shared/subscription/license-rule-values';
import { PLAN_LIMIT_TABLE } from '@rediacc/shared/subscription/plan-limit-table';
import type { ListSwitches } from '@rediacc/shared/subscription/price-lists';
import { publishedLists } from '../../config/location-switches';
import en from '../../i18n/translations/en.json';
import { buildPlans } from '../pricing-plans';
import { type ListSentence, withPart } from './list-sentence';
import { MACHINE_RULE, machineRuleParams } from './plan-table';
import type { Formatters, Translate } from './plan-table-render';

/** The machine answer's example: 12 machines and the licenses that cover them. */
const EXAMPLE_MACHINES = 12;
const PLACE = 'pages.pricing.byPlace';

export function faqAnswers(
  t: Translate,
  fmt: Formatters,
  switches: ListSwitches = publishedLists()
): ListSentence[] {
  const plans = buildPlans();
  const professional = plans.find(({ id }) => id === 'professional');
  const enterprise = plans.find(({ id }) => id === 'enterprise');
  const amounts = [
    0,
    professional?.monthly ?? 0,
    professional?.annual ?? 0,
    enterprise?.annual ?? 0,
  ];
  const [zero, proMonthly, proAnnual, enterprisePrice] = amounts.map(fmt.money);
  const params = {
    ...{ zero, proMonthly, proAnnual, enterprisePrice },
    freeMonths: fmt.number(FREE_MONTHS_A_YEAR),
    ...machineRuleParams(fmt.number),
    graceDays: fmt.number(MACHINE_ID_GRACE_PERIOD_DAYS),
    freeGraceHours: fmt.number(LICENSE_RULE_VALUES.freeMachineIdGraceHours),
    exampleMachines: fmt.number(EXAMPLE_MACHINES),
    exampleLicenses: fmt.number(Math.ceil(EXAMPLE_MACHINES / MACHINE_RULE.perLicense)),
    enterpriseFrom: fmt.number(PLAN_LIMIT_TABLE.ENTERPRISE.floatingLicences.min),
    enterpriseMachines: fmt.number(PLAN_LIMIT_TABLE.ENTERPRISE.machines?.min ?? 0),
  };
  /** What the script fills in for the price list of the visitor. */
  const tokens = {
    ...{ ...params, currency: '{currency}' },
    ...{ zero: '{0}', proMonthly: '{1}', proAnnual: '{2}', enterprisePrice: '{3}' },
  };
  const orders = { usual: t(`${PLACE}.orders.usual`), more: t(`${PLACE}.orders.more`) };
  const price = {
    usual: t(`${PLACE}.price.usual`, tokens),
    other: t(`${PLACE}.price.yearly`, tokens),
  };
  // Everything before this sentence speaks of a month and of what a year saves against it.
  const next = t(`${PLACE}.billing.next`);
  const billing = t(`${PLACE}.billing.yearly`, tokens);
  const yearlyOf = (template: string): string | undefined => {
    if (template.includes(price.usual)) return withPart(template, price.usual, price.other);
    const at = template.indexOf(next);
    return at < 0 ? undefined : `${billing} ${template.slice(at)}`;
  };
  const isPublished = Object.keys(switches).length > 0;

  return en.pages.pricing.faq.items.map((_item, i) => {
    const key = `pages.pricing.faq.items.${i}.answer`;
    const answer = t(key, params);
    const text = isPublished ? answer.replace(orders.usual, () => orders.more) : answer;
    const template = t(key, tokens).replace(orders.usual, '{orders}');
    if (!/\{\w+\}/.test(template)) return { text };
    return {
      text,
      usd: {
        ...{ template, amounts },
        templateYearly: yearlyOf(template),
        orders: template.includes('{orders}') ? orders : undefined,
      },
    };
  });
}
