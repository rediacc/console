/**
 * Repository images on a machine that no config entry names (worklist #48d790e1).
 *
 * `repo delete` takes only a config-resolved ref, so an image whose GUID left every config could not be removed by
 * name. This module classifies a machine's images with the same analysis `machine prune --orphaned-repos` uses
 * (analyzePrune: in a config, the grand lineage of a configured fork, or archived inside the grace window means
 * protected), and owns the single delete both `machine prune` and `repo admin orphan delete` make: the image is
 * judged again right before (`deleteJudgedImage`), then renet `repository_delete` with the GUID, never a raw
 * filesystem removal. The guard of the commands that destroy a whole machine or datastore (`assertImagesNamed`) is here
 * as well.
 */

import { readFile } from 'node:fs/promises';
import { NETWORK_DEFAULTS } from '@rediacc/shared/config';
import { composeRef } from '@rediacc/shared/ref';
import {
  getRepositories,
  type RepositoryInfo,
} from '@rediacc/shared/renet-contract/data/list-types.generated';
import { t } from '../../i18n/index.js';
import { isAiAsking, logForAi } from '../../utils/ai-asking.js';
import { stateMismatch } from '../../utils/cli-exit-error.js';
import { utcTime } from '../../utils/utc-time.js';
import { settleDeletedRepoLicense } from '../account/license-retire.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { currentRequestContext } from '../core/request-context.js';
import { callFailed } from '../executor/busy.js';
import { getExecutor } from '../executor/executor-factory.js';
import { parseCapturedJson } from '../executor/renet-output.js';
import type { ExecuteResult } from '../executor/types.js';
import {
  fetchMachineStatus,
  machineStatusJob,
  parseMachineStatus,
} from '../machine/machine-status.js';
import {
  earliestEnd,
  IS_A_COPY,
  readKeepAnswer,
  readRefusal,
  saysWeekUnknown,
  weekUnknown,
} from './deleted-week.js';
import {
  describeDeleted,
  describeLying,
  type LyingRepository,
  waysFor,
} from './destroy-guard-words.js';
import { strangersAmong } from './family-apart.js';
import { type AnalyzeOptions, analyzePrune, machineClock } from './prune.js';
import { type AsideCopy, describeCopy, putAsideCommand, readTransferState } from './put-aside.js';

/** One image on the machine, judged against every readable config. */
export interface MachineRepoVerdict {
  guid: string;
  /** The ref the current config's archive record gives the GUID (`name` or `name:tag`), else null: no config entry names an orphan. */
  name: string | null;
  verdict: 'orphaned' | 'protected';
  reason: string;
  mounted: boolean;
  running: boolean;
  containers: number;
  isFork: boolean;
  size: string;
  modified: string;
}

/** The reason of an image the analysis gave no verdict for: only a verdict lets it go. */
const NOT_JUDGED = 'not judged';

/** The repository's Docker daemon answers, or it has containers: deleting it would stop live work. */
export function isRepoRunning(repo: RepositoryInfo): boolean {
  return (
    Boolean(repo.docker_running) || Boolean(repo.containers_running) || repo.container_count > 0
  );
}

/** GUID (lowercase) -> the ref of the current config's archive record for it: the one name an orphaned image can still carry. */
export async function archivedNames(): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const record of await configService.listArchivedRepositories()) {
    if (record.repositoryGuid) {
      names.set(record.repositoryGuid.toLowerCase(), composeRef(record.name, record.tag));
    }
  }
  return names;
}

/**
 * Read the machine's repository images and judge each one. Read-only: one `list all` probe, then config reads.
 */
export async function classifyMachineRepos(
  machineName: string,
  options: { debug?: boolean } = {}
): Promise<MachineRepoVerdict[]> {
  const status = await fetchMachineStatus(machineName, {
    sections: ['repositories', 'system'],
    debug: options.debug,
  });
  const repos = getRepositories(status);
  if (repos.length === 0) return [];
  const analysis = await analyzePrune(
    repos.map((r) => r.name),
    { forceAvailable: false, machineNow: machineClock(status) }
  );
  const orphaned = new Map(analysis.orphaned.map((c) => [c.guid, c.reason]));
  const protectedReasons = new Map(analysis.protected.map((c) => [c.guid, c.reason]));
  const names = await archivedNames();

  return repos.map((repo) => {
    const guid = repo.name;
    const base = {
      guid,
      name: names.get(guid.toLowerCase()) ?? null,
      mounted: Boolean(repo.mounted),
      running: isRepoRunning(repo),
      containers: repo.container_count,
      isFork: Boolean(repo.is_fork),
      size: repo.size_human,
      modified: repo.modified_human,
    };
    const reason = orphaned.get(guid);
    if (reason !== undefined) return { ...base, verdict: 'orphaned' as const, reason };
    return {
      ...base,
      verdict: 'protected' as const,
      reason: protectedReasons.get(guid) ?? NOT_JUDGED,
    };
  });
}

