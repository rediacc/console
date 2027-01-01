/**
 * THE EXECUTOR'S OWN LOOK AT AN APPROVAL. Only it opens the config, so only it knows that a repository named like a copy
 * is the original. It works out the level of a run again (`approvalOf`) and sees whether the run brought the passkey.
 *
 * A RUN OF A WHOLE SERVER OR OF THE SETTINGS is refused where its level is the passkey and the account server did not say
 * how it let the run in: by a passkey, by the touch for its recipe or in an open window (`refuseUnadmittedServerRun`).
 *
 * FOR A RUN THAT NAMES AN APP IT ONLY RECORDS, and refuses nothing, since the policy decides there: a run inside an open
 * "Dangerously allow" window, one step of a recipe with a grant, and a terminal whose organization asks no tap all arrive
 * without a passkey today, and rightly so. The record says which of them there are, by command name and three flags, with
 * no name of a customer's thing in it.
 *
 * A call of the assistant or of a connected AI does not come this way: its approval is judged by the executor itself, with
 * the same rule (ai-approval.ts, mcp-approval.ts). Nor does the work of a server that goes on without a person
 * (unattended-work.ts), which starts its commands inside this process.
 */
import { approvalOf, approvalTierOf, type NamedRepo } from '@rediacc/shared/auth';
import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { DecisionTarget } from '@rediacc/shared/policy';
import { t } from '../../i18n/index.js';
import { withoutPasskey } from '../../utils/approved-run.js';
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

/** A command of the whole server although it has an option for an app: `--repo` picks one app of the many that it stops. */
const OF_THE_SERVER: ReadonlySet<string> = new Set(['machine restart-services']);

/**
 * Whether a command has a slot for an app at all. One whose slot stays empty (`repo up --all`) has it: it acts on apps, and
 * the policy judges it as one on originals. The backup that a restore names is one of an app.
 */
export function takesApp(
  entry: Pick<ContractCommand, 'pathKey' | 'positionals' | 'repoOption' | 'repoPositional'>
): boolean {
  if (OF_THE_SERVER.has(entry.pathKey)) return false;
  if (entry.repoOption || entry.repoPositional) return true;
  return entry.positionals.some(({ kind }) => kind === 'artifact-ref');
}

/**
 * Refuse a run that names no app, whose level is the passkey, and that nobody let in. A first login with a password is left to
 * `machine add`, which asks for the passkey itself and says so in its own words.
 *
 * It asks for no role. Who may run the command at all is the policy's to say, and it has spoken before: without one a member runs
 * nothing here, and where the organization lets a member, the passkey of that member counts, as in the web console.
 */
export function refuseUnadmittedServerRun(
  { entry, params, target, proof }: WatchedRun,
  agent: boolean
): void {
  // A run that calls itself an agent's is none that a person approved: no word counts for it, as for the policy.
  if ((proof.admittedBy && !agent) || takesApp(entry)) return;
  const { tier, because } = approvalOf(entry, { params, repo: repoOfTarget(target) });
  if (tier !== 'tap' || because.includes('first-login')) return;
  const words = t('errors.approval.serverNeedsPasskey', { command: entry.pathKey });
  throw withoutPasskey({ agent, proof }, words);
}
