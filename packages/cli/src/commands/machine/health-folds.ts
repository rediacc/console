/**
 * The pure verdict folds of `machine health`: the repo-health read, the repo findings and the certificate dimension,
 * each folded into a MachineHealthResult. Split from health.ts, which owns the display and the machine calls.
 */

import { formatSizeBytes } from '@rediacc/shared/renet-contract';
import type { MachineHealthResult } from '@rediacc/shared/services/machine';
import {
  type CertificatesSectionInput,
  type ChallengeSectionInput,
  checkAcmeChallengeCnames,
  checkCertificateExpiry,
} from '@rediacc/shared/services/machine/certificate-health';
import {
  type HealthFinding,
  severityExitCode,
  withFix,
} from '@rediacc/shared/services/machine/findings';
import { t } from '../../i18n/index.js';
import { shortName } from '../../services/config/short-name.js';
import { coverage, NOT_SAID } from '../../services/core/outside-names.js';
import { areNamesHidden } from '../../services/core/request-context.js';
import { type ExecuteResult } from '../../services/executor/executor-factory.js';
import { isRenetFlagUnsupported } from '../../services/executor/job-client.js';
import { parseCapturedJson } from '../../services/executor/renet-output.js';
import type { DeletedEntry } from '../../services/repo/deleted-contract.js';
import {
  describeCopy,
  putAsideCommand,
  readTransferState,
  type TransferState,
} from '../../services/repo/put-aside.js';
import { isAiAsking } from '../../utils/ai-asking.js';
import { withoutHubUser } from '../../utils/hub-user-in-text.js';
import { omitKey } from '../../utils/omit-key.js';
import { withRepoNames } from '../../utils/repo-names-in-text.js';
import { utcTime } from '../../utils/utc-time.js';
import {
  asideFindings,
  type ContainersAside,
  containersAsideIn,
  containersAsideWithinLimits,
} from '../containers-aside.js';
import type { RepoHealthFile, RepoHealthLevel } from '../repo-health.js';
import {
  type ContainersNote,
  containersNotesIn,
  containersNotesWithinLimits,
} from './containers-notes.js';
import { coveredRow, findingCode } from './health-within-limits.js';
import { type MachineLines, machineLinesIn } from './machine-lines.js';
import { type UnownedUnits, unownedUnitsIn } from './unowned-units.js';

/** One repository's report in renet's `repository health --all --strict` answer. */
export interface RepoHealthEntry {
  guid: string;
  name?: string;
  network_id?: number;
  state?: string;
  level: RepoHealthLevel;
  detail?: string;
  files?: RepoHealthFile[];
  error?: string;
}

/**
 * The repo-health read folded into `machine health`: `ok` with every mounted repo's report, `unsupported` when the
 * remote renet predates `--all --strict`, `failed` when the read itself failed.
 */
export type RepoHealthFold =
  | {
      status: 'ok';
      repositories: RepoHealthEntry[];
      neverStarted?: string[];
      leftDisks?: LeftDisks;
      unownedUnits?: UnownedUnits;
      /** What renet says about the keys of the apps, in its own words. */
      appKeys?: string[];
      containersAside?: ContainersAside;
      machineLines?: MachineLines;
      containersNotes?: ContainersNote[];
    }
  | { status: 'unsupported'; repositories: [] }
  | { status: 'failed'; repositories: []; error: string };

const LEVELS = new Set<string>(['ok', 'warning', 'error', 'none']);
const REPO_HEALTH_READ_FAILED = 'repository health read failed';

/**
 * An older renet answers `--all` in one of two ways, both before running anything: cobra rejects the flag, or its
 * builder ignores the unknown `all` param and refuses the call for naming no repository.
 */
function isRepoHealthAllUnsupported(output: string): boolean {
  return isRenetFlagUnsupported(output) || /Repository name is required/.test(output);
}

/** The copies that nobody has started there yet. An older renet does not know of them. */
const neverStartedIn = (value: unknown): { neverStarted?: string[] } =>
  Array.isArray(value) && value.length > 0
    ? { neverStarted: value.map(({ name }: { name: unknown }) => String(name)) }
    : {};

/** A disk on the machine that is no app. An engine can name a kind that this rdc does not know. */
export interface LeftDisk {
  kind: string;
  guid: string;
  bytes?: number;
  app?: string;
  peer?: string;
  since?: string;
  /** What removes it, on the machine. A copy that waits has none: the machine it comes from decides about that one. */
  command?: string;
}

