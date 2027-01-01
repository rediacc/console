/** Running one tool call: the policy answer, the guard pipeline, the dispatch and the shaped result. */

import { isPreviewRun } from '@rediacc/shared/auth';
import type { ContractCommand } from '@rediacc/shared/cli-contract';
import { isWarningsOnlyRun } from '@rediacc/shared/cli-contract/run-outcome';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { DecisionTarget } from '@rediacc/shared/policy';
import { pieceOf, withLookBehind } from '../../redact/window.js';
import type { DispatchOutcome, PreparedCommand } from '../../serve/command-dispatch.js';
import { prepareCommand } from '../../serve/command-dispatch.js';
import {
  type AgentGrantOverrides,
  authorize,
  PolicyDenied,
  resolveExecutorTarget,
} from '../../serve/policy.js';
import { uncheckedNote } from '../advisory-gaps.js';
import { approvalCardOf } from '../approval-card.js';
import { riskOf } from '../autonomy.js';
import { configAnswer } from '../config-answer.js';
import { isStateChanging, unknownRefProblem } from '../config-refs.js';
import { buildEnvelope, type ResultEnvelope } from '../guards/envelope.js';
import {
  type AiToolGate,
  answerOf,
  COMMAND_REJECTED,
  decideStep,
  GATE_MISSING,
  type GuardCall,
  modeHold,
  NO_CONVERSATION_FACTS,
  type PolicyAnswer,
  runGuardChecks,
  shapeGuardResult,
  usableGate,
} from '../guards/pipeline.js';
import { plantedSource, rememberRead } from '../guards/planted.js';
import { wantedRestores } from '../guards/restore-input.js';
import { typedOf } from '../guards/said-words.js';
import { substitutedCommand } from '../guards/secrets.js';
import { shapeOutput } from '../tool-results.js';
import { callTargetRef, prepareCall, type requestOf, targetFrom } from './request.js';
import { type AiToolContext, type AiToolResult, type AiToolSpec, NO_GRANT } from './types.js';

/** The text a run hands the model: what the command printed, else renet's output, then any error. */
function printedOf(outcome: DispatchOutcome): string | undefined {
  return outcome.stdoutBytes === undefined
    ? [outcome.stdout, outcome.result.stdout].find((text) => text !== undefined && text !== '')
    : `[${outcome.stdoutBytes.byteLength} bytes of binary output]`;
}

/** How a dispatched call ended: a success, a warnings-only result read from its envelope, or a failure. */
export function runStatusOf(outcome: DispatchOutcome): 'ok' | 'warnings' | 'failed' {
  if (outcome.result.success) return 'ok';
  return isWarningsOnlyRun(printedOf(outcome), outcome.result.exitCode) ? 'warnings' : 'failed';
}

/** What the call printed; a failure adds its error and stderr, a warnings-only result does not. */
function printedOutput(outcome: DispatchOutcome, status: 'ok' | 'warnings' | 'failed'): string {
  const failure = status === 'failed' ? [outcome.result.error, outcome.stderr] : [];
  return [printedOf(outcome), ...failure].filter(Boolean).join('\n');
}

/** The code of a change to an original held for the person's approval in their own chat. */
export const ORIGINAL_NEEDS_APPROVAL = 'ORIGINAL_NEEDS_APPROVAL';

/** What `authorize()` answers one call under an agent's opt-ins: null on `allow`, the `PolicyDenied` decision otherwise. */
function judged(
  ctx: AiToolContext,
  { entry, params, target, machineName }: Judged,
  agentGrant: AgentGrantOverrides,
  { granted, approvedByPasskey }: { granted: boolean; approvedByPasskey: boolean }
): PolicyDenied['decision'] | null {
  try {
    (ctx.authorize ?? authorize)({
      principal: ctx.principal,
      commandPath: entry.pathKey,
      params,
      config: ctx.config,
      target,
      machineName,
      // The agent principal: authorize() makes the principal an agent exactly when a grant is passed.
      agentGrant,
      ...(granted ? { confirmation: { granted: true } } : {}),
      ...(ctx.isPersonPresent ? { isPersonPresent: true as const, approvedByPasskey } : {}),
    });
    return null;
  } catch (error) {
    if (!(error instanceof PolicyDenied)) throw error;
    return error.decision;
  }
}