/** `keptUntil`: the machine keeps it, until then at the earliest. */
type ImageDeleteResult = ExecuteResult & { keptUntil?: string };

/**
 * Delete one repository image by GUID through renet `repository_delete_keep`, or `repository_delete` for a copy (it stops the repository's Docker daemon,
 * unmounts, closes LUKS and removes the image, its grants, licence blobs and backup state), then retire its licence
 * on the account server so the licence summary stops counting a repository that no longer exists. Nobody is asked whose it
 * is, and another person's config can have its disk key, so an original gets its week as every other one. No entry of this
 * config names it, so there is nothing to expect of it, and no `expect` goes along (repo-delete-expected.ts). The one delete
 * call of every GUID-addressed path, so `machine prune` and `repo admin orphan delete` cannot drift apart.
 */
export async function deleteRepoImageByGuid(
  machineName: string,
  guid: string,
  options: { debug?: boolean; quietSpinners?: boolean } = {}
): Promise<ImageDeleteResult> {
  const call = (functionName: string): Promise<ExecuteResult> =>
    getExecutor().execute({
      functionName,
      machineName,
      params: { repository: guid },
      ...logForAi(),
      debug: options.debug,
      ...(options.quietSpinners ? { quietSpinners: true } : {}),
    });
  // An older renet does not know this function and deletes nothing. Only one that knows it can say that this is a copy.
  let result = await call('repository_delete_keep');
  if (saysWeekUnknown(result.error, result.stderr, result.stdout)) throw weekUnknown(machineName);
  if (!result.success && readRefusal(result)?.code === IS_A_COPY) {
    result = await call('repository_delete');
  }
  if (!result.success) return result;
  await settleDeletedRepoLicense(guid, guid);
  const kept = readKeepAnswer(result.stdout, guid);
  if (kept === undefined) return result;
  const keptUntil = utcTime(earliestEnd(kept));
  // Its record can be an old one of this config, which would else expire while the disk lies there.
  if (currentRequestContext() === undefined) {
    const aside = { asideUntil: keptUntil, asideOn: machineName, asideIn: kept.datastore };
    await configService.setArchivedAside([{ guid, machine: machineName, aside }]);
  }
  outputService.info(t('services.prune.setAside', { guid, machine: machineName, when: keptUntil }));
  return { ...result, keptUntil };
}

/** How a caller judged an image, so the same judgement is made again before the delete. */
export interface DeleteJudgement extends AnalyzeOptions {
  forceDeleteMounted?: boolean;
  /** `--prune-unknown`: an image the machine records as a fork stays. */
  keepForks?: boolean;
}

/** What the machine says now against a delete, or undefined when nothing does. */
function heldByMachine(
  repo: RepositoryInfo | undefined,
  judgement: DeleteJudgement
): string | undefined {
  if (!repo) return 'no longer on the machine';
  const inUse = Boolean(repo.mounted) || isRepoRunning(repo);
  if (inUse && !judgement.forceDeleteMounted) return 'mounted or running now';
  return judgement.keepForks && repo.is_fork ? 'recorded as a fork now' : undefined;
}

/** Why an image must stay, by the machine's state and every config, both read now; undefined when it may go. */
async function whyKeep(
  machineName: string,
  guid: string,
  judgement: DeleteJudgement,
  debug: boolean | undefined
): Promise<string | undefined> {
  // A service sees one config. A container cannot read it again, and the other configs beside a daemon's belong to other callers.
  if (currentRequestContext()) return t('services.prune.serviceKeepsImages');
  const sections = ['repositories', 'system'];
  const status = await fetchMachineStatus(machineName, { sections, debug });
  const repo = getRepositories(status).find((r) => r.name.toLowerCase() === guid.toLowerCase());
  const held = heldByMachine(repo, judgement);
  if (held !== undefined) return held;
  // The configs come last, so nothing but the delete follows their reading.
  const analysis = await analyzePrune([guid], {
    ...judgement,
    quietUnknown: true,
    machineNow: machineClock(status),
  });
  if (analysis.orphaned.length === 1) return undefined;
  return analysis.protected.at(0)?.reason ?? NOT_JUDGED;
}

