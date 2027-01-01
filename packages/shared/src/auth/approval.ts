/**
 * Which console runs ask for a passkey tap, decided the same way by the account server (which
 * refuses a run without its approval) and the web console (which shows the tap before the run)
 * (PLAN-config-unlock-security Design B1, B3).
 *
 * A run needs a tap when the one rule of approval-tier.ts says so, when its command is `destructive` or
 * a delete command and the run is not a preview, or when it is a first login: a password goes to a machine
 * to put the config's key there.
 * A run always asks, whatever a Dangerously allow window says, when it is a delete command or a
 * first login, acts on a grand repo, or was proposed by the AI in a user's chat.
 *
 * `runNeedsApproval` is the decision whether a run asks at all, and honours a preview run.
 * `alwaysAskReasons` only names why an asking run cannot ride a Dangerously allow window: it
 * ignores the preview flag, so a dry-run of a delete command still lists `delete` while
 * `runNeedsApproval` says it needs no tap. A caller reads the reasons for a run that needs approval.
 */
import type { ApprovalTier, ContractCommand } from '../cli-contract/types.js';
import { parseRef } from '../ref/index.js';
import { approvalOf, type NamedRepo, type TierEntry } from './approval-tier.js';
import {
  type FirstLoginEntry,
  isFirstLogin,
  logsInWithPassword,
  optionGiven,
} from './first-login.js';
import { isPreviewRun } from './preview-run.js';

/**
 * The last word of a command path that makes it a delete command (operator ruling 2026-12-01:
 * every delete command asks for a fresh tap, inside a Dangerously allow window too).
 */
const DELETE_VERBS: ReadonlySet<string> = new Set([
  'delete',
  'remove',
  'purge',
  'prune',
  'destroy',
  'deprovision',
  'clear',
  'unset',
  'gc',
  'cleanup',
  'evict',
  'retire',
  'wipe',
  'drop',
  'uninstall',
]);

/** Whether a command path names a delete command: its last word is a delete verb. */
export function isDeleteCommand(pathKey: string): boolean {
  const words = pathKey.trim().split(/\s+/);
  return DELETE_VERBS.has(words[words.length - 1] ?? '');
}

/** What the tap decision reads of a command: its row, and the slots that can name a repository. */
export interface ApprovalEntry extends TierEntry, Partial<GrandEntry> {
  pathKey?: string;
}

interface ApprovalRun {
  params: Record<string, unknown>;
  positionals?: Record<string, unknown>;
  pathKey?: string;
}

/**
 * The repository a run names, by its name alone. A name cannot settle it: `shop:latest` may be the original itself, which
 * only the executor can tell, since it opens the config.
 */
export function namedRepoOf(entry: Partial<GrandEntry>, run: ApprovalRun): NamedRepo {
  const slots = { positionals: [], options: [], ...entry };
  if (slots.createsGrand || namesGrandTarget(slots, run)) return 'grand';
  return repoSlotsOf(slots, run).some((value) => value !== undefined && value !== null)
    ? 'fork'
    : 'none';
}

/** How a run is confirmed, as far as its names tell: the one rule of approval-tier.ts. */
export function approvalTierOf(entry: ApprovalEntry, run: ApprovalRun): ApprovalTier {
  return approvalOf(entry, { params: run.params, repo: namedRepoOf(entry, run) }).tier;
}

/**
 * Whether this run needs a passkey tap: its tier is one, it is a destructive or delete command that is no preview, or a
 * first login. The second reason asks for more than the signed table does and goes once the executor checks the tier.
 */
export function runNeedsApproval(entry: ApprovalEntry, request: ApprovalRun): boolean {
  const pathKey = entry.pathKey ?? request.pathKey ?? '';
  if (logsInWithPassword(pathKey, request.params)) return true;
  const dangerous = entry.severity === 'destructive' || isDeleteCommand(pathKey);
  if (dangerous && !isPreviewRun(entry, request.params)) return true;
  return entry.reversibility !== undefined && approvalTierOf(entry, request) === 'tap';
}

