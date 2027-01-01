/**
 * Tristate classification of a repository on a machine.
 *
 * - `grand`: a repo of the local CLI config that is no fork, or that a person
 *   called an original (repoLineageOf).
 * - `fork`: a copy-on-write fork of another repo, or one that may be: the local
 *   config carries another repo's lineage, or the renet `.interim/state` mirror
 *   says so (`is_fork: true`).
 * - `unknown`: not in local config AND no fork-marked mirror. Most often a
 *   pre-mirror orphan (legacy fork created before the mirror code shipped),
 *   or a stale grand whose config entry was deleted. We refuse to guess; the
 *   operator should run the mirror backfill or remove the directory if it's
 *   genuinely orphaned.
 *
 * The decision order is intentional: local config wins over the mirror
 * because the operator's CLI config is the source of truth for "what they
 * intend the repo to be", the mirror is a server-side observation that's
 * useful as a fallback only when the local registry is silent.
 */

import { type RepoLineageRecord, repoLineageOf } from '@rediacc/shared/policy';

export type RepoTypeClassification = 'grand' | 'fork' | 'unknown';

/** Renet-side view of a repo (subset of the `repository_list` payload). */
export interface RenetRepoView {
  /** Mirror-derived flag. Only `true` when the .interim mirror said is_fork=true. */
  is_fork?: boolean;
}

/**
 * Classify a repo as `grand` / `fork` / `unknown` using the operator's local
 * config first, then the renet mirror as fallback. Pass `undefined` for
 * `cfg` when the GUID is not in local config.
 */
export function classifyRepoType(
  renet: RenetRepoView,
  cfg: RepoLineageRecord | undefined
): RepoTypeClassification {
  if (cfg) {
    return repoLineageOf(cfg) === 'original' ? 'grand' : 'fork';
  }
  if (renet.is_fork) {
    return 'fork';
  }
  return 'unknown';
}
