/**
 * Reconciliation core: read remote state + compute desired + diff + in-flight gate.
 *
 * This module is stateless w.r.t. the target machine, it issues read-only
 * `find`/`sha256sum`/`systemctl show` commands and produces a typed diff
 * that the executor module consumes.
 */

import { WK_ETC_DIR } from '@rediacc/shared/config/well-known.generated';
import type { SFTPClient } from '../../remote/sftp/index.js';
import { outputService } from '../core/output.js';
import { generateEnvFile } from './backup-env-file.js';
import type { ScheduleUnitSpec } from './backup-schedule-targets.js';
import {
  alertUnitName,
  cronToOnCalendar,
  EXPECT_ACCOUNT_SERVER_FLAG,
  generateAlertServiceUnit,
  generateServiceUnit,
  generateTimerUnit,
  generateVerifyServiceUnit,
  generateVerifyTimerUnit,
  sha256Hex,
  verifyUnitName,
} from './backup-schedule-unit-generator.js';
import { verifySettings } from './backup-schedule-verify.js';

// --------------------------------------------------------------------------- Types ---------------------------------------------------------------------------

export interface DesiredUnit {
  strategyName: string;
  serviceContent: string;
  /** Empty string for a service started only by OnFailure= (the failure report units). */
  timerContent: string;
  /** Empty string when the strategy has no credentials. */
  envFileContent: string;
}

interface RemoteUnitFile {
  path: string;
  exists: boolean;
  sha256: string | null;
  /** Octal permission bits as `stat -c %a` prints them; null when unread (older state, failed stat). */
  mode?: string | null;
}

export interface RemoteUnitState {
  serviceFile: RemoteUnitFile;
  timerFile: RemoteUnitFile;
  envFile: RemoteUnitFile;
  isActiveService: boolean;
  isActiveAdhoc: boolean;
  isEnabledTimer: boolean;
  isActiveTimer: boolean;
  /** .service SubState === 'failed'. */
  isFailed: boolean;
}

type StrategyAction = 'created' | 'updated' | 'unchanged' | 'removed' | 'skipped-in-flight';
type ChangedFile = 'service' | 'timer' | 'env';

export interface StrategyDiff {
  name: string;
  action: StrategyAction;
  desired: DesiredUnit | null;
  remote: RemoteUnitState | null;
  changedFiles: ChangedFile[];
  reason?: string;
}

export interface ReconcilePlan {
  toCreate: StrategyDiff[];
  toUpdate: StrategyDiff[];
  toRemove: StrategyDiff[];
  unchanged: StrategyDiff[];
  skippedInFlight: StrategyDiff[];
  daemonReloadNeeded: boolean;
}

export interface ReconcileOptions {
  debug?: boolean;
  dryRun?: boolean;
  force?: boolean;
  resetFailed?: boolean;
  /** Re-point the deployed units at this config's account server; without it a mismatch refuses the push. */
  adoptOrigin?: boolean;
}

// --------------------------------------------------------------------------- Parsing helpers ---------------------------------------------------------------------------

const ACTIVE_STATES = new Set(['active', 'activating']);
const ENABLED_STATES = new Set(['enabled', 'enabled-runtime', 'static']);

function isActiveState(value: string | undefined): boolean {
  return value !== undefined && ACTIVE_STATES.has(value);
}

function isEnabledState(value: string | undefined): boolean {
  return value !== undefined && ENABLED_STATES.has(value);
}

/**
 * Extract strategy name from a rediacc-backup unit or env file basename.
 * Returns null for anything that doesn't match (including `-adhoc` service
 * files, which belong to the ad-hoc backup path, not scheduled strategies).
 */
