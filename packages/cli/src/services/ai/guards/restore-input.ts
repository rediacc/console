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

/** Said when the live repository stands in the way: only the user knows whether it is to be replaced. */
const ASK_TO_REPLACE =
  ' If the user wants to replace the live one, ask first with ask_user whether to keep it and restore beside it.';

/** A snapshot id as `backup manifests` prints it. */
const SNAPSHOT_ID = /\d{8}T\d{6}Z-[0-9a-f]{16}/;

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
  const ref = parsed(snapshot ? given.replace(snapshot, '').replace(/:(?=@|$)/, '') : given);
  if (!ref) return null;
  const name = ref.tag === undefined ? ref.name : `${ref.name}:${ref.tag}`;
  const place = ref.place ?? homeOf(name);
  if (place === undefined || !(place in (call.config.resources?.machines ?? {}))) return null;
  return { family: ref.name, name, snapshot, place, placeGiven: ref.place !== undefined };
}

/** The input the restore needs, and why each changed field changes; null when it cannot be worked out. */
function correctedOf(call: GuardCall): { input: Record<string, unknown>; why: string[] } | null {
  const { params, positionals } = call.command;
  const { exists, homeOf } = namesOf(call.config);
  const artifact = artifactOf(call, homeOf);
  if (!artifact) return null;
  const { family, name, snapshot, place, placeGiven } = artifact;
  const why: string[] = [];
  const input: Record<string, unknown> = { ...positionals, ...params };
  if (snapshot) {
    why.push('a snapshot id goes in `at`, not in `artifact-ref`');
    input.at = text(params.at) ?? snapshot;
  }
  if (!placeGiven) why.push('`artifact-ref` names where the backup is from, as repo@machine');
  if (why.length > 0) input['artifact-ref'] = `${name}@${place}`;
  // A path restore writes files beside the live repo: it makes no repo and needs no new name.
  if (text(params.path)) return { input, why };
  if (!text(params.machine) && !text(params.datastore)) {
    why.push('`machine` (or `datastore`) says where to restore to');
    input.machine = place;
  }
  const target = text(params.as) ?? name;
  if (exists(target)) {
    why.push(`"${target}" exists, so \`as\` gives the restored copy a new name`);
    input.as = freeName(family, exists);
  }
  return { input, why };
}

/** The refusal of a restore whose input cannot run, or null for any other call and a restore that can. */
export function restoreInputStop(call: GuardCall): GuardStop | null {
  if (call.entry.pathKey !== 'backup restore') return null;
  const corrected = correctedOf(call);
  if (!corrected || corrected.why.length === 0) return null;
  // A new name in the way of none given: the live one stands there.
  const inTheWay = corrected.input.as !== undefined && text(call.command.params.as) === undefined;
  const ask = inTheWay ? ASK_TO_REPLACE : '';
  return {
    verdict: 'refused',
    code: RESTORE_INPUT,
    reason: `Nothing was restored: ${corrected.why.join('; ')}. Call the tool again with exactly this input, or with another name in \`as\` if the user gave one.${ask} The input: ${JSON.stringify(corrected.input)}`,
  };
}
