/** The licensing rules on how machines are counted (operator order 2026-12-23); rule-registry.ts reads them with the others. */

import {
  MACHINES_PER_LICENSE,
  NEW_MACHINE_FREE_DAYS,
  NEW_MACHINES_AT_ONCE_MAX,
  OVER_LIMIT_ALL_MACHINES_DAYS,
  REMOVED_MACHINE_RETURN_DAYS,
  REMOVED_MACHINE_UNDO_HOURS,
} from './constants.js';
import {
  type AppPlaceholderStatement,
  type LegalStatement,
  type LicensingRule,
  type PlaceholderStatement,
  PRICING,
  S,
  TERMS_65,
} from './rule-registry-statements.js';

/** A clause of Terms 6.5, by its place in the section. */
const terms65 = (index: number): LegalStatement => ({
  surface: 'terms',
  key: `${TERMS_65}.${index}`,
  mode: 'legal',
});

export const MACHINE_RULES: readonly LicensingRule[] = [
  {
    id: 'machines-per-license',
    summary: 'One license of a paid plan covers this many machines at the same time.',
    value: MACHINES_PER_LICENSE,
    unit: 'machines',
    source: 'constants.ts MACHINES_PER_LICENSE',
    topic: {
      en: /\blicen[cs]es? covers? (?:up to )?(?:\d+|five|\{\{perLicense\}\}) machines\b|\beach for (?:\d+|five) machines\b|\b(?:\d+|five) machines? (?:per|a) licen[cs]e\b/i,
      placeholders: ['perLicense'],
      app: ['perLicense'],
    },
    override: {
      by: 'an order, per subscription (`order_machines`)',
      en: /\bunless (?:your|an|the) order says otherwise\b|\bor the order's number\b/i,
    },
    statements: [
      terms65(1),
      S.www('faq.items.#machines.answer', 'perLicense'),
      S.www('table.rows.machines.tip', 'perLicense'),
      S.www('table.trustLine.noLicense', 'perLicense'),
      S.www('machinesBand.heading', 'perLicense'),
      S.www('machinesBand.figureLabel', 'perLicense'),
      S.www('without.price.rediacc', 'perLicense'),
      S.www('sizeIt.licenses.one', 'perLicense'),
      S.www('payFor.paid.rule', 'perLicense'),
      S.www('payFor.switchedOff', 'perLicense'),
      S.www('faq.items.#shop.answer', 'perLicense'),
      ...[
        'forCtos.techDiff.rows.0.rediacc',
        'forCeos.techDiff.rows.0.rediacc',
        'forCeos.comparison.description',
      ].map(
        (key): PlaceholderStatement => ({
          surface: 'www',
          key: `pages.personaPages.${key}`,
          mode: 'placeholder',
          name: 'perLicense',
        })
      ),
      {
        surface: 'www',
        key: `${PRICING}.plans.enterprise.description`,
        mode: 'literal',
        why: 'the Enterprise card has no published total, so pricing.astro never renders its description',
        expect: [MACHINES_PER_LICENSE],
      },
      S.technicalTooltip,
      S.docsTwoKinds,
      S.docsMachines,
      {
        surface: 'docs',
        mode: 'literal',
        file: 'account-management.md',
        anchor: 'Plan limits',
        expect: [MACHINES_PER_LICENSE],
      },
      ...(
        [
          ['credit', 'MoneyDialogs.tsx CreditDialog'],
          ['facts', 'FeeFacts.tsx'],
        ] as const
      ).map(
        ([group, where]): AppPlaceholderStatement => ({
          surface: 'portal',
          key: `adminPartnerProgram:${group}.machinesHint`,
          mode: 'placeholder',
          name: 'perLicense',
          renderedBy: `private/account/web/src/pages/admin/partner-program/${where} (MACHINES_PER_LICENSE)`,
        })
      ),
      {
        surface: 'email',
        key: 'termsNotice.machines',
        mode: 'placeholder',
        name: 'perLicense',
        renderedBy: 'private/account/src/email/templates/legal.ts (MACHINES_PER_LICENSE)',
      },
    ],
  },
  {
    id: 'new-machine-free-days',
    summary: 'A machine is free, and not counted, for this many days from its first license.',
    value: NEW_MACHINE_FREE_DAYS,
    unit: 'days',
    source: 'constants.ts NEW_MACHINE_FREE_DAYS',
    topic: {
      en: /\b(?:its|their|the) first (?:\d+|seven|\{\{(?:newDays|freeDays|days)\}\}) days\b/i,
      placeholders: ['newDays'],
      app: ['freeDays'],
    },
    statements: [
      terms65(2),
      terms65(3),
      S.www('faq.items.#machines.answer', 'newDays'),
      S.www('table.rows.machines.tip', 'newDays'),
      S.www('machinesBand.body', 'newDays'),
      S.www('machinesBand.newMachine', 'newDays'),
      S.www('machinesBand.figureLabel', 'newDays'),
      S.www('sizeIt.machines.helper', 'newDays'),
      S.www('payFor.not.newMachine', 'newDays'),
      S.docsTwoKinds,
      S.docsMachines,
      S.docsRemove,
      {
        surface: 'docs',
        mode: 'literal',
        file: 'subscription-licensing-slots.md',
        anchor: 'Clusters',
        expect: [NEW_MACHINE_FREE_DAYS],
      },
      {
        surface: 'cli',
        key: 'errors.license.newMachinesReached',
        mode: 'placeholder',
        name: 'days',
        renderedBy:
          'packages/cli/src/services/account/licensed-machines.ts machineRefusal (NEW_MACHINE_FREE_DAYS)',
      },
      {
        surface: 'portal',
        key: 'machines:planNote',
        mode: 'placeholder',
        name: 'days',
        renderedBy:
          'private/account/web/src/pages/MachineSlots.tsx PlanNote (NEW_MACHINE_FREE_DAYS)',
      },
      {
        surface: 'portal',
        key: 'dashboard:inventory.slotsDetail',
        mode: 'placeholder',
        name: 'days',
        renderedBy:
          'private/account/web/src/components/inventory/UsageStrip.tsx machines tile (NEW_MACHINE_FREE_DAYS)',
      },
      {
        surface: 'email',
        key: 'machines.willCount.body',
        mode: 'placeholder',
        name: 'freeDays',
        renderedBy: 'private/account/src/email/templates/machines.ts (NEW_MACHINE_FREE_DAYS)',
      },
      {
        surface: 'email',
        key: 'termsNotice.machines',
        mode: 'placeholder',
        name: 'freeDays',
        renderedBy: 'private/account/src/email/templates/legal.ts (NEW_MACHINE_FREE_DAYS)',
      },
    ],
  },
  {
    id: 'new-machines-at-once',
    summary:
      'A plan may have as many new machines at once as it covers, and never more than this many without an order.',
    value: NEW_MACHINES_AT_ONCE_MAX,
    unit: 'machines',
    source: 'constants.ts NEW_MACHINES_AT_ONCE_MAX',
    topic: {
      en: /\b(?:at most|more than|up to) (?:\d+|\{\{newMax\}\})(?: new machines)? unless (?:your|an|the) order says otherwise\b/i,
      placeholders: ['newMax'],
      app: [],
    },
    override: {
      by: 'an order, per subscription (`order_new_machines`)',
      en: /\bunless (?:your|an|the) order says otherwise\b|\bor the order's number\b/i,
    },
    statements: [
      terms65(2),
      S.www('machinesBand.body', 'newMax'),
      S.www('faq.items.#machines.answer', 'newMax'),
      {
        surface: 'docs',
        mode: 'literal',
        file: 'subscription-licensing-slots.md',
        anchor: 'How a machine is counted',
        expect: [NEW_MACHINES_AT_ONCE_MAX, NEW_MACHINES_AT_ONCE_MAX, NEW_MACHINES_AT_ONCE_MAX],
      },
    ],
  },
  {
    id: 'all-machines-wait-days',
    summary:
      'New work waits on the extra machines at once, and on all machines this many days after the owner was told.',
    value: OVER_LIMIT_ALL_MACHINES_DAYS,
    unit: 'days',
    source: 'constants.ts OVER_LIMIT_ALL_MACHINES_DAYS',
    topic: {
      en: /\bafter (?:\d+|thirty|\{\{overDays\}\}) days on all machines\b/i,
      placeholders: ['overDays'],
      app: ['overDays'],
    },
    statements: [
      terms65(4),
      terms65(5),
      S.www('faq.items.#limit.answer', 'overDays'),
      S.www('machinesBand.over', 'overDays'),
      S.www('trustSection.points.4.body', 'overDays'),
      {
        surface: 'docs',
        mode: 'literal',
        file: 'subscription-licensing-slots.md',
        anchor: 'Over the limit',
        expect: [OVER_LIMIT_ALL_MACHINES_DAYS, OVER_LIMIT_ALL_MACHINES_DAYS],
      },
      {
        surface: 'cli',
        key: 'warnings.machinesOverPlanFrom',
        mode: 'prose',
        renderedBy:
          "packages/cli/src/services/account/machine-view.ts overPlanNotice (the server's allWaitFrom date)",
      },
      {
        surface: 'portal',
        key: 'machines:overPlanFrom',
        mode: 'prose',
        renderedBy:
          "private/account/web/src/components/machines/PlanMachinesSummary.tsx (the server's allWaitFrom date)",
      },
    ],
  },
  {
    id: 'removed-machine-return-days',
    summary: 'A removed machine may be added again, or comes back by itself, after this many days.',
    value: REMOVED_MACHINE_RETURN_DAYS,
    unit: 'days',
    source: 'constants.ts REMOVED_MACHINE_RETURN_DAYS',
    topic: {
      en: /\bstill in use after (?:\d+|seven|\{\{(?:days|returnDays)\}\}) days\b/i,
      placeholders: ['returnDays'],
      app: ['returnDays'],
    },
    statements: [
      terms65(3),
      S.www('faq.items.#machines.answer', 'returnDays'),
      S.docsRemove,
      S.cliRemovalNote('days'),
      {
        surface: 'email',
        key: 'machines.changes.goesOn',
        mode: 'placeholder',
        name: 'returnDays',
        renderedBy: 'private/account/src/email/templates/machines.ts (REMOVED_MACHINE_RETURN_DAYS)',
      },
    ],
  },
  {
    id: 'removed-machine-undo-hours',
    summary: 'An owner or admin can undo the removal of a machine for this many hours.',
    value: REMOVED_MACHINE_UNDO_HOURS,
    unit: 'hours',
    source: 'constants.ts REMOVED_MACHINE_UNDO_HOURS',
    topic: {
      en: /\bundo (?:that within|the removal within|this for) (?:\d+|\{\{(?:hours|undoHours)\}\}) hours\b/i,
      placeholders: ['undoHours'],
      app: ['undoHours'],
    },
    statements: [
      terms65(3),
      S.docsRemove,
      S.cliRemovalNote('hours'),
      {
        surface: 'portal',
        key: 'machines:removeBody',
        mode: 'placeholder',
        name: 'hours',
        renderedBy:
          'private/account/web/src/components/machines/MachineTable.tsx actionsOf (REMOVED_MACHINE_UNDO_HOURS)',
      },
    ],
    notStatedOn: [
      {
        surface: 'www',
        reason:
          'the pricing page says a removed place is free at once and leaves the rest to the docs',
      },
    ],
  },
];