export function parseStrategyFromPath(
  filePath: string
): { strategy: string; type: 'service' | 'timer' | 'env' } | null {
  const basename = filePath.slice(filePath.lastIndexOf('/') + 1);
  const svc = /^rediacc-backup-(.+)\.service$/.exec(basename);
  if (svc) {
    if (svc[1].endsWith('-adhoc')) return null;
    return { strategy: svc[1], type: 'service' };
  }
  const timer = /^rediacc-backup-(.+)\.timer$/.exec(basename);
  if (timer) return { strategy: timer[1], type: 'timer' };
  const env = /^backup-(.+)\.env$/.exec(basename);
  if (env) return { strategy: env[1], type: 'env' };
  return null;
}

/** Parse `systemctl show --property=...` output into records keyed by Id. */
export function parseSystemctlShow(output: string): Map<string, Record<string, string>> {
  const result = new Map<string, Record<string, string>>();
  const records = output.split(/\n\s*\n/).filter((r) => r.trim().length > 0);
  for (const record of records) {
    const props: Record<string, string> = {};
    for (const line of record.split('\n')) {
      const eq = line.indexOf('=');
      if (eq > 0) props[line.slice(0, eq)] = line.slice(eq + 1);
    }
    if (props.Id) result.set(props.Id, props);
  }
  return result;
}

async function captureStdout(
  sftp: SFTPClient,
  command: string
): Promise<{ exitCode: number; stdout: string }> {
  let stdout = '';
  const exitCode = await sftp.execStreaming(command, {
    onStdout: (data) => {
      stdout += data.toString();
    },
    onStderr: () => {},
  });
  return { exitCode, stdout };
}

// --------------------------------------------------------------------------- Phase A, Read remote state ---------------------------------------------------------------------------

/** The paths of every backup unit, timer and env file on the machine. */
export async function listRemoteUnitPaths(sftp: SFTPClient): Promise<string[]> {
  const cmd =
    `sudo sh -c "find /etc/systemd/system -maxdepth 1 ` +
    `\\( -name 'rediacc-backup-*.service' -o -name 'rediacc-backup-*.timer' \\) -printf '%p\\n' 2>/dev/null; ` +
    `find ${WK_ETC_DIR} -maxdepth 1 -name 'backup-*.env' -printf '%p\\n' 2>/dev/null; true"`;
  const { stdout } = await captureStdout(sftp, cmd);
  return stdout
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}

async function hashRemoteFiles(sftp: SFTPClient, paths: string[]): Promise<Map<string, string>> {
  const hashes = new Map<string, string>();
  if (paths.length === 0) return hashes;
  const quoted = paths.map((p) => `'${p.replaceAll("'", "'\\''")}'`).join(' ');
  const { stdout } = await captureStdout(sftp, `sudo sha256sum ${quoted}`);
  for (const line of stdout.split('\n')) {
    const match = /^([0-9a-f]{64})\s+(.+)$/.exec(line);
    if (match) hashes.set(match[2], match[1]);
  }
  return hashes;
}

async function statRemoteModes(sftp: SFTPClient, paths: string[]): Promise<Map<string, string>> {
  const modes = new Map<string, string>();
  if (paths.length === 0) return modes;
  const quoted = paths.map((p) => `'${p.replaceAll("'", "'\\''")}'`).join(' ');
  const { stdout } = await captureStdout(sftp, `sudo stat -c '%a %n' ${quoted}`);
  for (const line of stdout.split('\n')) {
    const match = /^([0-7]{3,4}) (.+)$/.exec(line);
    if (match) modes.set(match[2], match[1]);
  }
  return modes;
}

async function querySystemdStates(
  sftp: SFTPClient,
  strategyNames: Iterable<string>
): Promise<Map<string, Record<string, string>>> {
  const units: string[] = [];
  for (const name of strategyNames) {
    units.push(`rediacc-backup-${name}.service`);
    units.push(`rediacc-backup-${name}-adhoc.service`);
    units.push(`rediacc-backup-${name}.timer`);
  }
  if (units.length === 0) return new Map();
  const cmd = `systemctl show --property=Id,LoadState,ActiveState,SubState,UnitFileState ${units.join(' ')}`;
  const { stdout } = await captureStdout(sftp, cmd);
  return parseSystemctlShow(stdout);
}