/** One call as policy judges it. */
interface Judged {
  entry: ContractCommand;
  params: Record<string, unknown>;
  target: DecisionTarget;
  machineName: string | undefined;
}

/**
 * Policy's answer for one call. In the person's own chat a missing opt-in for an original is a question to
 * them, not a refusal (CL13, Design 7): the call is held for its card, and an approval judges it again with
 * an opt-in naming that one repository. The policy is the ceiling in both: what it closes stays refused. Where there is no
 * policy at all, the approval has to be the person's passkey, which the card of an original asks for in any case.
 */
function policyAnswer(
  ctx: AiToolContext,
  call: Judged,
  granted: boolean,
  isByPasskey: boolean
): PolicyAnswer | null {
  const own = ctx.agentGrant ?? NO_GRANT;
  const decision = judged(ctx, call, own, { granted, approvedByPasskey: isByPasskey });
  const name = call.target.repo?.name;
  if (decision?.code !== 'AGENT_OPT_IN_MISSING' || !ctx.askForOriginals || !name) return decision;
  const named = { allowGrandRepos: [name], allowClusterOps: false };
  // Before the card, the question is whether the passkey would open it; after it, whether it was one.
  const approvedByPasskey = !granted || isByPasskey;
  const opened = judged(ctx, call, named, { granted: true, approvedByPasskey });
  if (opened || granted) return opened;
  return {
    verdict: 'needs_confirmation',
    code: ORIGINAL_NEEDS_APPROVAL,
    reason: `"rdc ${call.entry.pathKey}" changes or makes the original repository ${name}, so it waits for the user's approval.`,
  };
}

/**
 * The gate of one call: the grant an approval left for its exact command is spent once and then
 * answers every slot that holds the call, so one approval lets the call through the repeat guard, the
 * turn budget, a policy confirmation and the mode's hold together.
 */
function oneGrantGate(gate: AiToolGate): { gate: AiToolGate; isByPasskey: () => boolean } {
  let spent = false;
  let isByPasskey = false;
  const takeGrant: AiToolGate['takeGrant'] = (command) => {
    if (spent) return true;
    const byPasskey = gate.isPasskeyGrant?.(command) === true;
    spent = gate.takeGrant(command);
    isByPasskey = spent && byPasskey;
    return spent;
  };
  return { gate: { ...gate, takeGrant }, isByPasskey: () => isByPasskey };
}

/**
 * The checked call the guard pipeline reads, and the answer for it: null when it may run, the
 * refusal or approval request otherwise. The slots run in Design 1's order (guards/registry.ts);
 * two are core steps (guards/pipeline.ts) wired here because they consume grants. `decide` answers policy first; a
 * confirmation it asks for is satisfied only by a grant an approved token left for exactly this
 * command, consumed here so it runs once. `mode-hold` is the chat mode's hold on a call `decide()`
 * allowed, cleared the same way unless it is a fix hold. A stop from any other slot is never
 * cleared by a grant.
 */
async function decideCall(
  ctx: AiToolContext & { gate: AiToolGate },
  prepared: PreparedCommand,
  request: ReturnType<typeof requestOf>,
  toolCallId: string
): Promise<{ answer: AiToolResult | null; call: GuardCall }> {
  const { entry } = prepared;
  const { gate, isByPasskey } = oneGrantGate(ctx.gate);
  const { params, positionals } = request;
  const machineName = targetFrom(entry.machineOption, entry.machinePositional, params, positionals);
  const target = await resolveExecutorTarget(
    entry,
    callTargetRef(entry, request, machineName),
    ctx.config
  );
  const command: AiApprovalCommand = { pathKey: entry.pathKey, params, positionals };
  const risk = riskOf({
    severity: entry.severity,
    reversibility: entry.reversibility,
    preview: isPreviewRun(entry, params),
    target,
    readsGrandOnly: entry.readsGrandOnly === true,
    params,
  });
  const call: GuardCall = {
    toolCallId,
    command,
    entry,
    target,
    risk,
    principal: ctx.principal,
    config: ctx.config,
    facts: gate.facts ?? NO_CONVERSATION_FACTS,
    gate,
    ...(ctx.placeholders ? { placeholders: ctx.placeholders } : {}),
    ...(ctx.namesHidden ? { namesHidden: true } : {}),
  };
  // A policy confirmation a grant satisfied: the mode's hold is not asked again for it.
  const policy: { confirmedByGrant: boolean } = { confirmedByGrant: false };
  const stop = await runGuardChecks(call, {
    decide: async () => {
      const stop = await decideStep(
        gate,
        call,
        (granted) =>
          policyAnswer(ctx, { entry, params, target, machineName }, granted, isByPasskey()),
        ctx.config &&
          unknownRefProblem(entry, params, positionals, ctx.config, ctx.namesHidden !== true),
        policy
      );
      if (policy.confirmedByGrant) call.grantSpent = true;
      return stop;
    },
    'mode-hold': async () =>
      call.grantSpent ? null : modeHold(gate, command, await gate.hold(call)),
  });
  return { answer: stop ? withCard(answerOf(stop, command, risk), call) : null, call };
}

