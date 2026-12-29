/**
 * `rdc incident status|export` over the account read API (PLAN-forensics-investigation D4, D7):
 * the incident record with the deadline clocks of each regime it reports under, and a directory export of the incident's
 * window (record, timeline, aggregates, the raw chain manifest, the raw files under their
 * manifest keys and the verification of both chains over them). The export directory is an
 * evidence directory: `rdc forensics verify --dir <it>` repeats the check, reading the machine
 * keys of the incident it names from the server again.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { VerificationReport } from '@rediacc/shared/forensics';
import { DEFAULT_REGIME, nis2IncidentClocks } from '@rediacc/shared/incident';
import { t } from '../../i18n/index.js';
import { ERROR_CODES } from '../../types/errors.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { VERSION } from '../../version.js';
import type {
  ForensicsClient,
  IncidentRecord,
  IncidentRegime,
  RawManifest,
  TimelineRead,
  TimelineRow,
} from './client.js';
import {
  isChainKey,
  isSafeEvidenceKey,
  machineKeyMap,
  RAW_MANIFEST_FILE,
  verifyEvidenceDir,
} from './evidence.js';
import type { ForensicsWindow } from './window.js';

interface ClockRow {
  name: 'earlyWarning' | 'notification' | 'finalReport';
  dueAt: string;
  state: string;
}

export interface IncidentView extends IncidentRecord {
  /** The NIS2 clocks; empty when the incident does not report under NIS2. */
  clocks: ClockRow[];
  /** Every regime of the incident with its clocks; null when they were not read. */
  regimes: IncidentRegime[] | null;
}

const CLOCK_NAMES: Readonly<Record<string, ClockRow['name']>> = {
  'early-warning': 'earlyWarning',
  notification: 'notification',
  final: 'finalReport',
};

/** The incident with the clocks of `regimes` as of `now`; without them it shows the NIS2 clocks its own record gives. */
export function withClocks(
  incident: IncidentRecord,
  now: Date = new Date(),
  regimes: IncidentRegime[] | null = null
): IncidentView {
  const nis2 = regimes?.find((r) => r.id === DEFAULT_REGIME);
  const clocks =
    regimes !== null && nis2 === undefined
      ? []
      : nis2IncidentClocks(incident, now, nis2?.submissions).map((clock) => ({
          name: CLOCK_NAMES[clock.stage],
          dueAt: clock.strictDue,
          state: clock.state === 'met' ? 'done' : clock.state,
        }));
  return { ...incident, clocks, regimes };
}

/** `withClocks` over the regimes the server holds for the incident. */
export async function incidentView(
  client: ForensicsClient,
  incident: IncidentRecord,
  now: Date
): Promise<IncidentView> {
  return withClocks(incident, now, await client.incidentRegimes(incident.id));
}

/** `incidentView` after a change that already happened: a failed read of the regimes never hides it. */
export async function changedIncidentView(
  client: ForensicsClient,
  incident: IncidentRecord,
  now: Date
): Promise<IncidentView> {
  return withClocks(incident, now, await client.incidentRegimes(incident.id).catch(() => null));
}

export function incidentListLines(incidents: readonly IncidentRecord[]): string {
  if (incidents.length === 0) return t('incident.none');
  return incidents
    .map((i) =>
      [i.id, i.status, `${i.scopeKind}:${i.scopeRef}`, i.declaredAt, i.windowFrom, i.windowTo].join(
        '  '
      )
    )
    .join('\n');
}

export function incidentDetailLines(view: IncidentView): string {
  const lines = [
    t('incident.detailHead', { id: view.id, status: view.status }),
    t('incident.detailScope', { kind: view.scopeKind, ref: view.scopeRef }),
    t('incident.detailWindow', { from: view.windowFrom, to: view.windowTo }),
    t('incident.detailDeclared', { by: view.declaredBy, at: view.declaredAt, aware: view.awareAt }),
  ];
  if (view.forkRef) lines.push(t('incident.detailFork', { ref: view.forkRef }));
  if (view.releaseAt) lines.push(t('incident.detailRelease', { at: view.releaseAt }));
  for (const step of view.steps) {
    lines.push(
      t('incident.detailStep', {
        name: step.name,
        status: step.status,
        at: step.at,
        detail: step.detail ?? '',
      }).trimEnd()
    );
  }
  for (const clock of view.clocks) {
    lines.push(clockLine(clock));
  }
  if (view.regimes === null) lines.push(t('incident.regimesNotRead'));
  for (const regime of view.regimes ?? []) {
    if (regime.id !== DEFAULT_REGIME) lines.push(...regimeLines(regime));
  }
  return lines.join('\n');
}

