/**
 * Moving renet daemons onto a replaced binary (C2) and saying which still run an old one (C4).
 *
 * After `machine setup` replaces renet, `renet daemons upgrade --json` restarts the hub units on the
 * new binary; when the remote renet predates that verb, a /proc probe still reports what is stale.
 * `machine status` and `machine health` read the same probe.
 */

import type { SFTPClient } from '../../remote/sftp/index.js';
import { repoNamesInText } from '../../utils/names-at-hand.js';
import { shellQuote } from '../../utils/shell-quote.js';
import { notify, warnOnce } from '../core/notices.js';
import { areNamesHidden } from '../core/request-context.js';
import { daemonsWithinLimits } from '../machine/listing-within-limits.js';

/** A renet process and the binary it runs. */
export interface RenetProcess {
  pid: number;
  /** The systemd unit the process belongs to, or '-' when it is outside one. */
  unit: string;
  /** /proc/<pid>/exe target; ends in " (deleted)" when the file was replaced under it. */
  exe: string;
}

/**
 * One exec that lists every renet process with its unit and binary, plus the binary `current`
 * resolves to. Reads /proc only (no renet call), so it answers on a machine whose renet predates
 * `daemons upgrade`. Output: one `pid<TAB>unit<TAB>exe<TAB>current` line per process.
 */
export function buildRenetProcessProbeCommand(currentPath: string): string {
  const script = [
    `cur=$(readlink -f ${currentPath} 2>/dev/null || true)`,
    'for d in /proc/[0-9]*; do',
    '  exe=$(readlink "$d/exe" 2>/dev/null) || continue',
    '  case "$exe" in */renet|*"/renet (deleted)") ;; *) continue ;; esac',
    `  unit=$(sed -n 's#^.*/\\([^/]*\\.service\\)$#\\1#p' "$d/cgroup" 2>/dev/null | head -n 1)`,
    '  printf "%s\\t%s\\t%s\\t%s\\n" "${d#/proc/}" "${unit:--}" "$exe" "$cur"',
    'done',
    'true',
  ].join('\n');
  return `sudo sh -c ${shellQuote(script)}`;
}

/**
 * The stale processes in a probe's output: those whose binary was deleted under them, or that run a
 * binary other than the one `current` resolves to. With no `current` link only deletion counts.
 */
export function parseStaleRenetProcesses(output: string): RenetProcess[] {
  const stale: RenetProcess[] = [];
  for (const line of output.split('\n')) {
    const [pidText, unit, exe, current] = line.split('\t');
    const pid = Number(pidText);
    if (!Number.isInteger(pid) || pid <= 0 || !exe) continue;
    const deleted = exe.endsWith(' (deleted)');
    const differs = Boolean(current) && exe !== current;
    if (deleted || differs) stale.push({ pid, unit: unit || '-', exe });
  }
  return stale.sort((a, b) => a.pid - b.pid);
}

/** The renet processes on a machine still running a replaced binary (machine status, health). */
async function probeStaleRenetProcesses(
  sftp: Pick<SFTPClient, 'exec'>,
  currentPath: string
): Promise<RenetProcess[]> {
  return parseStaleRenetProcesses(await sftp.exec(buildRenetProcessProbeCommand(currentPath)));
}

/** One container of a repository after its supervisor restart. */
interface RepoContainerHealth {
  id: string;
  name: string;
  /** docker state: running, exited, ..., or `missing` when the container is gone. */
  state: string;
  /** healthcheck status, or `none` when the container has no healthcheck. */
  health: string;
}

/**
 * A repository after its `rediacc-docker-N` supervisor restart: the containers that ran before it,
 * started again by renet, and whether each is running (and healthy where it has a healthcheck).
 */
interface RepoHealth {
  unit: string;
  networkId: number;
  healthy: boolean;
  /** Nothing of the app runs, and nobody knows whether a person has stopped it: an earlier renet started it last. No failure. */
  unsure?: true;
  /** Nothing of the app ran before the restart either, so the restart has not lost it. An older renet does not say. */
  wasDown?: true;
  containers: RepoContainerHealth[];
  error?: string;
}

/** What `renet daemons upgrade --json` did, or what is still stale when it could not run. */
export interface DaemonUpgradeReport {
  /** False when the remote renet has no `daemons upgrade` or it failed; `stale` then comes from the probe. */
  ran: boolean;
  restarted: RenetProcess[];
  /** `reason` says why a unit was left stale, e.g. that an earlier unit in the rolling restart failed. */
  stale: (RenetProcess & { reason?: string })[];
  failed: (RenetProcess & { error?: string })[];
  /** Per-repo health after each supervisor restart (`--include-docker`); empty from an older renet. */
  repos: RepoHealth[];
  /** What did not run to its end after the restarts: the clean-up of the older binaries. */
  error?: string;
}

