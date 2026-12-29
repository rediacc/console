import type { RepositoryConfig } from '@rediacc/shared/config-schema';
import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { isPrePromote } from '../services/config/grand-tag.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import { pendingExitCode, runCommandJob } from '../services/jobs/command-job.js';
import { bindStepHandler, planStep } from '../services/jobs/steps.js';
import { deleteCommand, keyRef } from '../services/repo/exact-ref.js';
import { machineOf } from '../services/repo/machine-of.js';
import { handleError, ValidationError } from '../utils/errors.js';
import { renderLocalExecutionFailure } from '../utils/local-execution-failures.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { parseRepositoryListOutput } from './repo-list-parser.js';

/**
 * Repository maintenance commands (issue #75 §12):
 *  - repo gc:   reachability garbage-collection of unreachable immutable commits
 *  - repo fsck: validate config refs (branches/head) against machine objects
 *
 * gc reads the machine with repository_list and --apply deletes through one
 * repository_gc job; fsck reads it with one repository_fsck job. The machine is the object store; the CLI
 * config is the ref store (branches/head/headCommit + commitParent lineage).
 */

export interface RepoEntry {
  name: string;
  config: RepositoryConfig;
}

/** The family part of a flat `name:tag` key. */
function familyOf(name: string): string {
  const idx = name.indexOf(':');
  return idx === -1 ? name : name.slice(0, idx);
}

/**
 * A commit object is the record `repo commit` registers under its own GUID
 * (`recordRepoCommit`, services/jobs/steps-conversions-repo.ts): its family name
 * IS its GUID. Every other record, an immutable `repo fork --immutable` tag such
 * as `nextcloud:pre-cve-20261120` included, is a repository the operator named
 * and `repo list` shows, so gc never collects it. A commit that was promoted keeps
 * its family name and can keep its mark, but it holds what production held before:
 * only its tag says so.
 */
function isCommitObject({ name, config }: RepoEntry): boolean {
  return (
    config.immutable === true && familyOf(name) === config.repositoryGuid && !isPrePromote(name)
  );
}

/** Every GUID gc starts from: each named repository, plus each branch tip, HEAD and headCommit. */
function reachabilityRoots(repos: RepoEntry[]): Set<string> {
  const roots = new Set<string>();
  for (const entry of repos) {
    const { config } = entry;
    if (!isCommitObject(entry)) roots.add(config.repositoryGuid);
    for (const tip of Object.values(config.branches ?? {})) roots.add(tip);
    if (config.head) roots.add(config.head);
    if (config.headCommit) roots.add(config.headCommit);
  }
  return roots;
}

/** Closure from the roots over the lineage (commitParent, parentGuid, grandGuid): every object still reachable. */
function reachableCommits(repos: RepoEntry[]): Set<string> {
  const byGuid = new Map<string, RepositoryConfig[]>();
  for (const { config } of repos) {
    const same = byGuid.get(config.repositoryGuid) ?? [];
    same.push(config);
    byGuid.set(config.repositoryGuid, same);
  }

  const reachable = new Set<string>();
  const queue = [...reachabilityRoots(repos)];
  while (queue.length > 0) {
    const guid = queue.pop();
    if (!guid || reachable.has(guid)) continue;
    reachable.add(guid);
    for (const config of byGuid.get(guid) ?? []) {
      for (const next of [config.commitParent, config.parentGuid, config.grandGuid]) {
        if (next) queue.push(next);
      }
    }
  }
  return reachable;
}

/** Candidates: commit objects present on the machine, unmounted (a mounted object is in use), and unreachable. A working fork is never immutable, and a named immutable fork is a root, so neither is ever one. */
export function gcCandidates(
  repos: RepoEntry[],
  present: Map<string, { mounted: boolean }>
): RepoEntry[] {
  const reachable = reachableCommits(repos);
  return repos.filter((r) => {
    const guid = r.config.repositoryGuid;
    const obj = present.get(guid);
    return isCommitObject(r) && obj !== undefined && !obj.mounted && !reachable.has(guid);
  });
}

/**
 * The fail-closed check: the names of every repository `repo list` shows that a
 * candidate would delete. A candidate that is not a commit object, or whose GUID
 * a named repository also carries, means gc's view and the repository list
 * disagree, and gc deletes nothing rather than trusting its own count.
 */
