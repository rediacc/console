/**
 * Which approval card a held call gets (operator rulings of 2026-12-22 and 2026-12-24; R61 to R64, GR9).
 *
 * The rule reads the signed reversibility row and the resolved target, never the model's words:
 *
 *   - red: an original repository, a machine, a cluster or a datastore is deleted or overwritten;
 *   - orange: a copy, or a part of the setup, is lost;
 *   - plain: the run can be undone.
 *
 * Original or copy is the recorded identity (`RepoState`), and a repository that does not resolve counts as
 * an original. A command this file does not know falls to the strict side: destructive means a loss.
 * An irreversible command (class X) and every red card ask for the name typed, which the approval route
 * compares again.
 */

import type { AiApprovalCard } from '@rediacc/shared/ai/approval-card';
import { isPreviewRun } from '@rediacc/shared/auth';
import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { machineOfPlacement } from '@rediacc/shared/config-schema';
import type { DecisionTarget } from '@rediacc/shared/policy';
import { grandTagsOf, resolveRepoKey } from '../config/config-resources-resolve.js';
import { flattenRepositories } from '../config/flat-repositories.js';

/** Destructive by severity, but what they stop or drop comes back with one command, or they make something new. */
const COMES_BACK: ReadonlySet<string> = new Set([
  'config field unset',
  'job cancel',
  'job dismiss',
  'job gc',
  'machine provision',
  'provider remove',
  'repo down',
]);

/** They put other data in place of the target's own. */
const OVERWRITES: ReadonlySet<string> = new Set(['repo merge', 'repo pull']);

/**
 * The commands "don't ask on this copy" covers, by name: what they change stays in the copy and can be undone, or
 * is the shell the person allowed there. Any other command asks, a new one and one that widens access included.
 */
const MAY_STOP_ASKING: ReadonlySet<string> = new Set([
  'backup reconcile',
  'backup repair',
  'backup restore',
  'backup run',
  'backup snapshot',
  'backup undelete',
  'repo checkout',
  'repo commit',
  'repo create',
  'repo exec',
  'repo fork',
  'repo migrate',
  'repo push',
  'repo replicate',
  'repo trim',
  'repo up',
]);

const SHELL = 'repo exec';

const SAID_MAX = 300;

/** The facts of one held call. */
export interface ApprovalCardInput {
  entry: ContractCommand;
  command: AiApprovalCommand;
  target: DecisionTarget;
  /** Absent on a host with no config open; a copy then names no original. */
  config: RdcConfig | undefined;
  /** The person's own texts, oldest first. */
  userTexts: readonly string[];
  /** Families a restore is wanted for (guards/restore-input.ts). */
  restoring?: ReadonlySet<string>;
  /** Where a shell command comes from when it is not from the person (guards/planted.ts). */
  from?: AiApprovalCard['from'];
}

type Subject = Pick<AiApprovalCard, 'subject' | 'name' | 'machine' | 'original'>;

const familyOf = (name: string): string => name.split(':')[0] ?? name;

const named = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

/** The machine a repository is on: the one the command names, else the one the config places it on. */
function homeOf(name: string, { target, config }: ApprovalCardInput): string | undefined {
  const families = config?.resources?.repositories;
  const repos = flattenRepositories(families, undefined);
  const record = repos[resolveRepoKey(repos, name, grandTagsOf(families)) ?? ''];
  if (target.machine || !record) return target.machine;
  return (
    machineOfPlacement(record.placement, config?.resources?.datastores ?? {}).machine ?? undefined
  );
}

/** The repository of a call: an original unless its recorded identity says it is a copy. */
function repoSubject(repo: NonNullable<DecisionTarget['repo']>, input: ApprovalCardInput): Subject {
  const machine = homeOf(repo.name, input);
  const at = machine ? { machine } : {};
  if (repo.state !== 'fork') return { subject: 'original', name: repo.name, ...at };
  const family = familyOf(repo.name);
  const known = grandTagsOf(input.config?.resources?.repositories)[family] !== undefined;
  return { subject: 'copy', name: repo.name, ...at, ...(known ? { original: family } : {}) };
}

function subjectOf(input: ApprovalCardInput): Subject {
  const { entry, command, target } = input;
  if (target.repo) return repoSubject(target.repo, input);
  if (target.subject !== undefined) {
    return { subject: entry.domain === 'cluster' ? 'cluster' : 'datastore', name: target.subject };
  }
  const onMachine = entry.domain === 'machine' || entry.reversibility?.touches === 'machine';
  const machine =
    target.machine ?? named(command.positionals.name) ?? named(command.params.machine);
  return onMachine && machine ? { subject: 'machine', name: machine } : { subject: 'config' };
}