function makeRemoteUnitFile(
  filePath: string | undefined,
  hashes: Map<string, string>,
  modes: Map<string, string>
): RemoteUnitFile {
  return {
    path: filePath ?? '',
    exists: filePath !== undefined,
    sha256: filePath ? (hashes.get(filePath) ?? null) : null,
    mode: filePath ? (modes.get(filePath) ?? null) : null,
  };
}

export async function readRemoteState(
  sftp: SFTPClient,
  desiredStrategyNames: string[]
): Promise<Map<string, RemoteUnitState>> {
  const paths = await listRemoteUnitPaths(sftp);

  const allStrategies = new Set<string>(desiredStrategyNames);
  const pathsByStrategy = new Map<string, { service?: string; timer?: string; env?: string }>();
  for (const filePath of paths) {
    const parsed = parseStrategyFromPath(filePath);
    if (!parsed) continue;
    allStrategies.add(parsed.strategy);
    let entry = pathsByStrategy.get(parsed.strategy);
    if (!entry) {
      entry = {};
      pathsByStrategy.set(parsed.strategy, entry);
    }
    entry[parsed.type] = filePath;
  }

  const hashes = await hashRemoteFiles(sftp, paths);
  const modes = await statRemoteModes(sftp, paths);
  const systemdStates = await querySystemdStates(sftp, allStrategies);

  const result = new Map<string, RemoteUnitState>();
  for (const name of allStrategies) {
    const entry = pathsByStrategy.get(name) ?? {};
    const serviceRec = systemdStates.get(`rediacc-backup-${name}.service`) ?? {};
    const adhocRec = systemdStates.get(`rediacc-backup-${name}-adhoc.service`) ?? {};
    const timerRec = systemdStates.get(`rediacc-backup-${name}.timer`) ?? {};
    result.set(name, {
      serviceFile: makeRemoteUnitFile(entry.service, hashes, modes),
      timerFile: makeRemoteUnitFile(entry.timer, hashes, modes),
      envFile: makeRemoteUnitFile(entry.env, hashes, modes),
      isActiveService: isActiveState(serviceRec.ActiveState),
      isActiveAdhoc: isActiveState(adhocRec.ActiveState),
      isEnabledTimer: isEnabledState(timerRec.UnitFileState),
      isActiveTimer: isActiveState(timerRec.ActiveState),
      isFailed: serviceRec.SubState === 'failed',
    });
  }
  return result;
}

/**
 * The number of CPUs the machine offers its processes, read on the machine with `nproc`.
 *
 * Why this and not another source: the unit's CPUQuota is percent x cores, and only the machine knows its own core count. `nproc` honours the CPU affinity mask and cgroup limits of the process asking, which is the count renet's own scope math uses (Go's runtime.NumCPU), so the unit and the ad-hoc function agree; `/proc/cpuinfo` would count offlined or masked cores. A failed or non-numeric answer THROWS: writing the unit with a guessed count would put a wrong quota on a machine and nobody would notice until its load climbed.
 */
export async function resolveMachineCpuCount(sftp: SFTPClient): Promise<number> {
  let out = '';
  let err = '';
  const exitCode = await sftp.execStreaming('nproc', {
    onStdout: (data) => {
      out += data;
    },
    onStderr: (data) => {
      err += data;
    },
  });
  const n = Number(out.trim());
  if (exitCode !== 0 || !Number.isInteger(n) || n < 1) {
    throw new Error(
      `Could not read the CPU count on the machine (nproc exit ${exitCode}, output "${out.trim()}"${err.trim() ? `, ${err.trim()}` : ''}); a CPU ceiling cannot be written without it.`
    );
  }
  return n;
}

