/**
 * The babysitter's deterministic half (PLAN-ai-security-fixes-mobile Design B3-B4, box BS2), shared by the browser
 * runner (private/account/web/src/lib/babysit-runner.ts) and the executor side (packages/cli/src/services/babysit).
 *
 * - **Producers.** `machine health` output, a container listing (the forensics read) and backup stream status rows
 *   map to `AgenticFinding`s through the one `FINDING_TABLE`. No model call, ever.
 * - **Subject HMAC.** The server keys a finding by `subject_hash`, an HMAC-SHA256 of the subject under a per-org key
 *   derived from the CEK (HKDF, info {@link SUBJECT_KEY_INFO}, salt the org id), so repo and container names never
 *   reach it. The same subject in the same org always hashes the same, which is what keeps one chat per finding.
 * - **The automated chat's text.** The first message and the resolved note are built from the table row, the subject
 *   and the detail; they are sealed in the browser and only the ciphertext reaches the server.
 */
import { cekIkmKey } from '../config-crypto/cek-companions.js';
import { exitCodeOf, isPutAside } from '../services/machine/ended-apps.js';
import {
  FINDING_TABLE,
  type FindingSeverity,
  type HealthFinding,
  isKnownFindingCode,
} from '../services/machine/findings.js';
import {
  type AgenticFinding,
  type FindingSource,
  sourceOfCode,
  toAgenticFinding,
  toFindingReport,
} from './index.js';

/** Wording for a run record that lacks a time, a reason code or an expected time. */
const UNKNOWN_TIME = 'at an unknown time';
const OTHER_REASON = 'other';
const UNKNOWN_DEADLINE = 'unknown';

/** The HKDF info string of the per-org subject key. */
export const SUBJECT_KEY_INFO = 'rediacc/ops-finding-subject/v1';

/** A finding as the findings batch carries it: codes, severity and the subject HMAC. */
export interface BabysitReport {
  source: FindingSource;
  code: string;
  severity: FindingSeverity;
  subjectHash: string;
}

const SEVERITY_ORDER: Record<FindingSeverity, number> = {
  info: 0,
  warning: 1,
  error: 2,
  critical: 3,
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const SEVERITIES = new Set<string>(['info', 'warning', 'error', 'critical']);

/** The HKDF base over the CEK: imported from raw bytes, or the session key's non-extractable companion. */
function hkdfBase(
  key: CryptoKey | Uint8Array,
  usage: 'deriveKey' | 'deriveBits' = 'deriveKey'
): Promise<CryptoKey> {
  if (key instanceof Uint8Array) {
    return crypto.subtle.importKey('raw', key as BufferSource, 'HKDF', false, [usage]);
  }
  return cekIkmKey(key);
}

/** The per-org HMAC key the subject hashes use, derived from the CEK (its raw bytes, or the session key's HKDF companion). */
export async function deriveSubjectKey(
  cek: CryptoKey | Uint8Array,
  orgId: string
): Promise<CryptoKey> {
  const base = await hkdfBase(cek);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode(orgId),
      info: new TextEncoder().encode(SUBJECT_KEY_INFO),
    },
    base,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign']
  );
}

/**
 * The bytes of the per-org subject key (the same HKDF as {@link deriveSubjectKey}): what an
 * unattended window's slice carries so the executor names a held finding by its subject hash
 * without the CEK.
 */
export async function deriveSubjectKeyBytes(
  cek: CryptoKey | Uint8Array,
  orgId: string
): Promise<Uint8Array> {
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode(orgId),
      info: new TextEncoder().encode(SUBJECT_KEY_INFO),
    },
    await hkdfBase(cek, 'deriveBits'),
    256
  );
  return new Uint8Array(bits);
}

/** A subject key from its bytes ({@link deriveSubjectKeyBytes}). */
export function importSubjectKey(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    raw as BufferSource,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign']
  );
}

/** The subject text a finding is keyed by: its subject plus whatever target names it more precisely. */
export function subjectText(finding: Pick<HealthFinding, 'subject' | 'target'>): string {
  const t = finding.target ?? {};
  return [
    finding.subject,
    t.repository ?? '',
    t.networkId === undefined ? '' : String(t.networkId),
    t.container ?? '',
    t.unit ?? '',
  ].join('\u0000');
}

