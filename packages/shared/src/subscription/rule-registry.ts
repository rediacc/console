/**
 * The licensing rule registry: every licensing and pricing rule the public surfaces state, its one value, and every
 * place that states it, so check-rule-registry can hold each statement to the value in all 13 languages.
 *
 * A rule's value is imported, never typed: from constants.ts (packages/shared), or from license-rule-values.ts for the
 * values renet and the account server own (generated from their sources and held to them by the gate). A statement
 * names its surface and where it is:
 *
 * - `placeholder`: a catalog key the site renders through t() with the value as `{{name}}`, so a translation cannot
 *   carry a wrong number. Every locale must keep `{{name}}` and state no digit (or number word) equal to the value.
 * - `legal`: a Terms of Service or Enterprise Software License clause, which states the figure itself as "five (5)".
 *   Every locale must carry the digit and, where the language spells numbers, the matching word beside it.
 * - `literal`: a docs section (file and the English heading that opens it; a locale page keeps the English heading
 *   order) or a catalog key that is not rendered through t(). The numbers it states, counted among the values in
 *   `expect`, must be exactly `expect` in every locale.
 *
 * `topic.en` finds an English statement of the rule: any English catalog key or docs line it matches must be
 * registered here (or listed in RULE_EXEMPT with a reason). `retired` lists the claims and figures the rule replaced:
 * English must not match a retired pattern, and a retired number must not appear in any locale of the rule's keys.
 *
 * The CLI (packages/cli cli.json), the portal (private/account/web, one JSON per namespace) and the account emails
 * (private/account emails.json) register `app` statements: a key rendered through t() whose call site fills the rule's
 * figure from its constant as `{{name}}` (`placeholder`), or a key that states the rule in words with no figure
 * (`prose`). `topic.app` names the placeholders that mark a statement of the rule on those surfaces, where generic
 * names (`{{percent}}`, `{{hours}}`) state other things.
 */

