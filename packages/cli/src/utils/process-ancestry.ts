/**
 * Process ancestry verification for agent security hardening.
 *
 * The guards must prove that an override env var (REDIACC_ALLOW_GRAND_REPO /
 * REDIACC_ALLOW_CLUSTER_OPS) was set by the human BEFORE the agent started, not
 * injected by the agent itself. The proof is the exec-time environment of the
 * "agent boundary" process (the highest ancestor carrying an agent var).
 *
 * Platform witnesses:
 *   - linux:   /proc/<pid>/environ read in-process (exec-time, kernel-served)
 *   - darwin:  renet `process-ancestry` helper → kern.procargs2 (exec-time)
 *   - win32:   renet `process-ancestry` helper → PEB env block (live memory,
 *     weaker tier, a process can rewrite its own block, ancestors cannot be
 *     rewritten through any normal channel)
 *   - others:  verification unavailable; overrides fail closed
 */

import { readFileSync, readlinkSync } from 'node:fs';
import { posix } from 'node:path';
import { runAncestryHelper } from './ancestry-helper.js';

const AGENT_ENV_VARS = ['REDIACC_AGENT', 'CLAUDECODE', 'GEMINI_CLI', 'COPILOT_CLI'] as const;
const AGENT_TRACE_VAR = 'CURSOR_TRACE_ID';

/** Override verified by default (grand-repo guards). */
export const OVERRIDE_VAR_GRAND = 'REDIACC_ALLOW_GRAND_REPO';
/** Override for the cluster-ops guards (rdc cluster create/destroy/scale/install/fork/migrate). */
export const OVERRIDE_VAR_CLUSTER = 'REDIACC_ALLOW_CLUSTER_OPS';

/**
 * Every key the ancestry walk witnesses, one walk (one helper spawn on
 * macOS/Windows) covers every guard in the process.
 */
const WITNESS_KEYS: readonly string[] = [
  ...AGENT_ENV_VARS,
  AGENT_TRACE_VAR,
  OVERRIDE_VAR_GRAND,
  OVERRIDE_VAR_CLUSTER,
];

// Maximum ancestors to walk (prevent infinite loops on circular references)
const MAX_WALK_DEPTH = 64;

/** The programs that start others for the system or for a container, and never because a person works in them. Some names are cut to 15 characters, as Linux gives them. */
const SERVICE_MANAGERS: ReadonlySet<string> = new Set([
  'systemd',
  'init',
  'launchd',
  'tini',
  'tini-static',
  'docker-init',
  'dumb-init',
  'catatonit',
  'conmon',
  'containerd-shim',
  'runsv',
  'runsvdir',
  's6-supervise',
  's6-svscan',
  'supervisord',
  'atd',
  'cron',
  'crond',
  'services.exe',
  'svchost.exe',
  'taskeng.exe',
  'wininit.exe',
]);

/** What a process is; `unknown` when its name cannot be read. */
export type StarterKind = 'program' | 'service-manager' | 'unknown';

export interface AncestorEnv {
  pid: number;
  kind: StarterKind;
  /** The witnessed variables present in this process (filtered to WITNESS_KEYS). */
  env: Map<string, string>;
}

interface AncestryResult {
  /**
   * False when this platform/installation cannot verify ancestry at all
   * (unsupported platform, helper missing or failed). Overrides fail closed.
   */
  available: boolean;
  ancestors: AncestorEnv[];
  /** The chain is longer than MAX_WALK_DEPTH, so its upper end is not known. */
  limitReached: boolean;
}

/** Whether a person set the override before the agent started, the agent set it, or nobody can tell. */
export type OverrideOrigin = 'person' | 'agent' | 'unverified';

// ─── Linux /proc primitives ──────────────────────────────────────────────

/**
 * Read a process's initial environment from /proc/<pid>/environ.
 * This is immutable, set at exec time by the kernel, cannot be modified
 * by the process itself (export/unset only changes the live heap copy).
 * Returns null if the file can't be read (permissions, non-Linux, etc.).
 */
