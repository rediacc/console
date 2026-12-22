/**
 * Strict destructive-target resolution for repo destructive commands
 * (`repo delete`, `repo promote`, `config repository remove`). See issue
 * #495. The resolver fails closed on bare-ref ambiguity so destructive
 * commands cannot silently target a fork registered under the grand's slot.
 *
 * Kept as a separate module so the resolver logic stays small and testable
 * and `config-resources.ts` stays under its max-lines budget.
 */

import { RESERVED_TAG } from '@rediacc/shared/ref';
import type { ArchivedRepository, RepositoryConfig } from '../../types/index.js';
import { parseRepoRef, RESERVED_GRAND_TAG } from '../../utils/config-schema.js';

/** A repository whose base name matches an operator's bare ref. */
export interface RepoCandidate {
  key: string;
  kind: 'grand' | 'fork';
  guid: string;
}

/**
 * Thrown when a bare ref matches more than one config key (e.g. grand +
 * fork share the base name). Destructive commands surface this to force the
 * operator to supply an explicit `<name>:<tag>`.
 */
export class AmbiguousRepoTargetError extends Error {
  candidates: RepoCandidate[];
  constructor(ref: string, candidates: RepoCandidate[]) {
    const lines = candidates
      .map((c) => `  - ${c.key}  (${c.kind}; guid=${c.guid.slice(0, 8)})`)
      .join('\n');
    super(
      `"${ref}" is ambiguous, because multiple repositories share this base name:\n${lines}\nRe-run with an explicit <name>:<tag> ref to target one.`
    );
    this.name = 'AmbiguousRepoTargetError';
    this.candidates = candidates;
  }
}

/** Collect every config entry that shares the given base repo name. */
function collectCandidates(
  repos: Record<string, RepositoryConfig>,
  baseName: string
): RepoCandidate[] {
  const out: RepoCandidate[] = [];
  for (const [key, cfg] of Object.entries(repos)) {
    if (parseRepoRef(key).name !== baseName) continue;
    const isFork = !!(cfg.grandGuid && cfg.grandGuid !== cfg.repositoryGuid);
    out.push({ key, kind: isFork ? 'fork' : 'grand', guid: cfg.repositoryGuid });
  }
  return out;
}

/** The fields of a stored or flat repository record the grand rule reads. */
interface GrandRuleRecord {
  repositoryGuid: string;
  grandGuid?: string;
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
 * 1. a tag that is a grand by its GUIDs, `latest` first, else the first by name;
 * 2. a commit's own `latest`;
 * 3. the recorded pointer while its tag exists, so adding a fork never moves an existing name;
 * 4. `latest`, else the first tag by name.
 */
export function grandTagFor(
  name: string,
  tags: Readonly<Record<string, GrandRuleRecord>>,
  recorded?: string
): string | undefined {
  const keys = Object.keys(tags).sort((a, b) => Number(a > b) - Number(a < b));
  const grands = keys.filter((tag) => !isForkConfig(tags[tag]));
  if (grands.length > 0) {
    return grands.includes(RESERVED_GRAND_TAG) ? RESERVED_GRAND_TAG : grands[0];
  }
  if (isCommitFamily(name, tags)) return RESERVED_GRAND_TAG;
  if (recorded !== undefined && recorded in tags) return recorded;
  return keys.includes(RESERVED_GRAND_TAG) ? RESERVED_GRAND_TAG : keys[0];
}

/**
 * The grand pointers of a config's families, for {@link resolveRepoKey}. A stored pointer is taken
 * as it stands, except on a commit: configs written before the rule above may point a commit's
 * GUID at a checkout of it, and the GUID always means the commit.
 */
export function grandTagsOf(
  families:
    | Readonly<Record<string, { grand: string; tags?: Readonly<Record<string, GrandRuleRecord>> }>>
    | undefined
): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [name, family] of Object.entries(families ?? {})) {
    out[name] = isCommitFamily(name, family.tags ?? {}) ? RESERVED_GRAND_TAG : family.grand;
  }
  return out;
}

