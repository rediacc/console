/**
 * The base copies of pushes: what a push to another machine keeps on both, so that the next one sends only the difference.
 *
 * None of them is an app. The machine lists them, and removes those that are named (renet's `repository_push_bases`). They go with the
 * app, the fork or the pushed copy that they belong to, on both machines. What stays on a machine is said, and the config keeps its
 * name (services/config/left-push-bases.ts).
 */

import { formatSizeBytes } from '@rediacc/shared/renet-contract';
import { t } from '../../i18n/index.js';
import type { RepositoryConfig } from '../../types/index.js';
import { isAiAsking } from '../../utils/ai-asking.js';
import { stateMismatch } from '../../utils/cli-exit-error.js';
import { configService } from '../config/config-resources.js';
import {
  basesIn,
  basesNamedBy,
  dropLeftBases,
  type LeftBase,
  noteLeftBases,
} from '../config/left-push-bases.js';
import { outputService } from '../core/output.js';
import { currentRequestContext } from '../core/request-context.js';
import { callFailed } from '../executor/busy.js';
import { getExecutor } from '../executor/executor-factory.js';
import { parseCapturedJson } from '../executor/renet-output.js';
import { sameGuid } from './deleted-week.js';
import { configMachines } from './kept-disks.js';
import { machineOf } from './machine-of.js';
import { faultOf, MachineCallError, machineWords, NOT_UNDERSTOOD } from './machine-words.js';
import { knownBases } from './prune.js';

/** What a disk takes at most, and what only it has; null when nobody measured that. */
export interface BaseSize {
  bytes: number;
  frees: number | null;
}

/** One disk of the list. renet lists none that was ever opened there. */
export interface PushBase extends BaseSize {
  guid: string;
  /** The machine has a mark that says what it is. */
  noted: boolean;
  /** With a mark: `push`, or `move` for one that an open move still needs. */
  kind: string;
  /** With a mark: the GUID of the app. */
  app: string;
  since: string | null;
  /** Without a mark: the apps there whose disk header is the same one. */
  same_header: string[];
}

/** One datastore. With an `error` nothing was looked at there, and nothing was removed. */
export interface BaseStore {
  path: string;
  error: string;
  bases: PushBase[];
}

export interface BaseOrder extends BaseSize {
  guid: string;
  datastore: string;
  verdict: 'removed' | 'not_there' | 'is_app' | 'busy' | 'failed';
  text: string;
}

export interface PushBasesAnswer {
  /** The list is from before the removal. */
  datastores: BaseStore[];
  orders: BaseOrder[];
}

const UNKNOWN_FUNCTION = /unknown function: repository_push_bases\b/;

function readAnswer(output: string | undefined): PushBasesAnswer {
  const said = parseCapturedJson<Partial<PushBasesAnswer> | null>(output);
  if (!Array.isArray(said?.datastores)) {
    throw new MachineCallError(t('services.pushBases.badAnswer'), NOT_UNDERSTOOD);
  }
  return { datastores: said.datastores, orders: said.orders ?? [] };
}

/**
 * Ask every datastore of the machine, and remove what is named. Throws when the machine does not answer. With `asIs` no renet is
 * brought, for a caller that must change nothing.
 */
export async function askPushBases(
  machine: string,
  remove: readonly string[],
  { debug, asIs }: { debug?: boolean; asIs?: boolean } = {}
): Promise<PushBasesAnswer> {
  const result = await getExecutor().execute({
    functionName: 'repository_push_bases',
    machineName: machine,
    params: remove.length > 0 ? { remove: remove.join(',') } : {},
    captureOutput: true,
    quietSpinners: true,
    probe: true,
    ...(asIs && { asIs }),
    debug,
  });
  if (result.success) return readAnswer(result.stdout);
  const said = [result.error, result.stderr, result.stdout];
  if (said.some((text) => text !== undefined && UNKNOWN_FUNCTION.test(text))) {
    throw stateMismatch(t('services.pushBases.older', { machine }));
  }
  const words = result.error ?? `exit ${result.exitCode}`;
  throw result.busyWith ? callFailed(result, words) : new MachineCallError(words, faultOf(result));
}

