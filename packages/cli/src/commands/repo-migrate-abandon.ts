/**
 * `repo migrate <app> --to <place> --abandon`: give up a move that broke off before the app had left its machine.
 *
 * The app and its forks are where they were. What goes is the copy that waits on the target and has never run, and what the tries
 * have left on both machines. A move that is past its decision is not given up: it is finished, or the app is taken back.
 *
 * An app that is deleted on the machine it comes from has a disk there too, for its week. Then only the target is told to remove what
 * waits. Anything else that the old machine says, or does not say, leaves the copy: it can be the last one of the data.
 */

import { t } from '../i18n/index.js';
import { parseRef } from '../services/addressing/ref-parser.js';
import { configService } from '../services/config/config-resources.js';
import { meantArchived } from '../services/config/config-resources-archive.js';
import { liveNamed } from '../services/config/live-by-name.js';
import { shortArchived } from '../services/config/short-name.js';
import { outputService } from '../services/core/output.js';
import { coverage } from '../services/core/outside-names.js';
import { busyError } from '../services/executor/busy.js';
import type { ExecuteResult } from '../services/executor/types.js';
import type { DeletedEntry, MoveAbandoned } from '../services/repo/deleted-contract.js';
import { earliestEnd, readRefusal } from '../services/repo/deleted-week.js';
import { configMachines } from '../services/repo/kept-disks.js';
import { machineOf } from '../services/repo/machine-of.js';
import { faultOf, MachineCallError, machineWords } from '../services/repo/machine-words.js';
import {
  abandonMove,
  askSource,
  askTarget,
  dropArriving,
  type Moving,
  moveCommand,
  type SourceSays,
  type TargetSays,
  wordsOf,
} from '../services/repo/move.js';
import { removeRepoKeyIfDeployed } from '../services/repo/repo-key-deployment.js';
import type { NextAction } from '../types/errors.js';
import type { ArchivedRepository } from '../types/index.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { ambiguous, type CliExitError, stateMismatch } from '../utils/cli-exit-error.js';
import { formatBytes } from '../utils/format.js';
import { personOnly } from '../utils/person-only.js';
import { utcTime } from '../utils/utc-time.js';
import { findUnfinished } from './repo-migrate-before.js';
import { busyBy, type MoveOf } from './repo-migrate-said.js';

const namesOf = (members: readonly Moving[]): string => members.map(({ name }) => name).join(', ');

/** The move has come too far to be given up. */
const tooFar = (move: MoveOf, gone: readonly Moving[]): CliExitError =>
  stateMismatch(
    t('commands.repo.migrate.abandon.tooFar', { names: namesOf(gone), from: move.from }),
    { next: goesOn(move) }
  );

const goesOn = (move: MoveOf): NextAction => ({
  summary: t('commands.repo.migrate.next.goesOn'),
  options: [{ description: t('commands.repo.migrate.next.again'), run: moveCommand(move) }],
});

/** Nothing proves that the old machine still has the data. No way to remove the copy is named: it can be the last one. */
const maybeLast = ({ name, from, to }: Moving, reason: string): CliExitError =>
  stateMismatch(t('commands.repo.migrate.abandon.maybeLast', { name, from, to, reason }));

/** What the old machine says, or a refusal when it is gone or says nothing. */
async function askOld(member: Moving): Promise<SourceSays> {
  if (!(await configMachines()).includes(member.from)) {
    throw maybeLast(member, t('commands.repo.migrate.abandon.notInConfig'));
  }
  return await askSource(member).catch((error: unknown) => {
    // Busy, or a renet that does not know this: these words have their own way on.
    if (!(error instanceof MachineCallError)) throw error;
    throw maybeLast(member, machineWords(error.message, error.fault));
  });
}

/** Nothing is wrong with these disks: their week has no end, or is not counted. */
const STAYS_LONGER: ReadonlySet<string> = new Set(['no_end', 'not_counted']);

/**
 * Undefined when the old machine keeps the whole disk of a delete, and otherwise what is in the way. A note that cannot be read can be
 * one of this move, and a disk whose end has begun is no whole one any more.
 */