type Called = Pick<ApprovalCardInput, 'entry' | 'command'>;

function lossOf({ entry, command }: Called): AiApprovalCard['loss'] {
  if (isPreviewRun(entry, command.params) || COMES_BACK.has(entry.pathKey)) return 'none';
  if (entry.pathKey === 'machine remove') return 'forgotten';
  if (OVERWRITES.has(entry.pathKey)) return 'overwritten';
  return entry.severity === 'destructive' ? 'deleted' : 'none';
}

/** Parts of a machine go, and the machine itself stays. */
const PARTS_ONLY: ReadonlySet<string> = new Set(['machine prune', 'repo gc']);

/** Whether a call deletes a whole repository, machine or the like, not only parts of one. */
export function deletesWhole(call: Called): boolean {
  return lossOf(call) === 'deleted' && !PARTS_ONLY.has(call.entry.pathKey);
}

function levelOf(
  subject: AiApprovalCard['subject'],
  loss: AiApprovalCard['loss'],
  pathKey: string
): AiApprovalCard['level'] {
  if (loss === 'none') return 'plain';
  const whole = subject !== 'copy' && subject !== 'config';
  return whole && loss !== 'forgotten' && !PARTS_ONLY.has(pathKey) ? 'red' : 'orange';
}

/** The end of the person's last text, where the request itself usually stands. */
function saidOf(userTexts: readonly string[]): string | undefined {
  const last = userTexts.at(-1)?.replace(/\s+/g, ' ').trim();
  if (!last) return undefined;
  return last.length <= SAID_MAX ? last : `…${last.slice(1 - SAID_MAX)}`;
}

type Warnings = NonNullable<AiApprovalCard['warnings']>;

function warningsOf(input: ApprovalCardInput, loss: AiApprovalCard['loss']): Warnings {
  if (loss === 'forgotten') return ['keeps-running'];
  const { repo } = input.target;
  // Only an original keeps its name after a delete.
  const original = repo !== undefined && repo.state !== 'fork';
  const wanted = original && input.restoring?.has(familyOf(repo.name)) === true;
  return loss === 'deleted' && wanted ? ['no-room-for-restore'] : [];
}

/** Whether the name has to be typed: for every red card, and for what no command takes back (class X). */
function asksForName(
  { entry, command }: ApprovalCardInput,
  level: AiApprovalCard['level']
): boolean {
  if (level === 'red') return true;
  return entry.reversibility?.class === 'X' && !isPreviewRun(entry, command.params);
}

/** The fields of `fields` that have a value: a card leaves out what it has nothing to say about. */
function present<T extends object>(fields: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined)
  ) as Partial<T>;
}

/** What the card of a held call shows. */
export function approvalCardOf(input: ApprovalCardInput): AiApprovalCard {
  const subject = subjectOf(input);
  const loss = lossOf(input);
  const level = levelOf(subject.subject, loss, input.entry.pathKey);
  const warnings = warningsOf(input, loss);
  const mayStopAsking =
    level === 'plain' &&
    // Asked since it is not the person's own command: no reason to stop asking.
    input.from === undefined &&
    subject.subject === 'copy' &&
    input.entry.severity === 'caution' &&
    MAY_STOP_ASKING.has(input.entry.pathKey);
  return {
    level,
    ...subject,
    loss,
    ...present({
      typedName: asksForName(input, level) ? subject.name : undefined,
      said: level === 'plain' ? undefined : saidOf(input.userTexts),
      warnings: warnings.length > 0 ? warnings : undefined,
      dontAskFor: mayStopAsking ? subject.name : undefined,
      from: input.from,
    }),
  };
}

/** The copy "don't ask" may cover for a call, or null where its card offers none and every run asks. */
export function dontAskNameOf(
  call: Pick<ApprovalCardInput, 'entry' | 'command' | 'target'>
): string | null {
  return approvalCardOf({ ...call, config: undefined, userTexts: [] }).dontAskFor ?? null;
}

/**
 * Whether a call runs in a copy without a question (operator picture of 2026-12-24, part 6): the signed table
 * frees it on a fork, and nothing is lost by it. A shell command can do anything, so it always asks, unless
 * the person switched the questions off for that copy.
 */
export function runsUnasked(
  call: Pick<ApprovalCardInput, 'entry' | 'command' | 'target'>
): boolean {
  const { entry, target } = call;
  if (target.repo?.state !== 'fork' || entry.severity !== 'caution') return false;
  if (entry.reversibility?.permitKind.fork !== 'none' || entry.pathKey === SHELL) return false;
  return approvalCardOf({ ...call, config: undefined, userTexts: [] }).level === 'plain';
}