/** The hex HMAC-SHA256 of a finding's subject under the org's subject key. */
export async function subjectHash(
  key: CryptoKey,
  finding: Pick<HealthFinding, 'subject' | 'target'>
): Promise<string> {
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(subjectText(finding)));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The batch report of a finding: its server-side report plus the subject HMAC. */
export async function toBabysitReport(
  key: CryptoKey,
  finding: AgenticFinding
): Promise<BabysitReport> {
  return { ...toFindingReport(finding), subjectHash: await subjectHash(key, finding) };
}

/**
 * Keep one finding per `(code, subject)`, the most severe; the server would key them the same, so two would collide.
 */
export function dedupeFindings(findings: readonly AgenticFinding[]): AgenticFinding[] {
  const kept = new Map<string, AgenticFinding>();
  for (const f of findings) {
    const key = `${f.code}\u0000${subjectText(f)}`;
    const prior = kept.get(key);
    if (!prior || SEVERITY_ORDER[f.severity] > SEVERITY_ORDER[prior.severity]) kept.set(key, f);
  }
  return [...kept.values()];
}

/** The agentic finding of a coded health finding, or null when its code is unknown (a newer CLI, say). */
function fromHealthFinding(raw: unknown): AgenticFinding | null {
  if (!isRecord(raw)) return null;
  const { code, severity, subject, detail, target } = raw;
  if (typeof code !== 'string' || !isKnownFindingCode(code)) return null;
  if (typeof severity !== 'string' || !SEVERITIES.has(severity)) return null;
  const source = sourceOfCode(code);
  if (!source) return null;
  const finding: HealthFinding = {
    code,
    severity: severity as FindingSeverity,
    subject: typeof subject === 'string' ? subject : '',
    detail: typeof detail === 'string' ? detail : '',
    ...(isRecord(target) ? { target: target as HealthFinding['target'] } : {}),
  };
  return toAgenticFinding(source, finding);
}

/**
 * The findings of one `machine health` (or `repo health`) result: the `findings` array of the command's data, each
 * mapped through the table with the producer its code belongs to. `machine` is prefixed to the subject so the same
 * repo name on two machines stays two findings. A result with no `findings` array is not a clean machine: it throws,
 * so the collector counts health as unchecked rather than resolving every open health finding.
 */
export function findingsFromHealth(data: unknown, machine: string): AgenticFinding[] {
  if (!isRecord(data) || !Array.isArray(data.findings)) {
    throw new Error(`machine health for ${machine} answered without a findings list`);
  }
  const out: AgenticFinding[] = [];
  for (const raw of data.findings) {
    const f = fromHealthFinding(raw);
    if (f) out.push({ ...f, subject: `${machine}: ${f.subject}` });
  }
  return out;
}

/** One machine's settled health read as its findings, or the error that leaves health unchecked. */
function settledHealth(
  health: PromiseSettledResult<unknown>,
  machine: string
): { findings: AgenticFinding[] } | { error: string } {
  if (health.status === 'rejected') return { error: message(health.reason) };
  try {
    return { findings: findingsFromHealth(health.value, machine) };
  } catch (e) {
    return { error: message(e) };
  }
}

type SettledContainers =
  { findings: AgenticFinding[]; listed: ReadonlySet<string> } | { error: string };

/** One machine's settled container listing as its findings, or the error that leaves forensics unchecked. */
function settledContainers(
  containers: PromiseSettledResult<unknown>,
  machine: string
): SettledContainers {
  if (containers.status === 'rejected') return { error: message(containers.reason) };
  try {
    const findings = findingsFromContainers(containers.value, machine);
    return { findings, listed: listedKeys(containers.value, machine) };
  } catch (e) {
    return { error: message(e) };
  }
}

/**
 * The forensics read of one machine's container listing (`machine status --containers` data, `ContainersResult`): a
 * container that exited non-zero is `container.exited`, one the kernel killed for memory (`oom_killed`) is
 * `container.oom-killed`. The exit code and status line go into the sealed detail. Like `findingsFromHealth`, a
 * listing that cannot be read throws, so the collector counts forensics as unchecked instead of resolving open
 * findings: an answer with no `containers` array, an entry that is not a named object, or an exited container whose
 * status carries no exit code.
 */
export function findingsFromContainers(data: unknown, machine: string): AgenticFinding[] {
  if (!isRecord(data) || !Array.isArray(data.containers)) {
    throw new Error(`machine status for ${machine} answered without a containers list`);
  }
  const out: AgenticFinding[] = [];
  for (const c of data.containers) {
    const finding = findingFromContainer(c, machine);
    if (finding) out.push(finding);
  }
  return out;
}

interface ContainerFacts {
  name: string;
  state: string;
  status: string;
  target: { container: string; repository?: string };
  subject: string;
  oomKilled: boolean;
}