export function readProcEnviron(pid: number | 'self'): Map<string, string> | null {
  if (process.platform !== 'linux') return null;

  try {
    const data = readFileSync(`/proc/${pid}/environ`);
    const env = new Map<string, string>();
    // /proc/<pid>/environ is null-separated: KEY1=val1\0KEY2=val2\0
    const entries = data.toString().split('\0');
    for (const entry of entries) {
      if (!entry) continue;
      const eqIdx = entry.indexOf('=');
      if (eqIdx > 0) {
        env.set(entry.slice(0, eqIdx), entry.slice(eqIdx + 1));
      }
    }
    return env;
  } catch {
    return null;
  }
}

/**
 * Get the parent PID of a given process.
 * Linux: reads /proc/<pid>/stat (field 4 is PPID).
 * Other platforms: returns process.ppid for current process, null otherwise.
 */
function getLinuxParentPid(pid: number): number | null {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf-8');
    // Format: pid (comm) state ppid ... The comm field can contain spaces and parens, so find the LAST ')' first
    const closeParen = stat.lastIndexOf(')');
    if (closeParen === -1) return null;
    const fields = stat.slice(closeParen + 2).split(' ');
    // fields[0] = state, fields[1] = ppid
    const ppid = Number.parseInt(fields[1], 10);
    return Number.isNaN(ppid) || ppid <= 0 ? null : ppid;
  } catch {
    return null;
  }
}

export function getParentPid(pid: number): number | null {
  if (pid <= 1) return null;

  if (process.platform === 'linux') {
    return getLinuxParentPid(pid);
  }

  // Non-Linux: can only get our own PPID
  if (pid === process.pid) {
    return process.ppid > 0 ? process.ppid : null;
  }
  return null;
}

/**
 * Check if an environment map contains any agent env var.
 */
export function hasAgentEnvVar(env: Map<string, string>): boolean {
  for (const v of AGENT_ENV_VARS) {
    if (env.get(v) === '1') return true;
  }
  return !!env.get(AGENT_TRACE_VAR);
}

/** The kind of a process by its names; an empty name is one that could not be read. */
function kindOf(...names: string[]): StarterKind {
  if (names.includes('')) return 'unknown';
  return names.some((name) => SERVICE_MANAGERS.has(name.toLowerCase()))
    ? 'service-manager'
    : 'program';
}

/** One entry of /proc/<pid>, the target for the link `exe`; empty when it cannot be read. */
const procEntry =
  (pid: number) =>
  (entry: 'cgroup' | 'comm' | 'exe'): string => {
    try {
      const path = `/proc/${pid}/${entry}`;
      return entry === 'exe' ? readlinkSync(path) : readFileSync(path, 'utf-8').trimEnd();
    } catch {
      return '';
    }
  };

/** By the name, by the file that runs where it can be read, and by the group in which systemd keeps the manager of a user's services. */
export function linuxKind(entry: ReturnType<typeof procEntry>): StarterKind {
  if (/\/user@\d+\.service\/init\.scope$/m.test(entry('cgroup'))) return 'service-manager';
  const name = entry('comm');
  const file = posix.basename(entry('exe')).replace(/ \(deleted\)$/, '');
  return kindOf(name, file || name);
}

/** Where the Linux walk reads. Tests stand in for it. */
export interface ProcReader {
  environ: (pid: number) => Map<string, string> | null;
  parent: (pid: number) => number | null;
  kind: (pid: number) => StarterKind;
}

const procReader: ProcReader = {
  environ: readProcEnviron,
  parent: getParentPid,
  kind: (pid) => linuxKind(procEntry(pid)),
};

/**
 * Linux walk: read /proc/<pid>/environ at each level, filtered to the
 * witness keys for shape parity with the helper-based platforms.
 */
