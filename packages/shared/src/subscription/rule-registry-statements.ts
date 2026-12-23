/**
 * The licensing rule registry's types and shared statements (split from rule-registry.ts, which holds the rules): the
 * statement kinds every rule registers, the statements several rules share (`S`), and RULE_EXEMPT, the English keys
 * and docs lines that match a rule's topic but state no figure of it. rule-registry.ts re-exports the public names.
 */

import {
  FREE_PROFESSIONAL_MACHINES_AT_ONCE,
  MACHINE_AUTO_RELEASE_HOURS,
  MACHINE_ID_GRACE_PERIOD_DAYS,
  MONTHLY_MACHINES_PER_LICENSE,
  MONTHLY_MACHINES_PER_SLOT_NO_CHARGE,
  PLAN_FLOATING_LICENCES,
  PLAN_PRICING,
} from './constants.js';
import { LICENSE_RULE_VALUES } from './license-rule-values.js';

export type AppSurface = 'cli' | 'portal' | 'email';
export type RuleSurface = 'www' | 'terms' | 'esl' | 'docs' | AppSurface;
export type RuleUnit = 'hours' | 'days' | 'machines' | 'licenses' | 'percent';

interface CatalogStatementBase {
  surface: 'www' | 'terms' | 'esl';
  /**
   * Dotted key in packages/www/src/i18n/translations/<locale>.json. A `#id` segment picks the array item whose `id` is
   * that value (`faq.items.#hardware.answer`), so a reordered FAQ cannot move a statement onto another answer.
   */
  key: string;
}

export interface PlaceholderStatement extends CatalogStatementBase {
  mode: 'placeholder';
  /** The `{{name}}` the key carries; the component fills it from the rule's constant. */
  name: string;
  /**
   * Figures in the key that equal the rule's value but state something else ("Professional sells 1 to 5 licenses"
   * beside {{perLicense}}), each with what it is: the key may carry that many digits equal to the value.
   */
  incidental?: readonly { value: number; is: string }[];
}

export interface LegalStatement extends CatalogStatementBase {
  mode: 'legal';
  /** Locales whose clause states the figure in digits alone ("(記載がない場合は40)"), with the reason. */
  digitsOnly?: Readonly<Partial<Record<string, string>>>;
}

export interface LiteralCatalogStatement extends CatalogStatementBase {
  mode: 'literal';
  /** Why the key is not a placeholder (it is not rendered through t()). */
  why: string;
  expect: readonly number[];
}

export interface DocsStatement {
  surface: 'docs';
  mode: 'literal';
  /** File name under packages/www/src/content/docs/<locale>/. */
  file: string;
  /** The English heading that opens the section; the section runs to the next heading of any level. */
  anchor: string;
  expect: readonly number[];
}

interface AppStatementBase {
  surface: AppSurface;
  /**
   * cli: dotted key in packages/cli/src/i18n/locales/<locale>/cli.json. portal: `<namespace>:<dotted key>` in
   * private/account/web/src/i18n/locales/<locale>/<namespace>.json. email: dotted key in
   * private/account/src/i18n/locales/<locale>/emails.json.
   */
  key: string;
  /** The call site that renders the key, and where each figure it fills comes from. */
  renderedBy: string;
}

export interface AppPlaceholderStatement extends AppStatementBase {
  mode: 'placeholder';
  /** The `{{name}}` the key carries; every locale keeps it and states no digit or number word equal to the value. */
  name: string;
}

export interface AppProseStatement extends AppStatementBase {
  /** States the rule in words (a date, "the machine limit"); no locale may state the value as a figure. */
  mode: 'prose';
}

export type AppStatement = AppPlaceholderStatement | AppProseStatement;

export type RuleStatement =
  PlaceholderStatement | LegalStatement | LiteralCatalogStatement | DocsStatement | AppStatement;