/** One line per clock, the strict deadline first and the relaxed one with its rule below it. */
function regimeLines(regime: IncidentRegime): string[] {
  return regime.clocks.flatMap((clock) => {
    const { label, strictDue, relaxedDue, relaxedRule, state } = clock;
    const strict = t('incident.clockRegime', { regime: regime.name, label, at: strictDue, state });
    if (relaxedDue === undefined) return [strict];
    return [strict, t('incident.clockRelaxed', { at: relaxedDue, rule: relaxedRule ?? '' })];
  });
}

function clockLine(clock: ClockRow): string {
  const values = { at: clock.dueAt, state: clock.state };
  if (clock.name === 'earlyWarning') return t('incident.clockEarlyWarning', values);
  if (clock.name === 'notification') return t('incident.clockNotification', values);
  return t('incident.clockFinalReport', values);
}

/** The verification an export ran over the raw files it downloaded; null when it had none to check. */
type ExportVerification = (VerificationReport & { files: number }) | null;

export interface ExportResult {
  incident: string;
  directory: string;
  files: string[];
  timelineRows: number;
  /** The names the commands of the app were read by; empty when its name is not known here. A machine is asked by its own. */
  runsBy: string[];
  unreadable: number;
  /** True when a read of the window stopped at a limit of the server, so the export leaves rows out. */
  truncated: boolean;
  rawFiles: number;
  rawTooLarge: boolean;
  verification: ExportVerification;
}

function writeJson(directory: string, name: string, value: unknown): string {
  writeFileSync(join(directory, name), `${JSON.stringify(value, null, 2)}\n`);
  return name;
}

/** Download every manifest file under its key; a key that would leave `target` is refused before any write. */
async function downloadRaw(
  client: ForensicsClient,
  investigationId: string,
  window: ForensicsWindow,
  manifest: RawManifest,
  target: string
): Promise<string[]> {
  const unsafe = manifest.files.find((f) => !isSafeEvidenceKey(f.key));
  if (unsafe) {
    throw new CliExitError(
      ERROR_CODES.SERVER_ERROR,
      t('forensics.badEvidenceKey', { key: unsafe.key })
    );
  }
  const written: string[] = [];
  for (const file of manifest.files) {
    const bytes = await client.rawFile(investigationId, window, file.key);
    const full = join(target, file.key);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, bytes);
    written.push(file.key);
  }
  return written;
}

/**
 * The machine keys the server pinned for an incident's scope, read through a fresh investigation
 * over the incident's window. A failure names `--machine-key` as the offline route.
 */
export async function pinnedMachineKeys(
  client: ForensicsClient,
  incidentId: string
): Promise<Map<string, string>> {
  try {
    const incident = await client.findIncident(incidentId);
    const investigationId = await client.openInvestigation({
      kind: incident.scopeKind,
      ref: incident.scopeRef,
    });
    const manifest = await client.rawManifest(investigationId, {
      from: incident.windowFrom,
      to: incident.windowTo,
    });
    return machineKeyMap(manifest.machineKeys);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const message = t('forensics.trustedKeysUnavailable', { id: incidentId, reason });
    throw keysUnavailable(error, message);
  }
}

/**
 * A refusal the CLI already classified (a step-up, no permission, no such incident, an ambiguous
 * prefix) keeps its code; only an unclassified failure of the read is a network error. Each code
 * is a literal, as error-origins.test.ts requires of every CliExitError.
 */
function keysUnavailable(error: unknown, message: string): CliExitError {
  const code = error instanceof CliExitError ? error.code : undefined;
  if (code === ERROR_CODES.AUTH_REQUIRED)
    return new CliExitError(ERROR_CODES.AUTH_REQUIRED, message);
  if (code === ERROR_CODES.PERMISSION_DENIED) {
    return new CliExitError(ERROR_CODES.PERMISSION_DENIED, message);
  }
  if (code === ERROR_CODES.NOT_FOUND) return new CliExitError(ERROR_CODES.NOT_FOUND, message);
  if (code === ERROR_CODES.AMBIGUOUS) return new CliExitError(ERROR_CODES.AMBIGUOUS, message);
  if (code === ERROR_CODES.SERVER_ERROR) return new CliExitError(ERROR_CODES.SERVER_ERROR, message);
  return new CliExitError(ERROR_CODES.NETWORK_ERROR, message);
}