/** The room that these give back: what only they have, or their whole size at most where that was not measured. */
export function roomOf(sizes: readonly BaseSize[]): string {
  const sum = (of: (one: BaseSize) => number) =>
    formatSizeBytes(sizes.reduce((n, one) => n + of(one), 0));
  return sizes.every(({ frees }) => frees !== null)
    ? t('services.pushBases.atLeast', { size: sum(({ frees }) => frees ?? 0) })
    : t('services.pushBases.upTo', { size: sum(({ bytes }) => bytes) });
}

/** Whether the disk is no base copy on that machine any more: it is gone, or somebody has opened it, and then it is an app. */
export function isSettled({ verdict }: BaseOrder, { datastores }: PushBasesAnswer): boolean {
  if (verdict === 'not_there') return datastores.every(({ error }) => error === '');
  return verdict === 'removed' || verdict === 'is_app';
}

/** What goes from one machine. */
interface Order {
  machine: string;
  /** The GUIDs that push records name. */
  named: readonly string[];
  /** Those with a mark that belong to pushes of this app go as well. */
  of?: string;
  debug?: boolean;
}

interface Cleared {
  removed: BaseOrder[];
  /** The named ones that stay on the machine, and why. */
  left: readonly string[];
  reason: string;
}

const reasonIn = (error: unknown): string =>
  machineWords(error instanceof Error ? error.message : String(error));

/** What a mark on the machine says that it is a base copy of a push of this app. */
const markedFor = ({ datastores }: PushBasesAnswer, app: string | undefined): string[] =>
  datastores
    .flatMap(({ bases }) => bases)
    .filter(
      (one) => app !== undefined && one.noted && one.kind === 'push' && sameGuid(one.app, app)
    )
    .map(({ guid }) => guid);

/** `apps`: the GUIDs, in lowercase, that a config of this computer has as an app. None of them is a base copy any more. */
async function clearOn(order: Order, apps: ReadonlySet<string>): Promise<Cleared> {
  const { machine, of, debug } = order;
  const isBase = (guid: string): boolean => !apps.has(guid.toLowerCase());
  const named = order.named.filter(isBase);
  const nothing = (reason: string): Cleared => ({ removed: [], left: named, reason });
  if (!(await configMachines()).includes(machine)) {
    return nothing(t('services.pushBases.goneMachine'));
  }
  try {
    const marked = markedFor(await askPushBases(machine, [], { debug }), of).filter(isBase);
    const all = [...named, ...marked.filter((guid) => !named.some((one) => sameGuid(one, guid)))];
    if (all.length === 0) return nothing('');
    return outcomeOf(named, await askPushBases(machine, all, { debug }));
  } catch (error) {
    return nothing(reasonIn(error));
  }
}

function outcomeOf(named: readonly string[], answer: PushBasesAnswer): Cleared {
  const { orders, datastores } = answer;
  const open = orders.filter((one) => !isSettled(one, answer));
  const texts = [...open.map(({ text }) => text), ...datastores.map(({ error }) => error)];
  return {
    removed: orders.filter(({ verdict }) => verdict === 'removed'),
    left: named.filter((guid) => {
      const said = orders.find((one) => sameGuid(one.guid, guid));
      return !said || !isSettled(said, answer);
    }),
    reason: machineWords([...new Set(texts)].filter(Boolean).join('; ')),
  };
}

export interface GoneRepository {
  /** The key of the entry in the config. */
  name: string;
  guid: string;
  /** Only the copy on this machine is deleted. Without it the repository itself is. */
  only?: string;
  debug?: boolean;
}

/** The entry as it is now. Another one can have the name by now. */
async function recordOf({ name, guid }: GoneRepository): Promise<RepositoryConfig | undefined> {
  const record = await configService.getRepository(name);
  return record && sameGuid(record.repositoryGuid, guid) ? record : undefined;
}

/** Take the names out of the push records. They are gone, or in the list of what is left. */
async function forgetBases(gone: GoneRepository, bases: ReadonlySet<string>): Promise<void> {
  const record = await recordOf(gone);
  if (!record?.pushState) return;
  const pushState = Object.fromEntries(
    Object.entries(record.pushState).map(([machine, { verifiedBase, ...push }]) => [
      machine,
      { ...push, ...(verifiedBase && !bases.has(verifiedBase) && { verifiedBase }) },
    ])
  );
  await configService.addRepository(gone.name, { ...record, pushState });
}

