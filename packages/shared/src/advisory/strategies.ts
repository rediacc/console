/**
 * The fix strategy catalogue (PLAN-ai-security-fixes-mobile Design G), as typed data the CLI's fix
 * prompt, the executor holds and the web all read. Every strategy is asked through the question
 * card, never assumed; a strategy's `dataLoss` other than `none` makes its data-loss steps carry
 * their own card when they run (Design G3). `verbs` are contract path keys (`repo fork`), checked
 * against the CLI contract by RV6.
 */

export const STRATEGY_IDS = ['S1', 'S2', 'S3', 'S3a', 'S3b', 'S4', 'S5', 'S6', 'S7', 'S8'] as const;
export type StrategyId = (typeof STRATEGY_IDS)[number];

export const DATA_LOSS_LEVELS = ['none', 'possible', 'certain'] as const;
export type DataLossLevel = (typeof DATA_LOSS_LEVELS)[number];

/** Conditions a strategy needs; one that does not hold removes the strategy from the card. */
export const STRATEGY_PRECONDITIONS = [
  'fixed-image-available',
  'no-fixed-image',
  'cluster-repo',
  'backup-store',
  'no-database-volumes',
  'team-admin-answer',
] as const;
export type StrategyPrecondition = (typeof STRATEGY_PRECONDITIONS)[number];

export interface FixStrategy {
  id: StrategyId;
  title: string;
  verbs: readonly string[];
  preconditions: readonly StrategyPrecondition[];
  dataLoss: { level: DataLossLevel; reason: string };
  rollback: string;
  /** The strategy offered first on the card when its preconditions hold. */
  recommended: boolean;
  notes: string;
}

/**
 * The flags the strategy steps pass on each contract command (Design G's verb sequences and the
 * egress and read-only questions of G4), by command path key. The contract test holds every entry
 * to the CLI contract, so a flag a step needs and the CLI lacks fails there.
 */
export const STRATEGY_STEP_FLAGS: Readonly<Record<string, readonly string[]>> = {
  'repo fork': ['tag', 'immutable', 'up', 'read-only'],
  'repo freeze': ['maintenance-page', 'max'],
  'repo route switch': ['to'],
  'repo policy set': ['egress'],
  'repo down': ['checkpoint'],
  'repo canary create': ['image', 'weight'],
  'backup restore': ['at'],
};