export function walkAncestorsLinux(
  start: number = process.pid,
  read: ProcReader = procReader
): AncestryResult {
  const ancestors: AncestorEnv[] = [];
  let pid: number | null = start;

  while (pid !== null && pid > 1) {
    if (ancestors.length === MAX_WALK_DEPTH) {
      return { available: true, ancestors, limitReached: true };
    }
    const env = read.environ(pid);
    if (!env) break; // Can't read — stop walk (permission denied, etc.)

    const filtered = new Map([...env].filter(([key]) => WITNESS_KEYS.includes(key)));
    ancestors.push({ pid, kind: read.kind(pid), env: filtered });

    pid = read.parent(pid);
  }

  return { available: true, ancestors, limitReached: false };
}

// ─── Platform dispatch + cache ───────────────────────────────────────────

const UNAVAILABLE: AncestryResult = { available: false, ancestors: [], limitReached: false };

let _ancestry: AncestryResult | undefined;

/**
 * Collect the ancestry chain once per process.
 * Linux walks /proc in-process; macOS/Windows spawn the renet helper
 * (synchronously, ~once per process, only when a guard actually asks).
 */
function collectAncestry(): AncestryResult {
  if (_ancestry) return _ancestry;

  if (process.platform === 'linux') {
    _ancestry = walkAncestorsLinux();
  } else if (process.platform === 'darwin' || process.platform === 'win32') {
    const raw = runAncestryHelper(WITNESS_KEYS);
    _ancestry = raw
      ? {
          available: true,
          ancestors: raw.ancestors.map((a) => ({
            pid: a.pid,
            kind: kindOf(a.name),
            env: new Map(Object.entries(a.env)),
          })),
          limitReached: raw.limitReached,
        }
      : UNAVAILABLE;
  } else {
    _ancestry = UNAVAILABLE;
  }
  return _ancestry;
}

/**
 * Walk the process ancestor chain and collect environment info.
 * Returns empty array when ancestry data is unavailable.
 */
export function walkAncestors(): AncestorEnv[] {
  return collectAncestry().ancestors;
}

/**
 * Hardened agent detection, checks ancestor chain for agent env vars.
 * Even if the current process unset CLAUDECODE, an ancestor's /proc/environ
 * still has it (immutable).
 *
 * Linux only by design: this runs at CLI startup (isAgentEnvironment slow
 * path), and spawning the ancestry helper there would cost every
 * macOS/Windows invocation a process spawn. Override *legitimacy*, the
 * actual security gate, does use the helper on all platforms.
 */
export function isAgentByAncestry(): boolean {
  if (process.platform !== 'linux') return false;
  return collectAncestry().ancestors.some((a) => hasAgentEnvVar(a.env));
}

/**
 * Judge a chain, ordered from this process upward.
 *
 * 1. Find the agent boundary: the highest process with an agent env var. Without one there is no agent, and the override counts.
 * 2. The override has to be in the boundary's environment, else it was set at or below it.
 * 3. The process that started the boundary has to be known: it was read, it has a name, and it is no service manager. Otherwise the origin is unverified, and an unverified override does not count.
 */
export function judgeOrigin(chain: AncestryResult, overrideVar: string): OverrideOrigin {
  const { available, ancestors, limitReached } = chain;
  if (!available || limitReached || ancestors.length === 0) return 'unverified';

  const boundary = ancestors.findLastIndex((a) => hasAgentEnvVar(a.env));
  if (boundary === -1) return 'person';
  if (!ancestors[boundary].env.has(overrideVar)) return 'agent';
  return ancestors.at(boundary + 1)?.kind === 'program' ? 'person' : 'unverified';
}

/** Who set `overrideVar`, by the chain of this process. */
export function overrideOrigin(overrideVar: string = OVERRIDE_VAR_GRAND): OverrideOrigin {
  return judgeOrigin(collectAncestry(), overrideVar);
}

/** Whether a person set `overrideVar` before the agent started. What cannot be verified is not trusted. */
export function isOverrideLegitimate(overrideVar: string = OVERRIDE_VAR_GRAND): boolean {
  return overrideOrigin(overrideVar) === 'person';
}

/** Reset the cached walk (for testing only). */
export function _resetAncestryCache(): void {
  _ancestry = undefined;
}
