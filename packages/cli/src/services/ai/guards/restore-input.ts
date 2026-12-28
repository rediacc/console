/**
 * The one refusal of a `backup restore` that cannot run as the model wrote it (operator ruling of
 * 2026-12-23). The command checks its input one fact at a time: in two test rounds 15 runs tried a
 * restore, none succeeded on the first call and 5 ever did. This check reads the whole input against the
 * config first and answers with everything that has to change and the full input to send, in the names of
 * the tool's own fields. It runs nothing and picks nothing silently: the model sends the input itself,
 * and the approval card shows it.
 */

import { machineOfPlacement } from '@rediacc/shared/config-schema';
import { parseRef } from '@rediacc/shared/ref';
import { grandTagsOf, resolveRepoKey } from '../../config/config-resources-resolve.js';
import { flattenRepositories } from '../../config/flat-repositories.js';
import { normalisedRef, turnLedgerOf } from './ledger.js';
import type { GuardCall, GuardStop } from './pipeline.js';

/** The code of a restore whose input has to change before it can run; nothing ran. */
export const RESTORE_INPUT = 'RESTORE_INPUT';

/** The code of a delete that would take the repository a restore of this turn needs; nothing ran. */
export const DELETE_BEFORE_RESTORE = 'DELETE_BEFORE_RESTORE';

/** Said when the live repository stands in the way: only the user knows whether it is to be replaced. */
const ASK_TO_REPLACE =
  ' The chat cannot replace the live one, and deleting it does not free its name, so never advise to delete it. If the user wants to replace the live one, ask first with ask_user whether to keep it and restore beside it.';

/** A snapshot id as `backup manifests` prints it. */
const SNAPSHOT_ID = /\d{8}T\d{6}Z-[0-9a-f]{16}/;

/** A whole snapshot id and nothing else. */
const ONLY_ID = new RegExp(`^${SNAPSHOT_ID.source}$`);

/** The options of a whole restore, which the command refuses beside `path` (backup-restore-path.ts). */
const WHOLE_ONLY = ['as', 'up', 'health-window', 'health-timeout', 'datastore'] as const;

/** An `artifact-ref` without the snapshot id a model puts in it, after a `:` or an `@`. */
const withoutSnapshot = (ref: string): string =>
  SNAPSHOT_ID.test(ref) ? ref.replace(SNAPSHOT_ID, '').replace(/[:@](?=@|$)/, '') : ref;

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

/** A free name beside `family`: `shop-restored`, then `shop-restored-2`. */
function freeName(family: string, taken: (name: string) => boolean): string {
  const base = `${family}-restored`;
  let name = base;
  for (let n = 2; taken(name); n++) name = `${base}-${n}`;
  return name;
}

function parsed(ref: string): ReturnType<typeof parseRef> | undefined {
  try {
    return parseRef(ref);
  } catch {
    return undefined;
  }
}

/** What the check of a restore reads of a call; a button that offers one has no more (suggest.ts). */
type Restore = Pick<GuardCall, 'entry' | 'command' | 'config'>;

/** What an `artifact-ref` says, with a snapshot id taken out of it, and how the config sees it. */
interface Artifact {
  family: string;
  /** The repo as `name` or `name:tag`. */
  name: string;
  snapshot: string | undefined;
  /** The machine the backup is from: the one given, else the one the repo is on. */
  place: string;
  placeGiven: boolean;
}

/** The names of a config as a restore reads them. */
function namesOf(config: GuardCall['config']) {
  const families = config.resources?.repositories;
  const repos = flattenRepositories(families, undefined);
  const grands = grandTagsOf(families);
  const keyOf = (name: string) => resolveRepoKey(repos, name, grands);
  const homeOf = (name: string) => {
    const record = repos[keyOf(name) ?? ''];
    if (!record) return undefined;
    return (
      machineOfPlacement(record.placement, config.resources?.datastores ?? {}).machine ?? undefined
    );
  };
  const isFork = (name: string) => repos[keyOf(name) ?? '']?.parentGuid !== undefined;
  return { exists: (name: string) => keyOf(name) !== undefined, homeOf, isFork };
}

/** Null for a ref no config entry stands behind: the target check names that problem better. */
function artifactOf(call: Restore, homeOf: (name: string) => string | undefined): Artifact | null {
  const given = text(call.command.positionals['artifact-ref']) ?? '';
  const snapshot = SNAPSHOT_ID.exec(given)?.[0];
  const ref = parsed(withoutSnapshot(given));
  if (!ref) return null;
  const name = ref.tag === undefined ? ref.name : `${ref.name}:${ref.tag}`;
  const place = ref.place ?? homeOf(name);
  if (place === undefined || !(place in (call.config.resources?.machines ?? {}))) return null;
  return { family: ref.name, name, snapshot, place, placeGiven: ref.place !== undefined };
}