/**
 * The base name a ref addresses through its family's grand pointer, or
 * undefined when it names a tag. A bare `shop` and the reserved `shop:base`
 * both name the grand, whatever tag the grand is stored under.
 */
function grandRefBase(ref: string): string | undefined {
  const parts = ref.split(':');
  if (parts.length === 1) return ref;
  if (parts.length === 2 && parts[1] === RESERVED_TAG) return parts[0];
  return undefined;
}

/**
 * The grand's tag for a family the config view does not carry a pointer for
 * (a record added earlier in this same command, not yet persisted), by
 * {@link grandTagFor}, the rule persist writes the pointer with.
 */
function derivedGrandTag(
  repos: Record<string, RepositoryConfig>,
  baseName: string
): string | undefined {
  const tags: Record<string, RepositoryConfig> = {};
  for (const [key, cfg] of Object.entries(repos)) {
    const { name, tag } = parseRepoRef(key);
    if (name === baseName) tags[tag] = cfg;
  }
  return grandTagFor(baseName, tags);
}

/**
 * Resolve a ref to its flat config key: the exact key when it exists, else,
 * for a bare (or `:base`) ref, the family's GRAND, found through its recorded
 * grand pointer rather than by assuming the grand is stored as `:latest`.
 * resolve-machine.ts resolveStoredTag dispatches a bare ref the same way, so
 * config lookups and machine dispatch agree on which repo a bare name means.
 */
export function resolveRepoKey(
  repos: Record<string, RepositoryConfig>,
  ref: string,
  grandTags: Readonly<Record<string, string>> = {}
): string | undefined {
  if (ref in repos) return ref;
  const baseName = grandRefBase(ref);
  if (baseName === undefined) return undefined;
  const grand = baseName in grandTags ? grandTags[baseName] : derivedGrandTag(repos, baseName);
  if (grand === undefined) return undefined;
  const key = `${baseName}:${grand}`;
  return key in repos ? key : undefined;
}

/**
 * True iff this config entry is a fork. A fork has a `grandGuid` pointing
 * at a different repository (its production source). A grand repo either
 * lacks `grandGuid` or has it equal to its own `repositoryGuid`.
 */
function isForkConfig(cfg: GrandRuleRecord): boolean {
  return !!(cfg.grandGuid && cfg.grandGuid !== cfg.repositoryGuid);
}

/**
 * Build the GUID → canonical "name:tag" map. Config keys may be bare
 * ("erpnext") or composite ("demo:latest"); we always emit the canonical form
 * without double-tagging composite keys.
 */
export function buildGuidMap(repos: Record<string, RepositoryConfig>): Record<string, string> {
  const map: Record<string, string> = {};
  for (const [repoName, repoConfig] of Object.entries(repos)) {
    const tag = repoConfig.tag ?? RESERVED_GRAND_TAG;
    const { name: baseName } = parseRepoRef(repoName);
    map[repoConfig.repositoryGuid] = `${baseName}:${tag}`;
  }
  return map;
}

/**
 * Build the archive record for a repository being deleted.
 *
 * Archives exist to preserve identity (`repositoryGuid` plus the LUKS
 * credential), so a backup taken before the delete stays decryptable. Deploy-time
 * `secrets` are out of scope and are scrubbed here so they cannot survive a
 * delete-then-restore cycle; `ArchivedRepositorySchema.omit({secrets})` mirrors
 * that at the schema layer. Runtime status riding along is harmless: the archive
 * schema strips it on reload.
 */
export function buildArchivedRecord(repoKey: string, rec: RepositoryConfig): ArchivedRepository {
  const colon = repoKey.indexOf(':');
  const base = colon === -1 ? repoKey : repoKey.slice(0, colon);
  const tag = rec.tag ?? (colon === -1 ? RESERVED_GRAND_TAG : repoKey.slice(colon + 1));
  const { secrets: _secrets, ...record } = rec;
  void _secrets;
  return { ...record, name: base, tag, deletedAt: new Date().toISOString() };
}