/** The disks, and what the machine says of them: a line for each kind, with the command that removes one. */
export interface LeftDisks {
  disks: LeftDisk[];
  text: string[];
}

const leftDisksIn = (disks: unknown, text: unknown): { leftDisks?: LeftDisks } =>
  Array.isArray(disks) && disks.length > 0
    ? { leftDisks: { disks, text: Array.isArray(text) ? text.map(String) : [] } }
    : {};

/** For a structured output. The machine's lines name a delete at once, so an AI gets the disks alone. */
export const leftDisksFields = ({ disks, text }: LeftDisks): object =>
  isAiAsking()
    ? { left_disks: disks.map(({ command: _forAPerson, ...disk }) => disk) }
    : { left_disks: disks, left_disks_text: text };

/** The lines about them. They change no verdict: nothing of it is an app that is down. */
export function leftDisksLines({ disks, text }: LeftDisks): string[] {
  if (text.length > 0 && !isAiAsking()) return text;
  const bytes = disks.reduce((sum, disk) => sum + (disk.bytes ?? 0), 0);
  const guids = disks.map(({ guid }) => guid).join(', ');
  return [
    t('commands.machine.health.leftDisks', {
      count: disks.length,
      size: formatSizeBytes(bytes),
      guids,
    }),
  ];
}

const appKeysIn = (text: unknown): { appKeys?: string[] } =>
  Array.isArray(text) && text.length > 0 ? { appKeys: text.map(String) } : {};

/** Read the `repository_health --all --strict` result. Pure: the caller runs the call. */
export function foldRepoHealthResult(
  result: Pick<ExecuteResult, 'success' | 'error' | 'stdout' | 'stderr'>
): RepoHealthFold {
  const combined = `${result.stderr ?? ''}\n${result.stdout ?? ''}`;
  if (!result.success) {
    if (isRepoHealthAllUnsupported(combined)) return { status: 'unsupported', repositories: [] };
    return {
      status: 'failed',
      repositories: [],
      error: result.error ?? REPO_HEALTH_READ_FAILED,
    };
  }
  let parsed: {
    repositories?: unknown;
    never_started?: unknown;
    left_disks?: unknown;
    left_disks_text?: unknown;
    unowned_unit_names?: unknown;
    unowned_units_text?: unknown;
    app_keys_text?: unknown;
    containers_aside?: unknown;
    containers_aside_text?: unknown;
    exposure_text?: unknown;
    own_address6_text?: unknown;
    containers?: unknown;
  };
  try {
    parsed = parseCapturedJson<typeof parsed>(result.stdout);
  } catch (error) {
    return {
      status: 'failed',
      repositories: [],
      error: error instanceof Error ? error.message : String(error),
    };
  }
  // An answer without the list is an older renet's single report: it ran without --all.
  if (!Array.isArray(parsed.repositories)) return { status: 'unsupported', repositories: [] };
  const repositories = (parsed.repositories as RepoHealthEntry[]).map((r) =>
    // A level renet did not send (or one this CLI does not know) is never read as healthy.
    LEVELS.has(r.level) ? r : { ...r, level: 'error' as const }
  );
  return {
    status: 'ok',
    repositories,
    ...neverStartedIn(parsed.never_started),
    ...leftDisksIn(parsed.left_disks, parsed.left_disks_text),
    ...unownedUnitsIn(parsed.unowned_unit_names, parsed.unowned_units_text),
    ...appKeysIn(parsed.app_keys_text),
    ...containersAsideIn(parsed.containers_aside, parsed.containers_aside_text),
    ...machineLinesIn(parsed),
    ...containersNotesIn(parsed.containers),
  };
}

/** The disks of an app that this connection does not cover stay by their id. The machine's lines about them can name any app. */
const disksWithinLimits = (
  { disks }: LeftDisks,
  isCovered: (id: string) => boolean
): LeftDisks => ({
  disks: disks.map((disk) => {
    if (isCovered(disk.guid)) return disk;
    return omitKey(omitKey(omitKey(disk, 'app'), 'peer'), 'command');
  }),
  text: [],
});