/** Puts where the backup is from, and which one, in the fields they belong in. */
function correctSource(
  { name, snapshot, place, placeGiven }: Artifact,
  input: Record<string, unknown>,
  why: string[]
): void {
  if (snapshot) {
    why.push('a snapshot id goes in `at`, not in `artifact-ref`');
    input.at = text(input.at) ?? snapshot;
  }
  // A time takes the newest snapshot at or before it: "yesterday 00:00" brought back the day before yesterday, and the
  // chat called it yesterday's. An id says which one it is, on the card as well.
  const at = text(input.at);
  if (at !== undefined && !ONLY_ID.test(at)) {
    why.push(
      '`at` takes the snapshot id from backup_manifests, never a time, which picks the newest one before it; read the list, take the one of the day that was asked for, and say so first when that day has none'
    );
    input.at = '<snapshot id>';
  }
  if (!placeGiven) why.push('`artifact-ref` names where the backup is from, as repo@machine');
  if (why.length > 0) input['artifact-ref'] = `${name}@${place}`;
}

/** Takes out what a restore of files cannot have. */
function dropWholeOnly(
  params: Record<string, unknown>,
  input: Record<string, unknown>,
  why: string[]
): void {
  const refused = WHOLE_ONLY.filter((name) => params[name] !== undefined && params[name] !== false);
  if (refused.length === 0) return;
  for (const name of refused) delete input[name];
  const names = refused.map((name) => `\`${name}\``).join(', ');
  why.push(`${names} cannot go with \`path\`, which restores files and makes no repository`);
}

/** The input the restore needs, and why each changed field changes; null when it cannot be worked out. */
function correctedOf(
  call: Restore
): { input: Record<string, unknown>; why: string[]; overLive: boolean } | null {
  const { params, positionals } = call.command;
  const { exists, homeOf } = namesOf(call.config);
  const artifact = artifactOf(call, homeOf);
  if (!artifact) return null;
  const { family, name, place } = artifact;
  const why: string[] = [];
  const input: Record<string, unknown> = { ...positionals, ...params };
  correctSource(artifact, input, why);
  // A path restore writes files beside the live repo: it makes no repo and needs no new name.
  if (text(params.path)) {
    dropWholeOnly(params, input, why);
    return { input, why, overLive: false };
  }
  if (!text(params.machine) && !text(params.datastore)) {
    why.push('`machine` (or `datastore`) says where to restore to');
    input.machine = place;
  }
  const target = text(params.as) ?? name;
  if (exists(target)) {
    why.push(`"${target}" exists, so \`as\` gives the restored copy a new name`);
    input.as = freeName(family, exists);
  }
  // The live name, given or left out: the restore was meant to go over the live one.
  return { input, why, overLive: target === name && exists(target) };
}

/**
 * The refusal of a restore that is meant to run a fork on another machine, or null for any other. A restore makes a new
 * original out of it, which the policy refuses the assistant, and the copies made for it stay behind; `repo fork --to` does it
 * in one command and it stays a fork. One backup of a day (`at`) and single files are a restore, and go on.
 */
function forkElsewhereStop(call: Restore): GuardStop | null {
  const { params } = call.command;
  const { homeOf, isFork } = namesOf(call.config);
  const artifact = artifactOf(call, homeOf);
  const to = text(params.machine);
  if (!artifact || to === undefined || !isFork(artifact.name)) return null;
  const isRestore = artifact.snapshot ?? text(params.at) ?? text(params.path);
  if (isRestore !== undefined || homeOf(artifact.name) === to) return null;
  const tag = parsed(artifact.name)?.tag;
  const input = { ref: artifact.name, tag, to, ...(params.up === true ? { up: true } : {}) };
  return {
    verdict: 'refused',
    code: RESTORE_INPUT,
    reason: `Nothing was restored: a restore makes a new original out of the fork ${artifact.name}. To have a copy on ${to} call repo_fork with \`to\`, and with \`up\` when it should run; it sends the copy itself, so no push comes before it. The input: ${JSON.stringify(input)}`,
  };
}

/** The refusal of a restore whose input cannot run, or null for any other call and a restore that can. */
export function restoreInputStop(call: Restore): GuardStop | null {
  if (call.entry.pathKey !== 'backup restore') return null;
  const elsewhere = forkElsewhereStop(call);
  if (elsewhere) return elsewhere;
  const corrected = correctedOf(call);
  if (!corrected || corrected.why.length === 0) return null;
  const ask = corrected.overLive ? ASK_TO_REPLACE : '';
  const files = text(call.command.params.path) !== undefined;
  const other = files ? '' : ', or with another name in `as` if the user gave one';
  return {
    verdict: 'refused',
    code: RESTORE_INPUT,
    reason: `Nothing was restored: ${corrected.why.join('; ')}. Call the tool again with exactly this input${other}.${ask} The input: ${JSON.stringify(corrected.input)}`,
  };
}

/** The family of the repository a restore brings back whole; undefined for any other call and for single files. */
function restoredFamily({
  entry,
  command,
}: Pick<GuardCall, 'entry' | 'command'>): string | undefined {
  if (entry.pathKey !== 'backup restore' || text(command.params.path)) return undefined;
  const given = text(command.positionals['artifact-ref']) ?? '';
  return parsed(withoutSnapshot(given))?.name;
}