/** The live record an archived one restores to: the archive-only `name` and `deletedAt` fields dropped. */
export function restoreArchivedRecord(archived: ArchivedRepository): RepositoryConfig {
  const { name: originalName, deletedAt, ...repoConfig } = archived;
  void originalName;
  void deletedAt;
  return repoConfig;
}

/** The record with its mirrored CDI device grants set, or cleared when `devices` is empty. */
export function withGpuDevices(rec: RepositoryConfig, devices: string[]): RepositoryConfig {
  const { gpuDevices: previous, ...rest } = rec;
  void previous;
  return devices.length > 0 ? { ...rest, gpuDevices: devices } : rest;
}

/** The record with its mirrored lifecycle grant set, or cleared when the grant is the default tier. */
export function withLifecycleGrant(
  rec: RepositoryConfig,
  grant: { root: boolean; paths: string[] }
): RepositoryConfig {
  const { lifecycleRoot: previousRoot, lifecyclePaths: previousPaths, ...rest } = rec;
  void previousRoot;
  void previousPaths;
  return {
    ...rest,
    ...(grant.root ? { lifecycleRoot: true } : {}),
    ...(grant.paths.length > 0 ? { lifecyclePaths: grant.paths } : {}),
  };
}

/**
 * Refuse a second LIVE record that reuses another record's `repositoryGuid`
 * under a DIFFERENT credential.
 *
 * {@link buildCredentialsMap} is keyed by GUID, so such a pair does not fail
 * loudly: one credential silently wins the single map slot for both records and
 * the loser's LUKS image stops unlocking. Which one wins depends on iteration
 * order over the config keys, so the same config is mountable or not depending
 * on the alphabetical position of a name the operator chose.
 *
 * Archived records live in `resources.deletedRepositories`, never in the
 * repositories dict this scans, so they are exempt by construction.
 */
export function assertNoCredentialCollision(
  repos: Record<string, RepositoryConfig>,
  key: string,
  config: RepositoryConfig
): void {
  if (!config.credential) return;
  for (const [otherKey, other] of Object.entries(repos)) {
    if (otherKey === key) continue;
    if (other.repositoryGuid !== config.repositoryGuid) continue;
    if (!other.credential || other.credential === config.credential) continue;
    throw new Error(
      `Cannot register "${key}": it reuses the repositoryGuid of "${otherKey}" ` +
        `(${config.repositoryGuid}) under a different credential. Credentials are ` +
        `keyed by GUID, so one of the two repositories would become unmountable. ` +
        `Give "${key}" the same credential as "${otherKey}", or a GUID of its own.`
    );
  }
}

/**
 * Refuse to restore a fork under a bare `<name>` or `<name>:latest` key ,
 * either would shadow / collide with the grand and re-create the #495
 * ambiguity. No-op for non-fork archives.
 */
export function assertRestoredForkKeyIsExplicit(
  archived: { name: string; grandGuid?: string; repositoryGuid: string },
  restoredName: string
): void {
  if (!archived.grandGuid || archived.grandGuid === archived.repositoryGuid) return;
  const { name: base, tag } = parseRepoRef(restoredName);
  if (!restoredName.includes(':') || tag === RESERVED_GRAND_TAG) {
    throw new Error(
      `Cannot restore fork "${archived.name}" under "${restoredName}". Forks must use an explicit non-"latest" tag (e.g. "${base}:restored"). Pass --new-name <name>:<tag>.`
    );
  }
}

/**
 * Strict resolver. Fails closed on ambiguity. Pure: callers pass the
 * already-loaded `repos` dict so this needs no service-state plumbing.
 */
