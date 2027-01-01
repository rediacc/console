/**
 * `repo undelete <name>`: bring back a deleted original whose disk a machine still keeps.
 *
 * It comes back stopped, with its data, under its old name and its GUID. services/repo/undelete.ts does the work on the machine
 * and in the config; here is what a person decides before it, and what is set right after it: the mark on its cloud backups, the
 * schedules of the machine, its autostart, and the words about what is left to do.
 */

import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { parseRef } from '../services/addressing/ref-parser.js';
import { reconcileSchedulesAfterRepoChange } from '../services/backup/backup-schedule.js';
import { type CancelOutcome, cancelMark } from '../services/backup/open-mark-cancels.js';
import { assertAgentMayBringBack } from '../services/backup/strategy-cover-guard.js';
import { configService } from '../services/config/config-resources.js';
import { meantArchived } from '../services/config/config-resources-archive.js';
import { isKnownFork } from '../services/config/grand-tag.js';
import { liveNamed } from '../services/config/live-by-name.js';
import { shortArchived } from '../services/config/short-name.js';
import { outputService } from '../services/core/output.js';
import { currentRequestContext } from '../services/core/request-context.js';
import type { DeletedListAnswer, MoveState } from '../services/repo/deleted-contract.js';
import { refusalSentence } from '../services/repo/deleted-refusal.js';
import { entryOf, listDeleted, sameGuid } from '../services/repo/deleted-week.js';
import { deleteCommand, exactRef } from '../services/repo/exact-ref.js';
import { type Apart } from '../services/repo/family-apart.js';
import { configMachines, findKeptDisks, recordDeletedList } from '../services/repo/kept-disks.js';
import { machineOf } from '../services/repo/machine-of.js';
import { machineWords, mayGoWellLater, NOT_UNDERSTOOD } from '../services/repo/machine-words.js';
import { askTarget, dropArriving } from '../services/repo/move.js';
import { isSplit } from '../services/repo/not-where-expected.js';
import { bringBack, type Returning, type UndeleteOutcome } from '../services/repo/undelete.js';
import type { NextAction } from '../types/errors.js';
import { ERROR_CODES } from '../types/errors.js';
import { type ArchivedRepository, type RepositoryConfig } from '../types/index.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { CliExitError, notFound, stateMismatch } from '../utils/cli-exit-error.js';
import { getOutputFormat, handleError } from '../utils/errors.js';
import { renderLocalExecutionFailure } from '../utils/local-execution-failures.js';
import { personOnly } from '../utils/person-only.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { failureFor } from './repo-delete-week.js';
import { severalDeleted } from './repo-deleted-ambiguous.js';
import { mayLeaveOthers, sayApart, tellBeforeAsking, tellLeft } from './repo-undelete-apart.js';
import { sayNewerBackups, sayWhatIsLeft, switchAutostartOn } from './repo-undelete-left.js';

interface UndeleteOptions {
  as?: string;
  yes?: boolean;
  debug?: boolean;
}

/** A disk that a machine keeps, with its archived record. */
interface Found {
  record: ArchivedRepository;
  machine: string;
  datastore?: string;
}

/** A machine that could not say whether it keeps the disk. */
interface Silent {
  machine: string;
  reason: string;
}

/** Where the disks of these records lie: by their marks, or, for one without a mark, by asking the machines, or the `wanted` one. */
async function placesOf(
  records: readonly ArchivedRepository[],
  wanted: string | undefined
): Promise<{ found: Found[]; silent: Silent[] }> {
  const marked = records.flatMap((record) =>
    record.asideOn === undefined
      ? []
      : [{ record, machine: record.asideOn, datastore: record.asideIn }]
  );
  const unmarked = records.filter((record) => record.asideOn === undefined);
  const asked = await Promise.all(
    unmarked.map(async (record) => {
      // With a machine in the question, the word of that one counts and of no other.
      const about = wanted === undefined ? record : { ...record, asideOn: wanted };
      return (await findKeptDisks([about])).map((disk) => ({ ...disk, record }));
    })
  );
  const isWanted = ({ machine }: { machine: string }) => wanted === undefined || machine === wanted;
  const kept = asked
    .flat()
    .flatMap(({ record, machine, reason }) =>
      reason === undefined ? [{ record, machine, datastore: record.asideIn }] : []
    );
  const silent = asked
    .flat()
    .flatMap(({ machine, reason }) => (reason === undefined ? [] : [{ machine, reason }]));
  return { found: [...marked, ...kept].filter(isWanted), silent: silent.filter(isWanted) };
}