interface DaemonUpgradeEntry {
  pid?: unknown;
  unit?: unknown;
  exe?: unknown;
  action?: unknown;
  error?: unknown;
}

/**
 * Parse `renet daemons upgrade --json`: `{"processes":[{"pid","unit","exe","action","error"?}]}`
 * where action is `restarted` (a hub unit restarted on the new binary), `stale` (reported, not
 * restarted: a per-repo supervisor without --include-docker) or `failed`. Unknown actions count as
 * stale, so nothing a newer renet reports is dropped silently.
 */
export function parseDaemonUpgradeJson(output: string): Omit<DaemonUpgradeReport, 'ran'> {
  const parsed: unknown = JSON.parse(output);
  const entries: DaemonUpgradeEntry[] = Array.isArray(parsed)
    ? (parsed as DaemonUpgradeEntry[])
    : (((parsed as { processes?: unknown }).processes ?? []) as DaemonUpgradeEntry[]);
  const report: Omit<DaemonUpgradeReport, 'ran'> = {
    restarted: [],
    stale: [],
    failed: [],
    repos: Array.isArray(parsed) ? [] : parseRepoHealth((parsed as { repos?: unknown }).repos),
    ...(isRecord(parsed) && text(parsed.error) && { error: text(parsed.error) }),
  };
  for (const e of entries) if (isRecord(e)) sortEntry(report, e);
  return report;
}

