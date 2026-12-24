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
import { flattenRepositories } from '../../config/resource-state.js';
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
  return { exists: (name: string) => keyOf(name) !== undefined, homeOf };
}

/** Null for a ref no config entry stands behind: the target check names that problem better. */
function artifactOf(
  call: GuardCall,
  homeOf: (name: string) => string | undefined
): Artifact | null {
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
  call: GuardCall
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

/** The refusal of a restore whose input cannot run, or null for any other call and a restore that can. */
export function restoreInputStop(call: GuardCall): GuardStop | null {
  if (call.entry.pathKey !== 'backup restore') return null;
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

/** The restores a conversation asked for that have not run, and how many texts the person had written. */
interface Wanted {
  readonly families: Set<string>;
  texts: number;
}

const wanted = new Map<string, Wanted>();

/** The most conversations remembered at once; the oldest is dropped first. */
const WANTED_MAX = 2048;

type Talk = Pick<GuardCall, 'principal' | 'facts'>;

/** The conversation of a call; null for a host with none, which remembers nothing. */
function talkOf({ principal, facts }: Talk): string | null {
  if (facts.requestIdOf === null) return null;
  return [principal.orgId, principal.userId, facts.requestIdOf('')].join('\u0000');
}

/** The families whose restore this conversation asked for and has not got yet; a refused call counts. */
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

/**
 * The refusal of a delete of an original that a restore is wanted for. A delete keeps the config entry of an
 * original, so its name stays taken and a restore over it is refused all the same: only the data since the
 * backup is lost. It holds until the restore ran or the person writes again. A click on a card is no new
 * word: the card may be the model's own idea of a delete.
 */
export function deleteBeforeRestoreStop(call: GuardCall): GuardStop | null {
  const family = restoredFamily(call);
  if (family !== undefined) noteWanted(call, family);
  if (call.entry.pathKey !== 'repo delete') return null;
  const { repo } = call.target;
  const name = repo === undefined ? undefined : parsed(repo.name)?.name;
  if (name === undefined || repo?.state === 'fork' || !isWantedStill(call, name)) return null;
  return {
    verdict: 'refused',
    code: DELETE_BEFORE_RESTORE,
    reason: `${name} was not deleted: a delete does not free its name, so the backup could not be restored over it either, and everything since that backup would be lost. Restore the backup beside it with a new name in \`as\`, or tell the user that the chat cannot replace the live one.`,
  };
}

/** Notes that a restore ran, so nothing of it is in the way any more. */
export function restoreRan(call: GuardCall): void {
  const family = restoredFamily(call);
  const key = talkOf(call);
  if (family !== undefined && key !== null) wanted.get(key)?.families.delete(family);
}
