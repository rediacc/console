/**
 * Which tag of a repository family is its main one: the one its bare name means. rdc writes the pointer by this rule, and a
 * merge of the settings (config-slices/entries.ts) names a new one by it when the main tag has left the family.
 */

import { SYSTEM_DEFAULTS } from '../config/system-defaults.js';
import type { RepoLineageRecord } from './repo-lineage.js';

/** The fields of a stored or flat repository record the grand rule reads. */
export interface GrandRuleRecord extends RepoLineageRecord {
  immutable?: boolean;
}

/** True iff its backups lie under another repository's lineage, whatever it is itself. */
export function carriesOtherLineage(cfg: RepoLineageRecord): boolean {
  return !!cfg.grandGuid && cfg.grandGuid !== cfg.repositoryGuid;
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
  if (!(SYSTEM_DEFAULTS.REPOSITORY_TAG in tags)) return false;
  const own = tags[SYSTEM_DEFAULTS.REPOSITORY_TAG];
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
  if (isCommitFamily(name, tags)) return SYSTEM_DEFAULTS.REPOSITORY_TAG;
  // By the GUIDs alone, not by repoLineageOf: a name must not change its meaning because of what somebody says or of a tag.
  const grands = keys.filter((tag) => !carriesOtherLineage(tags[tag]));
  if (recorded !== undefined && grands.includes(recorded)) return recorded;
  if (grands.length > 0) {
    return grands.includes(SYSTEM_DEFAULTS.REPOSITORY_TAG)
      ? SYSTEM_DEFAULTS.REPOSITORY_TAG
      : grands[0];
  }
  if (recorded !== undefined && recorded in tags) return recorded;
  return keys.includes(SYSTEM_DEFAULTS.REPOSITORY_TAG) ? SYSTEM_DEFAULTS.REPOSITORY_TAG : keys[0];
}