/** The fold for a connection with limits: of an app that it does not cover it has the level alone. */
export function foldWithinLimits(fold: RepoHealthFold): RepoHealthFold {
  if (!areNamesHidden() || fold.status === 'unsupported') return fold;
  if (fold.status === 'failed') return { ...fold, error: NOT_SAID };
  const isCovered = coverage();
  // What the machine says of itself is for who looks after it.
  const { containersAside, containersNotes, ...rest } = omitKey(fold, 'machineLines');
  return {
    ...rest,
    repositories: fold.repositories.map((r) =>
      isCovered(r.guid)
        ? coveredRow(r)
        : { guid: r.guid, level: r.level, ...(r.network_id && { network_id: r.network_id }) }
    ),
    ...(fold.leftDisks && { leftDisks: disksWithinLimits(fold.leftDisks, isCovered) }),
    ...(fold.unownedUnits && { unownedUnits: { count: fold.unownedUnits.count } }),
    ...containersAsideWithinLimits(containersAside, isCovered),
    ...containersNotesWithinLimits(containersNotes, isCovered),
    // Its lines name accounts and files of the machine.
    appKeys: undefined,
  };
}

const repoLabel = (r: RepoHealthEntry): string => r.name ?? r.guid;

/** The fold with a name for each repository that renet reports by its GUID only, when `nameOf` knows one. */
export function nameRepoHealth(
  fold: RepoHealthFold,
  nameOf: (guid: string) => string | undefined
): RepoHealthFold {
  if (fold.status !== 'ok') return fold;
  const repositories = fold.repositories.map((r) => {
    const name = r.name ?? nameOf(r.guid);
    return name ? { ...r, name } : r;
  });
  return { ...fold, repositories };
}

function repoHealthDetail(r: RepoHealthEntry): string {
  if (r.error) return r.error;
  const files = (r.files ?? []).filter((f) => f.level === 'warning' || f.level === 'error');
  return files.map((f) => `${f.file} exit ${f.exit}${f.detail ? `: ${f.detail}` : ''}`).join('; ');
}

/** The finding of one repo whose health() is not ok; none for ok or "no check". */
function repoFinding(r: RepoHealthEntry): HealthFinding | null {
  const code = findingCode(r.level);
  if (!code) return null;
  return withFix({
    code,
    severity: r.level === 'warning' ? 'warning' : 'error',
    subject: repoLabel(r),
    detail: repoHealthDetail(r),
    target: { repository: r.guid, networkId: r.network_id },
  });
}

/** The findings a repo-health read raises: one per repo not ok, or one for an older renet or a failed read. */
function repoHealthFindings(fold: RepoHealthFold, machineName: string): HealthFinding[] {
  if (fold.status === 'unsupported') {
    return [
      withFix({
        code: 'renet.repo-health.unsupported',
        severity: 'warning',
        subject: machineName,
        detail: `renet on ${machineName} predates repository health checks; update it with rdc machine setup ${machineName}`,
      }),
    ];
  }
  if (fold.status === 'failed') {
    return [
      withFix({
        code: 'repo.health.failed',
        severity: 'error',
        subject: machineName,
        detail: `repository health checks could not run: ${fold.error}`,
      }),
    ];
  }
  return fold.repositories.map(repoFinding).filter((f): f is HealthFinding => f !== null);
}

function findingIssue(f: HealthFinding): string {
  if (f.code === 'repo.health.warning' || f.code === 'repo.health.error') {
    return `Repository ${f.subject} health ${f.severity}${f.detail ? `: ${f.detail}` : ''}`;
  }
  return f.detail;
}

/**
 * Fold every repo's health() into the machine verdict (D-repohealth): a warning raises the exit code to 1, an error
 * to 2, each with one finding. A repo with no check adds nothing. An older renet is one warning
 * (`renet.repo-health.unsupported`), so the verdict is never green by error, and a failed read is exit 2.
 */
export function applyRepoHealth(
  health: MachineHealthResult,
  fold: RepoHealthFold,
  machineName: string
): MachineHealthResult {
  const repoFindings = repoHealthFindings(fold, machineName);
  const issues = [...health.issues, ...repoFindings.map(findingIssue)];
  const findings = [...health.findings, ...repoFindings];
  const exitCode = Math.max(
    health.exitCode,
    ...repoFindings.map((f) => severityExitCode(f.severity))
  );
  if (exitCode === health.exitCode) return { ...health, issues, findings };
  const message = exitCode >= 2 ? 'System has errors' : 'System has warnings';
  return { ...health, issues, findings, exitCode, healthy: false, message };
}