function notKept({ entry }: { entry: DeletedEntry }): string | undefined {
  const isWhole = entry.problem === null || STAYS_LONGER.has(entry.problem);
  if (entry.step === 'aside' && entry.move === null && isWhole) return undefined;
  return entry.problemText
    ? machineWords(entry.problemText)
    : t('commands.repo.migrate.abandon.notWhole');
}

/** Undefined without a time, and for a disk that a person has to end: its time is not its end. */
function endOf({ until, earliestEnd: end, endless, problem }: DeletedEntry): string | undefined {
  if (!until || endless === true || problem === 'no_end') return undefined;
  return utcTime(earliestEnd({ until, earliestEnd: end ?? until }));
}

/** `until`: when the week of the deleted disk can be over at the earliest. Undefined for a disk without an end, or an unknown one. */
type Standing = { is: 'atHome' | 'givenAway' } | { is: 'deleted'; until?: string };

/** Where `member` stands on the old machine: in its place, deleted with its disk, or given away. A refusal for everything else. */
async function standing(member: Moving): Promise<Standing> {
  const says = await askOld(member);
  if ('move' in says) return { is: 'givenAway' };
  if (says.is === 'here' || says.is === 'both') return { is: 'atHome' };
  if (says.is === 'unknown') throw maybeLast(member, machineWords(says.reason));
  const inTheWay = says.is === 'gone' ? t('commands.repo.migrate.sourceGone') : notKept(says);
  if (inTheWay !== undefined) throw maybeLast(member, inTheWay);
  return { is: 'deleted', until: 'entry' in says ? endOf(says.entry) : undefined };
}

/**
 * Refuse unless the source has the disk of every member: in its place, or as a deleted one. All of them are asked before anything is
 * removed: giving up a fork whose app has gone over would leave the family on two machines. Returns the deleted ones, each with its end.
 */
async function deletedAtHome(move: MoveOf): Promise<Map<Moving, string | undefined>> {
  const all: (Standing & { member: Moving; until?: string })[] = [];
  for (const member of move.members) all.push({ member, ...(await standing(member)) });
  const gone = all.filter(({ is }) => is === 'givenAway').map(({ member }) => member);
  if (gone.length > 0) throw tooFar(move, gone);
  const deleted = all.filter(({ is }) => is === 'deleted');
  return new Map(deleted.map(({ member, until }) => [member, until]));
}

/** What was settled before `member`, which is not. */
function sayPartly({ name }: Moving, done: readonly Moving[]): void {
  if (done.length === 0) return;
  outputService.warn(t('commands.repo.migrate.abandon.partly', { done: namesOf(done), name }));
}

/** Why the machine did not give up the move of `member`. `done`: those before it, which are settled. */
function notAbandoned(
  move: MoveOf,
  member: Moving,
  result: ExecuteResult,
  done: readonly Moving[]
): CliExitError {
  sayPartly(member, done);
  const refusal = readRefusal(result);
  const by = result.busyWith ?? busyBy(refusal, move.from);
  // Also while the machine starts the app again after a try that was cut off. Its words say so, and that is no fault.
  if (by) return busyError(by);
  const reason = machineWords(wordsOf(result), faultOf(result, refusal?.code));
  if (refusal) {
    const about = { name: member.name, to: move.to, reason };
    return stateMismatch(t('commands.repo.migrate.abandon.refused', about), {
      ...(refusal.code === 'move_decided' && { next: goesOn(move) }),
      data: { code: refusal.code },
    });
  }
  return notNow(move, member, reason);
}

/** A machine that did not do it, with the same command again. */
const notNow = (move: MoveOf, { name, to }: Moving, reason: string): CliExitError =>
  stateMismatch(t('commands.repo.migrate.abandon.failed', { name, to, reason }), {
    next: {
      summary: t('commands.repo.migrate.abandon.failedNext'),
      options: [
        {
          description: t('commands.repo.migrate.abandon.again'),
          run: `${moveCommand(move)} --abandon`,
        },
      ],
    },
  });

function sayAbandoned({ name, from, to }: Moving, { target, source }: MoveAbandoned): void {
  const freed = target.freedBytes + source.freedBytes;
  const isEmpty = !target.dropped && target.bases === 0 && source.bases === 0 && freed === 0;
  outputService.info(
    isEmpty
      ? t('commands.repo.migrate.abandon.nothingLeft', { name, from, to })
      : t('commands.repo.migrate.abandon.cleared', { name, from, to, freed: formatBytes(freed) })
  );
  if (target.lives) {
    outputService.warn(t('commands.repo.migrate.abandon.livesThere', { name, to }));
  }
}