export function gcViewDisagreement(candidates: RepoEntry[], repos: RepoEntry[]): string[] {
  const named = new Map<string, string[]>();
  for (const entry of repos) {
    if (isCommitObject(entry)) continue;
    const names = named.get(entry.config.repositoryGuid) ?? [];
    names.push(entry.name);
    named.set(entry.config.repositoryGuid, names);
  }
  const clash = new Set<string>();
  for (const c of candidates) {
    if (!isCommitObject(c)) clash.add(c.name);
    for (const n of named.get(c.config.repositoryGuid) ?? []) clash.add(n);
  }
  return [...clash].sort((a, b) => a.localeCompare(b));
}

/**
 * Every datastore these repos are recorded on, plus the machine's default (#74).
 *
 * `repository_list` enumerates ONE datastore, there is no `--all-datastores` on
 * it the way there is on the licence verbs, so a single call sees only the
 * machine's default. gc and fsck compare that listing against the WHOLE config,
 * so a repo family living on a named datastore read as "not present on the
 * machine": fsck reported its refs as dangling, and gc could never collect its
 * unreachable commits. Asking each recorded mount in turn needs no new renet
 * surface. `undefined` is in the set on purpose, it is the default datastore.
 */
async function recordedMounts(repos: RepoEntry[]): Promise<(string | undefined)[]> {
  const mounts = new Set<string | undefined>([undefined]);
  for (const { name } of repos) {
    mounts.add(await recordedDatastoreMount(name));
  }
  return [...mounts];
}

/** The mounts whose list this machine owes: its default one, and each that its own apps are on. */
async function mountsOf(machine: string, repos: RepoEntry[]): Promise<Set<string | undefined>> {
  const mounts = new Set<string | undefined>([undefined]);
  for (const { name, config } of repos) {
    if ((await machineOf(config.placement)) === machine) {
      mounts.add(await recordedDatastoreMount(name));
    }
  }
  return mounts;
}

/**
 * GUIDs of objects physically present on the machine, with mount state, across
 * every datastore the config places these repos on.
 *
 * A mount that is attached elsewhere contributes nothing. One that belongs to this
 * machine and gave no list is `unread`: gc deletes only what it found PRESENT, so
 * nothing is deleted wrongly, and it must not call the machine clean either.
 */
async function machineObjects(
  machine: string,
  repos: RepoEntry[]
): Promise<{ objects: Map<string, { mounted: boolean }>; unread: string[] }> {
  const objects = new Map<string, { mounted: boolean }>();
  const own = await mountsOf(machine, repos);
  const unread: string[] = [];
  for (const datastore of await recordedMounts(repos)) {
    const result = await getExecutor().execute({
      functionName: 'repository_list',
      machineName: machine,
      datastore,
      params: {},
      captureOutput: true,
      // The deletion set below is computed from this listing, so `--background` leaves the read attached: a ticket handed back early would read as an empty machine and report every ref dangling.
      probe: true,
    });
    try {
      if (!result.success) throw new Error(result.error);
      const entries = parseRepositoryListOutput(result.stdout ?? '') as {
        name?: string;
        mounted?: boolean;
      }[];
      for (const e of entries) {
        if (e.name) objects.set(e.name, { mounted: !!e.mounted });
      }
    } catch {
      if (own.has(datastore)) {
        unread.push(datastore ?? t('commands.repo.gc.defaultDatastore'));
      }
    }
  }
  return { objects, unread };
}

/** One line of the `repository_gc` job's stdout: `{"gc_result": {...}}` per candidate, then `{"gc_summary": {...}}`. */
interface GcResultLine {
  gc_result?: { guid: string; datastore: string; status: string; reason?: string };
  gc_summary?: { total: number; deleted: number; skipped: number; failed: number };
}

/** The job's stdout as result lines; a line that is not one (a log line) is not a result. */
function parseGcLines(output: string | undefined): GcResultLine[] {
  const lines: GcResultLine[] = [];
  for (const raw of (output ?? '').split('\n')) {
    try {
      const parsed = JSON.parse(raw) as GcResultLine;
      if (parsed.gc_result || parsed.gc_summary) lines.push(parsed);
    } catch {
      // Not a result line.
    }
  }
  return lines;
}

