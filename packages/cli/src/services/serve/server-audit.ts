/**
 * The audit half of the executor's command route: whether the executor may run a command given what
 * it can audit, and the notice a post-dispatch audit event that could not be delivered leaves (split
 * out of server.ts).
 */

import type { ContractCommand } from '@rediacc/shared/cli-contract';
import { AuditUnavailableError } from './audit.js';
import type { ExecutorAuditEvent, ServeDeps } from './deps.js';
import { isReadOnlyCommand } from './policy.js';

/**
 * Whether the executor may run this command given what it can audit.
 *
 * An executor that cannot record what it runs must not change anything. This is
 * checked before the stream opens, before a mutating command's `started` event
 * is even attempted. A read still runs, flagged loudly, since it changes nothing
 * a missing record would hide. With no audit sink configured at all there is
 * nothing to check.
 */
export async function checkAuditCapability(
  deps: ServeDeps,
  entry: ContractCommand,
  pathKey: string
): Promise<{ refusal?: string; warning?: string }> {
  if (!deps.audit) return {};
  const capability = await deps.auth.canWriteAudit();
  if (capability.ok) return {};
  const fix = `Give the executor's token the audit:write scope alongside proxy:exec.`;
  if (!isReadOnlyCommand(entry)) {
    return {
      refusal: `The executor refuses "rdc ${pathKey}": it cannot record it in the audit trail, because ${capability.reason}. ${fix}`,
    };
  }
  return {
    warning: `WARNING: "rdc ${pathKey}" ran WITHOUT an audit record, because ${capability.reason}. ${fix}`,
  };
}

/**
 * Ship a command's post-dispatch audit event (its outcome). The command already
 * ran, so a record the sink could not deliver after its retry does not change
 * the result; the notice returned for the result's stderr says the record is
 * missing: `audit_failed:` for a mutating command, a WARNING for a read
 * (PLAN-rmcp-writeback.md Design 8). Undefined when it was delivered.
 */
export async function auditOutcome(
  deps: ServeDeps,
  entry: ContractCommand,
  pathKey: string,
  event: ExecutorAuditEvent
): Promise<string | undefined> {
  if (!deps.audit) return undefined;
  try {
    await deps.audit(event);
    return undefined;
  } catch (error) {
    if (!(error instanceof AuditUnavailableError)) throw error;
    return isReadOnlyCommand(entry)
      ? `WARNING: "rdc ${pathKey}" ran WITHOUT an audit record: ${error.message}.`
      : `audit_failed: "rdc ${pathKey}" ran, but its audit record could not be delivered: ${error.message}.`;
  }
}