function containerFacts(c: unknown, machine: string): ContainerFacts {
  if (!isRecord(c) || typeof c.name !== 'string') {
    throw new Error(`machine status for ${machine} listed a container without a name`);
  }
  const repository = typeof c.repository === 'string' ? c.repository : undefined;
  return {
    name: c.name,
    state: typeof c.state === 'string' ? c.state.toLowerCase() : '',
    status: typeof c.status === 'string' ? c.status : '',
    target: { container: c.name, ...(repository ? { repository } : {}) },
    subject: `${machine}: ${repository ? `${repository}/` : ''}${c.name}`,
    oomKilled: c.oom_killed === true || c.oomKilled === true,
  };
}

/** The finding one listed container yields, or null for a running, restarting or cleanly exited one. */
function findingFromContainer(c: unknown, machine: string): AgenticFinding | null {
  const { name, state, status, target, subject, oomKilled } = containerFacts(c, machine);
  if (state === 'running' || state === 'restarting' || isPutAside(name)) return null;
  if (oomKilled) {
    return toAgenticFinding('forensics', {
      code: 'container.oom-killed',
      severity: 'error',
      subject,
      detail: `killed for running out of memory; ${status}`.trim(),
      target,
    });
  }
  if (state !== 'exited') return null;
  const exit = exitCodeOf(status);
  if (exit === null) {
    throw new Error(`machine status for ${machine} gave exited container ${name} no exit code`);
  }
  if (exit === 0) return null;
  return toAgenticFinding('forensics', {
    code: 'container.exited',
    severity: 'error',
    subject,
    detail: `exit code ${exit}; ${status}`,
    target,
  });
}

/** A container by its app and its name. A listing for a person has the name of the app in `repository`, and its id beside it. */
const containerKey = (repository: unknown, name: unknown): string =>
  JSON.stringify([repository ?? '', name ?? '']);

/** The containers of a listing that are a finding of its own. */
const listedKeys = (data: unknown, machine: string): ReadonlySet<string> =>
  new Set(
    (isRecord(data) && Array.isArray(data.containers) ? data.containers : [])
      .filter((c) => findingFromContainer(c, machine) !== null)
      .map((c) => containerKey(c.repository_guid ?? c.repository, c.name))
  );

/**
 * The health findings without the ended containers that the listing of the same machine names too, so none is told twice. A
 * number without a name goes as well: the listing has each of them. One that could not be read takes nothing away.
 */
const withoutListed = (health: AgenticFinding[], forensics: SettledContainers): AgenticFinding[] =>
  'error' in forensics
    ? health
    : health.filter(({ code, target }) => {
        if (code !== 'container.ended') return true;
        if (target?.container === undefined) return false;
        return !forensics.listed.has(containerKey(target.repository, target.container));
      });

/** One backup stream's status as the account serves it; extra fields are ignored. */
export interface BackupStreamStatusRow {
  streamId: string;
  /** A readable name for the stream (the repository), when the caller knows it; sealed, never sent. */
  label?: string;
  lastRunStatus?: string | null;
  lastRunReasonCode?: string | null;
  lastRunAt?: string | null;
  nextExpectedAt?: string | null;
  consecutiveMisses?: number | null;
}

/**
 * The backup findings of the team's stream status rows: a last run that failed is `backup.failed`, a stream past its
 * next expected run (or with missed targets) is `backup.missed`.
 */
export function findingsFromBackupStreams(
  rows: readonly BackupStreamStatusRow[],
  now: Date
): AgenticFinding[] {
  const out: AgenticFinding[] = [];
  for (const r of rows) {
    const finding = findingFromBackupStream(r, now);
    if (finding) out.push(finding);
  }
  return out;
}

/** A stream past its next expected run, or one that missed targets in a row. */
function isBackupLate(r: BackupStreamStatusRow, now: Date): boolean {
  const late = r.nextExpectedAt ? Date.parse(r.nextExpectedAt) < now.getTime() : false;
  return late || (r.consecutiveMisses ?? 0) > 0;
}

function findingFromBackupStream(r: BackupStreamStatusRow, now: Date): AgenticFinding | null {
  const subject = r.label ? `${r.label} (${r.streamId})` : r.streamId;
  if (r.lastRunStatus && /fail|error/i.test(r.lastRunStatus)) {
    return toAgenticFinding('backup', {
      code: 'backup.failed',
      severity: 'error',
      subject,
      detail: `last run ${r.lastRunAt ?? UNKNOWN_TIME} failed: ${r.lastRunReasonCode ?? OTHER_REASON}`,
    });
  }
  if (!isBackupLate(r, now)) return null;
  return toAgenticFinding('backup', {
    code: 'backup.missed',
    severity: 'warning',
    subject,
    detail: `expected by ${r.nextExpectedAt ?? UNKNOWN_DEADLINE}; ${r.consecutiveMisses ?? 0} target(s) missed in a row`,
  });
}