/**
 * The account-server origin to write into a unit, or undefined when the machine's renet predates `--expect-account-server`.
 *
 * Why a probe: the flag reaches every scheduled snapshot, and an older renet dies at cobra's flag parse at 03:00, so a backup silently never runs. A renet held in place (a development build, REDIACC_NO_PROVISION=1) can be older than this CLI, and a version string cannot say it (a development build is 0.0.0-dev), so the installed binary is asked: its own `backup snapshot --help` lists the flag or does not. A renet whose help runs and lacks the flag gets a unit without it and a warning. A probe that fails (a non-zero exit) refuses the reconcile instead: it says nothing about the flag either way, and dropping the flag on it would turn the licence check off for a reason nobody can see.
 */
export async function accountServerForRenet(
  sftp: SFTPClient,
  remoteRenetPath: string,
  accountServer: string | undefined
): Promise<string | undefined> {
  if (!accountServer) return undefined;
  let out = '';
  const exitCode = await sftp.execStreaming(`${remoteRenetPath} backup snapshot --help 2>&1`, {
    onStdout: (data) => {
      out += data;
    },
    onStderr: (data) => {
      out += data;
    },
  });
  if (exitCode !== 0) {
    throw new Error(
      `Could not ask renet at ${remoteRenetPath} whether it takes ${EXPECT_ACCOUNT_SERVER_FLAG} (backup snapshot --help exit ${exitCode}, output "${out.trim()}"); the unit is not written without the licence check.`
    );
  }
  if (out.includes(EXPECT_ACCOUNT_SERVER_FLAG)) return accountServer;
  outputService.warn(
    `renet at ${remoteRenetPath} does not list ${EXPECT_ACCOUNT_SERVER_FLAG}; the unit is written without it. Update renet on the machine to hold scheduled backups to the config's account server.`
  );
  return undefined;
}

// --------------------------------------------------------------------------- Phase B, Compute desired units ---------------------------------------------------------------------------

/**
 * Render every unit the specs ask for. One spec is one (strategy, datastore, cadence, scope) unit; see
 * backup-schedule-targets.ts for how specs come from the config. Synchronous and deterministic: the
 * reconciler diffs the result by hash.
 *
 * A spec renders up to four units, all keyed by name so reconcile and removal treat them alike: the snapshot unit
 * (`<name>`, which ends in a spot verify), its failure report (`<name>.alert`), and, unless the strategy turns
 * verification off, the daily full-verify service and timer (`<name>.verify`) with its own failure report
 * (`<name>.verify.alert`). The alert units are timerless services that only OnFailure= starts.
 */
export function computeDesiredUnits(
  specs: ScheduleUnitSpec[],
  remoteRenetPath: string,
  cpuCount?: number,
  accountServer?: string,
  renetHasStoreFlag = false
): Map<string, DesiredUnit> {
  const result = new Map<string, DesiredUnit>();
  const add = (unit: DesiredUnit): void => {
    // Two specs rendering to one key would silently keep the second: a unit's scope would vanish with no error.
    if (result.has(unit.strategyName)) {
      throw new Error(
        `The backup schedule renders more than one unit named "${unit.strategyName}"; unit names must be unique.`
      );
    }
    result.set(unit.strategyName, unit);
  };
  for (const spec of specs) {
    const enabledDests = spec.strategy.destinations.filter((d) => d.enabled !== false);
    if (enabledDests.length === 0) {
      outputService.warn(`Skipping strategy "${spec.strategyName}": no enabled destinations`);
      continue;
    }
    const { serviceContent, envVars } = generateServiceUnit(
      spec.unitName,
      spec.strategy,
      enabledDests,
      spec.datastore.path,
      remoteRenetPath,
      spec.scope,
      cpuCount,
      spec.schedule,
      spec.run,
      accountServer,
      renetHasStoreFlag
    );
    const timerContent = generateTimerUnit(
      spec.unitName,
      cronToOnCalendar(spec.schedule),
      spec.run?.rpoSeconds
    );
    add({
      strategyName: spec.unitName,
      serviceContent,
      timerContent,
      envFileContent: generateEnvFile(envVars),
    });
    add({
      strategyName: alertUnitName(spec.unitName),
      serviceContent: generateAlertServiceUnit(
        spec.unitName,
        spec.datastore.path,
        remoteRenetPath,
        spec.scope,
        'snapshot',
        accountServer
      ),
      timerContent: '',
      envFileContent: '',
    });
    if (verifySettings(spec.strategy).off) continue;
    const verifyName = verifyUnitName(spec.unitName);
    add({
      strategyName: verifyName,
      serviceContent: generateVerifyServiceUnit(
        spec.unitName,
        spec.strategy,
        spec.datastore.path,
        remoteRenetPath,
        spec.scope
      ),
      timerContent: generateVerifyTimerUnit(spec.unitName, spec.strategy),
      envFileContent: '',
    });
    add({
      strategyName: alertUnitName(verifyName),
      serviceContent: generateAlertServiceUnit(
        verifyName,
        spec.datastore.path,
        remoteRenetPath,
        spec.scope,
        'verify',
        accountServer
      ),
      timerContent: '',
      envFileContent: '',
    });
  }
  return result;
}

