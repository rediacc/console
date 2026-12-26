import type { RepoFamily } from '@rediacc/shared/config-schema';
import { ValidationError } from '../../utils/errors.js';
import { storedGrandTag } from '../config/grand-tag.js';

/** One repository of a family: the grand (bare key) or a fork (`name:tag`). */
export interface FamilyMember {
  tag: string;
  repoKey: string;
  guid: string;
  parentGuid?: string;
  grandGuid?: string;
  /** Relatives' GUIDs, closest first (parent, then grand): what the destination can reflink from before this member's own copy exists. */
  seeds: string[];
  /** Parent depth: 0 for the grand, 1 for a fork of the grand, 2 for a fork of a fork. */
  depth: number;
}

export interface FamilyMigrationPlan {
  /** Grand first, then forks in parent-depth order, ties broken by tag. */
  members: FamilyMember[];
  /** Pass 1 (hot): pre-seed each member to the destination, seeded by relatives already placed there. */
  pass1: { repoKey: string; guid: string; seeds: string[] }[];
  /** Pass 2: one migrate job per member in family order; only the last carries `finalMember`, the one that flips placement. */
  pass2: { repoKey: string; guid: string; finalMember: boolean }[];
}

type RepoRecord = RepoFamily['tags'][string];

function compareTags(a: string, b: string): number {
  return Number(a > b) - Number(a < b);
}

/** The tag a fork descends from; a fork that names no parent, or one outside the family, refuses. */
function parentTagOf(
  name: string,
  family: RepoFamily,
  tag: string,
  tagByGuid: Map<string, string>
): string {
  const record = family.tags[tag];
  const parentGuid = record.parentGuid ?? record.grandGuid;
  if (parentGuid === undefined) {
    throw new ValidationError(`repository "${name}": fork "${tag}" names no parent.`);
  }
  const parentTag = tagByGuid.get(parentGuid);
  if (parentTag === undefined) {
    throw new ValidationError(
      `repository "${name}": parent ${parentGuid} of fork "${tag}" is not in the family.`
    );
  }
  return parentTag;
}

/** Depth of every tag by following `parentGuid` links; a missing parent or a cycle refuses. */
function resolveDepths(name: string, family: RepoFamily): Map<string, number> {
  const tagByGuid = new Map<string, string>();
  for (const [tag, record] of Object.entries(family.tags))
    tagByGuid.set(record.repositoryGuid, tag);

  const grand = storedGrandTag(name, family);
  const depths = new Map<string, number>();
  const resolve = (tag: string, visiting: string[]): number => {
    const known = depths.get(tag);
    if (known !== undefined) return known;
    if (visiting.includes(tag)) {
      throw new ValidationError(
        `repository "${name}": the fork parents form a cycle (${[...visiting, tag].join(' -> ')}).`
      );
    }
    if (tag === grand) {
      depths.set(tag, 0);
      return 0;
    }
    const parentTag = parentTagOf(name, family, tag, tagByGuid);
    const depth = resolve(parentTag, [...visiting, tag]) + 1;
    depths.set(tag, depth);
    return depth;
  };
  for (const tag of Object.keys(family.tags)) resolve(tag, []);
  return depths;
}

function memberSeeds(record: RepoRecord): string[] {
  return [
    ...new Set(
      [record.parentGuid, record.grandGuid].filter(
        (g): g is string => !!g && g !== record.repositoryGuid
      )
    ),
  ];
}

/**
 * Plan a family migrate from config alone: the order comes from `parentGuid`/`grandGuid`, never from tag names, so
 * every member's closest relative is on the destination when its seed list is read.
 */
export function planFamilyMigration(name: string, family: RepoFamily): FamilyMigrationPlan {
  const grand = storedGrandTag(name, family);
  if (!family.tags[grand]) {
    throw new ValidationError(`repository "${name}": grand tag "${grand}" has no record.`);
  }
  const depths = resolveDepths(name, family);
  const members: FamilyMember[] = Object.entries(family.tags)
    .map(([tag, record]) => ({
      tag,
      repoKey: tag === grand ? name : `${name}:${tag}`,
      guid: record.repositoryGuid,
      ...(record.parentGuid === undefined ? {} : { parentGuid: record.parentGuid }),
      ...(record.grandGuid === undefined ? {} : { grandGuid: record.grandGuid }),
      seeds: tag === grand ? [] : memberSeeds(record),
      depth: depths.get(tag) ?? 0,
    }))
    .sort((a, b) => a.depth - b.depth || compareTags(a.tag, b.tag));
  const last = members.length - 1;
  return {
    members,
    pass1: members.map((m) => ({ repoKey: m.repoKey, guid: m.guid, seeds: m.seeds })),
    pass2: members.map((m, i) => ({ repoKey: m.repoKey, guid: m.guid, finalMember: i === last })),
  };
}