export interface RetiredClaim {
  /** An English claim the rule replaced. */
  en: RegExp;
  /** The date (YYYY-MM-DD) the claim was retired. */
  since: string;
  /** A figure the rule no longer states: no locale of the rule's registered keys may carry it. */
  number?: number;
}

/**
 * A per-subscription override the rule allows (an Order Form setting another figure for one subscription). Statements
 * may say so ("unless an Order Form states otherwise") without naming a number: the override is part of the rule, the
 * registry value stays the default every statement is held to, and no check reads the override as another figure.
 */
export interface RuleOverride {
  /** Who sets the other figure, and where it is recorded. */
  by: string;
  /** How English states the override, so the semantic check and a reader know the clause belongs to the rule. */
  en: RegExp;
}

export interface LicensingRule {
  id: string;
  /** What the rule says, in one sentence. */
  summary: string;
  value: number;
  unit: RuleUnit;
  /** The constant the value comes from. */
  source: string;
  /**
   * `en` and `placeholders` find a statement in the English site catalog and docs; on the CLI, portal and email
   * surfaces `en` and the `app` placeholder names do.
   */
  topic: { en: RegExp; placeholders: readonly string[]; app: readonly string[] };
  statements: readonly RuleStatement[];
  /** The override the rule allows, when an Order Form may set another figure for one subscription. */
  override?: RuleOverride;
  /** A surface (www, terms or docs) that states no figure for the rule, with the reason. */
  notStatedOn?: readonly { surface: RuleSurface; reason: string }[];
  retired?: readonly RetiredClaim[];
}

/**
 * The annual saving the pricing page states: the smallest whole-percent saving of the annual price against twelve
 * monthly payments among the self-serve paid plans (operator decision 2026-12-17, "Annual saves 13%"), as
 * packages/www/src/components/pricing-plans.ts annualSavingsPercent computes it.
 */
export function annualSavingPercent(): number {
  return Math.min(
    ...(['PROFESSIONAL', 'BUSINESS'] as const).map((code) => {
      const { monthlyPriceCents, annualPriceCents } = PLAN_PRICING[code];
      return Math.round((1 - annualPriceCents / (monthlyPriceCents * 12)) * 100);
    })
  );
}

export const TERMS_65 = 'pages.termsOfService.sections.plans.subsections.clusters.content';
export const PRICING = 'pages.pricing';
export const FREE_MONTHLY = MONTHLY_MACHINES_PER_SLOT_NO_CHARGE;
export const FREE_PRO_MONTHLY =
  MONTHLY_MACHINES_PER_SLOT_NO_CHARGE * FREE_PROFESSIONAL_MACHINES_AT_ONCE;
/** Free Professional on provisional limits runs one machine slot (private/account PROVISIONAL_MACHINES_AT_ONCE), so its monthly figure is the per-slot figure. */
const FREE_PRO_PROVISIONAL_MONTHLY = MONTHLY_MACHINES_PER_SLOT_NO_CHARGE;

/** The most licenses Professional sells (PLAN_FLOATING_LICENCES): a figure beside the monthly rule, never null. */
export const PROFESSIONAL_MAX_LICENCES: number = (() => {
  const max = PLAN_FLOATING_LICENCES.PROFESSIONAL.max;
  if (max === null) throw new Error('PLAN_FLOATING_LICENCES.PROFESSIONAL.max is open-ended');
  return max;
})();

