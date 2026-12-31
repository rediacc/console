/**
 * The two shapes of the repositories of a config: the v3 families with `state.repos` beside them, as they are stored, and
 * the flat composite view (`name:tag` to one record) that commands read. Every translation between the two is here.
 */

import { DEFAULTS } from '@rediacc/shared/config';
import type { Placement, RdcConfig, RepoFamily, RepoRecord } from '@rediacc/shared/config-schema';
import type { RepositoryConfig } from '../../types/index.js';
import { grandTagFor } from './grand-tag.js';

export type RepoRuntime = NonNullable<NonNullable<RdcConfig['state']>['repos']>[string][string];

const REPO_RECORD_KEYS = [
  'repositoryGuid',
  'credential',
  'grandGuid',
  'parentGuid',
  'restoredFrom',
  'restored',
  'lineage',
  'immutable',
  'sshPrivateKey',
  'sshPublicKey',
  'secrets',
] as const;

export const REPO_RUNTIME_KEYS = [
  'networkId',
  'registryPort',
  'gpuDevices',
  'lifecycleRoot',
  'lifecyclePaths',
  'pushState',
  'movedFrom',
  'headCommit',
  'commitMessage',
  'commitAuthor',
  'commitParent',
  'head',
  'branches',
  'reflog',
] as const;

function splitKey(key: string): { base: string; tag?: string } {
  const idx = key.indexOf(':');
  if (idx === -1) return { base: key };
  return { base: key.slice(0, idx), tag: key.slice(idx + 1) };
}

function pickKeys<T extends object>(source: Record<string, unknown>, keys: readonly string[]): T {
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    if (source[k] !== undefined) out[k] = source[k];
  }
  return out as T;
}

/** Build the flat `Record<'base:tag', RepositoryConfig>` view from the config. */
export function flattenRepositories(
  families: Record<string, RepoFamily> | undefined,
  stateRepos: Record<string, Record<string, RepoRuntime>> | undefined
): Record<string, RepositoryConfig> {
  const flat: Record<string, RepositoryConfig> = {};
  for (const [base, family] of Object.entries(families ?? {})) {
    for (const [tag, record] of Object.entries(family.tags)) {
      const key = `${base}:${tag}`;
      const runtime = stateRepos?.[base]?.[tag] ?? {};
      flat[key] = {
        ...record,
        tag,
        ...(family.placement ? { placement: family.placement } : {}),
        ...runtime,
      };
    }
  }
  return flat;
}

interface FamilyGroup {
  tags: Record<string, RepoRecord>;
  runtime: Record<string, RepoRuntime>;
  placement?: Placement;
}

/**
 * Group flat composite-keyed records by base name into (tags, runtime). The key says which tag a record has: one that was read
 * under another key still carries the old tag, and written back under that it would take the place of what is there.
 */
function groupFlatRepos(flat: Record<string, RepositoryConfig>): Map<string, FamilyGroup> {
  const grouped = new Map<string, FamilyGroup>();
  for (const [key, cfg] of Object.entries(flat)) {
    const { base, tag: keyTag } = splitKey(key);
    const tag = keyTag ?? cfg.tag ?? DEFAULTS.REPOSITORY.TAG;
    const group = grouped.get(base) ?? { tags: {}, runtime: {} };
    group.tags[tag] = pickKeys<RepoRecord>(cfg, REPO_RECORD_KEYS);
    const runtime = pickKeys<RepoRuntime>(cfg, REPO_RUNTIME_KEYS);
    if (Object.keys(runtime).length > 0) group.runtime[tag] = runtime;
    if (cfg.placement && !group.placement) group.placement = cfg.placement;
    grouped.set(base, group);
  }
  return grouped;
}

/**
 * Decompose the flat view back into v3 families + state.repos. The flat view carries no grand
 * pointer, so `recorded` (the families of the document being written over) supplies the stored ones.
 */
export function decomposeRepositories(
  flat: Record<string, RepositoryConfig>,
  recorded: Readonly<Record<string, RepoFamily>>
): {
  families: Record<string, RepoFamily>;
  stateRepos: Record<string, Record<string, RepoRuntime>>;
} {
  const grouped = groupFlatRepos(flat);
  const families: Record<string, RepoFamily> = {};
  const stateRepos: Record<string, Record<string, RepoRuntime>> = {};
  for (const [base, group] of grouped) {
    const stored = base in recorded ? recorded[base].grand : undefined;
    families[base] = {
      // A group holds at least one tag, so the rule always answers.
      grand: grandTagFor(base, group.tags, stored) ?? DEFAULTS.REPOSITORY.TAG,
      tags: group.tags,
      ...(group.placement ? { placement: group.placement } : {}),
    };
    if (Object.keys(group.runtime).length > 0) stateRepos[base] = group.runtime;
  }
  return { families, stateRepos };
}