const ADVISORY_VERDICT_FINDINGS: Record<
  string,
  { code: HealthFinding['code']; severity: FindingSeverity } | null
> = {
  exposed: { code: 'advisory.exposed', severity: 'error' },
  'vulnerable-unreachable': { code: 'advisory.vulnerable-unreachable', severity: 'warning' },
  unknown: { code: 'advisory.unknown', severity: 'warning' },
  unaffected: null,
};

/** The finding of one exposure-check row; null for an `unaffected` one. A verdict outside the table throws. */
function advisoryFinding(row: Record<string, unknown>, machine: string): AgenticFinding | null {
  const verdict = String(row.verdict);
  if (!Object.hasOwn(ADVISORY_VERDICT_FINDINGS, verdict)) {
    throw new Error(`advisory scan row has an unknown verdict: ${verdict}`);
  }
  const mapped = ADVISORY_VERDICT_FINDINGS[verdict];
  if (!mapped) return null;
  const where = `${String(row.repo)}/${String(row.container)}`;
  const advisory = row.advisoryId ? String(row.advisoryId) : '';
  const component = row.component ? ` (${String(row.component)})` : '';
  return toAgenticFinding('advisory', {
    code: mapped.code,
    severity: mapped.severity,
    subject: `${machine}: ${where}${advisory ? `: ${advisory}` : ''}`,
    detail: `${advisory || 'an advisory'} on ${where}${component}: ${verdict}`,
    target: { container: String(row.container) },
  });
}

/**
 * The advisory findings of one machine's detection scan: one per container and advisory whose verdict is not
 * `unaffected`. An answer without a `verdicts` list, or a row with a verdict outside the table, is a failed read: it
 * throws so the source is never reported checked from a malformed scan. Advisory findings carry no fix.
 */
export function findingsFromAdvisoryScan(data: unknown, machine: string): AgenticFinding[] {
  const rows = (data as { verdicts?: unknown } | null)?.verdicts;
  if (!Array.isArray(rows)) throw new Error('advisory scan answered without a verdicts list');
  const out: AgenticFinding[] = [];
  for (const row of rows as Record<string, unknown>[]) {
    const finding = advisoryFinding(row, machine);
    if (finding) out.push(finding);
  }
  return out;
}

const FIX_CLASS_NOTE: Record<NonNullable<AgenticFinding['fix']>['class'], string> = {
  'auto-safe': 'auto-safe; one click runs it',
  'auto-with-backup': 'runs only after a snapshot and an answer',
  'operator-only': 'operator only; never run automatically',
};

/**
 * The deterministic first message of a finding's automated chat. English, because the sealed body is one text for
 * the whole team; the chat UI shows the code's localized label beside it.
 */
export function firstMessageText(finding: AgenticFinding): string {
  const row = FINDING_TABLE[finding.code];
  const lines = [
    `**${row.description}** (${finding.code}, ${finding.severity})`,
    `Subject: ${finding.subject}`,
  ];
  if (finding.detail) lines.push('', finding.detail);
  if (finding.fix) {
    lines.push('', `Suggested fix: ${finding.fix.action} (${FIX_CLASS_NOTE[finding.fix.class]}).`);
  }
  lines.push('', 'Reply here to have the assistant look into it.');
  return lines.join('\n');
}

/** The note a changed finding (severity moved, or it came back) adds to its chat. */
export function changedMessageText(
  finding: AgenticFinding,
  change: 'reopened' | 'changed',
  at: string
): string {
  const head =
    change === 'reopened'
      ? `The problem is back as of ${at}.`
      : `The severity is now ${finding.severity} as of ${at}.`;
  return finding.detail ? `${head}\n\n${finding.detail}` : head;
}

/** The note a cleared finding adds to its chat. */
export function resolvedMessageText(at: string): string {
  return `Resolved at ${at}: the last check no longer found this problem.`;
}

// ─── One run's reads (Design B3) ─────────────────────────────────────────────