/**
 * Say which of them run, by the answers of the machine. A try that failed puts each one back as it was, so one that does not run was
 * most likely down before it, and nobody is asked to start it. Only after a power cut that can be otherwise, and the machine cannot
 * tell the two apart, so the sentence claims neither.
 */
function sayRunning(from: string, members: readonly { name: string; runs?: boolean | null }[]) {
  const that = (runs: boolean) => members.filter((one) => one.runs === runs);
  const listed = (some: readonly { name: string }[]) => some.map(({ name }) => name).join(', ');
  const commands = (verb: string, some: readonly { name: string }[]) =>
    some.map(({ name }) => `rdc repo ${verb} ${name}`).join(', ');
  const [up, down] = [that(true), that(false)];
  const silent = members.filter(({ runs }) => typeof runs !== 'boolean');
  if (up.length > 0) {
    outputService.success(t('commands.repo.migrate.abandon.runs', { names: listed(up), from }));
  }
  if (down.length > 0) {
    const about = { names: listed(down), from, commands: commands('up', down) };
    outputService.warn(t('commands.repo.migrate.abandon.down', about));
  }
  if (silent.length > 0) {
    const about = { names: listed(silent), from, commands: commands('status', silent) };
    outputService.warn(t('commands.repo.migrate.abandon.stateUnknown', about));
  }
}

/** The key of the app came to the target before its copy did. An app that lives there keeps it. */
async function removeKeyOf({ name, to, guid }: Moving, lives: boolean): Promise<void> {
  if (!lives) await removeRepoKeyIfDeployed(name, to, guid);
}

/** One sentence for each deleted app: until when its disk stays, where that is known. */
const keptOf = (deleted: ReadonlyMap<Moving, string | undefined>): string[] =>
  [...deleted].map(([{ name, from }, when]) =>
    when === undefined
      ? t('commands.repo.migrate.abandon.keptDeleted', { name, from })
      : t('commands.repo.migrate.abandon.keptDeletedUntil', { name, from, when })
  );

/** Ask a person. False when the answer is no. */
async function saysYes(
  { from, to, members }: MoveOf,
  deleted: ReadonlyMap<Moving, string | undefined>
): Promise<boolean> {
  const { askConfirm } = await import('../utils/prompt.js');
  const about = { names: namesOf(members), from, to };
  const question =
    deleted.size === members.length
      ? t('commands.repo.migrate.abandon.confirmDeleted', about)
      : t('commands.repo.migrate.abandon.confirm', about);
  if (await askConfirm([question, ...keptOf(deleted)].join(' '))) return true;
  outputService.info(t('status.cancelled'));
  return false;
}

/** Only a person gives up the move of a deleted app: after the week of its disk neither machine has the data any more. */
function assertPersonGivesUp({ from, to }: MoveOf, deleted: readonly Moving[]): void {
  if (deleted.length === 0 || !isAiAsking()) return;
  const about = { names: namesOf(deleted), from, to };
  throw personOnly(t('commands.repo.migrate.abandon.deletedForPerson', about));
}

/** Give up the move of an app and its forks to `move.to`. The app comes last, so a call that broke off can be repeated. */
export async function giveUpMove(move: MoveOf, options: { yes?: boolean }): Promise<void> {
  const { name, from, to, members } = move;
  if (from === to) {
    // The config has the place of the target already. Either the app has gone over, or it never had another place.
    const unfinished = await findUnfinished(members, { name, to });
    if (unfinished) throw tooFar({ ...move, from: unfinished.from }, members);
    outputService.info(t('commands.repo.migrate.abandon.livesHere', { name, to }));
    return;
  }
  const deleted = await deletedAtHome(move);
  assertPersonGivesUp(move, [...deleted.keys()]);
  if (options.yes !== true && !(await saysYes(move, deleted))) return;
  const [app, ...forks] = members;
  const done: Moving[] = [];
  const atHome: (Moving & { runs?: boolean | null })[] = [];
  for (const member of [...forks, app]) {
    if (deleted.has(member)) {
      await clearDeleted(move, member, done);
      done.push(member);
      continue;
    }
    const answer = await abandonMove(member);
    if ('failed' in answer) throw notAbandoned(move, member, answer.failed, done);
    sayAbandoned(member, answer.abandoned);
    await removeKeyOf(member, answer.abandoned.target.lives);
    done.push(member);
    atHome.push({ ...member, runs: answer.abandoned.app?.runs });
  }
  sayRunning(from, [...atHome].reverse());
}