/**
 * Delete one image after judging it again. The first judgement can be minutes old: a job, a listing, other deletes or a
 * question to a person lie between, in which the image can be mounted, restored or registered. Answers the reason when
 * it stays.
 */
export async function deleteJudgedImage(
  machineName: string,
  guid: string,
  judgement: DeleteJudgement,
  options: { debug?: boolean; quietSpinners?: boolean } = {}
): Promise<ImageDeleteResult | { skipped: string }> {
  const skipped = await whyKeep(machineName, guid, judgement, options.debug);
  return skipped === undefined
    ? await deleteRepoImageByGuid(machineName, guid, options)
    : { skipped };
}

/** The repository images in the datastore of a machine at `mount`. Throws unless the listing has them. */
async function listImages(
  machineName: string,
  mount: string,
  debug: boolean | undefined
): Promise<RepositoryInfo[]> {
  const status = await readListing(machineName, mount, ['repositories', 'system'], debug);
  if (!Array.isArray(status.repositories)) {
    throw new Error(t('services.destroyGuard.notMounted', { path: mount }));
  }
  return status.repositories;
}

/** Some sections of renet's listing of the datastore at `mount`. */
async function readListing(
  machineName: string,
  mount: string,
  sections: string[],
  debug: boolean | undefined
): Promise<ReturnType<typeof parseMachineStatus>> {
  const job = await machineStatusJob(machineName, { sections, debug });
  const args = { ...job.commandKind?.args, datastore: mount };
  const result = await getExecutor().execute({
    ...job,
    commandKind: { name: 'list-all', args },
    probe: true,
  });
  if (!result.success) {
    throw callFailed(result, result.error ?? result.stderr ?? `exit ${result.exitCode}`);
  }
  return parseMachineStatus(result.stdout);
}

/** The Ceph datastores a machine's registry holds. Their bytes are on the Ceph cluster, which a caller may destroy too. */
export interface CephDatastores {
  attached: string[];
  detached: string[];
}

/** What renet says about a datastore. renet lists nothing, without an error, for one it cannot read. */
interface DatastoreRecord {
  name: string;
  backend: string;
  state: string;
  mountPath: string;
  implicit?: boolean;
  /** Missing from a renet that is too old to say. */
  mounted?: boolean;
  repositoriesError?: string;
  /** Why renet could not read the mount table. */
  mountError?: string;
}

/** Run a renet function that only reads and answers JSON. */
async function readJson<T>(
  functionName: string,
  machineName: string,
  debug: boolean | undefined,
  datastore?: string
): Promise<T> {
  const result = await getExecutor().execute({
    functionName,
    machineName,
    ...(datastore !== undefined && { datastore }),
    params: {},
    debug,
    captureOutput: true,
    probe: true,
  });
  if (!result.success) throw callFailed(result, result.error ?? `exit ${result.exitCode}`);
  return parseCapturedJson<T>(result.stdout);
}

/** Refuse a datastore whose empty listing would prove nothing. */
function assertReadable(
  path: string,
  state: Pick<DatastoreRecord, 'mounted' | 'repositoriesError' | 'mountError'> | undefined
): void {
  const error = state?.mountError ?? state?.repositoriesError;
  if (error) throw new Error(t('services.destroyGuard.unreadable', { path, error }));
  if (!state?.mounted) throw new Error(t('services.destroyGuard.notMounted', { path }));
}

