/**
 * One findings model (PLAN-ai-security-fixes-mobile Design A). An `AgenticFinding` is a `HealthFinding` that names
 * the producer it came from. Every code is a key of the one `FINDING_TABLE`, and its fix class is the autonomy
 * contract: `auto-safe` may run in a babysitter session or an unattended window, `auto-with-backup` only after a
 * snapshot and a person's answer, `operator-only` never runs. Advisory codes carry no fix at all, because every
 * advisory strategy is asked.
 *
 * `detail` stays on the client: it is sealed into the automated chat's encrypted body, and only the report a
 * `toFindingReport` call returns (source, code, severity) reaches the account server.
 */
import {
  type FindingCode,
  type FindingRow,
  type FindingSeverity,
  type HealthFinding,
  isKnownFindingCode,
  withFix,
} from '../services/machine/findings.js';

/** The producer a finding came from. */
export type FindingSource = 'advisory' | 'health' | 'backup' | 'forensics' | 'feedback';

export const FINDING_SOURCES = [
  'advisory',
  'health',
  'backup',
  'forensics',
  'feedback',
] as const satisfies readonly FindingSource[];

/**
 * The codes each producer raises. The sets are disjoint and together cover the whole table, so a code's source is
 * never ambiguous and no table row is orphaned.
 */
export const FINDING_CODES_BY_SOURCE = {
  health: [
    'machine.status.unavailable',
    'memory.usage.high',
    'disk.usage.high',
    'datastore.usage.high',
    'repo.disk.high',
    'repo.unmounted',
    'repo.start-failed',
    'container.unhealthy',
    'container.restart-loop',
    'container.health-streak',
    'container.ended',
    'service.failed',
    'service.restart-loop',
    'storage.smart.failing',
    'storage.temperature.high',
    'backup.stale',
    'backup.never',
    'backup.schedule.behind',
    'backup.target.missed',
    'backup.target.missed-latest',
    'backup.verify.failed',
    'backup.coverage.absent',
    'backup.run.missed',
    'backup.run.refused',
    'backup.run.app-down',
    'backup.schedule.outdated',
    'backup.schedule.not-compared',
    'repo.interrupted',
    'transfer.copy.put-aside',
    'transfer.refused',
    'transfer.copy.sent-whole',
    'transfer.unreadable',
    'transfer.unsupported',
    'deleted.never-ends',
    'deleted.no-notes',
    'deleted.older-disk',
    'repo.containers.aside',
    'license.refresh-due',
    'license.untracked',
    'license.config-unread',
    'license.not-started',
    'license.expired',
    'license.machine-mismatch',
    'license.invalid-signature',
    'license.missing',
    'renet.binary.replaced',
    'renet.repo-health.unsupported',
    'repo.health.warning',
    'repo.health.error',
    'repo.health.failed',
    'cert.expiry.near',
    'cert.store.unreadable',
    'datastore.problem',
    'docker.start-waits',
    'router.not-serving',
    'docker.bridge-missing',
    'acme.challenge.cname-shared',
    'acme.challenge.unknown',
    'ops.targets.drift',
  ],
  backup: ['backup.failed', 'backup.missed'],
  forensics: ['container.exited', 'container.oom-killed', 'service.stopped', 'agent.stopped'],
  advisory: ['advisory.exposed', 'advisory.vulnerable-unreachable', 'advisory.unknown'],
  feedback: ['feedback.crash', 'feedback.turn-failed'],
} as const satisfies Record<FindingSource, readonly FindingCode[]>;

/** The codes a given source raises. */
export type FindingCodeOf<S extends FindingSource> = (typeof FINDING_CODES_BY_SOURCE)[S][number];

/**
 * The reason a backup run failed, sent by renet's backup report as `reason_code` (Design A4). The free text behind
 * it travels only as `detail_sealed`, encrypted on the machine.
 */
export const BACKUP_REASON_CODES = [
  'store-unreachable',
  'auth-failed',
  'quota-exceeded',
  'snapshot-failed',
  'upload-failed',
  'verify-failed',
  'timeout',
  'skipped-locked',
  'other',
] as const;

export type BackupReasonCode = (typeof BACKUP_REASON_CODES)[number];

export function isBackupReasonCode(value: string): value is BackupReasonCode {
  return (BACKUP_REASON_CODES as readonly string[]).includes(value);
}

/** A finding with the producer it came from; `code` is always a key of the table. */
export interface AgenticFinding extends HealthFinding {
  source: FindingSource;
  code: FindingCode;
}

/** What reaches the account server: codes and status, never the subject, the detail or the target. */
export interface FindingReport {
  source: FindingSource;
  code: FindingCode;
  severity: FindingSeverity;
}

/** The source that raises a code, or undefined when the code is not in the table. */
export function sourceOfCode(code: string): FindingSource | undefined {
  for (const source of FINDING_SOURCES) {
    if ((FINDING_CODES_BY_SOURCE[source] as readonly string[]).includes(code)) return source;
  }
  return undefined;
}

/**
 * The agentic finding a producer raises, with its fix from the table. A code missing from the table, or one that
 * belongs to another source, is a producer defect and throws.
 */
export function toAgenticFinding(source: FindingSource, finding: HealthFinding): AgenticFinding {
  if (!isKnownFindingCode(finding.code)) {
    throw new Error(`finding code ${finding.code} is not in FINDING_TABLE`);
  }
  const owner = sourceOfCode(finding.code);
  if (owner !== source) {
    throw new Error(`finding code ${finding.code} belongs to source ${owner}, not ${source}`);
  }
  return { ...withFix(finding), source, code: finding.code };
}

/** The server-side report of a finding: source, code and severity only. */
export function toFindingReport(finding: AgenticFinding): FindingReport {
  return { source: finding.source, code: finding.code, severity: finding.severity };
}

/**
 * The codes of a source whose table row carries an automatic fix class. Advisory codes must yield none: every
 * advisory strategy is asked, so no table edit may give one an auto class.
 */
export function autoClassCodes(
  table: Readonly<Record<string, FindingRow>>,
  codes: readonly string[]
): string[] {
  return codes.filter((code) => {
    const cls = table[code]?.fix?.class;
    return cls === 'auto-safe' || cls === 'auto-with-backup';
  });
}

// The babysitter's producers, subject HMAC and chat text (Design B3-B4); it imports this module's functions only
// inside its own function bodies, so the cycle resolves at call time.
export * from './babysit.js';
