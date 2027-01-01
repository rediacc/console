/**
 * `machine prune <machine> --push-bases`: the base copies that pushes have left on a machine, on every datastore of it, and nothing
 * else of a prune.
 *
 * A disk goes only when it is certain what it is: the machine has a mark beside it, or a config names it as the base of a push. No
 * config may have an app with this id, and the machine lists none that was ever opened. A disk that only looks like one can be a copy
 * that somebody pushed on purpose, so it is named and stays. renet asks once more under its lock right before each delete.
 */

import { t } from '../../i18n/index.js';
import { outputService } from '../../services/core/output.js';
import {
  currentRequestContext,
  setExitCode,
  yesGiven,
} from '../../services/core/request-context.js';
import { sameGuid } from '../../services/repo/deleted-week.js';
import { machineWords } from '../../services/repo/machine-words.js';
import { type KnownBases, knownBases } from '../../services/repo/prune.js';
import {
  askPushBases,
  type BaseOrder,
  type BaseStore,
  forgetLeftBases,
  isSettled,
  type PushBase,
  roomOf,
} from '../../services/repo/push-bases.js';
import { isAiAsking } from '../../utils/ai-asking.js';
import { getOutputFormat, ValidationError } from '../../utils/errors.js';
import { utcTime } from '../../utils/utc-time.js';
import type { PruneForms } from './prune-question.js';

interface Row extends PushBase {
  datastore: string;
  /** The app that it belongs to, where that is known; else those it looks like. */
  of: string;
}

interface Groups {
  /** It is a base copy. */
  certain: Row[];
  /** It has the disk header of an app here. A pushed copy of a fork has that too. */
  likely: Row[];
  /** Nobody can say what it is, or something still needs it. */
  unproven: Row[];
}

const nameOf = (guid: string, known: KnownBases): string =>
  known.names.get(guid.toLowerCase()) ?? guid;

function groupOf(base: PushBase, known: KnownBases): keyof Groups {
  const guid = base.guid.toLowerCase();
  if (known.apps.has(guid)) return 'unproven';
  if (base.noted ? base.kind === 'push' : known.bases.has(guid)) return 'certain';
  return !base.noted && base.same_header.length > 0 ? 'likely' : 'unproven';
}

function appOf(base: PushBase, known: KnownBases): string {
  const named = known.bases.get(base.guid.toLowerCase());
  if (named !== undefined) return named;
  if (base.noted) return nameOf(base.app, known);
  return base.same_header.map((guid) => nameOf(guid, known)).join(', ') || '-';
}

/** Sort what the machine lists. */
export function groupsOf(stores: readonly BaseStore[], known: KnownBases): Groups {
  const groups: Groups = { certain: [], likely: [], unproven: [] };
  for (const { path, bases } of stores) {
    for (const base of bases) {
      groups[groupOf(base, known)].push({ ...base, datastore: path, of: appOf(base, known) });
    }
  }
  return groups;
}

const lineOf = (row: Row): string =>
  t('commands.machine.prune.pushBases.row', {
    guid: row.guid,
    of: row.of,
    room: roomOf([row]),
    since:
      row.since === null ? t('commands.machine.prune.pushBases.timeNotKnown') : utcTime(row.since),
    datastore: row.datastore,
  });

const linesOf = (rows: readonly Row[]): string => rows.map(lineOf).join('\n');

/** What goes, how much room that gives, and whose next push sends everything. */
const whatGoes = (machine: string, rows: readonly Row[]): string =>
  [
    t('commands.machine.prune.pushBases.certain', { machine, count: rows.length }),
    linesOf(rows),
    t('commands.machine.prune.pushBases.together', { room: roomOf(rows) }),
    t('commands.machine.prune.pushBases.nextPush', {
      names: [...new Set(rows.map(({ of }) => of))].join(', '),
    }),
  ].join('\n');

function sayStays({ likely, unproven }: Groups): void {
  if (likely.length > 0) {
    const about = { count: likely.length, rows: linesOf(likely) };
    outputService.report(t('commands.machine.prune.pushBases.likely', about));
  }
  if (unproven.length > 0) {
    const about = { count: unproven.length, rows: linesOf(unproven) };
    outputService.report(t('commands.machine.prune.pushBases.unproven', about));
  }
}

