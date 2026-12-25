/**
 * What an approval card of the AI chat shows (operator rulings of 2026-12-22 and 2026-12-24): how much is
 * at stake, on what, and what the person should know before the click. The executor states facts and the
 * page puts them in words, so no sentence a model wrote stands on a card and every language has its own.
 *
 *   - `plain`: it can be undone, such as a restart or a setting;
 *   - `orange`: a copy, or a part of the setup, is lost and its original is not;
 *   - `red`: an original repository, a machine, a cluster or a datastore is lost or overwritten.
 */
import { z } from 'zod';

export const AI_APPROVAL_LEVELS = ['plain', 'orange', 'red'] as const;
export type AiApprovalLevel = (typeof AI_APPROVAL_LEVELS)[number];

/** What the command changes. */
export const AI_APPROVAL_SUBJECTS = [
  'original',
  'copy',
  'machine',
  'cluster',
  'datastore',
  'config',
] as const;

/** What a run takes away for good; `none` for a run that can be undone. */
export const AI_APPROVAL_LOSSES = ['none', 'deleted', 'overwritten', 'forgotten'] as const;

/**
 * What the person should know before the click:
 *   - `keeps-running`: the machine only leaves the config; a rented one keeps running and costing money;
 *   - `no-room-for-restore`: a restore of this repository is wanted, and deleting it makes no room for that.
 */
export const AI_APPROVAL_WARNINGS = ['keeps-running', 'no-room-for-restore'] as const;

/** The longest quote of the person's own words, in characters. */
export const AI_APPROVAL_SAID_MAX = 300;

const Name = z.string().min(1).max(256);

export const AiApprovalCardSchema = z.strictObject({
  level: z.enum(AI_APPROVAL_LEVELS),
  subject: z.enum(AI_APPROVAL_SUBJECTS),
  /** The resource by the name the person knows; absent for a command that names none. */
  name: Name.optional(),
  machine: Name.optional(),
  loss: z.enum(AI_APPROVAL_LOSSES),
  /** For a copy: the original that stays as it is. */
  original: Name.optional(),
  /** The text the person types before the command can be approved; the executor compares it again. */
  typedName: Name.optional(),
  /** The person's last words, for a card that asks about a loss. */
  said: z.string().min(1).max(AI_APPROVAL_SAID_MAX).optional(),
  warnings: z.array(z.enum(AI_APPROVAL_WARNINGS)).max(AI_APPROVAL_WARNINGS.length).optional(),
  /**
   * Where a shell command comes from when it is not from the person: the file or the output of the command that
   * the assistant had read, and the outgoing address when only that comes from there.
   */
  from: z
    .strictObject({ file: Name.optional(), command: Name, address: Name.optional() })
    .optional(),
  /** The copy that "don't ask" may be offered for; absent where every run has to ask. */
  dontAskFor: Name.optional(),
});

type AiApprovalCard = z.infer<typeof AiApprovalCardSchema>;

export type { AiApprovalCard };

/** The hours "don't ask on this copy" may last, the first being the default. */
export const AI_DONT_ASK_HOURS = [1, 2, 4, 8] as const;

/** Whether what a person typed is the name the card asks for: exact but for the space around it. */
export function isTypedName(typed: string | undefined, name: string): boolean {
  return typed !== undefined && typed.trim() === name;
}

/** The `pathKey` of a "don't ask" permission: it covers no one command but a copy, for these hours. */
const DONT_ASK_RULE = /^dont-ask\/([1248])$/;

export function dontAskRule(hours: (typeof AI_DONT_ASK_HOURS)[number]): string {
  return `dont-ask/${hours}`;
}

/** When a "don't ask" permission ends, in epoch milliseconds; undefined for any other rule or an unreadable one. */
export function dontAskUntil(rule: { pathKey: string; createdAt: string }): number | undefined {
  const hours = DONT_ASK_RULE.exec(rule.pathKey)?.[1];
  const since = Date.parse(rule.createdAt);
  return hours === undefined || Number.isNaN(since) ? undefined : since + Number(hours) * 3_600_000;
}
