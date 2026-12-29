/**
 * THE ONE RULE for how a run is confirmed: not at all, by a click, or by a passkey. Every place asks it (the web console,
 * the terminal, the assistant's card, a connected AI, the account server and the executor), so a command never asks for
 * more in one place than in another without a reason that is written down.
 *
 * It reads the command's row of the signed reversibility table and what the run sets, and nothing else:
 *   1. a preview changes nothing and asks nothing, except where it logs in with a password. Beside this rule the preview of
 *      a change to an original asks for the passkey in an organization without a policy (`originalWithoutPolicy`): that rule
 *      reads the command and not its options, so no option is a way around it;
 *   2. the row's tier for the repository the run names: a copy has a tier of its own, and a repository nobody can tell
 *      counts as an original. A command that names no repository at all takes the row's tier for originals too, since its
 *      row has one tier only;
 *   3. a condition of the row that holds replaces that tier (`permitKind.when`);
 *   4. an option that raises the level of the run raises the tier, never lowers it; a level can also hold for each run that
 *      leaves a switch out (`unless`);
 *   5. the answer to a secret question of an app asks for the passkey.
 *
 * WHO KNOWS THE REPOSITORY. Only a place that holds the config can tell a copy from an original: `shop:latest` may be the
 * original itself. The account server sees names alone, so it passes on the tier the browser worked out and the executor,
 * which opens the config, works it out again and refuses a run that brought less.
 *
 * A CLICK IS NO PROOF. The account server cannot tell a click from none; only a passkey is checked there. `click` says what
 * a page has to ask, and `tap` what a server may insist on.
 */
import type {
  ApprovalCondition,
  ApprovalTier,
  CommandSeverity,
  ContractCommand,
  ContractOptionLevel,
  ContractReversibility,
  ReversibilityClass,
} from '../cli-contract/types.js';
import { type FirstLoginEntry, isFirstLogin } from './first-login.js';
import { isPreviewRun } from './preview-run.js';
import { bringsSecretAnswer } from './secret-answer.js';

const TIER_RANK: Record<ApprovalTier, number> = { none: 0, click: 1, tap: 2 };
const CLASS_RANK: Record<ReversibilityClass, number> = { R: 0, U: 1, X: 2 };
const SEVERITY_RANK: Record<CommandSeverity, number> = { none: 0, caution: 1, destructive: 2 };

/** What the rule reads of a command. */
export interface TierEntry extends Pick<ContractCommand, 'severity' | 'preview'>, FirstLoginEntry {}

/** The repository a run names: an original, a copy, none at all, or one that nobody can tell. */
export type NamedRepo = 'grand' | 'fork' | 'none' | 'unknown';

export interface RunFacts {
  params: Readonly<Record<string, unknown>>;
  repo: NamedRepo;
  /** Conditions only some places can see, such as a copy that would replace an original on the other machine. */
  holds?: ReadonlySet<ApprovalCondition>;
}

export interface Approval {
  tier: ApprovalTier;
  class: ReversibilityClass;
  severity: CommandSeverity;
  /** What decided, for the page to say and for a test to hold: the row, a condition, or the options that raised it. */
  because: readonly string[];
}

/** Whether `given` is at least what `needed` asks for. */
export const satisfies = (given: ApprovalTier, needed: ApprovalTier): boolean =>
  TIER_RANK[given] >= TIER_RANK[needed];

/** An option counts as set unless its value is plainly absent or off, so a doubtful one raises the level. */
function isSet(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return value !== undefined && value !== null && value !== false && value !== '';
}

/**
 * What makes an option level hold for a run, for a page to name; empty where it does not hold. A level with `unless` holds
 * until every one of its switches is given as a plain `true`, so a doubtful value raises the level there too.
 */
export function heldBy(
  { options, unless }: Pick<ContractOptionLevel, 'options' | 'unless'>,
  params: Readonly<Record<string, unknown>>
): string[] {
  if (!unless) return options.filter((option) => isSet(params[option])).map((o) => `--${o}`);
  return options.filter((option) => params[option] !== true).map((o) => `without --${o}`);
}

/** The conditions that hold for a run: what the caller saw, and what the run itself shows. */
function conditionsOf(entry: TierEntry, { params, holds }: RunFacts): Set<ApprovalCondition> {
  const met = new Set(holds);
  if (isFirstLogin(entry, { ...params })) met.add('first-login');
  if (isPreviewRun(entry, { ...params })) met.add('preview');
  return met;
}

const higher = <T extends string>(rank: Record<T, number>, a: T, b: T): T =>
  rank[a] >= rank[b] ? a : b;

/** `approval` raised by one option level, where the run sets one of its options. */
function raised(
  approval: Approval,
  level: ContractOptionLevel,
  { params, repo }: RunFacts
): Approval {
  const by = heldBy(level, params);
  if (by.length === 0) return approval;
  return {
    tier: higher(TIER_RANK, approval.tier, tierFor(level.permitKind, repo)),
    class: higher(CLASS_RANK, approval.class, level.class),
    severity: higher(SEVERITY_RANK, approval.severity, level.severity),
    because: [...approval.because, ...by],
  };
}

const tierFor = ({ grand, fork }: ContractReversibility['permitKind'], repo: NamedRepo) =>
  repo === 'fork' ? fork : grand;

/** How a run has to be confirmed. A command without a row is not known here and asks for the passkey. */
export function approvalOf(entry: TierEntry, run: RunFacts): Approval {
  const { reversibility: row, severity } = entry;
  if (!row) return { tier: 'tap', class: 'X', severity, because: ['no-row'] };
  const met = conditionsOf(entry, run);
  if (met.has('preview') && !met.has('first-login')) {
    return { tier: 'none', class: 'R', severity: 'none', because: ['preview'] };
  }
  const { when } = row.permitKind;
  const own: Approval =
    when && met.has(when.condition)
      ? { tier: when.tier, class: row.class, severity, because: [when.condition] }
      : { tier: tierFor(row.permitKind, run.repo), class: row.class, severity, because: ['row'] };
  const asked = (row.optionLevels ?? []).reduce((so, level) => raised(so, level, run), own);
  return bringsSecretAnswer(run.params)
    ? { ...asked, tier: 'tap', because: [...asked.because, 'secret-answer'] }
    : asked;
}