/** A held call with what its approval card shows; a host with no user turns draws no card. */
function withCard(answer: AiToolResult, call: GuardCall): AiToolResult {
  if (answer.status !== 'approval_required' || call.facts.turnId === null) return answer;
  const { entry, command, target, config, facts } = call;
  const card = approvalCardOf({
    entry,
    command,
    target,
    config,
    userTexts: facts.userTexts.map(typedOf),
    restoring: wantedRestores(call),
    from: plantedSource(call),
  });
  return { ...answer, card };
}

/** The envelope that stands in for an empty output of a state-changing call (guards/envelope.ts). */
function envelopeFor(
  call: GuardCall,
  status: 'ok' | 'warnings' | 'failed',
  result: DispatchOutcome['result']
): { envelope?: ResultEnvelope } {
  if (!isStateChanging(call.entry)) return {};
  return {
    envelope: buildEnvelope({
      pathKey: call.entry.pathKey,
      target: call.target,
      status,
      exitCode: result.exitCode,
      ...(result.errorCode ? { errorCode: result.errorCode } : {}),
    }),
  };
}

/** The executor's note about a finished command, when it has one (advisory-gaps.ts). */
function noteBeside(
  printed: string,
  call: GuardCall,
  config: AiToolContext['config']
): { note?: string } {
  const note = uncheckedNote(printed, call.command, config);
  return note ? { note } : {};
}

/** The mark of a run nobody was asked about, since the person switched the questions off for its copy. */
function unaskedMark(gate: AiToolGate, call: GuardCall): { unasked?: true } {
  return call.grantSpent !== true && gate.unasked?.(call) === true ? { unasked: true } : {};
}

/** The result of a read the saved config answers, which asks no machine; it passed every guard a dispatched one passes. */
function fromConfig(
  ctx: AiToolContext,
  spec: AiToolSpec,
  input: Record<string, unknown>,
  call: GuardCall
): AiToolResult | null {
  const known = configAnswer(call.command, ctx.config);
  if (known === null) return null;
  const shaped = shapeOutput(known, {
    toolCallId: call.toolCallId,
    tool: spec.name,
    input,
    status: 'ok',
    redactor: ctx.redactor,
    ...(ctx.results ? { results: ctx.results } : {}),
  });
  return shapeGuardResult(call, { status: 'ok', exitCode: 0, ...shaped });
}

/** The text the results store kept of a call, if it did; either way the conversation has now read it. */
function keptText(
  ctx: AiToolContext,
  call: GuardCall,
  shaped: { handle?: string; output: string }
): string | undefined {
  const kept = shaped.handle ? ctx.results?.get(shaped.handle)?.raw : undefined;
  rememberRead(call, kept ?? shaped.output);
  return kept;
}

/** What the model is told about a command whose job goes on after its answer. */
function runningNote(job: { id?: string; machine?: string }): string {
  const named = job.id ? ` as job ${job.id}` : '';
  const where = job.machine ? ` on ${job.machine}` : '';
  return `The command has started and still runs${named}${where}. It has NOT ended and how it ends is not known: say that it is still running, never that something is done, set up or ready. job_wait with that job id tells how it ended.`;
}

