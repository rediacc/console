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
import { linesOfFamily } from '../services/backup/backup-lines.js';
import { reconcileSchedulesAfterRepoChange } from '../services/backup/backup-schedule.js';
import { type CancelOutcome, cancelMark } from '../services/backup/open-mark-cancels.js';
import { assertAgentMayBringBack } from '../services/backup/strategy-cover-guard.js';
import { configService } from '../services/config/config-resources.js';
import { meantArchived } from '../services/config/config-resources-archive.js';
import { liveNamed } from '../services/config/live-by-name.js';
import { outputService } from '../services/core/output.js';
import { currentRequestContext, setExitCode, yesGiven } from '../services/core/request-context.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import type {
  DeletedListAnswer,
  MoveState,
  UndeleteAnswer,
} from '../services/repo/deleted-contract.js';
import { refusalSentence } from '../services/repo/deleted-refusal.js';
import { entryOf, listDeleted, sameGuid } from '../services/repo/deleted-week.js';
import {
  type Apart,
  findApart,
  type Left,
  type NewerCopy,
  newerCopyOn,
} from '../services/repo/family-apart.js';
import { configMachines, findKeptDisks, recordDeletedList } from '../services/repo/kept-disks.js';
import { machineOf } from '../services/repo/machine-of.js';
import { askTarget, dropArriving } from '../services/repo/move.js';
import { isSplit } from '../services/repo/not-where-expected.js';
import { bringBack, type Returning, type UndeleteOutcome } from '../services/repo/undelete.js';
import type { NextAction } from '../types/errors.js';
import { type ArchivedRepository, EXIT_CODES, type RepositoryConfig } from '../types/index.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { CliExitError, notFound, stateMismatch } from '../utils/cli-exit-error.js';
import { getOutputFormat, handleError } from '../utils/errors.js';
import { renderLocalExecutionFailure } from '../utils/local-execution-failures.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { utcTime } from '../utils/utc-time.js';
import { failureFor, machineWords } from './repo-delete-week.js';
import { severalDeleted } from './repo-deleted-ambiguous.js';

interface UndeleteOptions {
  as?: string;
  yes?: boolean;
  debug?: boolean;
}

const nameOf = ({ name, tag }: ArchivedRepository): string =>
  tag === 'latest' ? name : `${name}:${tag}`;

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
  const old = nameOf(record);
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
function nameTaken(ref: string, name: string, where: string): CliExitError {
  const [family, tag = 'latest'] = name.split(':');
  // A fork has to keep a tag of its own.
  const other = tag === 'latest' ? `${family}-restored` : `${family}-restored:${tag}`;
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
    run: `rdc repo delete ${name}@${there}`,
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
    throw nameTaken(ref, name, t('commands.repo.undelete.thisConfig'));
  }
  await assertAgentMayBringBack(guid, name);
  return returning;
}

/**
 * Whether a person at this terminal takes the app back although nobody can say if it runs on `to`. The name has to be typed: a yes
 * is given too easily for a question with two running copies at its end. No `--yes`, no AI and no served request gets here.
 */
