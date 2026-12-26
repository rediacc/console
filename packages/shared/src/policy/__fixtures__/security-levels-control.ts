/**
 * The control of `check:ci-security-levels` (PLAN-org-security-levels D2 step 1): four planted
 * defects the gate merges into the REAL registry and the REAL account schema before it judges
 * either. Each must fire as exactly one finding of its own check, and the plants together must
 * fire nothing else; a check that cannot fire on its plant makes the gate exit 1 naming that check.
 *
 * The plants are self-consistent on purpose, so each one trips one check and no other:
 *
 * - `coverage`: a column on a watched table that no registry entry stores and no
 *   NOT_SECURITY_COLUMNS line excuses.
 * - `stale`: an entry whose storage names a column the table does not have.
 * - `monotonic`: a preset entry whose Hardened floor is looser than its Standard one.
 * - `ceremony`: a key the gate is told is a ceremony, registered as a preset with levels.
 *
 * Never imported by runtime code; the gate is its only reader.
 */

import type { SecuritySetting } from '../security-levels.js';

/** The four checks the control proves, in the order the gate reports them. */
export const SECURITY_LEVELS_CONTROL_CHECKS = [
  'coverage',
  'stale',
  'monotonic',
  'ceremony',
] as const;
export type SecurityLevelsControlCheck = (typeof SECURITY_LEVELS_CONTROL_CHECKS)[number];

/** A column planted into a real watched table; `default` undefined means the column has none. */
export interface SecurityLevelsControlColumn {
  readonly table: string;
  readonly column: string;
  readonly default: unknown;
  readonly notNull: boolean;
}

/** The watched table every plant lands in; it must exist in the real schema. */
export const CONTROL_TABLE = 'config_stores';

/** One planted defect: the finding the gate must report for it, and what it adds to the world. */
export interface SecurityLevelsControlPlant {
  readonly check: SecurityLevelsControlCheck;
  /** The subject the gate's finding names (`<check>:<subject>` is the finding id). */
  readonly subject: string;
  readonly columns: readonly SecurityLevelsControlColumn[];
  readonly settings: readonly SecuritySetting[];
  /** Keys the gate is told are ceremonies for this plant. */
  readonly ceremonyKeys: readonly string[];
}

const CONTROLS = { soc2: ['CC6.1'], iso27001: ['A.8.5'] } as const;

export const SECURITY_LEVELS_CONTROL_PLANTS: readonly SecurityLevelsControlPlant[] = [
  {
    check: 'coverage',
    subject: `${CONTROL_TABLE}.security_levels_control_unregistered`,
    columns: [
      {
        table: CONTROL_TABLE,
        column: 'security_levels_control_unregistered',
        default: undefined,
        notNull: false,
      },
    ],
    settings: [],
    ceremonyKeys: [],
  },
  {
    check: 'stale',
    subject: 'control.staleStorage',
    columns: [],
    settings: [
      {
        key: 'control.staleStorage',
        class: 'config',
        scope: 'store',
        storage: { table: CONTROL_TABLE, columns: ['security_levels_control_missing'] },
        apply: { mode: 'excluded', reason: 'control plant: storage that matches nothing' },
        direction: 'true-stricter',
        controls: CONTROLS,
      },
    ],
    ceremonyKeys: [],
  },
  {
    check: 'monotonic',
    subject: 'control.nonMonotonic',
    columns: [
      {
        table: CONTROL_TABLE,
        column: 'security_levels_control_non_monotonic',
        default: 10,
        notNull: true,
      },
    ],
    settings: [
      {
        key: 'control.nonMonotonic',
        class: 'config',
        scope: 'store',
        storage: { table: CONTROL_TABLE, columns: ['security_levels_control_non_monotonic'] },
        apply: { mode: 'preset' },
        direction: 'lower-stricter',
        // Hardened 20 is LOOSER than Standard 10 under lower-stricter; Strict 5 is fine against both.
        levels: { standard: 10, hardened: 20, strict: 5 },
        controls: CONTROLS,
      },
    ],
    ceremonyKeys: [],
  },
  {
    check: 'ceremony',
    subject: 'control.ceremonyMarkedPreset',
    columns: [
      {
        table: CONTROL_TABLE,
        column: 'security_levels_control_ceremony',
        default: false,
        notNull: true,
      },
    ],
    settings: [
      {
        key: 'control.ceremonyMarkedPreset',
        class: 'config',
        scope: 'store',
        storage: { table: CONTROL_TABLE, columns: ['security_levels_control_ceremony'] },
        apply: { mode: 'preset' },
        direction: 'true-stricter',
        levels: { standard: false, hardened: true, strict: true },
        controls: CONTROLS,
      },
    ],
    ceremonyKeys: ['control.ceremonyMarkedPreset'],
  },
];