export function resolveDestructiveTargetFromRepos(
  repos: Record<string, RepositoryConfig>,
  repoRef: string,
  grandTags: Readonly<Record<string, string>> = {}
): { key: string; config: RepositoryConfig } {
  const isBare = grandRefBase(repoRef) !== undefined;
  const baseName = parseRepoRef(repoRef).name;
  const candidates = collectCandidates(repos, baseName);

  if (isBare && candidates.length > 1) {
    throw new AmbiguousRepoTargetError(repoRef, candidates);
  }

  const resolvedKey = resolveRepoKey(repos, repoRef, grandTags);
  if (!resolvedKey) {
    if (isBare && candidates.length === 1) {
      throw new Error(
        `Repository "${repoRef}" not found. Did you mean "${candidates[0].key}"? Re-run with the ref ${candidates[0].key}.`
      );
    }
    throw new Error(`Repository "${repoRef}" not found in context`);
  }

  const resolved = repos[resolvedKey];
  if (isForkNotLive(repos, baseName, resolvedKey, isBare)) {
    throw new ForkUnderBareRefError(repoRef, resolvedKey, grandKeyOf(repos, resolved));
  }
  return { key: resolvedKey, config: resolved };
}

/**
 * The record a bare name means as a LIVE repo of that name: the family's grand,
 * or a restored record. A family holding only forks of a grand that is no longer
 * in the config (the grand was forgotten, its forks stayed) has no such record:
 * `resolveRepoKey` still lands on a fork through the grand pointer, but a bare
 * name targets a grand, so `repo delete` refuses that fork and `repo create`
 * must not call the name taken either (the two verbs disagreed, vm:check 2026-11-09).
 */
export function resolveLiveGrandKey(
  repos: Record<string, RepositoryConfig>,
  ref: string,
  grandTags: Readonly<Record<string, string>> = {}
): string | undefined {
  const key = resolveRepoKey(repos, ref, grandTags);
  if (key === undefined) return undefined;
  const isBare = grandRefBase(ref) !== undefined;
  const baseName = parseRepoRef(ref).name;
  if (isForkNotLive(repos, baseName, key, isBare)) {
    return undefined;
  }
  return key;
}

/** The one definition both verbs share: a bare name that landed on a fork that is no restored record is no live grand. */
function isForkNotLive(
  repos: Record<string, RepositoryConfig>,
  baseName: string,
  key: string,
  isBare: boolean
): boolean {
  return isBare && isForkConfig(repos[key]) && !isRestoredRecord(repos, baseName, key);
}

/**
 * True for a restored repository: `backup restore` registers it under
 * `<name>:latest` with a fresh GUID and the snapshot's lineage as grandGuid,
 * so it looks like a fork whose grand is not in this config. It is the
 * family's only member and no record here carries the lineage GUID, so a bare
 * name has nothing else it could mean. renet-vault-sections.ts
 * findGrandByBareName addresses it by the bare name under the same rule.
 */
function isRestoredRecord(
  repos: Record<string, RepositoryConfig>,
  baseName: string,
  key: string
): boolean {
  if (key !== `${baseName}:${RESERVED_GRAND_TAG}`) return false;
  if (collectCandidates(repos, baseName).length !== 1) return false;
  return grandKeyOf(repos, repos[key]) === undefined;
}

/** The config key of the record whose GUID is this fork's grandGuid, when the config has one. */
function grandKeyOf(
  repos: Record<string, RepositoryConfig>,
  fork: RepositoryConfig
): string | undefined {
  if (fork.grandGuid === undefined) return undefined;
  const grandGuid = fork.grandGuid;
  return Object.entries(repos).find(([, cfg]) => cfg.repositoryGuid === grandGuid)?.[0];
}

/**
 * Thrown when a bare ref resolves to a single record that is a fork of a
 * grand registered elsewhere in the config: a bare name means the grand, so
 * a destructive command refuses to guess the fork (#495) and names it.
 */
class ForkUnderBareRefError extends Error {
  constructor(ref: string, forkKey: string, grandKey: string | undefined) {
    const grand = grandKey ? `the grand registered as "${grandKey}"` : 'a grand not in this config';
    super(
      `"${ref}" resolves to "${forkKey}", a fork of ${grand}; a bare name targets a grand. Re-run with the explicit ref ${forkKey} to target the fork.`
    );
    this.name = 'ForkUnderBareRefError';
  }
}