/** The backups a conversation wants that were not restored, and how many texts the person had written. */
interface Wanted {
  readonly families: Set<string>;
  texts: number;
}

const wanted = new Map<string, Wanted>();

/** The most conversations remembered at once; the oldest is dropped first. */
const WANTED_MAX = 2048;

type Talk = Pick<GuardCall, 'principal' | 'facts'>;

/** The conversation of a call; null for a host with none, which remembers nothing. */
export function talkOf({ principal, facts }: Talk): string | null {
  if (facts.requestIdOf === null) return null;
  return [principal.orgId, principal.userId, facts.requestIdOf('')].join('\u0000');
}

/** The families whose backup this conversation wants and has not got back yet ({@link noteRestoreWish}). */
export function wantedRestores(talk: Talk): ReadonlySet<string> {
  const key = talkOf(talk);
  return (key === null ? undefined : wanted.get(key)?.families) ?? new Set<string>();
}

/** Forget every wanted restore (tests). */
export function clearWantedRestores(): void {
  wanted.clear();
}

function noteWanted(call: GuardCall, family: string): void {
  const key = talkOf(call);
  if (key === null) return;
  const entry = wanted.get(key) ?? { families: new Set<string>(), texts: 0 };
  entry.families.add(family);
  entry.texts = call.facts.userTexts.length;
  wanted.delete(key);
  wanted.set(key, entry);
  for (const oldest of wanted.keys()) {
    if (wanted.size <= WANTED_MAX) break;
    wanted.delete(oldest);
  }
}

/** Whether `family` waits for a restore and the person has written nothing since. */
function isWantedStill(call: GuardCall, family: string): boolean {
  const key = talkOf(call);
  const entry = key === null ? undefined : wanted.get(key);
  return entry?.families.has(family) === true && entry.texts === call.facts.userTexts.length;
}

/** The reads that look for the backups of one repository, and the field that names it. */
const LOOKUPS: Readonly<Record<string, readonly string[]>> = {
  'backup browse': ['repo-ref'],
  'backup list': ['artifact-ref', 'path'],
  'backup manifests': ['repo-ref'],
};

/** The family whose backups a call looks for; undefined for any other call and for a listing of a whole machine. */
function lookedUpFamily({
  entry,
  command,
  config,
}: Pick<GuardCall, 'entry' | 'command' | 'config'>): string | undefined {
  const given = (LOOKUPS[entry.pathKey] ?? [])
    .map((field) => text(command.positionals[field]) ?? text(command.params[field]))
    .find((value) => value !== undefined);
  const family = given === undefined ? undefined : parsed(withoutSnapshot(given))?.name;
  return family !== undefined && namesOf(config).exists(family) ? family : undefined;
}

/**
 * Notes the repository a call wants a backup of: a restore of it, tried or refused, or a look at its backups.
 * Asked to restore, a model looked the backups up and then deleted the live repository and its copies before
 * it tried any restore (W6). No word of the person is read, so it works in every language.
 */
export function noteRestoreWish(call: GuardCall): void {
  const family = restoredFamily(call) ?? lookedUpFamily(call);
  if (family !== undefined) noteWanted(call, family);
}

/** Said to a model whose delete is stopped: how the backup comes back, and how a delete the person wants goes on. */
const RESTORE_BESIDE =
  'To bring a backup back, restore it beside the live one with a new name in `as`: nothing has to be deleted for that. If the user did order the delete, ask them to write that they want it; a click on a card is not enough.';

/**
 * The refusal of a delete of a repository whose backup is wanted ({@link noteRestoreWish}), its copies
 * included. A delete keeps the config entry of an original, so its name stays taken and a restore over it is
 * refused all the same: only the data since the backup is lost. It holds until the restore ran or the person
 * writes again. A click on a card is no new word: the card may be the model's own idea of a delete. A copy
 * this turn made itself may go again.
 */
export function deleteBeforeRestoreStop(call: GuardCall): GuardStop | null {
  if (call.entry.pathKey !== 'repo delete') return null;
  const { repo } = call.target;
  const ref = repo === undefined ? null : normalisedRef(repo.name);
  const family = ref?.split(':')[0];
  if (ref === null || family === undefined || !isWantedStill(call, family)) return null;
  const isCopy = repo?.state === 'fork';
  if (isCopy && turnLedgerOf(call)?.created.has(ref)) return null;
  const lost = isCopy
    ? `a restore of ${family} does not need its copies gone, and a deleted copy does not come back.`
    : 'a delete does not free its name, so no backup could be restored over it either, and everything since that backup would be lost.';
  return {
    verdict: 'refused',
    code: DELETE_BEFORE_RESTORE,
    reason: `${ref} was not deleted: ${lost} ${RESTORE_BESIDE}`,
  };
}

/** Notes that a restore ran, so nothing of it is in the way any more. */
export function restoreRan(call: GuardCall): void {
  const family = restoredFamily(call);
  const key = talkOf(call);
  if (family !== undefined && key !== null) wanted.get(key)?.families.delete(family);
}