/** The datastores whose images a destroy of the whole machine takes. Throws for a detached local one: nobody can list it. */
async function machineMounts(
  machineName: string,
  records: DatastoreRecord[],
  debug: boolean | undefined
): Promise<{ mounts: string[]; ceph: CephDatastores }> {
  const named = records.filter((r) => !r.implicit);
  const attached = named.filter((r) => r.state === 'attached');
  const ceph = named.filter((r) => r.backend === 'ceph');
  const detached = named.filter((r) => !attached.includes(r) && !ceph.includes(r));
  if (detached.length > 0) {
    throw new Error(
      t('services.destroyGuard.detached', { names: detached.map((r) => r.name).join(', ') })
    );
  }
  const machine = (await configService.getLocalConfig()).machines[machineName];
  const own = (machine?.datastore ?? NETWORK_DEFAULTS.DATASTORE_PATH).replace(/(?<=.)\/+$/, '');
  // A datastore at a path of its own is in no record: renet's status answers for the one path the config names.
  if (!records.some((r) => r.mountPath === own)) {
    assertReadable(own, await readJson('datastore_status', machineName, debug));
  }
  // The default datastore can hold images beside one at a path of its own.
  const beside = records.filter((r) => r.implicit && r.mounted);
  return {
    mounts: [...new Set([own, ...[...beside, ...attached].map((r) => r.mountPath)])],
    ceph: {
      attached: ceph.filter((r) => attached.includes(r)).map((r) => r.name),
      detached: ceph.filter((r) => !attached.includes(r)).map((r) => r.name),
    },
  };
}

/** The images of a machine, and the datastores they were read from. */
interface MachineImages {
  images: RepositoryInfo[];
  mounts: string[];
  ceph: CephDatastores;
}

/** Every image in the datastore at `mount`, or in all of the machine without it. Throws unless renet vouches for each listing. */
async function readImages(
  machineName: string,
  { mount, debug }: { mount?: string; debug?: boolean }
): Promise<MachineImages> {
  const records = await readJson<DatastoreRecord[]>('datastore_list', machineName, debug);
  if (records.some((r) => typeof r.mounted !== 'boolean')) {
    throw new Error(t('services.destroyGuard.renetTooOld', { machine: machineName }));
  }
  const { mounts, ceph } =
    mount === undefined
      ? await machineMounts(machineName, records, debug)
      : { mounts: [mount], ceph: { attached: [], detached: [] } };
  const images: RepositoryInfo[] = [];
  for (const path of mounts) {
    const record = records.find((r) => r.mountPath === path);
    if (record || path === mount) assertReadable(path, record);
    images.push(...(await listImages(machineName, path, debug)));
  }
  return { images, mounts, ceph };
}

/**
 * The copies a transfer put aside in the datastore at `mount`. No image listing has them. An older renet cannot say, and
 * the machine can hold one all the same, since the sending side puts it there: so this call brings the current renet.
 */
async function listAside(
  machineName: string,
  mount: string,
  debug: boolean | undefined
): Promise<AsideCopy[]> {
  let error: string | undefined;
  try {
    const state = readTransferState(
      await readJson('repository_put_aside_list', machineName, debug, mount)
    );
    if (state.error === undefined) {
      return state.put_aside.map((copy) => ({ ...copy, datastore: mount }));
    }
    error = state.error;
  } catch (failure) {
    error = failure instanceof Error ? failure.message : String(failure);
  }
  throw new Error(
    t('services.destroyGuard.asideUnlisted', { path: mount, error, machine: machineName })
  );
}

/**
 * Every repository in the datastore at `mount`. The image listing has no Kubernetes one, since those are folders beside the
 * images. An answer without this section, from an older renet, is an error; a destroy asks after `listAside`, which has brought
 * the renet that knows it. So is a datastore that is not mounted.
 */
async function listEverything(
  machineName: string,
  mount: string,
  debug: boolean | undefined
): Promise<LyingRepository[]> {
  const status = await readListing(machineName, mount, ['all-repositories'], debug);
  const { all_repositories: all } = status as {
    all_repositories?: { repositories?: unknown; error?: string };
  };
  if (all?.error) {
    throw new Error(t('services.destroyGuard.unreadable', { path: mount, error: all.error }));
  }
  if (!Array.isArray(all?.repositories)) {
    throw new Error(t('services.destroyGuard.kubeUnlisted', { path: mount, machine: machineName }));
  }
  return all.repositories as LyingRepository[];
}

/**
 * Whether the datastore at `mount` is mounted and has no repository in use. Throws when renet cannot vouch for that: the plain list
 * of repositories is empty as well for a datastore that is not mounted. What is deleted and kept there needs no backup.
 */
export async function holdsNothing(machineName: string, mount: string): Promise<boolean> {
  const all = await listEverything(machineName, mount, undefined);
  return all.every((one) => one.deleted === true);
}

