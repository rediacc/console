/**
 * The product's rules for what the AI does on its own and what waits, as the sample chats must show them (cards
 * v2, 2026-12-14; /tmp/cyber-work/cards-alignment.md rules 4, 5 and 7; operator decisions of 2026-12-14):
 *
 * - reads, forks (immutable or not) and `backup snapshot` run on their own: never held (a snapshot is a safe step,
 *   operator correction 2026-12-14);
 * - a change to a live (grand) repo, a restore and a destructive command wait for the passkey
 *   (packages/cli/src/services/ai/autonomy.ts AI_HOLD_GRAND / AI_HOLD_DESTRUCTIVE; planned for the chat, CL13);
 * - a caution command on a fork waits for one plain approval click in Ask mode (autonomy.ts cautionHold);
 * - in a fix the plan is approved once with the passkey (autonomy.ts planApproved): after it, the plan's later
 *   steps run;
 * - every path of a fix that changes the live repo also runs its fork (a rehearsal copy or the snapshot) first.
 *
 * Helpers only: the two sample chat suites call them over their chats and every answer of a card.
 */
import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import { CLICK_REASON } from '../../../components/live/hold-reasons';

export const PASSKEY_REASON = 'Waiting for your passkey';

/** Commands that change a live repo when they target one (or always, for a restore, a migrate or a delete). */
const CHANGES = new Set([
  'repo_up',
  'repo_promote',
  'repo_freeze',
  'repo_thaw',
  'repo_route_switch',
  'repo_migrate',
  'backup_restore',
  'repo_delete',
  'repo_down',
]);
/** Commands the passkey holds wherever they point: destructive, or judged a grand change for an agent. */
const ALWAYS_PASSKEY = new Set([
  'repo_delete',
  'repo_migrate',
  'backup_restore',
  // These name the fork but change its parent: the live repo.
  'repo_promote',
  'repo_route_switch',
]);
/** Commands that run on their own in every mode. */
const SAFE = new Set(['repo_fork', 'backup_snapshot']);

type Call = NonNullable<NonNullable<AiMessageBody['steps']>[number]['calls']>[number];

const callsOf = (m: AiMessageBody): Call[] => (m.steps ?? []).flatMap((s) => s.calls ?? []);

/** The repo a call targets, when its input names one. */
function refOf(call: Call): string | undefined {
  const input = (call.input ?? {}) as Record<string, unknown>;
  const ref = input.ref ?? input['fork-ref'] ?? input['repo-ref'] ?? input.parent;
  return typeof ref === 'string' ? ref : undefined;
}

/** A live (grand) repo: a ref with no `:tag` (a fork carries one). */
const isGrand = (ref: string | undefined): boolean => ref !== undefined && !ref.includes(':');

/** What a held call must wait for: the passkey, one click, or nothing (it must not be held at all). */
export function holdOf(call: Call): 'passkey' | 'click' | 'none' {
  if (SAFE.has(call.toolName) || !CHANGES.has(call.toolName)) return 'none';
  if (ALWAYS_PASSKEY.has(call.toolName) || isGrand(refOf(call))) return 'passkey';
  return 'click';
}

/**
 * Why one path (a chat's messages, or a card's trunk and one answer) breaks the hold rules: a hold with the wrong
 * reason, a safe step held, or a change that runs with no hold (in a fix, a change after the plan's passkey runs).
 */
export function holdRuleProblems(messages: readonly AiMessageBody[], fix = false): string[] {
  const problems: string[] = [];
  const held = new Map<string, string>();
  let planApproved = false;
  for (const call of messages.flatMap(callsOf)) {
    if (call.outcome === 'held') {
      problems.push(...heldProblems(call));
      held.set(call.toolCallId, call.reason ?? '');
      continue;
    }
    const after = held.get(call.toolCallId);
    if (after === PASSKEY_REASON && fix) planApproved = true;
    const need = holdOf(call);
    if (need === 'none' || after !== undefined || planApproved) continue;
    problems.push(`${call.toolCallId} ${call.toolName} ${refOf(call)} runs without its ${need}`);
  }
  return problems;
}

const REASONS = { passkey: PASSKEY_REASON, click: CLICK_REASON, none: null } as const;

/** Why one held call is held wrongly: a safe step held, or the wrong wait (a click for a passkey). */
function heldProblems(call: Call): string[] {
  const reason = REASONS[holdOf(call)];
  if (reason === null) return [`${call.toolCallId} ${call.toolName} held, but runs on its own`];
  if (call.reason !== reason)
    return [`${call.toolCallId} ${call.toolName} held "${call.reason}", wants "${reason}"`];
  return [];
}

