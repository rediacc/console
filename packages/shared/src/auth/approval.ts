/**
 * Which console runs ask for a passkey tap, decided the same way by the account server (which
 * refuses a run without its approval) and the web console (which shows the tap before the run)
 * (PLAN-config-unlock-security Design B1, B3).
 *
 * A run needs a tap when its command is `destructive` or a delete command and the run is not a
 * preview, and when it logs in to a new machine with a password (`logsInWithPassword`). A run always asks, whatever a Dangerously allow window says, when it is a delete
 * command, acts on a grand repo, or was proposed by the AI in a user's chat.
 *
 * `runNeedsApproval` is the decision whether a run asks at all, and honours a preview run.
 * `alwaysAskReasons` only names why an asking run cannot ride a Dangerously allow window: it
 * ignores the preview flag, so a dry-run of a delete command still lists `delete` while
 * `runNeedsApproval` says it needs no tap. A caller reads the reasons for a run that needs approval.
 */
import type { ContractCommand } from '../cli-contract/types.js';
import { parseRef } from '../ref/index.js';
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

/**
 * Whether this run logs in to a new machine with a password, to put the config's key there
 * (`machine add --password`). A masked value counts: it stands for a password that was given.
 */
export function logsInWithPassword(pathKey: string, params: Record<string, unknown>): boolean {
  return pathKey === 'machine add' && params.password !== undefined && params.password !== null;
}

/** Whether this run needs a passkey tap: a destructive or delete command that is not a preview, or a first login with a password. */
export function runNeedsApproval(
  entry: Pick<ContractCommand, 'severity' | 'preview'> & { pathKey?: string },
  request: { params: Record<string, unknown>; pathKey?: string }
): boolean {
  const pathKey = entry.pathKey ?? request.pathKey ?? '';
  if (logsInWithPassword(pathKey, request.params)) return true;
  const dangerous = entry.severity === 'destructive' || isDeleteCommand(pathKey);
  return dangerous && !isPreviewRun(entry, request.params);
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

/** Whether a repo-ref positional or a repo option of the run names a grand repo. */
function namesGrandTarget(
  entry: GrandEntry,
  request: { params: Record<string, unknown>; positionals?: Record<string, unknown> }
): boolean {
  const positionals = request.positionals ?? {};
  const byPositional = entry.positionals.some(
    (positional) => positional.kind === 'repo-ref' && namesGrand(positionals[positional.name])
  );
  if (byPositional) return true;
  return entry.options.some(
    (option) =>
      (option.long === entry.repoArg || (option.kinds ?? []).includes('repo')) &&
      namesGrand(request.params[option.long])
  );
}

/**
 * Options that turn a `readsGrandOnly` run into a change of the live repo it reads: `--cold` stops
 * its containers for the snapshot, and `--accept-identity-change` replaces its backup baseline.
 * Only live-repo changes wait for a passkey (operator ruling ASKED:2026-12-14T08:59Z), so such a
 * run is judged like any other command on that repo.
 */
const LIVE_CHANGE_OPTIONS = ['cold', 'accept-identity-change'] as const;

/** A value counts as given unless it is plainly absent or off, so a doubtful one fails closed. */
function optionGiven(value: unknown): boolean {
  return value !== undefined && value !== null && value !== false && value !== '';
}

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
 * grand repo, or a command an AI proposed in a user's chat. Empty when a live window may admit it.
 */
export type AlwaysAskReason = 'delete' | 'grand' | 'ai-chat';

export function alwaysAskReasons(
  entry: GrandEntry & { pathKey: string },
  request: { params: Record<string, unknown>; positionals?: Record<string, unknown> },
  origin: 'console' | 'ai-chat' = 'console'
): AlwaysAskReason[] {
  const reasons: AlwaysAskReason[] = [];
  if (isDeleteCommand(entry.pathKey)) reasons.push('delete');
  if (targetsGrand(entry, request)) reasons.push('grand');
  if (origin === 'ai-chat') reasons.push('ai-chat');
  return reasons;
}