/** Print what the gc job did to each candidate, then the totals; returns renet's summary, or undefined when it printed none. A candidate renet skipped on re-check names the reason it gave. */
function reportGcResults(output: string | undefined): GcResultLine['gc_summary'] {
  let summary: GcResultLine['gc_summary'];
  for (const line of parseGcLines(output)) {
    const r = line.gc_result;
    if (r?.status === 'deleted') {
      outputService.success(t('commands.repo.gc.deleted', { commit: r.guid.slice(0, 12) }));
    } else if (r?.status === 'failed') {
      outputService.error(t('commands.repo.gc.deleteFailed', { commit: r.guid.slice(0, 12) }));
    } else if (r) {
      outputService.info(`  ${r.guid.slice(0, 12)}  ${r.status}: ${r.reason ?? ''}`);
    }
    if (line.gc_summary) summary = line.gc_summary;
  }
  if (summary && summary.failed === 0) {
    outputService.success(
      t('commands.repo.gc.applied', { deleted: summary.deleted, total: summary.total })
    );
  }
  return summary;
}

bindStepHandler('reportRepoGc', ({ output }) => {
  // The step runs on success only, where renet always ends with a summary; its absence means the output was not captured.
  if (!reportGcResults(output)) outputService.warn(t('commands.repo.gc.noSummary'));
  return Promise.resolve();
});

/** The candidate list and the fsck datastore list are comma-joined, and a candidate is `guid@datastore`, so a path holding either character would be split wrongly by renet. */
function assertListSafePath(path: string): void {
  if (/[,@]/.test(path)) {
    throw new ValidationError(t('commands.repo.gc.datastorePathUnsupported', { path }));
  }
}

/**
 * Name what promotes have left on the machine. gc keeps it, and it takes space until a person deletes it. Each command has
 * the whole name: without the part after the colon it would mean the live app.
 */
function sayPrePromotes(repos: RepoEntry[], present: Map<string, { mounted: boolean }>): void {
  const names = repos
    .filter(({ name, config }) => isPrePromote(name) && present.has(config.repositoryGuid))
    .map(({ name }) => name);
  if (names.length === 0) return;
  outputService.info(
    `Kept, since a promote saved what production held before in them. To delete one that is not needed any more:\n${names
      .map((name) => `  ${deleteCommand(keyRef(name))}`)
      .join('\n')}`
  );
}

/** Without a repository in the config there is nothing to compare what the machine holds with, and that is no clean result. */
function assertSomethingToCompare(
  machine: string,
  repos: readonly RepoEntry[],
  present: { size: number }
): void {
  if (repos.length > 0 || present.size === 0) return;
  throw new Error(t('commands.repo.admin.fsck.nothingCompared', { machine, count: present.size }));
}