/** Have the target remove what waits there of an app that is deleted at its old place. */
async function clearDeleted(move: MoveOf, member: Moving, done: readonly Moving[]): Promise<void> {
  const { name, from, to } = member;
  const heard = (says: TargetSays) => {
    if (says.is !== 'silent') return says.is;
    sayPartly(member, done);
    throw notNow(move, member, machineWords(says.reason, says.fault));
  };
  const before = heard(await askTarget(to, member.guid));
  if (before !== 'waiting') {
    outputService.info(t('commands.repo.migrate.abandon.nothingWaits', { name, to }));
    if (before === 'lives') {
      outputService.warn(t('commands.repo.migrate.abandon.livesThere', { name, to }));
    }
    return;
  }
  // Once more: the question to a person can have stood there for hours, and the week of the disk can be over since.
  await deletedAtHome({ ...move, members: [member] });
  const after = heard(await dropArriving(to, member));
  await removeKeyOf(member, after === 'lives');
  if (after === 'lives') {
    outputService.warn(t('commands.repo.migrate.abandon.livesThere', { name, to }));
    return;
  }
  outputService.info(t('commands.repo.migrate.abandon.clearedDeleted', { name, from, to }));
}

/**
 * The same for an app that this config has as deleted. False when `ref` is no such app: a live one, or one that nobody here knows.
 * Its record says on which machine it was deleted, and that one is asked.
 */
export async function giveUpOfDeleted(
  ref: string,
  { to, yes }: { to: () => Promise<string>; yes?: boolean }
): Promise<boolean> {
  const { name: family, tag } = parseRef(ref);
  const key = tag ? `${family}:${tag}` : family;
  if (await liveNamed(key)) return false;
  const isCovered = coverage();
  const records = meantArchived(await configService.listArchivedRepositories(), key).filter(
    ({ repositoryGuid }) => isCovered(repositoryGuid)
  );
  if (records.length === 0) return false;
  const places = await Promise.all(
    records.map(async (record) => ({
      record,
      machine: record.asideOn ?? (await machineOf(record.placement)),
    }))
  );
  const target = await to();
  if (places.length > 1) throw severalToGiveUp(key, target, places);
  const [{ record, machine }] = places;
  const name = shortArchived(record);
  // A disk that was deleted on the target itself says nothing about the machine that the copy comes from.
  if (machine === undefined || machine === target) {
    const about = { name, to: target };
    throw stateMismatch(t('commands.repo.migrate.abandon.noMachine', about));
  }
  const datastore = record.asideIn;
  const member = { guid: record.repositoryGuid, name, from: machine, to: target, datastore };
  const move = { name, from: machine, to: target, keepSource: false, members: [member] };
  await giveUpMove(move, { yes });
  return true;
}

/** A name that more than one deleted app had: each one has its GUID. */
function severalToGiveUp(
  ref: string,
  to: string,
  found: readonly { record: ArchivedRepository; machine?: string }[]
): CliExitError {
  const rows = found.map(({ record, machine }) => ({
    guid: record.repositoryGuid,
    machine: machine ?? '-',
    deletedAt: record.deletedAt,
  }));
  const list = rows.map((r) => `  ${r.guid}  ${r.machine}  ${r.deletedAt}`).join('\n');
  return ambiguous(t('commands.repo.deleted.ambiguous', { ref, list }), {
    next: {
      summary: t('commands.repo.deleted.ambiguousNext'),
      options: rows.map(({ guid, machine, deletedAt }) => ({
        description: t('commands.repo.deleted.ambiguousOne', { name: ref, machine, deletedAt }),
        run: `${moveCommand({ name: guid, to, keepSource: false })} --abandon`,
      })),
    },
  });
}