export const FIX_STRATEGIES: readonly FixStrategy[] = [
  {
    id: 'S1',
    title: 'Rehearse on a fork, then apply in place',
    verbs: ['repo fork', 'repo up', 'repo health', 'advisory check'],
    preconditions: ['fixed-image-available'],
    dataLoss: {
      level: 'possible',
      reason:
        'None on success; a rollback to the immutable snapshot taken before the production change loses writes made after it.',
    },
    rollback: 'Restore the immutable snapshot fork taken before the production change.',
    recommended: true,
    notes:
      'The rehearsal fork reads the grand only, so it runs autonomously; egress is asked first and schedulers stay parked.',
  },
  {
    id: 'S2',
    title: 'In place with a snapshot',
    verbs: ['repo fork', 'repo up', 'repo health'],
    preconditions: ['fixed-image-available'],
    dataLoss: {
      level: 'possible',
      reason: 'A rollback to the snapshot loses writes made after it.',
    },
    rollback: 'Restore the immutable snapshot fork.',
    recommended: false,
    notes: 'For patch-level bumps.',
  },
  {
    id: 'S3',
    title: 'Fix on a fork, then promote',
    verbs: ['repo fork', 'repo up', 'repo health', 'advisory check', 'repo promote'],
    preconditions: ['fixed-image-available'],
    dataLoss: {
      level: 'certain',
      reason: 'Writes to the grand between the fork and the promote are lost.',
    },
    rollback: 'The old data is kept as a backup fork; promote it back.',
    recommended: false,
    notes: 'Always asked, with the gap in minutes.',
  },
  {
    id: 'S3a',
    title: 'Fix on a fork, then promote, with a write freeze',
    verbs: ['repo freeze', 'repo fork', 'repo up', 'repo health', 'repo promote', 'repo thaw'],
    preconditions: ['fixed-image-available'],
    dataLoss: {
      level: 'none',
      reason: 'Writes are frozen from the final fork to the promote.',
    },
    rollback: 'The old data is kept as a backup fork; promote it back.',
    recommended: false,
    notes: 'Downtime equals the freeze.',
  },
  {
    id: 'S3b',
    title: 'Fix on a fork, then promote, with catch-up',
    verbs: ['repo fork', 'repo up', 'repo health', 'repo merge', 'repo promote'],
    preconditions: ['fixed-image-available', 'no-database-volumes'],
    dataLoss: {
      level: 'possible',
      reason: 'The catch-up is a file-level merge; a conflicting write can be lost.',
    },
    rollback: 'The old data is kept as a backup fork; promote it back.',
    recommended: false,
    notes: 'Off for repos with database volumes.',
  },
  {
    id: 'S4',
    title: 'Blue-green by route switch',
    verbs: ['repo fork', 'repo up', 'repo health', 'repo route switch', 'repo promote'],
    preconditions: ['fixed-image-available'],
    dataLoss: {
      level: 'certain',
      reason: 'Writes to the grand that the fork did not see are lost on promote.',
    },
    rollback: 'Switch the route back with repo route reset.',
    recommended: false,
    notes: 'Instant switch-back.',
  },
  {
    id: 'S5',
    title: 'Canary',
    verbs: ['repo canary create', 'repo canary status', 'repo canary weight'],
    preconditions: ['fixed-image-available', 'cluster-repo'],
    dataLoss: {
      level: 'none',
      reason: 'The canary serves beside the current version.',
    },
    rollback: 'Remove the canary with repo canary remove.',
    recommended: false,
    notes: 'Cluster repos only.',
  },
  {
    id: 'S6',
    title: 'Backup first',
    verbs: ['backup snapshot', 'repo up', 'repo health'],
    preconditions: ['fixed-image-available', 'backup-store'],
    dataLoss: {
      level: 'possible',
      reason: 'A rollback through backup restore loses writes made after the snapshot.',
    },
    rollback: 'backup restore --at the snapshot.',
    recommended: false,
    notes: 'For repos with a backup store.',
  },
  {
    id: 'S7',
    title: 'Mitigate without upgrade',
    verbs: ['repo exec', 'repo down'],
    preconditions: ['no-fixed-image'],
    dataLoss: {
      level: 'none',
      reason: 'Costs availability, not data: a config change or a checkpointed stop.',
    },
    rollback: 'Revert the config change or bring the repo up again.',
    recommended: false,
    notes: 'When no fixed image exists.',
  },
  {
    id: 'S8',
    title: 'Skip, snooze or accept the risk',
    verbs: [],
    preconditions: ['team-admin-answer'],
    dataLoss: { level: 'none', reason: 'Only the case state changes.' },
    rollback: 'Reopen the case.',
    recommended: false,
    notes: "Needs a reason and a team admin's answer.",
  },
];

export function strategyById(id: StrategyId): FixStrategy {
  const s = FIX_STRATEGIES.find((x) => x.id === id);
  if (!s) throw new Error(`unknown fix strategy ${id}`);
  return s;
}

/**
 * The strategies whose preconditions all hold, recommended first, then catalogue order. S8 needs
 * only a team admin's answer, which the card routing supplies, so it is always eligible.
 */
export function eligibleStrategies(
  holds: ReadonlySet<StrategyPrecondition>
): readonly FixStrategy[] {
  const ok = FIX_STRATEGIES.filter((s) =>
    s.preconditions.every((p) => p === 'team-admin-answer' || holds.has(p))
  );
  return [...ok.filter((s) => s.recommended), ...ok.filter((s) => !s.recommended)];
}