/** The refusal while a machine could not say: "not found" is a word for when all of them have answered. */
function couldNotSay(ref: string, silent: readonly Silent[]): CliExitError {
  const said = new Map(silent.map(({ machine, reason }) => [machine, machineWords(reason)]));
  const machines = [...said].map(([machine, reason]) => `${machine} (${reason})`).join('; ');
  return stateMismatch(t('commands.repo.undelete.couldNotSay', { ref, machines }));
}

/** What `machine` says of one repository, or a refusal while it cannot say whether it has that one. */
async function askOne(
  ref: string,
  machine: string,
  about: { repository: string; datastore: string | undefined }
): Promise<DeletedListAnswer> {
  const silent = (reason: string) => couldNotSay(ref, [{ machine, reason }]);
  const list = await listDeleted(machine, about).catch((error: unknown) => {
    if (error instanceof CliExitError) throw error;
    throw silent(error instanceof Error ? error.message : String(error));
  });
  if (entryOf(list, about.repository) || list.lives === true) return list;
  if (list.error !== null) throw silent(list.error);
  if (list.lives !== false) throw silent(t('services.move.noWord'));
  return list;
}

/** The live entry of a repository that its machine still keeps as a deleted one, after a delete that could not save the config. */
async function liveButDeleted(
  key: string,
  wanted: string | undefined
): Promise<Returning | undefined> {
  const live = await liveNamed(key);
  const home = await machineOf(live?.placement);
  const machine = wanted ?? home;
  if (!live || machine === undefined) return undefined;
  // The datastore of the config is one of its home, and says nothing about another machine.
  const datastore = machine === home ? await recordedDatastoreMount(key) : undefined;
  const guid = live.repositoryGuid;
  const list = await askOne(key, machine, { repository: guid, datastore });
  const entry = entryOf(list, guid);
  // One that is back already is taken as well: its backups can still be marked.
  if (!entry && list.lives === false) return undefined;
  const name = (await configService.getRepositoryKey(key)) ?? key;
  return { guid, name, machine, datastore: entry?.datastore ?? datastore, isRenamed: false };
}

/**
 * After a move that broke off, no record names the disk that `machine` keeps, and the app can be deleted at its new home since. The
 * record of that delete has the key of both, so the machine is asked, and its disk gets a record of its own.
 */
async function recordOfOther(
  records: readonly ArchivedRepository[],
  machine: string
): Promise<boolean> {
  const [other] = records;
  if (!other || !(await configMachines()).includes(machine)) return false;
  const guid = other.repositoryGuid;
  const list = await listDeleted(machine, { repository: guid }).catch(() => undefined);
  if (!list || !entryOf(list, guid)) return false;
  await recordDeletedList(machine, list);
  return true;
}

/** What `ref` means: exactly one deleted repository, or an error that says how to name one. */
async function find(ref: string, options: UndeleteOptions): Promise<Returning> {
  const { name, tag, place: wanted } = parseRef(ref);
  const key = tag ? `${name}:${tag}` : name;
  const isLive = (await liveNamed(key)) !== undefined;
  const meant = async () =>
    meantArchived(await configService.listArchivedRepositories(), key, isLive);
  let { found, silent } = await placesOf(await meant(), wanted);
  if (found.length === 0 && wanted !== undefined && (await recordOfOther(await meant(), wanted))) {
    ({ found, silent } = await placesOf(await meant(), wanted));
  }
  if (found.length > 1) throw severalDeleted(ref, 'undelete', found);
  const [one] = found;
  if (!one) {
    const live = await liveButDeleted(key, wanted);
    if (live) return { ...live, debug: options.debug };
    if (silent.length > 0) throw couldNotSay(ref, silent);
    throw notFound(t('commands.repo.undelete.notFound', { ref }), {
      next: {
        summary: t('commands.repo.undelete.notFoundNext'),
        options: [
          { description: t('commands.repo.undelete.seeList'), run: 'rdc repo deleted list' },
        ],
      },
    });
  }
  const { record, machine, datastore } = one;
  const old = shortArchived(record);
  const as = options.as ?? old;
  return {
    guid: record.repositoryGuid,
    name: as,
    machine,
    datastore,
    record,
    isRenamed: as !== old,
    debug: options.debug,
  };
}

