/**
 * The licensing rule registry: every licensing and pricing rule the public surfaces state, its one value, and every
 * place that states it, so check-rule-registry can hold each statement to the value in every language.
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
 *
 * The rules on counting machines stand in rule-registry-machines.ts.
 *
 * The statement types, the shared statements and RULE_EXEMPT live in rule-registry-statements.ts.
 */

import {
  ENTERPRISE_MIN_FLOATING_LICENCES,
  FREE_MONTHS_A_YEAR,
  MACHINE_AUTO_RELEASE_HOURS,
  MACHINE_ID_GRACE_PERIOD_DAYS,
  MACHINES_PER_LICENSE,
  MONTHLY_MACHINES_PER_LICENSE,
  MONTHLY_MACHINES_PER_SLOT_NO_CHARGE,
} from './constants.js';
import { LICENSE_RULE_VALUES } from './license-rule-values.js';
import { MACHINE_RULES } from './rule-registry-machines.js';
import {
  type LicensingRule,
  type LiteralCatalogStatement,
  PRICING,
  S,
} from './rule-registry-statements.js';

export type {
  AppStatement,
  AppSurface,
  DocsStatement,
  LicensingRule,
  RuleStatement,
} from './rule-registry-statements.js';
export { RULE_EXEMPT } from './rule-registry-statements.js';

/**
 * The four rules of 2026-12-18 that the machine rule replaced. They keep their topics and no statement: any statement
 * found is an unregistered one, so a leftover turns the gate red.
 */
const REPLACED = 'replaced by the machine rule of 2026-12-23; no text states it any more';
const NOWHERE = (['www', 'terms', 'docs'] as const).map((surface) => ({
  surface,
  reason: REPLACED,
}));
/** Terms 6.5, version 2026-12-18: the renewals of a no-charge plan after a paid one ended. No constant is left for it. */
const TERMS_SOFT_LANDING_DAYS = 30;