/** What a command that destroys images says when it refuses. */
export interface DestroyRefusal {
  /** Images the current config does not name. */
  unnamed: (count: number, images: string) => string;
  /** Kubernetes repositories the current config does not name. */
  unnamedKube: (count: number, apps: string) => string;
  /** Deleted apps that can still be brought back. */
  deleted: (count: number, apps: string) => string;
  /** Copies that a transfer put aside, and the command that shows them. */
  putAside: (count: number, copies: string, command: string) => string;
  /** The images, or the copies aside, could not be listed. */
  unlisted: (error: string) => string;
}

/**
 * Refuse while something lives there that the config has on another machine, and that machine does not have it. The config names
 * it, so it is no unknown image, but it is the only one, and nobody who reads the config expects it here.
 */
async function refuseStrangers(machine: string, guids: readonly string[]): Promise<void> {
  const strangers = await strangersAmong(new Set(guids.map((guid) => guid.toLowerCase())), machine);
  if (strangers.length === 0) return;
  const lines = strangers.map(({ name, home }) => {
    const [app, tag] = name.split(':');
    return tag === undefined || tag === 'latest'
      ? t('services.destroyGuard.strangerApp', { name: app, home })
      : t('services.destroyGuard.strangerFork', { name, app, home });
  });
  const look = {
    description: t('commands.repo.list.elsewhere.look'),
    run: 'rdc config reconcile --dry-run',
  };
  // Only a person hears how to delete it.
  const remove = isAiAsking()
    ? []
    : strangers.map(({ name }) => ({
        description: t('services.destroyGuard.strangerDelete', { name }),
        run: `rdc repo delete ${name}@${machine}`,
      }));
  throw stateMismatch(
    t('services.destroyGuard.strangers', { machine, repos: lines.join('; ') }),
    {
      details: lines,
      next: { summary: t('services.destroyGuard.strangersNext'), options: [look, ...remove] },
    }
  );
}

/**
 * Refuse the destruction of a machine, or of the datastore at `mount`, unless every repository in it, Kubernetes ones
 * included, was listed, the current config names each one and has it there, and no copy is put aside there. No flag overrides it: an image of another
 * config or team would be lost, or the only copy of what was written on a machine before a transfer replaced it.
 *
 * @returns the names of all of them in the config, and the Ceph datastores of the machine; the images of a detached one were not listed.
 */
export async function assertImagesNamed(
  machineName: string,
  refusal: DestroyRefusal,
  options: { mount?: string; debug?: boolean } = {}
): Promise<CephDatastores & { holds: string[] }> {
  const listed = async <T>(read: Promise<T>): Promise<T> => {
    try {
      return await read;
    } catch (error) {
      throw stateMismatch(refusal.unlisted(error instanceof Error ? error.message : String(error)));
    }
  };
  const found = await listed(readImages(machineName, options));
  const names = new Map(
    (await configService.listRepositories()).map((r) => [
      r.config.repositoryGuid.toLowerCase(),
      r.name,
    ])
  );
  const refuseUnnamed = (all: LyingRepository[], refuse: DestroyRefusal['unnamed']): void => {
    const unnamed = all.filter(({ guid }) => !names.has(guid.toLowerCase()));
    if (unnamed.length === 0) return;
    const lines = unnamed.map(describeLying);
    throw stateMismatch(refuse(unnamed.length, lines.join(', ')), { details: lines });
  };
  refuseUnnamed(
    found.images.map(({ name, repo_name }) => ({ guid: name, repo_name, kubernetes: false })),
    refusal.unnamed
  );
  // Last, so that a machine which is refused anyway keeps the renet it has.
  const aside: AsideCopy[] = [];
  for (const mount of found.mounts) {
    aside.push(...(await listed(listAside(machineName, mount, options.debug))));
  }
  const everything: LyingRepository[] = [];
  for (const mount of found.mounts) {
    everything.push(...(await listed(listEverything(machineName, mount, options.debug))));
  }
  // Whether the config names it says nothing about a deleted one: its record is in the archive, and it can be brought back.
  const deleted = everything.filter((one) => one.deleted);
  if (deleted.length > 0) {
    const lines = deleted.map(describeDeleted);
    const options = deleted.flatMap((one) =>
      waysFor(one, machineName, names.has(one.guid.toLowerCase()))
    );
    throw stateMismatch(refusal.deleted(deleted.length, lines.join('; ')), {
      details: lines,
      next: { summary: t('services.destroyGuard.deletedNext'), options },
    });
  }
  // An image can be here and not in the first list: one that a killed operation has left under another name.
  refuseUnnamed(
    everything.filter((one) => !one.kubernetes),
    refusal.unnamed
  );
  refuseUnnamed(
    everything.filter((one) => one.kubernetes),
    refusal.unnamedKube
  );
  const guids = [...found.images.map((one) => one.name), ...everything.map((one) => one.guid)];
  await refuseStrangers(machineName, guids);
  if (aside.length === 0) {
    const holds = new Set(guids.flatMap((guid) => names.get(guid.toLowerCase()) ?? []));
    return { ...found.ceph, holds: [...holds].sort((a, b) => a.localeCompare(b)) };
  }
  const lines = aside.map((copy) => {
    const name = names.get(copy.name.toLowerCase());
    const label = name === undefined ? copy.name : `${name} (${copy.name})`;
    return `${label}: ${describeCopy(copy)}, ${copy.datastore}`;
  });
  const command = putAsideCommand(`--list --datastore ${aside[0].datastore}`);
  throw stateMismatch(refusal.putAside(aside.length, lines.join('; '), command), {
    details: lines,
  });
}