/**
 * A repo ref names a grand repo when it is bare, carries the reserved `base` tag, or cannot be read:
 * a ref that does not parse, an empty string and a non-string value all fail closed. Only an absent
 * value (undefined or null) names no repo.
 */
function namesGrand(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  const refs = Array.isArray(value) ? value : [value];
  return refs.some((ref) => {
    if (typeof ref !== 'string' || ref.length === 0) return true;
    try {
      const tag = parseRef(ref).tag;
      return tag === undefined || tag === 'base';
    } catch {
      return true;
    }
  });
}

/** The slice of a contract command the grand-repo decision reads. */
export interface GrandEntry
  extends Pick<
    ContractCommand,
    'positionals' | 'options' | 'createsGrand' | 'readsGrandOnly' | 'repoArg'
  > {}

/** The values of every slot of the run that names a repository. */
function repoSlotsOf(
  entry: GrandEntry,
  request: { params: Record<string, unknown>; positionals?: Record<string, unknown> }
): unknown[] {
  const positionals = request.positionals ?? {};
  return [
    ...entry.positionals
      .filter((positional) => positional.kind === 'repo-ref')
      .map((positional) => positionals[positional.name]),
    ...entry.options
      .filter((option) => option.long === entry.repoArg || (option.kinds ?? []).includes('repo'))
      .map((option) => request.params[option.long]),
  ];
}

/** Whether a repo-ref positional or a repo option of the run names a grand repo. */
function namesGrandTarget(
  entry: GrandEntry,
  request: { params: Record<string, unknown>; positionals?: Record<string, unknown> }
): boolean {
  return repoSlotsOf(entry, request).some(namesGrand);
}

/**
 * Options that turn a `readsGrandOnly` run into a change of the live repo it reads: `--cold` stops
 * its containers for the snapshot, and `--accept-identity-change` replaces its backup baseline.
 * Only live-repo changes wait for a passkey (operator ruling ASKED:2026-12-14T08:59Z), so such a
 * run is judged like any other command on that repo.
 */
const LIVE_CHANGE_OPTIONS = ['cold', 'accept-identity-change'] as const;

/**
 * Whether this run of a command only reads the live repo it names: the contract says so
 * (`readsGrandOnly`, a fork or a snapshot) and the run sets no option that changes that repo.
 */
export function readsGrandOnlyRun(
  entry: Pick<ContractCommand, 'readsGrandOnly'>,
  params: Record<string, unknown>
): boolean {
  if (!entry.readsGrandOnly) return false;
  return !LIVE_CHANGE_OPTIONS.some((option) => optionGiven(params[option]));
}

/**
 * Whether a run acts on a grand repo (Design B3): the command creates one, or a repo-ref positional
 * or option names a grand ref (bare, tagged `base`, or one that does not parse, which fails closed). The server holds no config, so a bare ref counts as grand whatever the
 * config says; a run that only reads the grand repo (`readsGrandOnlyRun`) does not count.
 */
export function targetsGrand(
  entry: GrandEntry,
  request: { params: Record<string, unknown>; positionals?: Record<string, unknown> }
): boolean {
  if (readsGrandOnlyRun(entry, request.params)) return false;
  if (entry.createsGrand) return true;
  return namesGrandTarget(entry, request);
}

/**
 * Why a run asks for a fresh tap whatever a Dangerously allow window says: a delete command, a
 * grand repo, a first login on a machine, or a command an AI proposed in a user's chat. Empty when a live window may admit it.
 */
export type AlwaysAskReason = 'delete' | 'grand' | 'first-login' | 'ai-chat';

export function alwaysAskReasons(
  entry: GrandEntry & FirstLoginEntry & { pathKey: string },
  request: { params: Record<string, unknown>; positionals?: Record<string, unknown> },
  origin: 'console' | 'ai-chat' = 'console'
): AlwaysAskReason[] {
  const reasons: AlwaysAskReason[] = [];
  if (isDeleteCommand(entry.pathKey)) reasons.push('delete');
  if (targetsGrand(entry, request)) reasons.push('grand');
  if (isFirstLogin(entry, request.params)) reasons.push('first-login');
  if (origin === 'ai-chat') reasons.push('ai-chat');
  return reasons;
}