/** Every path a visitor can play (the single turn, or the trunk with each answer), by name. */
export function pathsOfChat(chat: {
  messages: AiMessageBody[];
  trunk?: AiMessageBody[];
  branches?: Record<string, { messages: AiMessageBody[] }>;
}): [string, AiMessageBody[]][] {
  if (!chat.trunk || !chat.branches) return [['messages', chat.messages]];
  const trunk = chat.trunk;
  return Object.entries(chat.branches).map(([id, b]) => [id, [...trunk, ...b.messages]]);
}

/** The hold rule problems of every path of a chat, each named by its path. */
export function chatHoldProblems(chat: Parameters<typeof pathsOfChat>[0], fix = false): string[] {
  return pathsOfChat(chat).flatMap(([id, m]) => holdRuleProblems(m, fix).map((p) => `${id}: ${p}`));
}

/** The fork rule problems of every path of a chat, each named by its path. */
export function chatForkProblems(chat: Parameters<typeof pathsOfChat>[0]): string[] {
  return pathsOfChat(chat).flatMap(([id, m]) => forkRuleProblems(m).map((p) => `${id}: ${p}`));
}

/** Whether a path changes a live repo (a run of a change command on a grand ref). */
function changesLive(messages: readonly AiMessageBody[]): boolean {
  return messages
    .flatMap((m) => m.runs ?? [])
    .some((run) => {
      const call = messages.flatMap(callsOf).find((c) => c.toolCallId === run.toolCallId);
      return call !== undefined && CHANGES.has(call.toolName) && isGrand(refOf(call));
    });
}

/** Why a fix path that changes the live repo has no fork run before its first live change. */
export function forkRuleProblems(messages: readonly AiMessageBody[]): string[] {
  if (!changesLive(messages)) return [];
  const paths = messages.flatMap((m) => m.runs ?? []).map((r) => r.pathKey);
  const fork = paths.indexOf('repo fork');
  const firstChange = paths.findIndex((p) =>
    ['repo up', 'repo promote', 'repo freeze', 'repo route switch'].includes(p)
  );
  // S3a freezes first, then makes its final fork before the promote: the fork must come before the promote.
  const promote = paths.indexOf('repo promote');
  if (fork < 0) return ['changes the live repo with no fork'];
  if (promote >= 0 && fork > promote) return ['promotes before its fork'];
  if (promote < 0 && fork > firstChange) return ['changes the live repo before its fork'];
  return [];
}

/** Words the chats never say: "Nothing is lost" (a rollback to a snapshot loses later writes). */
export const NOTHING_LOST = /nothing is lost/i;

/** Reads whose result a reply's sentence reports (cards fix 2026-12-14, item 1). */
const CHECKS = new Set([
  'advisory_check',
  'backup_status',
  'cluster_status',
  'machine_health',
  'repo_health',
  'repo_status',
]);

/**
 * Why a path would show a sentence before the check it reports: a model step writes its text before its calls, so a
 * step that holds both a sentence and a check draws the result while the check has not run (blind panels of cards
 * v2: a result sentence above a row that still read "Running"). The sentence goes in the step after the check.
 */
export function claimOrderProblems(messages: readonly AiMessageBody[]): string[] {
  return messages.flatMap((m) =>
    (m.steps ?? [])
      .filter((s) => (s.textChars ?? 0) > 0 && (s.calls ?? []).some((c) => CHECKS.has(c.toolName)))
      .map(
        (s) => `a sentence shares a step with ${(s.calls ?? []).map((c) => c.toolName).join(', ')}`
      )
  );
}

/** The claim order problems of every path of a chat, each named by its path. */
export function chatClaimProblems(chat: Parameters<typeof pathsOfChat>[0]): string[] {
  return pathsOfChat(chat).flatMap(([id, m]) => claimOrderProblems(m).map((p) => `${id}: ${p}`));
}

/**
 * Why a path asks for the passkey before the AI has done anything: a short chat went straight from the question to a
 * passkey and the AI read as a typing front end (cards fix 2026-12-14, item 9). The product reads first where it
 * would (a status or health read runs on its own), so the first passkey hold comes after at least one run.
 */
export function readFirstProblems(messages: readonly AiMessageBody[]): string[] {
  const calls = messages.flatMap(callsOf);
  const first = calls.findIndex((c) => c.outcome === 'held' && c.reason === PASSKEY_REASON);
  if (first < 0) return [];
  return calls.slice(0, first).some((c) => c.outcome === 'ok')
    ? []
    : [`${calls[first]?.toolCallId} waits for the passkey before any read`];
}

/** The read-first problems of every path of a chat, each named by its path. */
export function chatReadFirstProblems(chat: Parameters<typeof pathsOfChat>[0]): string[] {
  return pathsOfChat(chat).flatMap(([id, m]) => readFirstProblems(m).map((p) => `${id}: ${p}`));
}
