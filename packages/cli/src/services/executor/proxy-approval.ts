/**
 * When a run through `--proxy` is approved with a passkey, and by which way.
 *
 * Before it is sent: where the account server wants an approval for this command (`ProxyGate`), and where the run before it was
 * approved and ended at a question. After it was refused: where the executor says that the passkey alone is missing. One
 * approval is asked for per run. The executor redeems it; only for a command whose approval it cannot redeem does this device ask
 * and redeem by itself, as it does without `--proxy`.
 */

import type { StepKey } from '@rediacc/shared/advisory';
import { type ContractCommand, getCommand } from '@rediacc/shared/cli-contract';
import type { CommandRequest } from '@rediacc/shared/cli-contract/wire';
import type { SealedPass } from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { canBeRelayed, type RelayedAsk } from '../approval/relayed-tap.js';
import type { ProxyClientOptions, ProxyRunOptions } from './proxy-client-options.js';
import { lacksPasskey } from './proxy-client-support.js';
import type { ProxyCommandOutcome } from './proxy-follow.js';

/** A command as it is sent, with the request id that all its requests have. */
export interface SentCommand {
  pathKey: string;
  params: Record<string, unknown>;
  positionals: Record<string, unknown>;
  requestId: string;
}

/** The command with its approval: the values that its person read, and the pass for exactly them. */
export interface ApprovedCommand extends SentCommand {
  confirmedQuestion?: string;
  pass?: SealedPass;
}

type RunBasis = { stepKey: StepKey; config: RdcConfig };

interface ApprovalParts {
  /** Asks the person; undefined where the executor redeems no approval. */
  ask: ProxyClientOptions['askPasskey'];
  /** What the values of the run are hashed under, and the config that it goes on. */
  basis: () => Promise<RunBasis | undefined>;
}

/** Asks for the approval of one run; answers undefined where nobody was asked. */
type AskForRun = () => Promise<ApprovedCommand | undefined>;

/** What is asked of the person: the line as it goes, with the yes that it has from the environment (REDIACC_YES) written out. */
function askOf(
  entry: ContractCommand,
  { params, positionals, requestId }: SentCommand,
  { gate, question, confirmed }: ProxyRunOptions
): Omit<RelayedAsk, 'stepKey' | 'config'> {
  const isYes = confirmed === true && question === undefined;
  const hasYes = entry.options.some(({ long }) => long === 'yes');
  return {
    entry,
    positionals,
    params: isYes && hasYes ? { ...params, yes: true } : params,
    runRequestId: requestId,
    ...(question === undefined ? {} : { question }),
    ...(gate ? { reasons: gate.reasons } : {}),
  };
}

/** The approval that is asked for before the run is sent, or none. */
async function approvedFirst(
  command: SentCommand,
  { gate, askFirst }: ProxyRunOptions,
  known: RunBasis | undefined,
  ask: AskForRun
): Promise<ApprovedCommand | undefined> {
  if (askFirst) return ask();
  if (!gate) return undefined;
  const entry = getCommand(command.pathKey);
  const isRelayed =
    entry && known && (gate.needsPass || (await canBeRelayed(entry, command, known)));
  if (isRelayed) return ask();
  await gate.askHere();
  return undefined;
}

/**
 * Send a command, with an approval where it needs one: asked for first where that is known, else once the executor has refused the
 * run for the lack of it. `send` is called at most twice, and the second time only after such a refusal.
 */
export async function runWithApproval(
  command: SentCommand,
  options: ProxyRunOptions,
  { ask, basis }: ApprovalParts,
  send: (command: ApprovedCommand) => Promise<ProxyCommandOutcome>
): Promise<ProxyCommandOutcome> {
  const entry = getCommand(command.pathKey);
  const askNow: AskForRun = async () => {
    const known = entry && ask && (await basis());
    if (!known) return undefined;
    const approved = await ask({ ...askOf(entry, command, options), ...known });
    return approved && { pathKey: command.pathKey, requestId: command.requestId, ...approved };
  };
  const sendApproved = async (approved: ApprovedCommand): Promise<ProxyCommandOutcome> => ({
    ...(await send(approved)),
    isApproved: true,
  });

  const known = ask && options.gate ? await basis() : undefined;
  const first = await approvedFirst(command, options, known, askNow);
  if (first) return sendApproved(first);
  const refused = await send(command).catch((error: unknown) => {
    if (lacksPasskey(error)) return error as CliExitError;
    throw error;
  });
  if (!lacksPasskey(refused)) return refused as ProxyCommandOutcome;
  const approved = await askNow();
  if (approved) return sendApproved(approved);
  if (refused instanceof CliExitError) throw refused;
  return refused;
}

/** The body of a run's request. An approval covers the line alone, so with one nothing beside the line answers a question. */
export function requestOf(
  { pass, ...command }: ApprovedCommand,
  { background, confirmed }: ProxyRunOptions,
  contractVersion: string
) {
  return {
    contractVersion,
    ...command,
    ...(background ? { background: true } : {}),
    ...(isAgentEnvironment() ? { agent: true } : {}),
    ...(confirmed && !pass ? { confirmed: true } : {}),
  } satisfies CommandRequest;
}