/** Refuse a directory that holds the export of another incident, told by the incident.json every export writes. */
export function assertSameIncident(directory: string, id: string): void {
  const file = join(directory, 'incident.json');
  if (!existsSync(file)) return;
  let found: unknown;
  try {
    found = (JSON.parse(readFileSync(file, 'utf8')) as { id?: unknown }).id;
  } catch {
    // Unreadable is not proof of another incident; the caller still asks before anything is replaced.
    return;
  }
  if (typeof found === 'string' && found !== id) {
    throw new CliExitError(
      ERROR_CODES.VALIDATION_ERROR,
      t('incident.otherIncident', { dir: directory, found, id })
    );
  }
}

/** The names that a run on an app can be stored under, by the app's id; none when this computer does not know the app. */
export type RunNames = (repositoryGuid: string) => Promise<string[]>;

/**
 * The commands that ran on the app. The server keeps a command under the name that it was given, and everything else under the
 * app's id, so each name is asked for by itself. An app that had one of these names before is found by it too. What could not
 * be read is counted by the read under the id: the server counts it for the window, and a command is always readable.
 */
async function runRows(
  client: ForensicsClient,
  names: readonly string[],
  window: ForensicsWindow
): Promise<Pick<TimelineRead, 'rows' | 'truncated'>> {
  const rows: TimelineRow[] = [];
  let truncated = false;
  for (const ref of names) {
    const investigationId = await client.openInvestigation({ kind: 'repo', ref });
    const read = await client.timeline(investigationId, window);
    rows.push(...read.rows.filter(({ kind }) => kind === 'run'));
    truncated ||= read.truncated;
  }
  return { rows, truncated };
}

/** Rows without the repeated ones, in the order of the server: by time, then by id. */
function inOrder(rows: readonly TimelineRow[]): TimelineRow[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const order = (a: string, b: string) => (a < b ? -1 : Number(a > b));
  return [...byId.values()].sort((a, b) => order(a.ts, b.ts) || order(a.id, b.id));
}

/** Write the incident's window to `directory`, download the raw files and verify both chains over them. */
export async function exportIncident(
  client: ForensicsClient,
  incident: IncidentRecord,
  directory: string,
  now: Date,
  namesOf: RunNames
): Promise<ExportResult> {
  const window = { from: incident.windowFrom, to: incident.windowTo };
  const investigationId = await client.openInvestigation({
    kind: incident.scopeKind,
    ref: incident.scopeRef,
  });
  const read = await client.timeline(investigationId, window);
  const runsBy = incident.scopeKind === 'repo' ? await namesOf(incident.scopeRef) : [];
  const runs = await runRows(client, runsBy, window);
  const timeline = {
    ...read,
    rows: inOrder([...read.rows, ...runs.rows]),
    truncated: read.truncated || runs.truncated,
  };
  const aggregates = await client.aggregates(investigationId, window);
  const truncated = timeline.truncated || aggregates.truncated === true;
  const manifest = await client.rawManifest(investigationId, window);

  const target = resolve(directory);
  mkdirSync(target, { recursive: true });
  const files = [
    writeJson(target, 'incident.json', await incidentView(client, incident, now)),
    writeJson(target, 'timeline.json', { window, ...timeline }),
    writeJson(target, 'aggregates.json', aggregates),
    writeJson(target, RAW_MANIFEST_FILE, manifest),
  ];
  const raw = manifest.tooLarge
    ? []
    : await downloadRaw(client, investigationId, window, manifest, target);
  files.push(...raw);
  let verification: ExportVerification = null;
  if (raw.some(isChainKey)) {
    // The keys of the server response in memory, never the manifest file just written to disk.
    verification = await verifyEvidenceDir(target, window, machineKeyMap(manifest.machineKeys));
    files.push(writeJson(target, 'verification.json', verification));
  }
  files.push(
    writeJson(target, 'export.json', {
      incident: incident.id,
      window,
      exportedAt: now.toISOString(),
      exporter: 'rdc incident export',
      toolVersion: VERSION,
      files: [...files],
      timelineRows: timeline.rows.length,
      runsBy,
      unreadable: timeline.unreadable,
      truncated,
      raw: { files: manifest.files.length, bytes: manifest.bytes, tooLarge: manifest.tooLarge },
      verified: verification === null ? null : verification.clean,
    })
  );
  return {
    incident: incident.id,
    directory: target,
    files,
    timelineRows: timeline.rows.length,
    runsBy,
    unreadable: timeline.unreadable,
    truncated,
    rawFiles: raw.length,
    rawTooLarge: manifest.tooLarge,
    verification,
  };
}