// --------------------------------------------------------------------------- Phase C, Compute reconcile plan (pure) ---------------------------------------------------------------------------

function envDrifted(
  desiredEnvHash: string | null,
  remoteEnvExists: boolean,
  remoteEnvHash: string | null
): boolean {
  if (desiredEnvHash !== null) {
    return !remoteEnvExists || remoteEnvHash !== desiredEnvHash;
  }
  return remoteEnvExists;
}

const UNIT_FILE_MODE = '644';

function classifyDesired(unit: DesiredUnit, remote: RemoteUnitState | undefined): StrategyDiff {
  const desiredServiceHash = sha256Hex(unit.serviceContent);
  const hasTimer = unit.timerContent !== '';
  const desiredTimerHash = hasTimer ? sha256Hex(unit.timerContent) : null;
  const desiredEnvHash = unit.envFileContent ? sha256Hex(unit.envFileContent) : null;

  // Treat "no service or timer on remote" as fresh, even if a stale env file happens to exist (reconciler will overwrite it).
  const isFresh = !remote || (!remote.serviceFile.exists && !remote.timerFile.exists);
  if (isFresh) {
    const changedFiles: ChangedFile[] = hasTimer ? ['service', 'timer'] : ['service'];
    if (desiredEnvHash !== null) changedFiles.push('env');
    return {
      name: unit.strategyName,
      action: 'created',
      desired: unit,
      remote: remote ?? null,
      changedFiles,
    };
  }

  const changed: ChangedFile[] = [];
  // A unit whose content matches but whose mode drifted from 0644 (a 0600 file under the default umask) is rewritten: the write stages the file at the intended mode.
  const unitModeDrifted = (file: RemoteUnitFile): boolean =>
    file.exists && file.mode != null && file.mode !== UNIT_FILE_MODE;
  if (remote.serviceFile.sha256 !== desiredServiceHash || unitModeDrifted(remote.serviceFile)) {
    changed.push('service');
  }
  if (
    hasTimer &&
    (remote.timerFile.sha256 !== desiredTimerHash || unitModeDrifted(remote.timerFile))
  ) {
    changed.push('timer');
  }
  if (envDrifted(desiredEnvHash, remote.envFile.exists, remote.envFile.sha256)) {
    changed.push('env');
  }

  return {
    name: unit.strategyName,
    action: changed.length === 0 ? 'unchanged' : 'updated',
    desired: unit,
    remote,
    changedFiles: changed,
  };
}