/** The refusal of a name that is taken, with the way to take another one. */
function nameTaken(
  ref: string,
  { name, record }: Pick<Returning, 'name' | 'record'>,
  where: string
): CliExitError {
  const [family, tag = 'latest'] = name.split(':');
  // A fork has to have a tag of its own, and `latest` is none.
  const own = tag === 'latest' && record && isKnownFork(record) ? 'copy' : tag;
  const other = own === 'latest' ? `${family}-restored` : `${family}-restored:${own}`;
  return stateMismatch(t('commands.repo.undelete.nameTaken', { name, where }), {
    next: {
      summary: t('commands.repo.undelete.nameTakenNext'),
      options: [
        {
          description: t('commands.repo.undelete.otherName'),
          run: `rdc repo undelete ${ref} --as ${other}`,
        },
      ],
    },
  });
}

/** The steps back from a move, in the order that keeps one of the two from taking new data while the other does. */
async function livesElsewhere(returning: Returning, there: string): Promise<CliExitError> {
  const { guid, machine } = returning;
  const live = (await configService.listRepositories()).find((r) =>
    sameGuid(r.config.repositoryGuid, guid)
  );
  const name = live?.name ?? returning.name;
  return stateMismatch(t('commands.repo.undelete.livesElsewhere', { name, machine, there }), {
    next: await wayBackFrom(there, { ...returning, name }, live?.config.placement),
  });
}

/** `placement`: where the config has it; undefined when another config has moved it, so that only that one can delete it there. */
async function wayBackFrom(
  there: string,
  returning: Returning,
  placement: RepositoryConfig['placement']
): Promise<NextAction> {
  const { guid, name, machine } = returning;
  const undelete = {
    description: t('commands.repo.undelete.wayBackUndelete', { machine }),
    run: `rdc repo undelete ${guid}@${machine}`,
  };
  if (!placement) {
    const summary = t('commands.repo.undelete.wayBackOther', { there });
    return { summary, options: [undelete] };
  }
  if ((await machineOf(placement)) !== there && !(await isLeftAlone(returning))) {
    // The move broke off before the config had the new place, and only the same command writes it there.
    const run = `rdc repo migrate ${name.split(':')[0]} --to ${there}`;
    return {
      summary: t('commands.repo.undelete.wayBackFinish', { there }),
      options: [{ description: t('commands.repo.migrate.next.again'), run }],
    };
  }
  const remove = {
    description: t('commands.repo.undelete.wayBackDelete', { there }),
    run: deleteCommand(await exactRef(name), there),
  };
  return { summary: t('commands.repo.undelete.wayBack'), options: [remove, undelete] };
}

/** Its app came back without it. The app is here again, and to go on with its move would take it away. */
async function isLeftAlone(returning: Returning): Promise<boolean> {
  const move = await moveOf(returning);
  return move !== undefined && isSplit(move, returning.guid);
}

/** The config has it on this very machine, and a disk of it lies aside there too. Neither is to be deleted for the other. */
function livesHere({ name, machine }: Returning): CliExitError {
  return stateMismatch(t('commands.repo.undelete.livesHere', { name, machine }), {
    next: {
      summary: t('commands.repo.undelete.livesHereNext'),
      options: [{ description: t('commands.repo.undelete.seeList'), run: 'rdc repo deleted list' }],
    },
  });
}

/** Whether the machine says that it keeps the disk and that nothing lives there. */
async function liesOnlyAside({ guid, machine, datastore }: Returning): Promise<boolean> {
  const list = await listDeleted(machine, { repository: guid, datastore }).catch(() => undefined);
  return list?.lives === false && entryOf(list, guid) !== undefined;
}

/** One that the config has on another machine, after a move. */
async function toMoveBack(
  returning: Returning,
  { name, config }: { name: string; config: RepositoryConfig }
): Promise<Returning | undefined> {
  const { placement } = config;
  const datastore = placement && 'datastore' in placement ? placement.datastore : '-';
  const there = (await machineOf(placement)) ?? datastore;
  const back: Returning = { ...returning, name, isRenamed: false, record: undefined };
  if (there === returning.machine) {
    // The config has the place of the family, so a fork can have it although only its old disk lies there.
    if (await liesOnlyAside(back)) return back;
    throw livesHere(back);
  }
  await assertAgentMayBringBack(returning.guid, name);
  // The config has the new place as soon as the copy has its name. Whether it is there still, that machine says.
  return (await mayReturnAlthoughMoved(back, there)) ? { ...back, movesBack: true } : undefined;
}

/**
 * What comes back, undefined when a person says no, or a refusal before anything is changed: the GUID lives on another machine, or
 * the name is another one's.
 */