/** Sections and keys that state several rules, registered once and listed under each. */
export const S = {
  machinesBand: (name: string): PlaceholderStatement => ({
    surface: 'www',
    key: `${PRICING}.machinesBand.body`,
    mode: 'placeholder',
    name,
  }),
  technicalTooltip: {
    surface: 'www',
    key: `${PRICING}.technicalSummary.metrics.2.tooltip`,
    mode: 'literal',
    why: 'pages.pricing.technicalSummary is read by the plan-table gates and LLM summaries, not rendered through t()',
    expect: [MACHINE_AUTO_RELEASE_HOURS, MONTHLY_MACHINES_PER_LICENSE, PROFESSIONAL_MAX_LICENCES],
  } satisfies LiteralCatalogStatement,
  /**
   * The "Size it" result's license line: the monthly figure for one license; for several, {{machines}} is that figure
   * times the licenses (size-it-words.ts coversLine); and the figure of the free account's one machine slot.
   */
  sizeItLicenseOne: {
    surface: 'www',
    key: `${PRICING}.sizeIt.licenses.one`,
    mode: 'placeholder',
    name: 'perLicense',
  } satisfies PlaceholderStatement,
  sizeItLicenseMany: {
    surface: 'www',
    key: `${PRICING}.sizeIt.licenses.many`,
    mode: 'placeholder',
    name: 'machines',
  } satisfies PlaceholderStatement,
  sizeItLicenseFree: {
    surface: 'www',
    key: `${PRICING}.sizeIt.licenses.free`,
    mode: 'placeholder',
    name: 'perSlot',
  } satisfies PlaceholderStatement,
  /** The FAQ answer that sums up the same rule. */
  machinesFaq: {
    surface: 'www',
    key: `${PRICING}.faq.items.#machines.answer`,
    mode: 'placeholder',
    name: 'perLicense',
  } satisfies PlaceholderStatement,
  monthlyFaq: (name: string): PlaceholderStatement => ({
    surface: 'www',
    key: `${PRICING}.faq.items.#monthly.answer`,
    mode: 'placeholder',
    name,
  }),
  monthlyTip: (name: string): PlaceholderStatement => ({
    surface: 'www',
    key: `${PRICING}.table.rows.monthlyMachines.tip`,
    mode: 'placeholder',
    name,
  }),
  terms65Monthly: {
    surface: 'terms',
    key: `${TERMS_65}.4`,
    mode: 'legal',
  } satisfies LegalStatement,
  docsTwoKinds: {
    surface: 'docs',
    mode: 'literal',
    file: 'subscription-licensing.md',
    anchor: 'Two kinds of limit',
    expect: [
      MACHINE_AUTO_RELEASE_HOURS,
      MONTHLY_MACHINES_PER_LICENSE,
      MONTHLY_MACHINES_PER_SLOT_NO_CHARGE,
    ],
  } satisfies DocsStatement,
  docsMonth: {
    surface: 'docs',
    mode: 'literal',
    file: 'subscription-licensing-slots.md',
    anchor: 'Different machines in a month',
    expect: [
      MONTHLY_MACHINES_PER_LICENSE,
      MONTHLY_MACHINES_PER_SLOT_NO_CHARGE,
      FREE_MONTHLY,
      FREE_PRO_MONTHLY,
      FREE_PRO_PROVISIONAL_MONTHLY,
      MACHINE_ID_GRACE_PERIOD_DAYS,
    ],
  } satisfies DocsStatement,
  docsRenewalRefused: {
    surface: 'docs',
    mode: 'literal',
    file: 'subscription-licensing-renewal.md',
    anchor: 'Why a renewal is refused',
    expect: [
      MACHINE_ID_GRACE_PERIOD_DAYS,
      LICENSE_RULE_VALUES.softLandingDays,
      MACHINE_AUTO_RELEASE_HOURS,
    ],
  } satisfies DocsStatement,
  docsChainRenewed: {
    surface: 'docs',
    mode: 'literal',
    file: 'license-chain.md',
    anchor: 'How a license is issued and renewed',
    expect: [
      LICENSE_RULE_VALUES.softLandingDays,
      MACHINE_ID_GRACE_PERIOD_DAYS,
      LICENSE_RULE_VALUES.softLandingDays,
    ],
  } satisfies DocsStatement,
  graceFaq: {
    surface: 'www',
    key: `${PRICING}.faq.items.#hardware.answer`,
  },
  portalSlotsBanner: (name: string): AppPlaceholderStatement => ({
    surface: 'portal',
    key: 'machines:machineSlotsBanner',
    mode: 'placeholder',
    name,
    renderedBy:
      'private/account/web/src/pages/MachineSlots.tsx FloatingLicenceNote (MACHINE_AUTO_RELEASE_HOURS, MONTHLY_MACHINES_PER_LICENSE, MONTHLY_MACHINES_PER_SLOT_NO_CHARGE)',
  }),
  portalAdminMonthlyOverride: (name: string): AppPlaceholderStatement => ({
    surface: 'portal',
    key: 'admin:subscriptionDetail.monthlyMachinesHelperText',
    mode: 'placeholder',
    name,
    renderedBy:
      'private/account/web/src/pages/admin/SubscriptionDetail.tsx Order Form monthly machines row (MONTHLY_MACHINES_PER_LICENSE, MONTHLY_MACHINES_PER_SLOT_NO_CHARGE)',
  }),
  portalMonthlyRule: (name: string): AppPlaceholderStatement => ({
    surface: 'portal',
    key: 'machines:machineSlotsMonthlyRule',
    mode: 'placeholder',
    name,
    renderedBy:
      'private/account/web/src/pages/MachineSlots.tsx FloatingLicenceNote (MONTHLY_MACHINES_PER_LICENSE, MONTHLY_MACHINES_PER_SLOT_NO_CHARGE)',
  }),
  cliFreeGraceShort: {
    surface: 'cli',
    key: 'errors.license.freeGraceShort',
    mode: 'placeholder',
    name: 'hours',
    renderedBy:
      'packages/cli/src/services/executor/license-recovery-guidance.ts (LICENSE_RULE_VALUES.freeMachineIdGraceHours)',
  } satisfies AppPlaceholderStatement,
  cliRenewalHint: (name: string): AppPlaceholderStatement => ({
    surface: 'cli',
    key: 'errors.subscription.renewalOverMachineLimitHint',
    mode: 'placeholder',
    name,
    renderedBy:
      'packages/cli/src/services/account/license-refusal.ts abuseRefusalHint (LICENSE_RULE_VALUES.softLandingDays, MACHINE_AUTO_RELEASE_HOURS)',
  }),
  docsMovingVm: {
    surface: 'docs',
    mode: 'literal',
    file: 'subscription-licensing-operations.md',
    anchor: 'Moving a VM',
    expect: [
      MACHINE_ID_GRACE_PERIOD_DAYS,
      LICENSE_RULE_VALUES.freeMachineIdGraceHours,
      MACHINE_ID_GRACE_PERIOD_DAYS,
    ],
  } satisfies DocsStatement,
} as const;

