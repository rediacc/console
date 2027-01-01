import { SYSTEM_DEFAULTS } from '../config/system-defaults.js';

/**
 * What a config record says a repository is. `grandGuid` alone does not say it: it is the key a repository's backups lie
 * under, and an app that was uploaded or restored can carry the one of the app it came from. Everything about backups
 * reads `grandGuid`; everything that asks "is this a fork?" asks here. The first line that fits decides:
 *
 * | the record                                   | it is      |                                                        |
 * | -------------------------------------------- | ---------- | ------------------------------------------------------ |
 * | no `grandGuid`, or its own GUID              | `original` | it carries no other lineage                            |
 * | `parentGuid`                                 | `fork`     | `rdc repo fork` made it, and nobody's word outweighs it |
 * | `lineage`                                    | what it says | a person said so (`repo policy set --lineage`)       |
 * | the tag is `latest`                          | `original` | `repo fork` refuses that tag                           |
 * | another tag, or no tag is known              | `unproven` | a restore into a tag of an existing app, for example   |
 *
 * `unproven` can be a real app or a copy. A rule that protects real apps treats it as one.
 *
 * About `latest`: a fork under that name was possible before version 0.6.9 (March 2026), and such a record names no
 * lineage at all, so the first line decides it. From 0.6.9 on every fork has a `parentGuid`. A commit has one too, and
 * its frozen `latest` stays a fork.
 */
export type RepoLineage = 'original' | 'fork' | 'unproven';

/** The fields of a repository record that decide it. */
export interface RepoLineageRecord {
  repositoryGuid: string;
  grandGuid?: string | null;
  parentGuid?: string | null;
  lineage?: 'original' | 'fork' | null;
  /**
   * The tag the record is stored under. A stored family keeps it as the key of the record, not in it, so whoever reads
   * one there passes it in. Without it nothing is guessed: the record stays `unproven`.
   */
  tag?: string | null;
}

export function repoLineageOf(record: RepoLineageRecord): RepoLineage {
  if (!record.grandGuid || record.grandGuid === record.repositoryGuid) return 'original';
  if (record.parentGuid) return 'fork';
  if (record.lineage) return record.lineage;
  return record.tag === SYSTEM_DEFAULTS.REPOSITORY_TAG ? 'original' : 'unproven';
}