async function toReturn(ref: string, returning: Returning): Promise<Returning | undefined> {
  const { guid, name, machine, record } = returning;
  if (!(await configMachines()).includes(machine)) {
    throw stateMismatch(t('commands.repo.delete.asideMachineGone', { repository: name, machine }));
  }
  const live = (await configService.listRepositories()).find((r) =>
    sameGuid(r.config.repositoryGuid, guid)
  );
  // Without a record the config has it still, and on this machine there is nothing to decide.
  if (!record && (!live || (await machineOf(live.config.placement)) === machine)) return returning;
  if (live) return await toMoveBack(returning, live);
  if (await liveNamed(name)) {
    throw nameTaken(ref, returning, t('commands.repo.undelete.thisConfig'));
  }
  await assertAgentMayBringBack(guid, name);
  return returning;
}

/**
 * Whether a person at this terminal takes the app back although nobody can say if it runs on `to`. The name has to be typed: a yes
 * is given too easily for a question with two running copies at its end. No `--yes`, no AI and no served request gets here.
 */
async function personKnowsBetter(
  { guid, name, machine }: Returning,
  to: string,
  reason: string,
  isLater = false
): Promise<boolean> {
  const about = { name, machine, to, reason };
  if (isAiAsking() || currentRequestContext() !== undefined || process.stdin.isTTY !== true) {
    const said = t('commands.repo.undelete.movedUnknown', about);
    if (!isLater) throw personOnly(said, { code: ERROR_CODES.STATE_MISMATCH });
    throw personOnly(`${said} ${t('commands.repo.undelete.movedLater', about)}`, {
      code: ERROR_CODES.STATE_MISMATCH,
      retryable: true,
      next: {
        summary: t('commands.repo.undelete.movedLater', about),
        options: [
          {
            description: t('commands.repo.undelete.movedAgain'),
            run: `rdc repo undelete ${guid}@${machine}`,
          },
        ],
      },
    });
  }
  const { askTyped } = await import('../utils/prompt.js');
  const typed = await askTyped(t('commands.repo.undelete.movedType', about));
  return typed === name;
}

/**
 * The machine says that the app was moved. Its disk may take new data here again only when it can take none on the target, and only
 * the target knows that. So the target is asked first, and what waits there for its name is dropped, so that it never gets one.
 * True: go on.
 */
async function mayReturnAlthoughMoved(returning: Returning, to: string): Promise<boolean> {
  const { guid, name, machine, debug } = returning;
  if (!(await configMachines()).includes(to)) {
    return await personKnowsBetter(returning, to, t('commands.repo.undelete.movedNotInConfig'));
  }
  const move = await moveOf(returning);
  const says = await askTarget(to, guid);
  // A copy can get its name between two questions. The drop looks again under the lock of the target, so its word is the last.
  const last =
    says.is === 'waiting' || says.is === 'nothing'
      ? await dropArriving(to, { guid, name, debug })
      : says;
  if (last.is === 'lives') throw await livesElsewhere(returning, to);
  if (last.is !== 'nothing') {
    const [reason, fault] =
      'reason' in last ? [last.reason, last.fault] : [t('services.move.noWord'), NOT_UNDERSTOOD];
    const said = machineWords(reason, fault);
    await tellLeft(returning);
    return await personKnowsBetter(returning, to, said, mayGoWellLater(fault));
  }
  // The copy never ran, so everything is here.
  if (move && (move.step === 'decided' || move.step === 'written')) return true;
  await tellBeforeAsking(returning);
  const { askConfirm } = await import('../utils/prompt.js');
  return await askConfirm(t('commands.repo.undelete.movedConfirm', { name, machine, to }));
}

/** The move that put it aside, by the note on this machine; undefined after one of an older rdc, or when the machine is silent. */
async function moveOf({ guid, machine, datastore }: Returning): Promise<MoveState | undefined> {
  try {
    const list = await listDeleted(machine, { repository: guid, datastore });
    return entryOf(list, guid)?.move ?? undefined;
  } catch {
    return undefined;
  }
}

/** Where the others of its family are: one that comes back does not bring them. */
function sayOthers(
  { guid }: Returning,
  move: MoveState | undefined,
  apart: readonly Apart[]
): void {
  const isSaid = (one: string) => [guid, ...apart.map((a) => a.guid)].some((g) => sameGuid(g, one));
  for (const other of move?.family ?? []) {
    if (other.place === 'here' || isSaid(other.guid)) continue;
    const about = { name: other.name, to: move?.to ?? '' };
    outputService.warn(
      other.place === 'there'
        ? t('commands.repo.undelete.otherThere', about)
        : t('commands.repo.undelete.otherElsewhere', { ...about, command: other.command ?? '-' })
    );
  }
}

