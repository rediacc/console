/**
 * What `repo status` says of a move that is not complete.
 *
 * The machine that an app is leaving is the only one that knows. As long as the config has the family there, the status asks that
 * machine anyway, and it says it itself (`cut_moves`). Once the first member has arrived, the config has the new place, and each member
 * that is not through keeps the old machine in `movedFrom`: that one is asked too, and no other. A machine that does not answer is said,
 * since silence is no proof that all is well.
 */

import { t } from '../../i18n/index.js';
import { type CliExitError, stateMismatch } from '../../utils/cli-exit-error.js';
import { configService } from '../config/config-resources.js';
import { coverage } from '../core/outside-names.js';
import type {
  CutStop,
  DeletedListAnswer,
  FamilyMemberState,
  OrderNotNoted,
} from './deleted-contract.js';
import { entryOf, listDeleted, sameGuid } from './deleted-week.js';
import { exactRefs } from './exact-ref.js';
import { machineOf } from './machine-of.js';
import { faultIn, machineWords } from './machine-words.js';
import { cutFact, isSplit, type Missing, notWhereExpected } from './not-where-expected.js';

/** A status does not wait longer for the old machine. */
export const OLD_MACHINE_WAIT_MS = 10_000;

/**
 * - `stopped`: down on `from`, by a move that was cut off.
 * - `here`: still on `from`. An attempt can have stopped it and given it back; the answer of the machine is the same either way.
 * - `between`: its disk is aside on `from`, and `to` cannot start it yet.
 * - `unconfirmed`: `to` has it, and `from` does not know that it runs there.
 */
type OpenState = 'stopped' | 'here' | 'between' | 'unconfirmed';

export interface OpenMember {
  /** Missing when this connection does not cover it. */
  name?: string;
  guid?: string;
  from: string;
  to: string;
  state: OpenState;
  /** Since when it is down; null when the machine does not know. Only with `stopped`. */
  since?: string | null;
  byOrder?: boolean;
  text: string;
  /** What can be done, in the order in which the text names it. */
  commands: string[];
}

export interface OpenMoves {
  open: OpenMember[];
  /** A machine that could not say it all. */
  unknown?: { machine: string; reason: string; text: string };
}

type Entry = Awaited<ReturnType<typeof configService.listRepositories>>[number];
type Own = { name: string; home: string | undefined };

/** The names of this config, and what this connection may hear. */
async function namesNow(): Promise<{
  of: (guid: string) => Promise<Own | undefined>;
  ref: (name: string) => string;
}> {
  const all = await configService.listRepositories();
  const isCovered = coverage();
  const ref = await exactRefs();
  const of = async (guid: string): Promise<Own | undefined> => {
    const own = all.find(({ config }) => sameGuid(config.repositoryGuid, guid));
    if (!own || !isCovered(guid)) return undefined;
    return { name: own.name, home: await machineOf(own.config.placement) };
  };
  return { of, ref };
}

/**
 * What a person can do about it. The move comes first. The start is named only where this config finds the app, it is there, or it is not,
 * and with the case that it is for. The answer of a move that has failed says it with the same words.
 */
export function waysOn(
  cut: Pick<CutStop, 'goOn' | 'to' | 'otherDisk'>,
  start: string | undefined
): { said: string[]; commands: string[] } {
  const said = [t('services.move.goOn', { command: cut.goOn })];
  if (!start) return { said, commands: [cut.goOn] };
  const how = cut.otherDisk ? 'services.move.startThereOther' : 'services.move.startThere';
  said.push(t(how, { to: cut.to, command: start }));
  return { said, commands: [cut.goOn, start] };
}

/** An app that a cut move has left down on `from`. */
export async function sayCutStop(cut: CutStop, from: string): Promise<OpenMember> {
  const names = await namesNow();
  const own = await names.of(cut.guid);
  const state = { from, to: cut.to, state: 'stopped' as const, since: cut.since };
  if (!own) return { ...state, text: t('services.move.familyOther'), commands: [] };
  const start = own.home === from ? `rdc repo up ${names.ref(own.name)}` : undefined;
  const fact = cutFact(cut, own.name);
  const ways = waysOn(cut, start);
  return {
    ...{ name: own.name, guid: cut.guid, ...state, byOrder: cut.byOrder },
    text: [fact, ...ways.said].join('. '),
    commands: ways.commands,
  };
}

/** What a stop says when its order could not be written down on `machine`. */
export async function sayOrderNotNoted(
  { cut, kept, error }: OrderNotNoted,
  machine: string
): Promise<{ text: string; commands: string[] }> {
  const names = await namesNow();
  const own = await names.of(cut.guid);
  if (!own) return { text: t('services.move.familyOther'), commands: [] };
  const start = own.home === machine ? `rdc repo up ${names.ref(own.name)}` : undefined;
  const about = { name: own.name, machine, to: cut.to, reason: machineWords(error) };
  const fact = t(kept ? 'services.move.orderLostNoteStays' : 'services.move.orderLost', about);
  const ways = waysOn(cut, start);
  return { text: [fact, ...ways.said].join('. '), commands: ways.commands };
}