export const LICENSING_RULES: readonly LicensingRule[] = [
  ...MACHINE_RULES,
  {
    id: 'slot-hold-hours',
    summary:
      'Until the next Terms: a machine holds a slot while a license is issued or renewed on it and for this many hours after.',
    value: MACHINE_AUTO_RELEASE_HOURS,
    unit: 'hours',
    source: 'constants.ts MACHINE_AUTO_RELEASE_HOURS',
    topic: {
      en: /\bfor (?:\d+|\{\{hours\}\}) hours after\b|\b(?:five \(5\)|\d+) hours after (?:the|its|a) last\b|\b\d+ hours after (?:a machine's last|a license was last)\b|\brestarts the (?:\d+|\{\{hours\}\}) hours\b|\b\d+ hours of inactivity\b/i,
      placeholders: ['hours'],
      app: ['slotHoldHours'],
    },
    statements: [],
    notStatedOn: NOWHERE,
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
      'Until 2026-12-23: each license covers at most this many different machines in a UTC calendar month on a paid plan.',
    value: MONTHLY_MACHINES_PER_LICENSE,
    unit: 'machines',
    source: 'constants.ts MONTHLY_MACHINES_PER_LICENSE',
    topic: {
      en: /\b(?:\d+|five(?: \(5\))?) different machines\b/i,
      placeholders: [],
      app: [],
    },
    statements: [],
    notStatedOn: NOWHERE,
    retired: [
      { en: /\bmany machines over time\b/i, since: '2026-12-21' },
      // The portal's `"The number of distinct machines you can manage is unlimited."` (common.json machineSlotsBannerUnlimited, unused since the slots moved to the Usage tab, deleted on the monthly rule).
      {
        en: /\bunlimited\b[^.\n]*\b(?:distinct|different) machines\b|\b(?:distinct|different) machines\b[^.\n]*\bunlimited\b/i,
        since: '2026-12-21',
      },
    ],
  },
  {
    id: 'monthly-machines-per-slot-no-charge',
    summary:
      'Until 2026-12-23: on a plan provided at no charge the monthly figure is this many different machines per machine slot.',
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
      by: 'an Order Form, per subscription (operator ruling 2026-12-21)',
      en: /\bunless (?:an|the) Order Form states otherwise\b|\b(?:or )?the (?:number|figure) (?:an|the) Order Form states\b/i,
    },
    statements: [],
    notStatedOn: NOWHERE,
  },
  {
    id: 'enterprise-minimum',
    summary: 'Enterprise starts at this many licenses.',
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
    ],
    notStatedOn: [
      {
        surface: 'terms',
        reason:
          'the Terms and the Enterprise license state the machines of the smallest Enterprise (enterprise-machines-not-agreed)',
      },
      {
        surface: 'docs',
        reason:
          'the docs state the Enterprise minimum only in the plan-limits table, rendered from PLAN_LIMIT_TABLE by gen-docs in English and through {{limit:ENTERPRISE.floatingMin}} in every locale; check-pricing-consistency holds both',
      },
    ],
  },
  {
    id: 'enterprise-machines-not-agreed',
    summary:
      'An Enterprise subscription covers this many machines where the Order Form states no number: those of the smallest Enterprise (Terms 6.4, ESL definitions).',
    value: ENTERPRISE_MIN_FLOATING_LICENCES * MACHINES_PER_LICENSE,
    unit: 'machines',
    source: 'constants.ts ENTERPRISE_MIN_FLOATING_LICENCES times MACHINES_PER_LICENSE',
    topic: {
      en: /\b[a-z ]+ \(\d+\) (?:Machines\.|where none is stated\b)/i,
      placeholders: ['enterpriseMachines'],
      app: ['enterpriseMachines'],
    },
    statements: [
      S.www('faq.items.#enterprise.answer', 'enterpriseMachines'),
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
          ja: 'the ja definition states the default as "(記載がない場合は200)", digits alone, as Japanese contract drafting does in a parenthesis',
          ko: 'the ko definition states the default as "(기재가 없는 경우 200)", digits alone in a parenthesis',
        },
      },
    ],
    notStatedOn: [
      {
        surface: 'docs',
        reason: 'the docs say that an order names the number of machines and give no default',
      },
    ],
  },
  {
    id: 'machine-id-grace-days',
    summary:
      'A license is accepted for this many days from the day it was issued, also when its machine id no longer matches (a VM moved to new hardware), and after a refresh the moved machine counts as the same machine.',
    value: MACHINE_ID_GRACE_PERIOD_DAYS,
    unit: 'days',
    source: 'constants.ts MACHINE_ID_GRACE_PERIOD_DAYS (renet MachineIDGracePeriod, held equal)',
    topic: {
      en: /\b(?:40|forty|\{\{graceDays\}\})[- ]day grace\b|\bkeep working for (?:\d+|\{\{graceDays\}\}) days\b|\baccepted for \d+ days from the day it was issued\b/i,
      placeholders: ['graceDays'],
      app: [],
    },
    statements: [
      {
        ...S.graceFaq,
        mode: 'placeholder',
        name: 'graceDays',
      },
      S.docsCounted,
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
      S.cliFreeGraceShort,
      S.docsCounted,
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
      "Until 2026-12-23: for this many days after a paid plan ends, a renewal over a no-charge plan's machine limit still passes.",
    value: TERMS_SOFT_LANDING_DAYS,
    unit: 'days',
    source: 'Terms 6.5 of 2026-12-18; the product refuses no renewal for the number of machines',
    topic: {
      en: /\b(?:\d+|thirty \(30\)|\{\{softDays\}\}|\{\{days\}\}) days after (?:a |its )?paid (?:plan|Subscription)\b|\bafter a paid plan ends, machines over\b|\b\d+-day soft landing\b/i,
      placeholders: ['softDays'],
      app: ['softLandingDays'],
    },
    statements: [],
    notStatedOn: NOWHERE,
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
        surface: 'www',
        reason:
          'the pricing page states how often a copy renews (copy-renewal-days), not when its license ends',
      },
      {
        surface: 'terms',
        reason:
          'the Terms leave license validity windows to the software (Section 7.3 grace and Section 8) and name no copy or refresh period',
      },
    ],
  },
  {
    id: 'copy-renewal-days',
    summary:
      "A copy's (fork's) repository license is due for refresh after this many days, so the software contacts the account server about that often for a copy.",
    value: LICENSE_RULE_VALUES.copyRenewalDays,
    unit: 'days',
    source: 'license-rule-values.ts copyRenewalDays (account computeRepoLicenseWindows)',
    topic: {
      en: /\bevery (?:\d+|\{\{copyRenewalDays\}\}) days for a copy\b/i,
      placeholders: ['copyRenewalDays'],
      app: [],
    },
    statements: [
      ...(['faq.items.#contact.answer', 'ui.licenseContact'] as const).map(
        (key) =>
          ({
            surface: 'www',
            key: `${PRICING}.${key}`,
            mode: 'literal',
            why: 'the sentence is approved as one text (licence-contact.md section 6) and carries both periods as figures',
            expect: [LICENSE_RULE_VALUES.copyRenewalDays],
          }) satisfies LiteralCatalogStatement
      ),
      {
        surface: 'docs',
        mode: 'literal',
        file: 'subscription-licensing.md',
        anchor: 'What the license check sends',
        expect: [LICENSE_RULE_VALUES.copyRenewalDays],
      },
    ],
    notStatedOn: [
      {
        surface: 'terms',
        reason: 'the Terms name no copy or refresh period (see copy-license-days)',
      },
    ],
  },
  {
    id: 'annual-free-months',
    summary:
      'A year of a self-serve plan costs ten monthly payments, so this many months are free.',
    value: FREE_MONTHS_A_YEAR,
    unit: 'months',
    source: 'constants.ts FREE_MONTHS_A_YEAR; price-lists.test.ts holds every price list to it',
    topic: {
      en: /(?:\b(?:\d+|one|two|three)|\{\{freeMonths\}\}) months?(?: are)? free\b/i,
      placeholders: ['freeMonths'],
      app: ['freeMonths'],
    },
    statements: [
      {
        surface: 'www',
        key: `${PRICING}.faq.items.#billing.answer`,
        mode: 'placeholder',
        name: 'freeMonths',
        incidental: [{ value: 2, is: 'the two weeks until an invoice is due' }],
      },
      {
        surface: 'www',
        key: `${PRICING}.ui.price.orYearlySave`,
        mode: 'placeholder',
        name: 'freeMonths',
      },
      {
        surface: 'portal',
        key: 'billing:annualSwitchButton',
        mode: 'placeholder',
        name: 'freeMonths',
        renderedBy: 'private/account/web/src/pages/Subscription.tsx (FREE_MONTHS_A_YEAR)',
      },
    ],
    notStatedOn: [
      {
        surface: 'terms',
        reason:
          'Terms 9.1 says the annual price is lower than twelve (12) monthly payments and names no figure, so a price change never edits the Terms',
      },
      {
        surface: 'docs',
        reason: 'the docs state per-license prices (plan-limits table) and no saving',
      },
    ],
    retired: [
      // The monthly markup phrasing (`"monthly billing costs 15% more than annual"`): replaced by a saving on 2026-12-17.
      {
        en: /\bmonthly billing costs \d+(?:\.\d+)?\s?% more\b|\b\d+(?:\.\d+)?\s?% more than annual\b/i,
        since: '2026-12-17',
        number: 15,
      },
      // The saving in percent (`"Annual saves 13%"`): a year costs ten months since the operator ruling of 2026-12-24.
      {
        en: /\b(?:annual(?:ly)?|yearly)\s+(?:billing |payment )?saves?\s+(?:\d+(?:\.\d+)?|\{\{percent\}\})\s?%|\(save (?:\d+|\{\{percent\}\})\s?%\)/i,
        since: '2026-12-24',
        number: 13,
      },
    ],
  },
];