/** The listing's certificates section, read by both the expiry check (G5) and the shared-CNAME detector (G6). */
export type CertificatesListing = CertificatesSectionInput & ChallengeSectionInput;

/**
 * Fold the certificate dimension (D-certs) into the verdict: each `cert.expiry.near` finding names its certificate and
 * raises the exit code to 1 (under 21 days) or 2 (under 7), and each `acme.challenge.cname-shared` finding (G6) is a
 * warning naming the chain end and the names landing there. The section comes from the listing; a machine without the
 * proxy has none and raises nothing.
 */
export function applyCertificates(
  health: MachineHealthResult,
  section: CertificatesListing | null | undefined,
  now: Date = new Date()
): MachineHealthResult {
  const certFindings: HealthFinding[] = [
    ...checkCertificateExpiry(section, now),
    ...checkAcmeChallengeCnames(section),
  ].map((f) =>
    withFix({
      code: f.code,
      severity: f.severity,
      subject: f.subject,
      detail: f.detail,
    })
  );
  if (certFindings.length === 0) return health;
  const exitCode = Math.max(
    health.exitCode,
    ...certFindings.map((f) => severityExitCode(f.severity))
  );
  const findings = [...health.findings, ...certFindings];
  const issues = [...health.issues, ...certFindings.map((f) => f.detail)];
  if (exitCode === health.exitCode) return { ...health, issues, findings };
  const message = exitCode >= 2 ? 'System has errors' : 'System has warnings';
  return { ...health, issues, findings, exitCode, healthy: false, message };
}

/** The listing's certificates section; the generated ListResult type gains it with the next contract regeneration. */
export function certificatesOf(listResult: unknown): CertificatesListing | undefined {
  if (!listResult || typeof listResult !== 'object') return undefined;
  const section = (listResult as { certificates?: unknown }).certificates;
  return section && typeof section === 'object' ? (section as CertificatesListing) : undefined;
}

/** What the listing says about copies put aside and refused transfers; undefined from a renet that does not know them. */
export function transfersOf(listResult: unknown): TransferState | undefined {
  if (!listResult || typeof listResult !== 'object' || !('transfers' in listResult)) {
    return undefined;
  }
  return readTransferState(listResult.transfers);
}

/** A finding that a person decides on the machine, with the command that shows it: nothing is found without its datastore. */
function toDecide(
  code: string,
  item: { name: string; datastore?: string },
  text: string
): HealthFinding {
  const { name, datastore } = item;
  const list = putAsideCommand(datastore ? `--list --datastore ${datastore}` : '--list');
  return withFix({
    code,
    severity: 'warning',
    subject: name,
    detail: `Repository ${name}: ${text}. A person decides. On the machine: ${list}`,
    target: { repository: name, datastore },
  });
}

/** One line for each copy aside and each refused transfer; the names are GUIDs until `nameRepoGuids`. */
export function transferFindings(
  state: TransferState | undefined,
  machineName: string
): HealthFinding[] {
  if (state === undefined) {
    return [
      withFix({
        code: 'transfer.unsupported',
        severity: 'info',
        subject: machineName,
        detail: `renet on ${machineName} is too old to say whether a transfer put a copy aside; update it with rdc machine setup ${machineName}`,
      }),
    ];
  }
  const aside = state.put_aside.map((copy) => {
    const when = copy.at ? `, put aside ${utcTime(copy.at)}` : '';
    const sender = copy.from ? ` when ${copy.from} sent another one` : '';
    // Not "an older copy": that nobody could say so is why it is there.
    const text = `a copy is put aside (${describeCopy(copy)}${when}${sender}), and it may be the newer one`;
    return toDecide('transfer.copy.put-aside', copy, text);
  });
  const refused = state.push_refused.map((r) => {
    const why =
      r.why === 'slot'
        ? 'nothing proves that its copy here is older, and one copy is put aside already'
        : 'its copy here was used';
    const sender = r.from ? ` from ${r.from}` : '';
    const text = `transfers${sender} to this machine have been refused since ${utcTime(r.since)}, the last one ${utcTime(r.last)}, because ${why}. The copy here is not refreshed until then`;
    return toDecide('transfer.refused', r, text);
  });
  if (state.error === undefined) return [...aside, ...refused];
  const unread = withFix({
    code: 'transfer.unreadable',
    severity: 'warning',
    subject: machineName,
    detail: `not all copies put aside and refused transfers could be listed: ${state.error}`,
  });
  return [...aside, ...refused, unread];
}