/** One member of a family of which a disk lies aside on `from`; undefined when nothing is left to do about it. */
async function sayMember(
  member: FamilyMemberState,
  list: DeletedListAnswer,
  { from, to }: { from: string; to: string }
): Promise<OpenMember | undefined> {
  const entry = entryOf(list, member.guid);
  if (member.command === null || (entry?.move && isSplit(entry.move, member.guid)))
    return undefined;
  const cut = list.stopped?.find((one) => sameGuid(one.guid, member.guid));
  if (cut) return await sayCutStop(cut, from);
  const states: Partial<Record<FamilyMemberState['place'], OpenState>> = {
    here: 'here',
    between: 'between',
    there: 'unconfirmed',
  };
  const state = states[member.place];
  if (state === undefined) return undefined;
  const own = await (await namesNow()).of(member.guid);
  if (!own) return { from, to, state, text: t('services.move.familyOther'), commands: [] };
  const about = { name: own.name, from, to };
  const facts = {
    here: () => t(list.stopped ? 'services.move.notAsked' : 'services.move.notAskedOlder', about),
    between: () => t('services.move.between', about),
    unconfirmed: () => t('services.move.notConfirmed', about),
  };
  const { command } = member;
  return {
    ...{ name: own.name, guid: member.guid, from, to, state },
    text: `${facts[state as keyof typeof facts]()}. ${t('services.move.goOn', { command })}`,
    commands: [command],
  };
}

/** What `from` says of the family. */
async function sayList(
  family: readonly Entry[],
  from: string,
  list: DeletedListAnswer
): Promise<OpenMember[]> {
  const isOurs = (guid: string): boolean =>
    family.some(({ config }) => sameGuid(config.repositoryGuid, guid));
  const moves = list.deleted.flatMap(({ guid, move }) => (move && isOurs(guid) ? [move] : []));
  const members = moves.flatMap(({ family: all, to }) => all.map((member) => ({ member, to })));
  const said = new Map<string, OpenMember>();
  for (const { member, to } of members) {
    const open = await sayMember(member, list, { from, to });
    if (open) said.set(member.guid.toLowerCase(), open);
  }
  // Without a disk aside no member has gone, and the one that was stopped is all there is to say.
  for (const cut of (list.stopped ?? []).filter(({ guid }) => isOurs(guid))) {
    said.set(cut.guid.toLowerCase(), await sayCutStop(cut, from));
  }
  return [...said.values()];
}

/** The old machine takes longer than a status waits. The words are those of rdc. */
class TooSlow extends Error {}

/** `call`, or an error when it takes longer than a status waits. The call itself ends with the process. */
async function inTime<T>(call: Promise<T>, from: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new TooSlow(t('services.move.slow', { from, seconds: OLD_MACHINE_WAIT_MS / 1000 })));
    }, OLD_MACHINE_WAIT_MS);
  });
  try {
    return await Promise.race([call, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Why nobody knows it, in words of rdc. */
const notKnown = (machine: string, reason: string): OpenMoves['unknown'] => ({
  machine,
  reason,
  text: t('services.move.unknown', { from: machine, reason }),
});

/** Ask the machine that `name`, or another member of its family, is on its way from. No call when there is none. */
export async function openMovesOf(name: string): Promise<OpenMoves> {
  const all = await configService.listRepositories();
  const [base] = name.split(':');
  const family = all.filter((one) => one.name.split(':')[0] === base);
  const from = family.map(({ config }) => config.movedFrom?.machine).find(Boolean);
  if (from === undefined) return { open: [] };
  try {
    const asked = listDeleted(from, { asIs: true, olderHasNone: true });
    const list = await inTime(asked, from);
    const open = await sayList(family, from, list);
    if (list.older) return { open, unknown: notKnown(from, t('services.move.noWord')) };
    if (list.error === null) return { open };
    return { open, unknown: notKnown(from, machineWords(list.error)) };
  } catch (error) {
    const words = error instanceof Error ? error.message : String(error);
    const reason = error instanceof TooSlow ? words : machineWords(words, faultIn(error));
    return { open: [], unknown: notKnown(from, reason) };
  }
}

/** What renet says of a repository of which it has no disk. */
const NOT_THERE = 'repository storage not found at ';

/**
 * Why there is no status of `name` on the machine of the config. After a move that was cut off the config has the new machine already, and
 * the disk is still on the old one. Undefined when nobody knows of a move or a delete, and when the status failed for another reason.
 */
export async function whyNotThere(
  name: string,
  missing: Missing,
  said: string
): Promise<CliExitError | undefined> {
  if (!said.includes(NOT_THERE)) return undefined;
  const { open, unknown } = await openMovesOf(name);
  if (unknown && !open.some(({ guid }) => guid && sameGuid(guid, missing.guid))) {
    const { machine } = missing;
    return stateMismatch(t('services.move.notThere', { name, machine, why: unknown.text }));
  }
  return await notWhereExpected(missing);
}