/** File one process entry under restarted, failed or stale, keeping renet's error or reason. */
function sortEntry(report: Omit<DaemonUpgradeReport, 'ran'>, e: DaemonUpgradeEntry): void {
  const proc = toRenetProcess(e);
  const detail = typeof e.error === 'string' && e.error ? e.error : undefined;
  if (e.action === 'restarted') report.restarted.push(proc);
  else if (e.action === 'failed') report.failed.push({ ...proc, ...(detail && { error: detail }) });
  else if (e.action !== 'current')
    report.stale.push({ ...proc, ...(detail && { reason: detail }) });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** The `repos` array of the report: one entry per supervisor restarted with --include-docker. */
function parseRepoHealth(value: unknown): RepoHealth[] {
  if (!Array.isArray(value)) return [];
  const repos = value.filter(isRecord).map((entry) => ({
    unit: text(entry.unit) || '-',
    networkId: Number(entry.network_id),
    healthy: entry.healthy === true,
    ...(entry.unsure === true && { unsure: true as const }),
    ...(entry.was_down === true && { wasDown: true as const }),
    containers: (Array.isArray(entry.containers) ? entry.containers : [])
      .filter(isRecord)
      .map((c) => ({
        id: text(c.id),
        name: text(c.name),
        state: text(c.state),
        health: text(c.health) || 'none',
      })),
    ...(typeof entry.error === 'string' && entry.error && { error: entry.error }),
  }));
  return withWasDown(repos);
}

/**
 * renet can name one app twice: right after its own restart, and in a last look at all of them, which does not repeat what was
 * before the restart. So one word on it holds for every entry of that app.
 */
function withWasDown(repos: RepoHealth[]): RepoHealth[] {
  const down = new Set(repos.flatMap((repo) => (repo.wasDown ? [repo.networkId] : [])));
  return repos.map((repo) =>
    !repo.healthy && down.has(repo.networkId) ? { ...repo, wasDown: true } : repo
  );
}

/**
 * The repositories that ran before the restart and do not run now. renet reports them with exit code 0 when their supervisor
 * itself restarted well. One that did not run before either is a note: the restart did its work. An older renet has neither
 * `unsure` nor `was_down`, and names only repositories whose containers did not come back.
 */
export const reposDown = (repos: readonly RepoHealth[]): RepoHealth[] =>
  repos.filter((repo) => !repo.healthy && !repo.unsure && !repo.wasDown);

function toRenetProcess(e: DaemonUpgradeEntry): RenetProcess {
  return {
    pid: Number(e.pid),
    unit: typeof e.unit === 'string' && e.unit ? e.unit : '-',
    exe: typeof e.exe === 'string' ? e.exe : '',
  };
}

function describeProcesses(procs: RenetProcess[]): string {
  return procs.map((p) => `${p.unit} (pid ${p.pid})`).join(', ');
}

/** One warning per repository left unhealthy, with its containers; the error is said once, so a failed process entry for the same unit that printed it is not repeated. */
function warnUnhealthyRepos(report: DaemonUpgradeReport): void {
  for (const r of report.repos.filter((repo) => !repo.healthy && !repo.wasDown)) {
    const said = report.failed.some((f) => f.unit === r.unit && f.error === r.error);
    const containers = r.containers.map((c) => `${c.name} ${c.state}/${c.health}`).join(', ');
    const error = r.error && !said ? `: ${r.error}` : '';
    warnOnce(
      `Repository not healthy after the restart: ${r.unit}${error} (containers: ${containers || 'none'})`
    );
  }
}

/** One note per app that did not run before the restart either, in the first words that renet has for it. */
function notePausedRepos(repos: readonly RepoHealth[]): void {
  const paused = new Map<number, RepoHealth>();
  for (const repo of repos) {
    if (repo.wasDown && !paused.has(repo.networkId)) paused.set(repo.networkId, repo);
  }
  for (const { unit, error } of paused.values()) {
    const detail = error ? `: ${error}` : '';
    notify({ level: 'info', text: `Did not run before the restart either: ${unit}${detail}` });
  }
}

type SaidByRenet = Omit<DaemonUpgradeReport, 'ran' | 'restarted'>;

/** What this request may hear of the report. The machine is asked whose the networks are, and when it does not say, nobody's app is named. */
async function asHeard<T extends SaidByRenet>(report: T, machine: string): Promise<T> {
  if (!areNamesHidden()) return report;
  const { appsByNetwork } = await import('../repo/networks-on.js');
  const apps = report.repos.length > 0 ? appsByNetwork(machine) : Promise.resolve(new Map());
  return daemonsWithinLimits(report, await apps.catch(() => new Map()));
}

/** The report of this machine as this request may hear it, with the names of this config in what renet says about an app. */
export async function withRepoNamesOf<T extends SaidByRenet>(all: T, machine: string): Promise<T> {
  const report = await asHeard(all, machine);
  const named = await repoNamesInText();
  const inWords = <E extends { error?: string; reason?: string }>(entry: E): E => ({
    ...entry,
    ...(entry.error !== undefined && { error: named(entry.error) }),
    ...(entry.reason !== undefined && { reason: named(entry.reason) }),
  });
  return {
    ...inWords(report),
    repos: report.repos.map(inWords),
    failed: report.failed.map(inWords),
    stale: report.stale.map(inWords),
  };
}

/** Say what a daemon upgrade restarted and what is still stale. */
export function reportDaemonUpgrade(report: DaemonUpgradeReport): void {
  if (report.restarted.length > 0) {
    const text = `Restarted renet daemons on the new binary: ${describeProcesses(report.restarted)}`;
    notify({ level: 'info', text });
  }
  const healthy = report.repos.filter((r) => r.healthy);
  if (healthy.length > 0) {
    const repos = healthy
      .map(
        (r) => `${r.unit} (${r.containers.length} container${r.containers.length === 1 ? '' : 's'})`
      )
      .join(', ');
    notify({
      level: 'info',
      text: `Repositories running and healthy after the restart: ${repos}`,
    });
  }
  for (const f of report.failed) {
    warnOnce(
      `renet daemon restart failed: ${f.unit} (pid ${f.pid})${f.error ? `: ${f.error}` : ''}`
    );
  }
  if (report.error) warnOnce(`Not everything after the restarts was done: ${report.error}`);
  warnUnhealthyRepos(report);
  notePausedRepos(report.repos);
  if (report.stale.length > 0) {
    const how = report.ran
      ? 'Restart them with: rdc machine restart-services <machine> --include-docker'
      : 'This renet has no `daemons upgrade`; they keep the old binary until restarted';
    warnOnce(
      `renet processes still running a replaced binary: ${describeProcesses(report.stale)}. ${how}`
    );
  }
}

/**
 * `renet daemons upgrade --json`: restart hub units still on a replaced binary one at a time and
 * report per-repo supervisors. When the remote renet cannot run it (an older binary, or a failure),
 * the /proc probe still says what is stale. Never throws: the binary update already happened.
 */
export async function upgradeDaemons(
  sftp: Pick<SFTPClient, 'exec'>,
  remoteInstallPath: string,
  currentPath: string
): Promise<DaemonUpgradeReport> {
  try {
    const output = await sftp.exec(
      `sudo ${shellQuote(remoteInstallPath)} daemons upgrade --json 2>/dev/null`
    );
    return { ran: true, ...parseDaemonUpgradeJson(output) };
  } catch {
    let stale: RenetProcess[] = [];
    try {
      stale = await probeStaleRenetProcesses(sftp, currentPath);
    } catch {
      stale = [];
    }
    return { ran: false, restarted: [], stale, failed: [], repos: [] };
  }
}