/**
 * Fold the copies put aside and the refused transfers into the verdict: a warning each, exit code at least 1, until a
 * person has decided. A renet that does not know them is said without raising the code.
 */
export function applyTransfers(
  health: MachineHealthResult,
  state: TransferState | undefined,
  machineName: string
): MachineHealthResult {
  return withFindings(health, transferFindings(state, machineName));
}

function withFindings(health: MachineHealthResult, added: HealthFinding[]): MachineHealthResult {
  const exitCode = Math.max(health.exitCode, ...added.map((f) => severityExitCode(f.severity)));
  return {
    ...health,
    issues: [...health.issues, ...added.map((f) => f.detail)],
    findings: [...health.findings, ...added],
    exitCode,
    healthy: exitCode === 0 && health.healthy,
    message: exitCode === health.exitCode ? health.message : 'System has warnings',
  };
}

/** The apps with many containers aside. `disks`: the apps of the listing, by GUID in `name`, with the size of the disk. */
export function applyContainersAside(
  health: MachineHealthResult,
  fold: RepoHealthFold,
  disks: readonly { name?: string; size?: number }[]
): MachineHealthResult {
  const apps = fold.status === 'ok' ? (fold.containersAside?.apps ?? []) : [];
  const sizes = new Map(disks.map(({ name, size }) => [name, size]));
  return withFindings(
    health,
    asideFindings(apps, (guid) => sizes.get(guid))
  );
}

/** An app in use with an older disk of it beside it, as after a move there and back. It ends by itself, so it is no warning. */
const olderDisk = ({ guid }: DeletedEntry, machineName: string): HealthFinding =>
  withFix({
    code: 'deleted.older-disk',
    severity: 'info',
    subject: guid,
    detail: `Repository ${guid} is in use, and an older disk of it is kept beside it. Until that one has ended, the repository cannot be deleted or moved. See: rdc repo deleted list --machine ${machineName}`,
  });

/** A deleted repository of which nothing more can be written down. It still ends by itself, and the full datastore is what matters. */
const withoutNotes = ({ guid }: DeletedEntry, machineName: string): HealthFinding =>
  withFix({
    code: 'deleted.no-notes',
    severity: 'warning',
    subject: guid,
    detail: `The datastore of the deleted repository ${guid} takes no more notes, most likely because it is full. The repository is still deleted for good by itself. See: rdc repo deleted list --machine ${machineName}`,
  });

/** What a machine keeps and why that needs a look. The reason in full is in the list that it names. */
function staysText({ guid, problem, livesHere }: DeletedEntry): string {
  switch (problem) {
    case 'not_set_aside':
      return `The old disk of the moved repository ${guid} could not be set aside, and still lies there.`;
    case 'runs_nowhere':
      return `The move of repository ${guid} is not finished, and it is stopped here.`;
    case 'ending_failed':
      return `The end of the deleted repository ${guid} has begun and is not done, so its space is not free yet. The machine goes on with it by itself.`;
    default:
      return `${livesHere ? 'An older disk of repository' : 'Deleted repository'} ${guid} is kept and does not end by itself, so its space is not freed.`;
  }
}

/**
 * What a machine keeps and has a problem with: a warning each, and exit code at least 1 while it lasts. That is a disk that does not end by
 * itself, an end that is not done, an unfinished move, and a datastore that takes no more notes.
 */
export function applyDeleted(
  health: MachineHealthResult,
  deleted: readonly DeletedEntry[],
  machineName: string
): MachineHealthResult {
  const added = deleted
    .filter((entry) => entry.problem !== null)
    .map((entry) => {
      const { guid, problem } = entry;
      if (problem === 'note_not_written') return withoutNotes(entry, machineName);
      return withFix({
        code: 'deleted.never-ends',
        severity: 'warning',
        subject: guid,
        detail: `${staysText(entry)} See: rdc repo deleted list --machine ${machineName}`,
      });
    });
  const beside = deleted.filter((entry) => entry.livesHere === true && entry.problem === null);
  return withFindings(health, [...added, ...beside.map((entry) => olderDisk(entry, machineName))]);
}