/** One line of `executor_orphans list --json` (.ci/rediacc_ci/ops/executor_orphans.py): an executor-created repo, fork or machine. */
export interface ExecutorEvent {
  machine: string | null;
  repo: string | null;
  guid: string | null;
  at: string | null;
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

/** Parse the tool's JSON lines (blank lines skipped). A line that is not a JSON object is a hard error naming its number. */
export function parseExecutorEvents(text: string): ExecutorEvent[] {
  const events: ExecutorEvent[] = [];
  for (const [index, line] of text.split('\n').entries()) {
    if (line.trim() === '') continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      parsed = null;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error(
        t('commands.repo.admin.orphan.list.executorEventsBadLine', { line: index + 1 })
      );
    }
    const row = parsed as Record<string, unknown>;
    events.push({
      machine: textOrNull(row.machine),
      repo: textOrNull(row.repo),
      guid: textOrNull(row.guid),
      at: textOrNull(row.at),
    });
  }
  return events;
}

export async function readExecutorEvents(file: string): Promise<ExecutorEvent[]> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    throw new Error(
      t('commands.repo.admin.orphan.list.executorEventsUnreadable', {
        file,
        error: error instanceof Error ? error.message : String(error),
      })
    );
  }
  return parseExecutorEvents(text);
}

/** A GUID-less event names the repo as the executor saw it: the whole archived ref (`name` or `name:tag`) or its name part. */
function namesEvent(ref: string | null, repo: string | null): boolean {
  // A GUID-less event that names no repo cannot place itself on any orphan.
  return ref !== null && repo !== null && (ref === repo || ref.split(':')[0] === repo);
}

/**
 * Join the executor's events onto the verdicts. Only an event whose machine is `machine` counts: an event naming no
 * machine cannot place the image on this one. An event carrying a GUID matches the image with that GUID; an event
 * carrying none (one recorded before the executor shipped the GUID) matches each orphan whose archived ref is the event's
 * repo or whose name part (before the tag) is the event's repo: an event `alpha:v2` marks only `alpha:v2`, while an event
 * `alpha` cannot tell the tags apart and marks every orphan `alpha:*` on the machine. A matched orphan gets the executor reason with the event time. A protected image keeps its verdict
 * and reason, and an unmatched orphan keeps its own reason: another cause produced it.
 */
export function applyExecutorEvents(
  rows: MachineRepoVerdict[],
  events: ExecutorEvent[],
  machine: string
): MachineRepoVerdict[] {
  const onMachine = events.filter((e) => e.machine === machine);
  return rows.map((row) => {
    if (row.verdict !== 'orphaned') return row;
    const guid = row.guid.toLowerCase();
    const hit = onMachine.find((e) =>
      e.guid === null ? namesEvent(row.name, e.repo) : e.guid.toLowerCase() === guid
    );
    if (!hit) return row;
    return {
      ...row,
      reason: t('commands.repo.admin.orphan.list.executorReason', { at: hit.at ?? '-' }),
    };
  });
}
