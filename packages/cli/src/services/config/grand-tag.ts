/**
 * Which tag a bare repository name means: the one rule behind the stored grand pointer.
 *
 * A module of its own because both sides need it: resource-state.ts writes the pointer, and
 * config-resources-resolve.ts reads it. The latter reaches the config service through
 * utils/config-schema.ts, so importing it from resource-state.ts would close an import cycle.
 */

import { DEFAULTS } from '@rediacc/shared/config';
import { type RepoLineageRecord, repoLineageOf } from '@rediacc/shared/policy';

const RESERVED_GRAND_TAG = DEFAULTS.REPOSITORY.TAG;

/** What the tag starts with under which `repo promote` keeps the data that it has replaced. A date follows. */
export const PRE_PROMOTE_TAG = 'pre-promote-';

/** Whether a flat `name:tag` key is that of data which a promote has replaced, whatever its family is named after. */
export const isPrePromote = (key: string): boolean => key.includes(`:${PRE_PROMOTE_TAG}`);

/**
 * How many whole days ago the promote was, by the date in the tag of such a key. Undefined where the tag has no date, one that
 * does not exist, or one that is still to come.
 */
export function prePromoteAgeDays(key: string, now = new Date()): number | undefined {
  const [, year, month, day] = /:pre-promote-(\d{4})(\d{2})(\d{2})(?:-\d+)?$/.exec(key) ?? [];
  if (day === undefined) return undefined;
  const at = new Date(`${year}-${month}-${day}T00:00:00Z`);
  const isDate = !Number.isNaN(at.getTime()) && at.getUTCDate() === Number(day);
  const days = Math.floor((now.getTime() - at.getTime()) / 86_400_000);
  return isDate && days >= 0 ? days : undefined;
}

/** The fields of a stored or flat repository record the grand rule reads. */
interface GrandRuleRecord extends RepoLineageRecord {
  immutable?: boolean;
}

/**
 * Whether a family is a commit object: named by its own GUID, with the frozen record under
 * `latest`. A checkout adds writable forks to that family, and none of its records looks like a
 * grand, so the bare GUID is held on the commit by this test and not by tag order.
 */
export function isCommitFamily(
  name: string,
  tags: Readonly<Record<string, GrandRuleRecord>>
): boolean {
  if (!(RESERVED_GRAND_TAG in tags)) return false;
  const own = tags[RESERVED_GRAND_TAG];
  return own.immutable === true && own.repositoryGuid === name;
}

/**
 * The one rule for which tag a bare family name means, used to write the stored pointer
 * (resource-state.ts) and to derive it for a family that has none yet:
 *
 * 1. a commit's own `latest`, whatever else the family holds;
 * 2. the recorded pointer while it names a tag that is a grand by its GUIDs, so a second grand
 *    never takes over an existing name;
 * 3. else a tag that is a grand by its GUIDs, `latest` first, else the first by name;
 * 4. else the recorded pointer while its tag exists, so adding a fork never moves a name;
 * 5. `latest`, else the first tag by name.
 */
export function grandTagFor(
  name: string,
  tags: Readonly<Record<string, GrandRuleRecord>>,
  recorded?: string
): string | undefined {
  const keys = Object.keys(tags).sort((a, b) => Number(a > b) - Number(a < b));
  if (isCommitFamily(name, tags)) return RESERVED_GRAND_TAG;
  // By the GUIDs alone, not by repoLineageOf: a name must not change its meaning because of what somebody says or of a tag.
  const grands = keys.filter((tag) => !carriesOtherLineage(tags[tag]));
  if (recorded !== undefined && grands.includes(recorded)) return recorded;
  if (grands.length > 0) {
    return grands.includes(RESERVED_GRAND_TAG) ? RESERVED_GRAND_TAG : grands[0];
  }
  if (recorded !== undefined && recorded in tags) return recorded;
  return keys.includes(RESERVED_GRAND_TAG) ? RESERVED_GRAND_TAG : keys[0];
}

/**
 * The tag one stored family's bare name means: the only way to read `family.grand`. A stored
 * pointer is taken as it stands, except on a commit: configs written before the rule above may
 * point a commit's GUID at a checkout of it, and the GUID always means the commit.
 */
export function storedGrandTag(
  name: string,
  family: { grand: string; tags?: Readonly<Record<string, GrandRuleRecord>> }
): string {
  return isCommitFamily(name, family.tags ?? {}) ? RESERVED_GRAND_TAG : family.grand;
}

/** {@link storedGrandTag} of every family of a config, for {@link resolveRepoKey}. */
export function grandTagsOf(
  families:
    | Readonly<Record<string, { grand: string; tags?: Readonly<Record<string, GrandRuleRecord>> }>>
    | undefined
): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [name, family] of Object.entries(families ?? {})) {
    out[name] = storedGrandTag(name, family);
  }
  return out;
}

/** True iff `repo fork` made the record, which proves it. A restored or uploaded app that carries a lineage is not one. */
export function isMadeByFork(cfg: RepoLineageRecord): boolean {
  return isKnownFork(cfg) && !!cfg.parentGuid;
}

/** True iff it is certainly a fork, by proof or by a person's word. What protects real apps lets only these through. */
export function isKnownFork(cfg: RepoLineageRecord): boolean {
  return repoLineageOf(cfg) === 'fork';
}

/**
 * True iff the entry is a fork, or may be one: it carries another repository's lineage and nobody has said that it is an
 * app of its own. A rule that protects real apps asks {@link isKnownFork} instead.
 */
export function isForkConfig(cfg: RepoLineageRecord): boolean {
  return repoLineageOf(cfg) !== 'original';
}

/** An original although it carries another repository's lineage: an app that was restored. The machine may not know it. */
export function isRestoredOriginal(cfg: RepoLineageRecord): boolean {
  return carriesOtherLineage(cfg) && !isForkConfig(cfg);
}

/** True iff its backups lie under another repository's lineage, whatever it is itself. */
export function carriesOtherLineage(cfg: RepoLineageRecord): boolean {
  return !!cfg.grandGuid && cfg.grandGuid !== cfg.repositoryGuid;
}
