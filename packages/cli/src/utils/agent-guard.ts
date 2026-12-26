import { createHash } from 'node:crypto';
import { t } from '../i18n/index.js';
import { type DedicatedContext, detectDedicated } from '../services/guard/shell/dedicated.js';
import { ValidationError } from './errors.js';
import { isGrandEnvWildcard } from './grand-env.js';
import { isOpsVmMachine } from './ops-vm.js';
import {
  _resetAncestryCache,
  isAgentByAncestry,
  isAncestryVerificationAvailable,
  isOverrideLegitimate,
  OVERRIDE_VAR_GRAND,
} from './process-ancestry.js';

const AGENT_ENV_VARS = ['REDIACC_AGENT', 'CLAUDECODE', 'GEMINI_CLI', 'COPILOT_CLI'] as const;

// Cache results, ancestry walk is expensive, only need to do once per process.
let _isAgent: boolean | undefined;
const _overrideLegit = new Map<string, boolean>();

/** Check process.env for agent env vars (fast path). */
function checkProcessEnvForAgent(): boolean {
  for (const v of AGENT_ENV_VARS) {
    if (process.env[v] === '1') return true;
  }
  return !!process.env.CURSOR_TRACE_ID;
}

/**
 * Detect if the current process is running inside an AI agent environment.
 * On Linux, also checks ancestor /proc/environ, catches agents that unset
 * their env vars to bypass detection.
 */
export function isAgentEnvironment(): boolean {
  if (_isAgent !== undefined) return _isAgent;

  // Fast path: check process.env
  if (checkProcessEnvForAgent()) {
    _isAgent = true;
    return true;
  }

  // Slow path: check ancestor chain (Linux only) Catches: unset CLAUDECODE, env -i, script-based bypass
  _isAgent = isAgentByAncestry();
  return _isAgent;
}

/**
 * Check if an override env var is legitimate: set by the user before the
 * agent started, proven via the exec-time environment of the agent-boundary
 * process (/proc on Linux, the renet ancestry helper on macOS/Windows).
 * When ancestry verification is unavailable, the override is rejected.
 */
function isOverrideAllowed(overrideVar: string = OVERRIDE_VAR_GRAND): boolean {
  const cached = _overrideLegit.get(overrideVar);
  if (cached !== undefined) return cached;
  const legit = isOverrideLegitimate(overrideVar);
  _overrideLegit.set(overrideVar, legit);
  return legit;
}

/**
 * True when the human set REDIACC_ALLOW_GRAND_REPO=* before the agent started.
 * Used by guards that should yield to an explicit machine-level authorization
 * (same trust level as assertAgentMachineAccess).
 */
export function isLegitimateWildcardOverride(): boolean {
  return isGrandEnvWildcard() && isOverrideAllowed();
}

/**
 * Assert that the current agent is allowed to access a machine directly (no repository context).
 * Machine-level SSH is extremely powerful, agents should only connect to repository contexts.
 * Throws ValidationError unless REDIACC_ALLOW_GRAND_REPO=* is set by the user, or the
 * machine's configured address is on the development-only ops VM network (ops-vm.ts).
 */
export async function assertAgentMachineAccess(machineName: string): Promise<void> {
  if (!isAgentEnvironment()) return;
  if (await isOpsVmMachine(machineName)) return;
  if (isGrandEnvWildcard()) {
    if (isOverrideAllowed()) return;
    const errorKey = isAncestryVerificationAvailable()
      ? 'errors.agent.machineGuardOverride'
      : 'errors.agent.machineGuardOverrideNonLinux';
    throw new ValidationError(t(errorKey, { machine: machineName, platform: process.platform }));
  }
  throw new ValidationError(t('errors.agent.machineGuard', { machine: machineName }));
}

/**
 * The drill harness's marker for one raw read it runs on purpose: the sha256
 * hex of the exact command string. vm:check and its drills prove that a
 * repository session reaches its own daemon (`docker ps`, `renet compose -- ps`)
 * and read container state no rdc command reports (a label, every StartedAt),
 * so for them the raw read is the point. The value names one command, so an
 * exported marker lets nothing else through, and a value that is not that
 * command's digest (`1`, `*`) exempts nothing.
 */
export const DRILL_RAW_READ_VAR = 'REDIACC_DRILL_RAW_READ';

function isNamedDrillRawRead(command: string): boolean {
  const named = process.env[DRILL_RAW_READ_VAR];
  return !!named && named === createHash('sha256').update(command).digest('hex');
}

/**
 * Refuse an agent's free-form shell command that only wraps a read with a
 * dedicated rdc command (PLAN-sma-guardrails GR17, R18), naming the command
 * `detectDedicated` returns. `context` is where the command runs: `repo` for a
 * repository or machine shell (`term connect -c`), `container` inside a
 * container (`repo exec`), where file readers read the container's own files.
 * A human run, a clear command and an opaque one pass: the detector never
 * refuses on a guess.
 */
export function assertNotDedicatedWrapper(command: string, context: DedicatedContext): void {
  if (!isAgentEnvironment()) return;
  const verdict = detectDedicated(command, { context });
  if (verdict.kind !== 'refused') return;
  if (isNamedDrillRawRead(command)) return;
  throw new ValidationError(
    t('errors.agent.dedicatedWrapper', { program: verdict.program, dedicated: verdict.dedicated })
  );
}

/** Reset cached state (for testing only). */
export function _resetCache(): void {
  _isAgent = undefined;
  _overrideLegit.clear();
  _resetAncestryCache();
}