/**
 * English catalog keys and docs lines that match a rule's topic but state no figure of that rule. Each needs a
 * reason; check-rule-registry counts the list, so it cannot grow without the count being raised in the same change.
 */
export const RULE_EXEMPT: readonly { rule: string; where: string; reason: string }[] = [
  {
    rule: 'slot-hold-hours',
    where: 'pages.pricing.calculator.limits.fairUse',
    reason: '{{hours}} there is the Free license fair-use window, not the slot hold',
  },
  {
    rule: 'slot-hold-hours',
    where: 'pages.pricing.table.priceNote.free',
    reason: '{{hours}} there is the Free license renewal period, not the slot hold',
  },
  {
    rule: 'slot-hold-hours',
    where: 'pages.pricing.table.fairUse.line',
    reason: '{{hours}} there is the Free license fair-use window, not the slot hold',
  },
  {
    rule: 'monthly-machines-per-license',
    where: 'pages.pricing.calculator.result.breakdownAnnual',
    reason: '{{perLicense}} there is a price per license, not the monthly machine figure',
  },
  {
    rule: 'annual-saving-percent',
    where: 'pages.pricing.table.values.uptime',
    reason: '{{percent}} there is the SLA uptime, not the annual saving',
  },
  {
    rule: 'annual-saving-percent',
    where: 'pages.pricing.without.provider.cheaper',
    reason:
      "{{percent}} there is a provider's backup surcharge on the server price, not the annual saving",
  },
];