/** repo gc -m <machine> [--apply], delete unreachable immutable commits. */
async function handleGc(options: {
  machine: string;
  apply?: boolean;
  debug?: boolean;
}): Promise<void> {
  try {
    const repos = await configService.listRepositories();
    const { objects: present, unread } = await machineObjects(options.machine, repos);
    if (unread.length > 0) {
      outputService.warn(
        t('commands.repo.gc.notLookedAt', {
          machine: options.machine,
          datastores: unread.join(', '),
        })
      );
      setExitCode(1);
    }
    assertSomethingToCompare(options.machine, repos, present);
    const candidates = gcCandidates(repos, present);

    const clash = gcViewDisagreement(candidates, repos);
    if (clash.length > 0) {
      throw new ValidationError(
        t('commands.repo.gc.viewDisagrees', { count: clash.length, repos: clash.join(', ') })
      );
    }

    sayPrePromotes(repos, present);
    if (candidates.length === 0) {
      if (unread.length > 0) return;
      outputService.success(t('commands.repo.gc.nothing', { machine: options.machine }));
      return;
    }

    if (!options.apply) {
      outputService.info(t('commands.repo.gc.dryRunHeader', { count: candidates.length }));
      for (const c of candidates) outputService.info(`  ${c.config.repositoryGuid}  (${c.name})`);
      outputService.info(t('commands.repo.gc.dryRunHint'));
      return;
    }

    // One `repository_gc` job for the whole set: the client computed the candidates from its config, and renet re-checks each one (present, immutable, unmounted) before it deletes it, so a ref set that moved since is never trusted. Each candidate carries its OWN recorded datastore (#74), not the machine default, because gc found it by enumerating those same mounts above.
    const pairs: string[] = [];
    for (const c of candidates) {
      const datastore = await recordedDatastoreMount(c.name);
      if (datastore) assertListSafePath(datastore);
      pairs.push(datastore ? `${c.config.repositoryGuid}@${datastore}` : c.config.repositoryGuid);
    }
    outputService.info(
      t('commands.repo.gc.starts', { count: candidates.length, machine: options.machine })
    );
    const outcome = await runCommandJob(
      'repo gc',
      {
        functionName: 'repository_gc',
        machineName: options.machine,
        params: { candidates: pairs.join(',') },
        debug: options.debug,
        captureOutput: true,
      },
      [planStep('reportRepoGc', { machine: options.machine })]
    );
    if (outcome.kind === 'pending') {
      outputService.info(
        t('commands.repo.gc.started', { started: candidates.length, total: candidates.length })
      );
      const code = pendingExitCode(outcome);
      if (code !== undefined) setExitCode(code);
      return;
    }
    if (!outcome.result.success) {
      // The step runs on success only; a failed delete still owes its per-candidate lines.
      const summary = reportGcResults(outcome.result.stdout);
      renderLocalExecutionFailure(
        outcome.result,
        summary && summary.failed > 0
          ? t('commands.repo.gc.partlyFailed', { failed: summary.failed, total: summary.total })
          : t('commands.repo.gc.deleteFailed', { commit: `${candidates.length} commit(s)` })
      );
    }
  } catch (error) {
    handleError(error);
  }
}

/** Dangling refs: branch tips / HEADs pointing at a GUID with no object on the machine. */
function findDanglingRefs(
  repos: RepoEntry[],
  present: Map<string, { mounted: boolean }>
): { ref: string; guid: string }[] {
  const dangling: { ref: string; guid: string }[] = [];
  for (const { name, config } of repos) {
    for (const [branch, tip] of Object.entries(config.branches ?? {})) {
      if (!present.has(tip)) dangling.push({ ref: `${name}#${branch}`, guid: tip });
    }
    if (config.headCommit && !present.has(config.headCommit)) {
      dangling.push({ ref: `${name}@HEAD`, guid: config.headCommit });
    }
  }
  return dangling;
}

const trimTrailingSlashes = (path: string): string => path.replace(/\/+$/, '') || '/';

/**
 * The objects the `repository_fsck` job found: every `{"fsck_present": {datastore, guids}}` line of its stdout, merged.
 * A line that is not one (a log line) is skipped. `expected` is the datastores the job was asked to list besides its
 * own: a report missing one of them is truncated, and undefined, like one with no line at all.
 */
export function parseFsckPresent(
  output: string | undefined,
  expected: string[] = []
): Set<string> | undefined {
  const present = new Set<string>();
  const reportedDatastores = new Set<string>();
  for (const raw of (output ?? '').split('\n')) {
    try {
      const parsed = JSON.parse(raw) as {
        fsck_present?: { datastore?: string; guids?: string[] };
      };
      if (!parsed.fsck_present) continue;
      reportedDatastores.add(trimTrailingSlashes(parsed.fsck_present.datastore ?? ''));
      for (const guid of parsed.fsck_present.guids ?? []) present.add(guid);
    } catch {
      // Not a result line.
    }
  }
  if (reportedDatastores.size === 0) return undefined;
  return expected.every((datastore) => reportedDatastores.has(trimTrailingSlashes(datastore)))
    ? present
    : undefined;
}

