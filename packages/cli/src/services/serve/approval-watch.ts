/**
 * THE EXECUTOR'S OWN LOOK AT AN APPROVAL. Only it opens the config, so only it knows that a repository named like a copy
 * is the original. It works out the level of a run again (`approvalOf`) and sees whether the run brought the passkey.
 *
 * FOR NOW IT ONLY RECORDS, and refuses nothing: a run inside an open "Dangerously allow" window, one step of a recipe with
 * a grant, and a terminal whose organization asks no tap all arrive without a passkey today, and rightly so. The record
 * says which of them there are, by command name and three flags, with no name of a customer's thing in it.
 *
 * A call of the assistant or of a connected AI does not come this way: its approval is judged by the executor itself, with
 * the same rule (ai-approval.ts, mcp-approval.ts).
 */
import { approvalOf, approvalTierOf, type NamedRepo } from '@rediacc/shared/auth';
import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { DecisionTarget } from '@rediacc/shared/policy';
import type { RequestProof } from '../core/request-context.js';
import { runWithRequestTelemetry, type TelemetryOrg } from '../telemetry/request-telemetry.js';
import { telemetryService } from '../telemetry/telemetry.js';

/** The repository a run acts on, as its config tells: what is not known to be a copy counts as an original. */
export function repoOfTarget({ repo }: DecisionTarget): NamedRepo {
  if (!repo) return 'none';
  return repo.state === 'fork' ? 'fork' : 'grand';
}

interface WatchedRun {
  entry: ContractCommand;
  params: Record<string, unknown>;
  positionals: Record<string, unknown>;
  target: DecisionTarget;
  proof: RequestProof;
}

/** What a run lacks: the passkey it needs by its config. Undefined when it lacks nothing. */
export function approvalShortfall({
  entry,
  params,
  positionals,
  target,
  proof,
}: WatchedRun): { knownByName: boolean } | undefined {
  const { tier } = approvalOf(entry, { params, repo: repoOfTarget(target) });
  if (tier !== 'tap' || proof.approved) return undefined;
  // False for an original that is named like a copy: whoever saw the name alone could not know.
  return { knownByName: approvalTierOf(entry, { params, positionals }) === 'tap' };
}

/** Records a run that came without the passkey it needs. */
export function watchApproval(
  run: WatchedRun,
  caller: { org: TelemetryOrg | undefined; agent: boolean }
): void {
  const short = approvalShortfall(run);
  if (!short) return;
  runWithRequestTelemetry(caller.org, () =>
    telemetryService.trackEvent('executor.approval_missing', {
      command: run.entry.pathKey,
      sealed: run.proof.sealed,
      agent: caller.agent,
      knownByName: short.knownByName,
    })
  );
}