function sayLeft(repository: string, machine: string, reason: string): void {
  outputService.warn(t('services.pushBases.left', { repository, machine, reason }));
  if (isAiAsking()) return;
  const command = `rdc machine prune ${machine} --push-bases`;
  outputService.info(t('services.pushBases.later', { command }));
}

/** The machines to ask, each with the names that can be there. */
function placesOf(bases: readonly LeftBase[]): Map<string, string[]> {
  const places = new Map<string, string[]>();
  for (const { base, machines } of bases) {
    for (const machine of new Set(machines)) {
      places.set(machine, [...(places.get(machine) ?? []), base]);
    }
  }
  return places;
}

/** Ask each machine, and name what stays there. */
async function clearEverywhere(
  { name: repository, guid, only, debug }: GoneRepository,
  bases: readonly LeftBase[],
  home: string | undefined
): Promise<{ removed: BaseOrder[]; stays: LeftBase[] }> {
  // Such a place cannot see every config that may have one of them as an app, so it removes none and keeps the names.
  const apps = currentRequestContext() ? undefined : (await knownBases()).apps;
  const removed: BaseOrder[] = [];
  const stays: LeftBase[] = [];
  for (const [machine, named] of placesOf(bases)) {
    // While the app itself stays at its place, those of its other pushes stay there too.
    const of = only !== undefined && machine === home ? undefined : guid;
    const done: Cleared = apps
      ? await clearOn({ machine, named, of, debug }, apps)
      : { removed: [], left: named, reason: t('services.pushBases.oneConfig') };
    removed.push(...done.removed);
    stays.push(...done.left.map((base) => ({ base, repository, guid, machines: [machine] })));
    if (done.left.length > 0) sayLeft(repository, machine, done.reason);
  }
  return { removed, stays };
}

async function clear(gone: GoneRepository): Promise<void> {
  const { name: repository, only } = gone;
  const record = await recordOf(gone);
  if (!record) return;
  const config = (await configService.getCurrent()) ?? {};
  const bases = basesNamedBy(config, repository, record, only === undefined ? undefined : [only]);
  if (bases.length === 0) return;
  const { removed, stays } = await clearEverywhere(gone, bases, await machineOf(record.placement));
  if (removed.length > 0) {
    outputService.info(t('services.pushBases.gone', { repository, room: roomOf(removed) }));
  }
  const name = configService.getEffectiveConfigName();
  const isNoted = stays.length === 0 || (await noteLeftBases(name, stays));
  const open = new Set(isNoted ? [] : stays.map(({ base }) => base));
  await forgetBases(gone, new Set(bases.map(({ base }) => base).filter((base) => !open.has(base))));
}

/**
 * Remove the base copies of a repository, or of one pushed copy, whose disk is deleted or set aside. It comes before the entry leaves
 * the config, and it fails no delete: what stays is named, and a config that cannot be written keeps the names where they are.
 */
export async function clearPushBases(gone: GoneRepository): Promise<void> {
  try {
    await clear(gone);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    outputService.warn(t('services.pushBases.notCleared', { repository: gone.name, reason }));
  }
}

/** Those of `machine` are gone: the list of what is left does not need them any more. */
export async function forgetLeftBases(machine: string, bases: readonly string[]): Promise<void> {
  const list = (await configService.getCurrent())?.leftCopies?.pushBases ?? {};
  if (!bases.some((base) => list[base]?.machines.includes(machine))) return;
  await dropLeftBases(configService.getEffectiveConfigName(), machine, bases);
}

/** The GUIDs, in lowercase, that this config knows as base copies. One with an entry of its own is an app. */
export async function basesOfConfig(): Promise<ReadonlySet<string>> {
  const bases = new Set(basesIn(await configService.getCurrent()).keys());
  for (const { config } of await configService.listRepositories()) {
    bases.delete(config.repositoryGuid.toLowerCase());
  }
  return bases;
}
