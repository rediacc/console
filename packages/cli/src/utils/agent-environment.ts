/**
 * Whether rdc runs inside an AI agent. It reads no config and reaches no machine, so the module of the errors can ask it as well. What an
 * agent may do is decided in agent-guard.ts.
 */

import { isAgentByAncestry } from './process-ancestry.js';

const AGENT_ENV_VARS = ['REDIACC_AGENT', 'CLAUDECODE', 'GEMINI_CLI', 'COPILOT_CLI'] as const;

// The ancestry walk is expensive, and its answer stays the same.
let _isAgent: boolean | undefined;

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
  // The ancestors catch an unset CLAUDECODE, env -i and a script in between.
  _isAgent ??= checkProcessEnvForAgent() || isAgentByAncestry();
  return _isAgent;
}

/** For tests. */
export function _resetAgentEnvironment(): void {
  _isAgent = undefined;
}