/** The answer of a command that handed its job over: neither a success nor a failure. */
function stillRunning(
  ctx: AiToolContext,
  call: GuardCall,
  outcome: DispatchOutcome,
  mark: { unasked?: true }
): AiToolResult {
  const machine = outcome.machineName ?? call.target.machine;
  const job = {
    ...(outcome.result.jobId ? { id: outcome.result.jobId } : {}),
    ...(machine ? { machine } : {}),
  };
  const { output, raw, redactions } = shapeOutput(printedOf(outcome) ?? '', {
    tool: call.entry.pathKey,
    input: {},
    status: 'ok',
    redactor: ctx.redactor,
  });
  return shapeGuardResult(call, {
    status: 'running',
    job,
    note: runningNote(job),
    output,
    ...(raw === undefined ? {} : { raw }),
    ...(redactions ? { redactions } : {}),
    ...mark,
  });
}

/** The answer of a command that ended: how, what it printed, and the text the store kept of it. */
function settledAnswer(
  ctx: AiToolContext,
  run: {
    spec: AiToolSpec;
    input: Record<string, unknown>;
    call: GuardCall;
    mark: { unasked?: true };
    keep: (raw: string | undefined) => void;
  },
  ran: DispatchOutcome
): AiToolResult {
  const { spec, input, call, mark, keep } = run;
  const outcome = pieceOf(call.entry.pathKey, call.command.params, ran, ctx.redactor);
  const { result } = outcome;
  const status = runStatusOf(outcome);
  const printed = printedOutput(outcome, status);
  const shaped = shapeOutput(printed, {
    toolCallId: call.toolCallId,
    tool: spec.name,
    input,
    status,
    redactor: ctx.redactor,
    ...envelopeFor(call, status, result),
    ...(ctx.results ? { results: ctx.results } : {}),
  });
  keep(keptText(ctx, call, shaped));
  return shapeGuardResult(call, {
    status,
    exitCode: result.exitCode,
    ...(result.errorCode ? { errorCode: result.errorCode } : {}),
    ...noteBeside(printed, call, ctx.config),
    ...mark,
    ...shaped,
  });
}

/** Run one tool call through the executor's path. */
export async function runAiTool(
  ctx: AiToolContext,
  spec: AiToolSpec,
  input: Record<string, unknown>,
  call: { toolCallId: string; abortSignal?: AbortSignal }
): Promise<AiToolResult> {
  // The type requires the gate; a context that still reaches here without one (a JavaScript
  // caller, a cast) is refused, never run as if no mode held anything.
  const { gate } = ctx;
  if (!usableGate(gate)) {
    return {
      status: 'refused',
      code: GATE_MISSING,
      reason: 'This tool call came with no gate, so it was not run.',
    };
  }
  const checked = prepareCall(spec, input, undefined);
  if ('status' in checked) return checked;
  const { prepared, request } = checked;
  const decided = await decideCall({ ...ctx, gate }, prepared, request, call.toolCallId);
  if (decided.answer) return decided.answer;
  const known = fromConfig(ctx, spec, input, decided.call);
  if (known) return known;
  // The one place a placeholder meets its value: the prepared command's secret channel, never its argv; the call keeps the placeholder.
  const substituted = substitutedCommand(prepared, decided.call.command, ctx.placeholders);
  if ('reason' in substituted) {
    return { status: 'refused', code: COMMAND_REJECTED, reason: substituted.reason };
  }

  // Read before the run: the permission may end while it goes on.
  const mark = unaskedMark(gate, decided.call);
  let settleStored: (raw: string | undefined) => void = () => undefined;
  const stored = new Promise<string | undefined>((resolve) => {
    settleStored = resolve;
  });
  try {
    const { entry, command } = decided.call;
    const ahead = withLookBehind(entry.pathKey, command.params);
    const ran = await ctx.run({
      prepared: ahead ? prepareCommand(entry.pathKey, ahead, command.positionals) : substituted,
      background: request.background,
      onEvent: (event) => ctx.onEvent?.(call.toolCallId, event),
      ...(call.abortSignal ? { abortSignal: call.abortSignal } : {}),
      stored,
    });
    // The run's row keeps its own output once the job is over, so nothing is stored for it here.
    const settled = { spec, input, call: decided.call, mark, keep: settleStored };
    const answer =
      ran.result.state === 'running'
        ? stillRunning(ctx, decided.call, ran, mark)
        : settledAnswer(ctx, settled, ran);
    ctx.onEnded?.(entry.pathKey, ran.machineName ?? decided.call.target.machine, answer.status);
    return answer;
  } finally {
    // A call that threw (a handed-back job, a refused change) made no entry: the run ends on its fallback.
    settleStored(undefined);
  }
}