import {
  ENTERPRISE_MIN_FLOATING_LICENCES,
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

const TERMS_65 = 'pages.termsOfService.sections.plans.subsections.clusters.content';
const PRICING = 'pages.pricing';
const FREE_MONTHLY = MONTHLY_MACHINES_PER_SLOT_NO_CHARGE;
const FREE_PRO_MONTHLY = MONTHLY_MACHINES_PER_SLOT_NO_CHARGE * FREE_PROFESSIONAL_MACHINES_AT_ONCE;
/** Free Professional on provisional limits runs one machine slot (private/account PROVISIONAL_MACHINES_AT_ONCE), so its monthly figure is the per-slot figure. */
const FREE_PRO_PROVISIONAL_MONTHLY = MONTHLY_MACHINES_PER_SLOT_NO_CHARGE;

/** The most licenses Professional sells (PLAN_FLOATING_LICENCES): a figure beside the monthly rule, never null. */
const PROFESSIONAL_MAX_LICENCES: number = (() => {
  const max = PLAN_FLOATING_LICENCES.PROFESSIONAL.max;
  if (max === null) throw new Error('PLAN_FLOATING_LICENCES.PROFESSIONAL.max is open-ended');
  return max;
})();

/** Sections and keys that state several rules, registered once and listed under each. */
const S = {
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

export const LICENSING_RULES: readonly LicensingRule[] = [
  {
    id: 'slot-hold-hours',
    summary:
      'A machine holds a slot while a license is issued or renewed on it (create, copy, move, restore, renewal) and for this many hours after.',
    value: MACHINE_AUTO_RELEASE_HOURS,
    unit: 'hours',
    source: 'constants.ts MACHINE_AUTO_RELEASE_HOURS',
    topic: {
      en: /\bfor (?:\d+|\{\{hours\}\}) hours after\b|\b(?:five \(5\)|\d+) hours after (?:the|its|a) last\b|\b\d+ hours after (?:a machine's last|a license was last)\b|\brestarts the (?:\d+|\{\{hours\}\}) hours\b|\b\d+ hours of inactivity\b/i,
      placeholders: ['hours'],
      app: ['slotHoldHours'],
    },
    statements: [
      S.machinesBand('hours'),
      S.technicalTooltip,
      { surface: 'terms', key: `${TERMS_65}.2`, mode: 'legal' },
      S.docsTwoKinds,
      {
        surface: 'docs',
        mode: 'literal',
        file: 'subscription-licensing-slots.md',
        anchor: 'How a slot is held',
        expect: [MACHINE_AUTO_RELEASE_HOURS, MACHINE_AUTO_RELEASE_HOURS],
      },
      S.docsRenewalRefused,
      {
        surface: 'docs',
        mode: 'literal',
        file: 'portal-inventory.md',
        anchor: 'Usage strip',
        expect: [MACHINE_AUTO_RELEASE_HOURS],
      },
      {
        surface: 'cli',
        key: 'warnings.machinesOverLimitNotice',
        mode: 'placeholder',
        name: 'slotHoldHours',
        renderedBy:
          'packages/cli/src/services/account/license-machine-limit.ts warnMachineOverLimit (MACHINE_AUTO_RELEASE_HOURS)',
      },
      {
        surface: 'cli',
        key: 'commands.machine.deprovision.deactivateFailed',
        mode: 'placeholder',
        name: 'slotHoldHours',
        renderedBy:
          'packages/cli/src/services/tofu/provision.ts releaseActivationSlot (MACHINE_AUTO_RELEASE_HOURS)',
      },
      {
        surface: 'cli',
        key: 'errors.license.machineSlotLimit',
        mode: 'placeholder',
        name: 'slotHoldHours',
        renderedBy:
          'packages/cli/src/services/account/license-preflight.ts machineSlotLimitMessage (MACHINE_AUTO_RELEASE_HOURS)',
      },
      S.cliRenewalHint('slotHoldHours'),
      S.portalSlotsBanner('slotHoldHours'),
      {
        surface: 'portal',
        key: 'machines:machineSlotsShort',
        mode: 'placeholder',
        name: 'slotHoldHours',
        renderedBy:
          'private/account/web/src/pages/MachineSlots.tsx FloatingLicenceNote (MACHINE_AUTO_RELEASE_HOURS)',
      },
      {
        surface: 'portal',
        key: 'machines:licenseUsageTooltip',
        mode: 'placeholder',
        name: 'slotHoldHours',
        renderedBy:
          'private/account/web/src/pages/MachineSlots.tsx LicenceSlots usage tooltip (MACHINE_AUTO_RELEASE_HOURS)',
      },
      {
        surface: 'portal',
        key: 'dashboard:inventory.slotsDetail',
        mode: 'placeholder',
        name: 'slotHoldHours',
        renderedBy:
          'private/account/web/src/components/inventory/UsageStrip.tsx machine slots tile (MACHINE_AUTO_RELEASE_HOURS)',
      },
    ],
    retired: [
      // The rule set of 2026-12-21 (operator rulings, "one rule set everywhere"): a running server holds no slot only
      // between licence events, and a slot is never "one machine" for good.
      { en: /\bhold no license\b/i, since: '2026-12-21' },
      { en: /\bservers hold none\b/i, since: '2026-12-21' },
      { en: /\bactivates one machine\./i, since: '2026-12-21' },
      { en: /\bcovers one machine\./i, since: '2026-12-21' },
      { en: /\bactivates a license\./i, since: '2026-12-21' },
      // The old plan model (PLAN-pricing-plan-model.md, 2026-12-04): a plan "including one machine", or exactly one
      // floating licence. Moved here from check-pricing-consistency's machine prose check.
      {
        en: /\b(?:each|every|all)\b[^.\n]*\binclude(?:s)?\s+(?:exactly\s+)?one machine\b/i,
        since: '2026-12-04',
      },
      { en: /\bone machine per (?:plan|subscription|account)\b/i, since: '2026-12-04' },
      { en: /\bexactly one floating licen[cs]e\b/i, since: '2026-12-04' },
    ],
  },
  {
    id: 'monthly-machines-per-license',
    summary:
      'From the Terms version of 2026-12-18, each license covers at most this many different machines in a UTC calendar month on a paid plan.',
    value: MONTHLY_MACHINES_PER_LICENSE,
    unit: 'machines',
    source: 'constants.ts MONTHLY_MACHINES_PER_LICENSE',
    topic: {
      en: /\b(?:\d+|five(?: \(5\))?|\{\{perLicense\}\}) different machines\b/i,
      placeholders: ['perLicense'],
      app: ['perLicense'],
    },
    statements: [
      { surface: 'www', key: `${PRICING}.hero.subtitle`, mode: 'placeholder', name: 'perLicense' },
      {
        surface: 'www',
        key: `${PRICING}.faq.items.#licenses.answer`,
        mode: 'placeholder',
        name: 'perLicense',
        incidental: [
          {
            value: PROFESSIONAL_MAX_LICENCES,
            is: 'Professional sells 1 to 5 licenses (PLAN_FLOATING_LICENCES.PROFESSIONAL.max)',
          },
        ],
      },
      S.monthlyFaq('perLicense'),
      S.monthlyTip('perLicense'),
      S.machinesBand('perLicense'),
      S.technicalTooltip,
      S.terms65Monthly,
      S.docsTwoKinds,
      S.docsMonth,
      S.portalSlotsBanner('perLicense'),
      S.portalMonthlyRule('perLicense'),
      S.portalAdminMonthlyOverride('perLicense'),
      {
        surface: 'portal',
        key: 'machines:monthlyMachinesLine',
        mode: 'placeholder',
        name: 'perLicense',
        renderedBy:
          "private/account/web/src/components/MachineLimits.tsx MonthlyMachinesLine (the server's limitThisMonth over the licenses)",
      },
      {
        surface: 'portal',
        key: 'machines:monthlyMachinesHelp',
        mode: 'prose',
        renderedBy: 'private/account/web/src/components/MachineLimits.tsx MonthlyMachinesLine',
      },
      {
        surface: 'cli',
        key: 'errors.subscription.monthlyMachineLimit',
        mode: 'placeholder',
        name: 'max',
        renderedBy:
          "packages/cli/src/services/account/license-machine-limit.ts monthlyMachinesRefusal (the server refusal's details.limit)",
      },
      {
        surface: 'cli',
        key: 'commands.plan.status.remoteMonthlyMachines',
        mode: 'placeholder',
        name: 'max',
        renderedBy:
          "packages/cli/src/commands/subscription-actions.ts plan status (the server's monthlyMachines.limitThisMonth)",
      },
    ],
    retired: [
      { en: /\bmany machines over time\b/i, since: '2026-12-21' },
      // The portal's "The number of distinct machines you can manage is unlimited." (common.json
      // machineSlotsBannerUnlimited, unused since the slots moved to the Usage tab, deleted on the monthly rule).
      {
        en: /\bunlimited\b[^.\n]*\b(?:distinct|different) machines\b|\b(?:distinct|different) machines\b[^.\n]*\bunlimited\b/i,
        since: '2026-12-21',
      },
    ],
  },
  {
    id: 'monthly-machines-per-slot-no-charge',
    summary: `On a plan provided at no charge the monthly figure is this many different machines per machine slot: the Free plan ${FREE_MONTHLY}, free Professional ${FREE_PRO_MONTHLY} (${FREE_PROFESSIONAL_MACHINES_AT_ONCE} slots), unless an Order Form states another figure for the subscription.`,
    value: MONTHLY_MACHINES_PER_SLOT_NO_CHARGE,
    unit: 'machines',
    source: 'constants.ts MONTHLY_MACHINES_PER_SLOT_NO_CHARGE',
    topic: {
      // Any figure, not the current one: a statement left at an old value must still be found (and then fail A).
      en: /\b(?:\d+|[a-z]+ \(\d+\)) on a plan provided at no charge\b|\bfigure is \d+ per license\b|\b\d+ per machine slot\b/i,
      placeholders: ['perSlot'],
      app: ['perSlot'],
    },
    override: {
      by: 'an Order Form, per subscription (operator ruling 2026-12-21); the account server applies it',
      en: /\bunless (?:an|the) Order Form states otherwise\b|\b(?:or )?the (?:number|figure) (?:an|the) Order Form states\b/i,
    },
    statements: [
      S.monthlyFaq('perSlot'),
      S.monthlyTip('perSlot'),
      S.machinesBand('perSlot'),
      S.terms65Monthly,
      S.docsTwoKinds,
      S.docsMonth,
      S.portalSlotsBanner('perSlot'),
      S.portalMonthlyRule('perSlot'),
      S.portalAdminMonthlyOverride('perSlot'),
    ],
  },
  {
    id: 'enterprise-minimum',
    summary:
      'Enterprise starts at this many floating licenses, and an Enterprise Order Form that sets no activation ceiling gets this many (Terms 6.2, ESL definitions).',
    value: ENTERPRISE_MIN_FLOATING_LICENCES,
    unit: 'licenses',
    source: 'constants.ts ENTERPRISE_MIN_FLOATING_LICENCES',
    topic: {
      en: /\b(?:40|forty \(40\)|\{\{enterpriseFrom\}\}) (?:or more (?:floating )?licen[cs]es|Machine activations apply|licenses, that is)\b|\bforty \(40\) where none is stated\b/i,
      placeholders: ['enterpriseFrom'],
      app: [],
    },
    statements: [
      {
        surface: 'www',
        key: `${PRICING}.faq.items.#enterprise.answer`,
        mode: 'placeholder',
        name: 'enterpriseFrom',
      },
      {
        surface: 'www',
        key: `${PRICING}.plans.enterprise.description`,
        mode: 'literal',
        why: 'the Enterprise card has no published price, so pricing.astro never renders its description (only priced plans reach the page and its structured data)',
        expect: [ENTERPRISE_MIN_FLOATING_LICENCES],
      },
      {
        surface: 'terms',
        key: 'pages.termsOfService.sections.plans.subsections.enterprise.content.0',
        mode: 'legal',
      },
      {
        surface: 'esl',
        key: 'pages.enterpriseLicense.sections.definitions.items.1',
        mode: 'legal',
        digitsOnly: {
          ja: 'the ja definition states the default ceiling as "(記載がない場合は40)", digits alone, as Japanese contract drafting does in a parenthesis',
          ko: 'the ko definition states the default ceiling as "(기재가 없는 경우 40)", digits alone in a parenthesis',
        },
      },
    ],
    notStatedOn: [
      {
        surface: 'docs',
        reason:
          'the docs state the Enterprise minimum only in the plan-limits table, rendered from PLAN_LIMIT_TABLE by gen-docs in English and through {{limit:ENTERPRISE.floatingMin}} in every locale; check-pricing-consistency holds both',
      },
    ],
  },
  {
    id: 'machine-id-grace-days',
    summary:
      'A license stays valid this many days after its machine id stops matching (a VM moved to new hardware), and the moved machine counts as the same machine.',
    value: MACHINE_ID_GRACE_PERIOD_DAYS,
    unit: 'days',
    source: 'constants.ts MACHINE_ID_GRACE_PERIOD_DAYS (renet MachineIDGracePeriod, held equal)',
    topic: {
      en: /\b(?:40|forty|\{\{graceDays\}\})[- ]day grace\b|\bkeep working for (?:\d+|\{\{graceDays\}\}) days\b|\baccepted for \d+ days after its machine ID\b|\bwithin those \d+ days\b/i,
      placeholders: ['graceDays'],
      app: [],
    },
    statements: [
      {
        ...S.graceFaq,
        mode: 'placeholder',
        name: 'graceDays',
      },
      S.docsMonth,
      S.docsRenewalRefused,
      S.docsChainRenewed,
      S.docsMovingVm,
    ],
    notStatedOn: [
      {
        surface: 'terms',
        reason:
          'Terms 6.5 says a moved Machine counts as the same Machine while its licenses continue to be accepted, and names no period',
      },
    ],
  },
  {
    id: 'machine-id-grace-hours-never-paid-free',
    summary:
      'On a free plan whose organization never paid, the machine-id grace is this many hours instead of the days of a paid or once-paid organization.',
    value: LICENSE_RULE_VALUES.freeMachineIdGraceHours,
    unit: 'hours',
    source: 'license-rule-values.ts freeMachineIdGraceHours (renet FreeMachineIDGracePeriod)',
    topic: {
      en: /\b(?:72|seventy-two|\{\{freeGraceHours\}\}) hours on a free plan\b|\bthat has never paid\b/i,
      placeholders: ['freeGraceHours'],
      app: [],
    },
    statements: [
      {
        ...S.graceFaq,
        mode: 'placeholder',
        name: 'freeGraceHours',
      },
      S.docsMovingVm,
    ],
    notStatedOn: [
      {
        surface: 'terms',
        reason: 'the Terms name no machine-id grace period (see machine-id-grace-days)',
      },
    ],
  },
  {
    id: 'renewal-after-paid-plan-ends-days',
    summary:
      "For this many days after a paid plan ends, a renewal over a no-charge plan's machine limit still passes; afterwards it is refused.",
    value: LICENSE_RULE_VALUES.softLandingDays,
    unit: 'days',
    source: 'license-rule-values.ts softLandingDays (account SOFT_LANDING_DAYS)',
    topic: {
      en: /\b(?:\d+|thirty \(30\)|\{\{softDays\}\}|\{\{days\}\}) days after (?:a |its )?paid (?:plan|Subscription)\b|\bafter a paid plan ends, machines over\b|\b\d+-day soft landing\b/i,
      placeholders: ['softDays'],
      app: ['softLandingDays'],
    },
    statements: [
      {
        surface: 'www',
        key: `${PRICING}.faq.items.#limit.answer`,
        mode: 'placeholder',
        name: 'softDays',
      },
      {
        surface: 'www',
        key: `${PRICING}.trustSection.points.3.title`,
        mode: 'placeholder',
        name: 'days',
      },
      {
        surface: 'www',
        key: `${PRICING}.trustSection.points.3.body`,
        mode: 'placeholder',
        name: 'days',
      },
      { surface: 'terms', key: `${TERMS_65}.3`, mode: 'legal' },
      {
        surface: 'docs',
        mode: 'literal',
        file: 'subscription-licensing-slots.md',
        anchor: 'Issuance blocks, renewal does not',
        expect: [LICENSE_RULE_VALUES.softLandingDays],
      },
      S.docsRenewalRefused,
      S.docsChainRenewed,
      S.cliRenewalHint('softLandingDays'),
      {
        surface: 'email',
        key: 'softLanding.started.title',
        mode: 'placeholder',
        name: 'softLandingDays',
        renderedBy:
          'private/account/src/email/templates/abuse.ts renderSoftLandingEmail (LICENSE_RULE_VALUES.softLandingDays)',
      },
      {
        surface: 'email',
        key: 'softLanding.started.body',
        mode: 'prose',
        renderedBy:
          "private/account/src/email/templates/abuse.ts renderSoftLandingEmail (the soft landing's end date)",
      },
      {
        surface: 'email',
        key: 'softLanding.ended.body',
        mode: 'placeholder',
        name: 'softLandingDays',
        renderedBy:
          'private/account/src/email/templates/abuse.ts renderSoftLandingEmail (LICENSE_RULE_VALUES.softLandingDays)',
      },
    ],
    retired: [
      { en: /\babove the Free plan\b/i, since: '2026-12-21' },
      { en: /\bOn an Account on the Free plan\b/, since: '2026-12-21' },
      { en: /\bFree plan renews licenses only\b/i, since: '2026-12-21' },
      { en: /(?:^|\. )It never fails for being over\b/, since: '2026-12-21' },
      { en: /\*\*Renewing an existing license never stops/, since: '2026-12-21' },
      { en: /\brenewals get 30 days\b/i, since: '2026-12-21' },
    ],
  },
  {
    id: 'copy-license-days',
    summary:
      "A copy's (fork's) repository license lasts at most this many days before it must renew; an original's is due for refresh after 30.",
    value: LICENSE_RULE_VALUES.copyLicenseDays,
    unit: 'days',
    source: 'license-rule-values.ts copyLicenseDays (account computeRepoLicenseWindows)',
    topic: {
      en: /\b(?:fork|copy)'s license lasts at most (?:\d+|\{\{copyDays\}\}) days\b|\ba copy's within (?:\d+|\{\{copyDays\}\}) days\b|\bfork licenses hard-expire\b/i,
      placeholders: ['copyDays'],
      app: [],
    },
    statements: [
      {
        surface: 'www',
        key: `${PRICING}.trustSection.points.4.body`,
        mode: 'placeholder',
        name: 'copyDays',
      },
      {
        surface: 'docs',
        mode: 'literal',
        file: 'subscription-licensing-renewal.md',
        anchor: 'License Renewal on Machines',
        expect: [LICENSE_RULE_VALUES.copyLicenseDays],
      },
      {
        surface: 'docs',
        mode: 'literal',
        file: 'subscription-licensing-operations.md',
        anchor: 'After a subscription ends',
        expect: [LICENSE_RULE_VALUES.copyLicenseDays],
      },
    ],
    notStatedOn: [
      {
        surface: 'terms',
        reason:
          'the Terms leave license validity windows to the software (Section 7.3 grace and Section 8) and name no copy or refresh period',
      },
    ],
  },
  {
    id: 'annual-saving-percent',
    summary:
      'Paying annually saves this whole percent against twelve monthly payments (the smallest saving among the self-serve paid plans).',
    value: annualSavingPercent(),
    unit: 'percent',
    source: 'rule-registry.ts annualSavingPercent() over constants.ts PLAN_PRICING',
    topic: {
      // A saving stated as "saves N%", a markup "N% more than annual", or a percentage in a sentence about annual or
      // yearly billing, plans or prices (the scope check-pricing-consistency judged before the rule moved here).
      en: /\bsaves?\s+(?:\d+(?:\.\d+)?|\{\{percent\}\})\s?%|\b\d+(?:\.\d+)?\s?% (?:more|less|off) than (?:annual|monthly)\b|\b(?:annual(?:ly)?|yearly)\s+(?:billing|plans?|prices?|payments?|subscriptions?)\b[^.]*?\d+(?:\.\d+)?\s?%|\bbill(?:s|ed)? (?:annually|yearly)\b[^.]*?\d+(?:\.\d+)?\s?%/i,
      placeholders: ['percent'],
      app: [],
    },
    statements: [
      {
        surface: 'www',
        key: `${PRICING}.faq.items.#billing.answer`,
        mode: 'placeholder',
        name: 'percent',
      },
      {
        surface: 'www',
        key: `${PRICING}.ui.price.orYearlySave`,
        mode: 'placeholder',
        name: 'percent',
      },
      {
        surface: 'portal',
        key: 'billing:annualSwitchButton',
        mode: 'placeholder',
        name: 'percent',
        renderedBy:
          'private/account/web/src/pages/Subscription.tsx ANNUAL_SAVINGS_PERCENT (the smallest saving over PLAN_PRICING, as annualSavingPercent())',
      },
    ],
    notStatedOn: [
      {
        surface: 'terms',
        reason:
          'Terms 9.1 says the annual price is lower than twelve (12) monthly payments and names no percentage, so a price change never edits the Terms',
      },
      {
        surface: 'docs',
        reason: 'the docs state per-license prices (plan-limits table) and no saving',
      },
    ],
    retired: [
      // The monthly markup phrasing ("monthly billing costs 15% more than annual", MONTHLY_BILLING_MARKUP): a second
      // figure for one fact, replaced by "Annual saves 13%" (operator decision 2026-12-17). Moved here from
      // check-pricing-consistency's annual-saving check.
      {
        en: /\bmonthly billing costs \d+(?:\.\d+)?\s?% more\b|\b\d+(?:\.\d+)?\s?% more than annual\b/i,
        since: '2026-12-17',
        number: 15,
      },
    ],
  },
];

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
];