async function returnIt(ref: string, returning: Returning): Promise<UndeleteOutcome | undefined> {
  const outcome = await bringBack(returning, returning.movesBack === true);
  if (outcome.is !== 'refused') return outcome;
  if (outcome.refusal.code === 'name_in_use') {
    throw nameTaken(ref, returning, returning.machine);
  }
  const { code, movedTo } = outcome.refusal;
  // `moved` after a move that is finished, the other one before that: only the target knows whether the app can run there.
  if (!['moved', 'move_not_finished'].includes(code) || !movedTo) return outcome;
  const move = await moveOf(returning);
  if (await mayReturnAlthoughMoved(returning, movedTo)) {
    const back = await bringBack(returning, true);
    if (back.is === 'back' || back.is === 'was back')
      sayOthers(returning, move, returning.told?.left?.apart ?? []);
    return back;
  }
  outputService.info(t('status.cancelled'));
  return undefined;
}

/** Say why it did not come back, in a sentence of rdc where the machine gave a code for one. */
function renderFailure(returning: Returning, outcome: UndeleteOutcome): void {
  const { name, machine } = returning;
  if (outcome.is === 'refused') {
    const { message, ...facts } = outcome.refusal;
    const said = refusalSentence(outcome.refusal, name, machine) ?? machineWords(message);
    renderLocalExecutionFailure(
      { exitCode: 1, error: said, errorCode: outcome.refusal.code, data: facts },
      said
    );
  } else if (outcome.is === 'failed') {
    renderLocalExecutionFailure(
      failureFor(name, machine, outcome.result),
      t('commands.repo.undelete.failed', { name, machine })
    );
  }
}

function sayBackups(name: string, guid: string, outcome: CancelOutcome): void {
  if (outcome.is === 'cancelled')
    outputService.info(t('commands.repo.undelete.backupsStay', { name }));
  if (outcome.is !== 'open' && outcome.is !== 'refused') return;
  const { reason } = outcome;
  const command = `rdc repo undelete ${guid}`;
  if (outcome.is === 'refused') {
    outputService.warn(t('commands.repo.undelete.backupsRefused', { name, reason, command }));
    return;
  }
  outputService.warn(t('commands.repo.undelete.backupsStillMarked', { name, reason, command }));
}

async function handleUndelete(ref: string, options: UndeleteOptions): Promise<void> {
  const returning = await toReturn(ref, { ...(await find(ref, options)), told: {} });
  if (!returning || !(await mayLeaveOthers(returning))) {
    outputService.info(t('status.cancelled'));
    return;
  }
  const { guid, name, machine } = returning;
  outputService.info(t('commands.repo.undelete.starting', { name, machine }));
  const outcome = await returnIt(ref, returning);
  if (!outcome) return;
  if (outcome.is === 'refused' || outcome.is === 'failed') {
    renderFailure(returning, outcome);
    return;
  }
  const answer = outcome.is === 'back' ? outcome.answer : undefined;
  outputService.success(t('commands.repo.undelete.completed', { name, machine }));
  const backups = await cancelMark(guid);
  sayBackups(name, guid, backups);
  // The delete ended the expectation of further backups, so a missing one would go unnoticed without this.
  await reconcileSchedulesAfterRepoChange(machine, { debug: options.debug });
  const autostart = answer?.needs.includes('autostart') ? await switchAutostartOn(returning) : null;
  await sayNewerBackups(returning);
  // The machine switches it on only for an app with a license.
  sayWhatIsLeft(returning, answer, autostart === true);
  finish(returning, { ...answer, backupsMark: backups.is, autostart });
}

/** The others of its family, and the answer as data. */
function finish(returning: Returning, facts: object): void {
  const { guid, name, machine, told } = returning;
  const { apart, newer } = told?.left ?? { apart: [] };
  const forksElsewhere = sayApart(returning, apart);
  if (getOutputFormat() === 'table') return;
  outputService.print(
    {
      ...{ ...facts, repository: name, guid, machine },
      ...(forksElsewhere.length > 0 && { forksElsewhere }),
      ...(newer && { newerCopy: newer }),
    },
    getOutputFormat()
  );
}

export function registerRepoUndeleteCommand(repo: Command): void {
  repo
    .command('undelete')
    .summary(t('commands.repo.undelete.descriptionShort'))
    .description(t('commands.repo.undelete.description'))
    .argument('<name>', t('commands.repo.undelete.nameArgument'))
    .option('--as <name>', t('commands.repo.undelete.asOption'))
    .option('-y, --yes', t('options.yes'))
    .option('--debug', t('options.debug'))
    .action(async (name: string, options: UndeleteOptions) => {
      try {
        await handleUndelete(name, options);
      } catch (error) {
        handleError(error);
      }
    });
}