/** The names of the units that differ, or the reason why nobody could compare them. */
export type ScheduleComparison = { units: readonly string[] } | { failed: string };

/**
 * Backup units that `rdc backup schedule` would change: one warning that names them, exit code at least 1. A comparison that
 * could not be made is said without raising the code: a check that never works must not look like a machine that is fine.
 */
export function applyOutdatedSchedule(
  health: MachineHealthResult,
  compared: ScheduleComparison,
  machineName: string
): MachineHealthResult {
  if ('failed' in compared) {
    return withFindings(health, [
      withFix({
        code: 'backup.schedule.not-compared',
        severity: 'info',
        subject: machineName,
        detail: `Whether the backup units on ${machineName} are up to date could not be checked: ${compared.failed}`,
      }),
    ]);
  }
  if (compared.units.length === 0) return health;
  return withFindings(health, [
    withFix({
      code: 'backup.schedule.outdated',
      severity: 'warning',
      subject: machineName,
      detail: `The backup units on ${machineName} differ from what this config would write now: ${compared.units.join(', ')}. Write them again with: rdc backup schedule -m ${machineName}`,
    }),
  ]);
}

/** The ids of the apps that the config tracks, or the reason why it could not be read. */
export type TrackedApps = { guids: ReadonlySet<string> } | { failed: string };

/**
 * When the config could not be read, nobody knows which apps it tracks, and the licence check judged every one on the machine. The
 * verdict says so, and the exit code stays what the check made of it. A connection with limits does not hear the reason.
 */
export function applyUnreadConfig(
  health: MachineHealthResult,
  tracked: TrackedApps,
  machineName: string
): MachineHealthResult {
  if (!('failed' in tracked)) return health;
  const reason = areNamesHidden() ? '' : `: ${tracked.failed}`;
  return withFindings(health, [
    withFix({
      code: 'license.config-unread',
      severity: 'info',
      subject: 'licenses',
      detail: `The config could not be read, so the licenses of every app on ${machineName} were checked, not only of its own${reason}`,
    }),
  ]);
}

/** What a GUID with no known name reads as. */
const NOT_IN_CONFIG = 'not in the config';

/**
 * An id without a name. It stands alone where the config may have the app all the same: for a connection with limits, and when
 * the config could not be read.
 */
export const unnamed = (guid: string, isConfigRead: boolean): string =>
  areNamesHidden() || !isConfigRead ? guid : `${guid} (${NOT_IN_CONFIG})`;

/**
 * Name every repository GUID the verdict's findings and issues carry (worklist 3b7bc3fd): a finding
 * that named a repo only by its GUID read as noise to the operator and to the assistant. `nameOf`
 * answers the config's name, else the machine listing's; a GUID neither knows reads
 * `<guid> (not in the config)`, or the bare id when the config could not be read. In a path and in a command of the machine every GUID stays (withRepoNames).
 */
export function nameRepoGuids(
  health: MachineHealthResult,
  nameOf: (guid: string) => string | undefined,
  isConfigRead = true
): MachineHealthResult {
  const named = (text: string): string =>
    withRepoNames(withoutHubUser(text), nameOf, (guid) => unnamed(guid, isConfigRead));
  return {
    ...health,
    issues: health.issues.map(named),
    findings: health.findings.map((f) => ({
      ...f,
      subject: named(f.subject),
      detail: named(f.detail),
    })),
  };
}

/**
 * The repository namer of one machine: the config's name of a GUID first, then the name the
 * machine listing reports (`repo_name`), each as {@link shortName} says it.
 */
export function repoNamerOf(
  guidMap: Readonly<Record<string, string>>,
  listed: readonly { name?: string; repo_name?: string }[] | undefined
): (guid: string) => string | undefined {
  const byGuid = new Map<string, string>();
  for (const repo of listed ?? []) {
    if (repo.name && repo.repo_name) byGuid.set(repo.name.toLowerCase(), shortName(repo.repo_name));
  }
  for (const [guid, name] of Object.entries(guidMap))
    byGuid.set(guid.toLowerCase(), shortName(name));
  return (guid) => byGuid.get(guid.toLowerCase());
}