/** Compare the config's refs with the objects the machine reported, print the drift, and exit 1 when there is any. */
async function reportFsck(
  machine: string,
  output: string | undefined,
  datastores: string
): Promise<void> {
  const repos = await configService.listRepositories();
  const present = new Map<string, { mounted: boolean }>();
  const reported = parseFsckPresent(output, datastores === '' ? [] : datastores.split(','));
  // No fsck_present line, or none for a datastore the job was asked to list, means the report never fully arrived (empty or truncated output), which is not the same as an empty machine.
  if (!reported) throw new Error(t('commands.repo.admin.fsck.noReport', { machine }));
  assertSomethingToCompare(machine, repos, reported);
  for (const guid of reported) present.set(guid, { mounted: false });
  const reachable = reachableCommits(repos);

  const dangling = findDanglingRefs(repos, present);
  // Orphan objects: a commit object present on the machine that nothing reaches (a named immutable fork is a repository, never an orphan).
  const orphans = repos
    .filter((r) => isCommitObject(r) && present.has(r.config.repositoryGuid))
    .filter((r) => !reachable.has(r.config.repositoryGuid))
    .map((r) => r.config.repositoryGuid);

  if (dangling.length === 0 && orphans.length === 0) {
    outputService.success(t('commands.repo.admin.fsck.clean', { machine }));
    return;
  }
  if (dangling.length > 0) {
    outputService.error(t('commands.repo.admin.fsck.danglingHeader', { count: dangling.length }));
    for (const d of dangling) outputService.info(`  ${d.ref} -> ${d.guid.slice(0, 12)} (missing)`);
  }
  if (orphans.length > 0) {
    outputService.info(t('commands.repo.admin.fsck.orphanHeader', { count: orphans.length }));
    for (const g of orphans) outputService.info(`  ${g.slice(0, 12)}`);
    outputService.info(t('commands.repo.admin.fsck.orphanHint'));
  }
  setExitCode(1);
}

bindStepHandler('reportRepoFsck', ({ machine, output, params }) =>
  reportFsck(machine, output, typeof params.datastores === 'string' ? params.datastores : '')
);

/** repo fsck -m <machine>, report config-ref vs machine-object drift from one `repository_fsck` job. */
async function handleFsck(options: { machine: string; debug?: boolean }): Promise<void> {
  try {
    const repos = await configService.listRepositories();
    // The job lists the default datastore and every mount the config records, so a repo family on a named datastore never reads as missing (#74).
    const mounts = (await recordedMounts(repos)).filter((m): m is string => m !== undefined);
    for (const mount of mounts) assertListSafePath(mount);
    const outcome = await runCommandJob(
      'repo admin fsck',
      {
        functionName: 'repository_fsck',
        machineName: options.machine,
        params: mounts.length > 0 ? { datastores: mounts.join(',') } : {},
        debug: options.debug,
        captureOutput: true,
      },
      [planStep('reportRepoFsck', { machine: options.machine, datastores: mounts.join(',') })]
    );
    if (outcome.kind === 'pending') {
      const code = pendingExitCode(outcome);
      if (code !== undefined) setExitCode(code);
      return;
    }
    if (!outcome.result.success) {
      renderLocalExecutionFailure(outcome.result, 'repository_fsck');
    }
  } catch (error) {
    handleError(error);
  }
}

/** Register repo maintenance commands (issue #75 §12 lifecycle). */
export function registerRepoMaintenanceCommands(repo: Command, admin: Command): void {
  repo
    .command('gc')
    .summary(t('commands.repo.gc.descriptionShort'))
    .description(t('commands.repo.gc.description'))
    .requiredOption('-m, --machine <name>', t('commands.repo.machineOption'))
    .option('--apply', t('commands.repo.gc.applyOption'))
    .option('--debug', t('options.debug'))
    .action((options: { machine: string; apply?: boolean; debug?: boolean }) => {
      if (!options.machine) throw new ValidationError(t('errors.machineRequiredLocal'));
      return handleGc(options);
    });

  // repo admin fsck --machine <m>: a machine-scoped scan of config refs against the commits actually present. No repo to derive from, so -m stays (§5.4).
  admin
    .command('fsck')
    .summary(t('commands.repo.admin.fsck.descriptionShort'))
    .description(t('commands.repo.admin.fsck.description'))
    .requiredOption('-m, --machine <name>', t('commands.repo.machineOption'))
    .option('--debug', t('options.debug'))
    .action((options: { machine: string; debug?: boolean }) => {
      if (!options.machine) throw new ValidationError(t('errors.machineRequiredLocal'));
      return handleFsck(options);
    });
}