/** The reads one babysitter run makes; each resolves to the command's data, or throws when it could not run. */
export interface BabysitProducers {
  /** The machines of the team the run covers. */
  machines: () => Promise<readonly string[]>;
  /** `rdc machine health <machine>` data. */
  health: (machine: string) => Promise<unknown>;
  /** `rdc machine status <machine> --containers` data. */
  containers: (machine: string) => Promise<unknown>;
  /** The team's backup stream status rows; absent when the run has no way to read them. */
  backupStreams?: () => Promise<readonly BackupStreamStatusRow[]>;
  /**
   * The machine's detection scan (`rdc repo scan <machine>` data: a `verdicts` list of exposure-check rows); absent
   * when the run has no way to read it. Wiring it makes `advisory` a checked source.
   */
  advisoryScan?: (machine: string) => Promise<unknown>;
}

export interface BabysitCollection {
  /** The sources every read of which answered; only these go into the findings batch. */
  sources: FindingSource[];
  findings: AgenticFinding[];
  /** The reads that failed, for the run's log; the readable error never reaches the account. */
  failures: { source: FindingSource; machine?: string; error: string }[];
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function settleAdvisory(
  result: PromiseSettledResult<unknown>,
  machine: string,
  add: (source: FindingSource, findings: AgenticFinding[]) => void,
  failed: Set<FindingSource>,
  failures: BabysitCollection['failures']
): void {
  try {
    if (result.status === 'rejected') throw result.reason;
    add('advisory', findingsFromAdvisoryScan(result.value, machine));
  } catch (e) {
    failed.add('advisory');
    failures.push({ source: 'advisory', machine, error: message(e) });
  }
}

/** The reads of one machine, sorted into the sources they fill or fail. */
async function readMachine(
  producers: BabysitProducers,
  machine: string,
  add: (source: FindingSource, findings: AgenticFinding[]) => void,
  failed: Set<FindingSource>,
  failures: BabysitCollection['failures']
): Promise<void> {
  const advisoryScan = producers.advisoryScan;
  const [health, containers, advisory] = await Promise.allSettled([
    producers.health(machine),
    producers.containers(machine),
    advisoryScan ? advisoryScan(machine) : Promise.resolve(undefined),
  ]);
  if (advisoryScan) settleAdvisory(advisory, machine, add, failed, failures);
  // A health finding's code decides its source: backup.* codes of machine health stay `health`.
  const read = settledHealth(health, machine);
  const forensics = settledContainers(containers, machine);
  if ('error' in read) {
    failed.add('health');
    failures.push({ source: 'health', machine, error: read.error });
  } else {
    for (const f of withoutListed(read.findings, forensics)) add(f.source, [f]);
  }
  if ('error' in forensics) {
    failed.add('forensics');
    failures.push({ source: 'forensics', machine, error: forensics.error });
  } else {
    add('forensics', forensics.findings);
  }
}

/**
 * Run every read and collect the findings of the sources that were fully read. A source counts as checked only when
 * every one of its reads answered: the account resolves every open finding of a checked source the run did not
 * report, so a machine that could not be read must never make its findings look cleared. A machine list that cannot
 * be read, or is empty, leaves health and forensics unchecked.
 */
export async function collectBabysitFindings(
  producers: BabysitProducers,
  now = new Date()
): Promise<BabysitCollection> {
  const failures: BabysitCollection['failures'] = [];
  const bySource = new Map<FindingSource, AgenticFinding[]>();
  const failed = new Set<FindingSource>();
  const add = (source: FindingSource, findings: AgenticFinding[]) => {
    const list = bySource.get(source) ?? [];
    list.push(...findings);
    bySource.set(source, list);
  };

  let machines: readonly string[] = [];
  try {
    machines = await producers.machines();
  } catch (e) {
    failures.push({ source: 'health', error: message(e) });
  }
  if (machines.length === 0) {
    // No machine read means nothing was checked, not that everything is fine.
    failed.add('health');
    failed.add('forensics');
  }

  await Promise.all(
    machines.map((machine) => readMachine(producers, machine, add, failed, failures))
  );

  const read: FindingSource[] = ['health', 'forensics'];
  if (producers.advisoryScan) {
    read.push('advisory');
    // No machine read means nothing was scanned.
    if (machines.length === 0) failed.add('advisory');
  }
  if (producers.backupStreams) {
    read.push('backup');
    try {
      add('backup', findingsFromBackupStreams(await producers.backupStreams(), now));
    } catch (e) {
      failed.add('backup');
      failures.push({ source: 'backup', error: message(e) });
    }
  }

  const sources = read.filter((s) => !failed.has(s));
  const findings = dedupeFindings(sources.flatMap((s) => bySource.get(s) ?? []));
  return { sources, findings, failures };
}