function sayUnread(stores: readonly BaseStore[]): void {
  for (const { path: datastore, error } of stores) {
    if (error === '') continue;
    const about = { datastore, reason: machineWords(error) };
    outputService.warn(t('commands.machine.prune.pushBases.unread', about));
  }
}

/** Why this run only lists; undefined when it may remove. */
function whyOnlyList({ dryRun }: PruneForms): string | undefined {
  if (isAiAsking()) return t('commands.machine.prune.pushBases.personRemoves');
  if (dryRun) return t('commands.machine.prune.pushBases.dryRun');
  // One config of many is at hand there, and another one can have an app with the same id.
  if (currentRequestContext()) return t('commands.machine.prune.pushBases.notHere');
  return undefined;
}

/** The list comes first in every case: in the question, or above the answer that was given before it. */
async function saysYes(list: string, { yes }: PruneForms): Promise<boolean> {
  if (yes || yesGiven()) {
    outputService.report(list);
    return true;
  }
  const { askConfirm } = await import('../../utils/prompt.js');
  if (await askConfirm([list, t('commands.machine.prune.ask.confirm')].join('\n'))) return true;
  outputService.info(t('status.cancelled'));
  return false;
}

const sayStayed = ({ guid, datastore, of }: Row, reason: string): void =>
  outputService.warn(t('commands.machine.prune.pushBases.stayed', { guid, datastore, of, reason }));

/** Remove them, and say of each one that stays why. */
async function remove(
  machine: string,
  rows: readonly Row[],
  { debug }: PruneForms
): Promise<BaseOrder[]> {
  // The question can have been open for long, and the configs are the only place that can know better.
  const known = await knownBases();
  const stays = rows.filter((row) => groupOf(row, known) !== 'certain');
  for (const row of stays) sayStayed(row, t('commands.machine.prune.pushBases.nowNeeded'));
  const guids = rows.filter((row) => !stays.includes(row)).map(({ guid }) => guid);
  if (guids.length === 0) return [];
  const answer = await askPushBases(machine, guids, { debug });
  const removed = answer.orders.filter(({ verdict }) => verdict === 'removed');
  for (const { guid, text } of answer.orders.filter((one) => one.verdict !== 'removed')) {
    const row = rows.find((one) => sameGuid(one.guid, guid));
    if (row) sayStayed(row, machineWords(text));
  }
  outputService.success(
    t('commands.machine.prune.pushBases.removed', { count: removed.length, room: roomOf(removed) })
  );
  const settled = answer.orders.filter((one) => isSettled(one, answer));
  await forgetLeftBases(
    machine,
    settled.map(({ guid }) => guid)
  );
  if (settled.length < guids.length) setExitCode(1);
  return answer.orders;
}

/** This option does one thing. With another one beside it nobody could say which of the two a yes was for. */
export function assertAlone(options: PruneForms): void {
  const { orphanedRepos, pruneUnknown, forceDeleteMounted, force, graceDays } = options;
  const isAsked = [orphanedRepos, pruneUnknown, forceDeleteMounted, force].includes(true);
  if (isAsked || graceDays !== undefined) {
    throw new ValidationError(t('commands.machine.prune.pushBases.alone'));
  }
}

export async function prunePushBases(machine: string, options: PruneForms): Promise<void> {
  assertAlone(options);
  const known = await knownBases();
  const onlyList = whyOnlyList(options);
  const look = { debug: options.debug, asIs: onlyList !== undefined };
  const { datastores } = await askPushBases(machine, [], look);
  const groups = groupsOf(datastores, known);
  sayUnread(datastores);
  sayStays(groups);
  const { certain } = groups;
  let orders: BaseOrder[] = [];
  const list =
    certain.length > 0
      ? whatGoes(machine, certain)
      : t('commands.machine.prune.pushBases.none', { machine });
  if (onlyList !== undefined || certain.length === 0) {
    outputService.report([list, onlyList].filter(Boolean).join('\n'));
  } else if (await saysYes(list, options)) {
    orders = await remove(machine, certain, options);
  }
  const format = getOutputFormat();
  if (format === 'table') return;
  const unread = datastores.flatMap(({ path, error }) =>
    error === '' ? [] : [{ datastore: path, reason: machineWords(error) }]
  );
  outputService.print(
    { machine, dry_run: onlyList !== undefined, ...groups, unread, orders },
    format
  );
}