async function personKnowsBetter(
  { name, machine }: Returning,
  to: string,
  reason: string
): Promise<boolean> {
  const about = { name, machine, to, reason };
  if (isAiAsking() || currentRequestContext() !== undefined || process.stdin.isTTY !== true) {
    throw stateMismatch(t('commands.repo.undelete.movedUnknown', about));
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
    const reason = 'reason' in last ? machineWords(last.reason) : t('services.move.noWord');
    await tellLeft(returning);
    return await personKnowsBetter(returning, to, reason);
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
    throw nameTaken(ref, returning.name, returning.machine);
  }
  const { code, movedTo } = outcome.refusal;
  if (code !== 'moved' || !movedTo) return outcome;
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

/** Its autostart went with the delete; it had one, so it gets it again. */
async function switchAutostartOn({ name, machine, datastore }: Returning): Promise<boolean> {
  const result = await getExecutor().execute({
    functionName: 'repository_autostart_enable',
    machineName: machine,
    ...(datastore !== undefined && { datastore }),
    params: { repository: name },
    captureOutput: true,
    probe: true,
  });
  if (!result.success) {
    const command = `rdc repo admin autostart enable ${name}`;
    outputService.warn(t('commands.repo.undelete.autostartFailed', { name, command }));
  }
  return result.success;
}

/** The old network number is another one's by now: name both, and the files that still have the old one. */
function sayNetwork(name: string, { networkId, searched }: UndeleteAnswer): void {
  const { old, new: now } = networkId;
  if (old === null || old === now) return;
  outputService.warn(
    now === null
      ? t('commands.repo.undelete.networkNone', { name, old })
      : t('commands.repo.undelete.networkOther', { name, old, now })
  );
  if (searched.files.length > 0) {
    outputService.warn(
      t('commands.repo.undelete.networkFiles', { files: searched.files.join(', ') })
    );
  }
  if (!searched.done || !searched.complete) {
    outputService.warn(t('commands.repo.undelete.networkNotSearched', { old }));
  }
}

/** What is left for a person: grants are never given back by themselves, and nothing was started. */
function sayWhatIsLeft({ name, machine }: Returning, answer: UndeleteAnswer | undefined): void {
  if (answer) sayNetwork(name, answer);
  if (answer?.dockerGrants) {
    const grants = JSON.stringify(answer.dockerGrants);
    outputService.warn(t('commands.repo.undelete.grants', { name, machine, grants }));
  }
  outputService.info(t('commands.repo.undelete.start', { command: `rdc repo up ${name}` }));
  outputService.info(t('commands.repo.undelete.licence', { machine }));
}

/** After a move, the other machine can have made backups that are newer than this copy. */
async function sayNewerBackups({ guid, name, machine }: Returning): Promise<void> {
  try {
    const lines = await linesOfFamily(guid, guid);
    const newest = (isHere: boolean) =>
      lines
        .filter((l) => l.repositoryGuid === guid && (l.machineName === machine) === isHere)
        .flatMap((l) => Object.values(l.anchors).map((id) => ({ id, machine: l.machine })))
        .sort((a, b) => Number(a.id > b.id) - Number(a.id < b.id))
        .at(-1);
    const [here, there] = [newest(true), newest(false)];
    if (!there || (here && here.id >= there.id)) return;
    outputService.warn(
      t('commands.repo.undelete.newerBackup', {
        name,
        machine,
        there: there.machine,
        snapshot: there.id,
      })
    );
  } catch {
    // Without an account there are no backups to compare.
  }
}

/** Where its machine says that it was moved to; undefined when no move has put it aside, or when nobody can say. */
async function movedTo({ guid, machine, datastore }: Returning): Promise<string | undefined> {
  const list = await listDeleted(machine, { repository: guid, datastore }).catch(() => undefined);
  return (list && entryOf(list, guid)?.movedTo) ?? undefined;
}

async function whatIsLeft(returning: Returning): Promise<Left> {
  const { guid } = returning;
  const to = await movedTo(returning);
  const isKnown = !!to && (await configMachines()).includes(to);
  const newer = isKnown ? await newerCopyOn(to, guid) : undefined;
  return { apart: await findApart(returning), ...(newer && { newer }) };
}

type Step = NonNullable<NextAction['options']>[number];

const takeNewer = (guid: string, { machine }: NewerCopy): Step => ({
  description: t('commands.repo.undelete.newerTake', { there: machine }),
  run: `rdc repo undelete ${guid}@${machine}`,
});

/** The commands that settle one that is elsewhere: it is deleted there, and its old copy comes back where one is kept. */
function stepsFor({ name, guid, machine, isCopy, isKeptHere }: Apart, back: string): Step[] {
  const remove = {
    description: isCopy
      ? t('commands.repo.undelete.apartDelete', { name, there: machine })
      : t('commands.repo.undelete.wayBackDelete', { there: machine }),
    run: `rdc repo delete ${name}@${machine}`,
  };
  const undelete = {
    description: t('commands.repo.undelete.wayBackUndelete', { machine: back }),
    run: `rdc repo undelete ${guid}@${back}`,
  };
  return isKeptHere ? [remove, undelete] : [remove];
}

function sayNewer({ guid, name }: Returning, newer: NewerCopy): void {
  const { machine: there } = newer;
  if (newer.is === 'unknown') {
    outputService.warn(t('commands.repo.undelete.newerUnknown', { name, there }));
    return;
  }
  const { run: command } = takeNewer(guid, newer);
  const { until } = newer;
  outputService.warn(
    until === null
      ? t('commands.repo.undelete.newerNoEnd', { name, there, command })
      : t('commands.repo.undelete.newerUntil', { name, there, command, when: utcTime(until) })
  );
}

const isAlone = ({ guid }: Returning, [first]: readonly Apart[]): boolean =>
  first !== undefined && sameGuid(first.guid, guid);

/** One sentence for each that will be apart: a fork that stays, or the one that comes back without its app. */
function sayWhoIsApart(returning: Returning, apart: readonly Apart[]): void {
  const { name, machine } = returning;
  for (const one of apart) {
    const about = { name: one.name, there: one.machine, app: name.split(':')[0], machine };
    if (isAlone(returning, apart)) {
      outputService.warn(t('commands.repo.undelete.apartItself', about));
    } else {
      outputService.warn(
        one.isSure
          ? t('commands.repo.undelete.apartStays', about)
          : t('commands.repo.undelete.apartUnknown', about)
      );
    }
  }
}

/** Look at the others and say it, once, before a question. */
async function tellLeft(returning: Returning): Promise<Left> {
  if (returning.told?.left) return returning.told.left;
  const left = await whatIsLeft(returning);
  if (returning.told) returning.told.left = left;
  if (left.newer) sayNewer(returning, left.newer);
  sayWhoIsApart(returning, left.apart);
  return left;
}

/** The same, and a refusal where nobody can answer the question that comes next. `--yes` goes on with what was typed, nothing else. */
async function tellBeforeAsking(returning: Returning): Promise<Left> {
  const left = await tellLeft(returning);
  const { apart, newer } = left;
  const canAnswer = currentRequestContext() !== undefined || process.stdin.isTTY === true;
  if (yesGiven() || canAnswer || (apart.length === 0 && newer?.is !== 'kept')) return left;
  const { guid, name, machine } = returning;
  throw stateMismatch(t('commands.repo.undelete.apartNeedsWord', { name, machine }), {
    next: {
      summary: t('commands.repo.undelete.apartNeedsWordNext'),
      options: [
        ...(newer?.is === 'kept' ? [takeNewer(guid, newer)] : []),
        {
          description: t('commands.repo.undelete.apartAnyway', { machine }),
          run: `rdc repo undelete ${guid}@${machine} --yes`,
        },
      ],
    },
  });
}

/** One that no move has put aside gets no question of its own, so the others of its family are a reason for one. */
async function mayLeaveOthers(returning: Returning): Promise<boolean> {
  // One that was moved gets the question about its older copy, and that comes later.
  if (returning.told?.left || (await movedTo(returning)) !== undefined) return true;
  const { apart } = await tellBeforeAsking(returning);
  if (apart.length === 0) return true;
  const { name, machine } = returning;
  const { askConfirm } = await import('../utils/prompt.js');
  return await askConfirm(t('commands.repo.undelete.apartConfirm', { name, machine }));
}

/** After it: who is elsewhere, and the commands for each. The exit code says that something is left. */
function sayApart(returning: Returning, apart: readonly Apart[]): object[] {
  if (apart.length === 0) return [];
  setExitCode(EXIT_CODES.PART_LEFT);
  outputService.warn(t('commands.repo.undelete.apartUntilThen'));
  return apart.map((one) => {
    const steps = stepsFor(one, returning.machine);
    for (const { description, run } of steps) outputService.info(`${description}: ${run}`);
    const { name, guid, machine, isSure } = one;
    return { name, guid, machine, isSure, commands: steps.map(({ run }) => run) };
  });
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
  sayWhatIsLeft(returning, answer);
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