function classifyRemoved(name: string, state: RemoteUnitState): StrategyDiff | null {
  const existing: ChangedFile[] = [];
  if (state.serviceFile.exists) existing.push('service');
  if (state.timerFile.exists) existing.push('timer');
  if (state.envFile.exists) existing.push('env');
  if (existing.length === 0) return null;
  return {
    name,
    action: 'removed',
    desired: null,
    remote: state,
    changedFiles: existing,
  };
}

export function computeReconcilePlan(
  desired: Map<string, DesiredUnit>,
  remote: Map<string, RemoteUnitState>
): ReconcilePlan {
  const plan: ReconcilePlan = {
    toCreate: [],
    toUpdate: [],
    toRemove: [],
    unchanged: [],
    skippedInFlight: [],
    daemonReloadNeeded: false,
  };

  for (const [name, unit] of desired) {
    const diff = classifyDesired(unit, remote.get(name));
    if (diff.action === 'created') plan.toCreate.push(diff);
    else if (diff.action === 'updated') plan.toUpdate.push(diff);
    else plan.unchanged.push(diff);
  }

  for (const [name, state] of remote) {
    if (desired.has(name)) continue;
    const diff = classifyRemoved(name, state);
    if (diff) plan.toRemove.push(diff);
  }

  plan.daemonReloadNeeded = plan.toCreate.length + plan.toUpdate.length + plan.toRemove.length > 0;
  return plan;
}

// --------------------------------------------------------------------------- Phase D, In-flight safety gate ---------------------------------------------------------------------------

function activeUnitName(diff: StrategyDiff): string | null {
  const state = diff.remote;
  if (!state) return null;
  if (state.isActiveService) return `rediacc-backup-${diff.name}.service`;
  if (state.isActiveAdhoc) return `rediacc-backup-${diff.name}-adhoc.service`;
  return null;
}

function buildInFlightError(blocking: StrategyDiff[]): Error {
  const listStr = blocking.map((d) => `  - ${d.name}: ${d.reason}`).join('\n');
  return new Error(
    `Cannot deploy: backup(s) currently running:\n${listStr}\n\n` +
      `Options:\n` +
      `  - Wait for the backup to finish and retry\n` +
      `  - Cancel it: rdc backup cancel ${blocking[0].name} -m <machine>\n` +
      `  - Use --force to deploy anyway (running invocation keeps old unit; new unit applies on next tick)`
  );
}

function collectInFlight(
  plan: ReconcilePlan,
  force: boolean
): { blocking: StrategyDiff[]; warned: string[] } {
  const blocking: StrategyDiff[] = [];
  const warned: string[] = [];
  for (const list of [plan.toUpdate, plan.toRemove]) {
    for (const diff of list) {
      const unit = activeUnitName(diff);
      if (!unit) continue;
      if (force) {
        warned.push(unit);
      } else {
        blocking.push({
          ...diff,
          action: 'skipped-in-flight',
          reason: `${unit} is currently running`,
        });
      }
    }
  }
  return { blocking, warned };
}

/**
 * Fail fast (or warn, with `--force`) when a backup is running for a
 * strategy we're about to modify or remove. Running invocation keeps its
 * in-memory unit; the new unit takes effect on the next timer tick.
 */
export function applyInFlightGate(plan: ReconcilePlan, force: boolean): void {
  const { blocking, warned } = collectInFlight(plan, force);

  if (blocking.length > 0) {
    const blockedNames = new Set(blocking.map((d) => d.name));
    plan.toUpdate = plan.toUpdate.filter((d) => !blockedNames.has(d.name));
    plan.toRemove = plan.toRemove.filter((d) => !blockedNames.has(d.name));
    plan.skippedInFlight = blocking;
    plan.daemonReloadNeeded =
      plan.toCreate.length + plan.toUpdate.length + plan.toRemove.length > 0;
    throw buildInFlightError(blocking);
  }

  for (const unit of warned) {
    outputService.warn(
      `${unit} is currently running; deploy proceeds. The running invocation keeps its in-memory unit; ` +
        `the new configuration applies on the next timer tick.`
    );
  }
}
