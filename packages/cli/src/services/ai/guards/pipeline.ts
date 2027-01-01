/**
 * The guard pipeline (Design 1 of PLAN-sma-guardrails, GR1 of PLAN-sma-security-first): one
 * ordered run of guards inside `runAiTool`, so the chat, `ask_form` submits and the hosted MCP
 * route inherit the same checks whichever model made the call (R8, R11, R27).
 *
 * The order lives in registry.ts (`GUARD_SLOTS`). Two slots are core steps that consume grants and
 * read the chat's mode (`decide` and `mode-hold`): their steps live here ({@link decideStep},
 * {@link modeHold}) and tools.ts wires them to policy and the gate. The gate seam itself (the
 * required `AiToolGate`, {@link MCP_GATE}, {@link TEST_GATE}) lives here too. Every other slot is a module under guards/ that registers itself in registry.ts and is a
 * pass-through (guards/slots/) until its own box lands. Validation (`prepareCall`) and target
 * resolution from the config run before the pipeline, so every slot reads a checked call.
 *
 * Fail closed: the first slot that stops the call ends the run, nothing is dispatched, and a slot
 * that throws refuses the call with {@link GUARD_FAILED} rather than letting it through. A slot's hold
 * is answered with an approval request that no grant clears here; a later box that needs a slot's
 * hold to be approvable (GR9's typed confirmation) does that in its own slot.
 */

import type { AiFormValue } from '@rediacc/shared/ai/form';
import type { AiQuestion } from '@rediacc/shared/ai/question';
import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { AiApprovalCommand, AiApprovalRisk } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { DecisionNext, DecisionTarget } from '@rediacc/shared/policy';
import type { PolicyDenied } from '../../serve/policy.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import type { ApprovalState } from '../approvals.js';
import { UNGRANTABLE_HOLDS } from '../autonomy.js';
import type { PlaceholderResolver } from '../secret-placeholders.js';
import type { AiToolResult } from '../tools.js';
import {
  CORE_GUARD_SLOTS,
  type CoreGuardSlot,
  GUARD_MODULES,
  GUARD_SLOTS,
  type GuardSlot,
  type PluggableGuardSlot,
} from './registry.js';

/** The code of a call refused before policy: an undeclared field, or one `prepareCommand` refused. */
export const COMMAND_REJECTED = 'COMMAND_REJECTED';

/** The code of a call refused because a guard slot threw: nothing ran. */
export const GUARD_FAILED = 'GUARD_FAILED';

/** One command of a form as the user sent it, without any secret. */
export interface SubmittedCommand {
  pathKey: string;
  values: Readonly<Record<string, AiFormValue>>;
}

/**
 * The conversation facts later guards read (Design 4, 6, 8): what the user authored this
 * conversation, the turn, and the clock. Set by the chat host from stored texts, never from the
 * model; a host with no user turns (the hosted MCP route, a test) carries {@link NO_CONVERSATION_FACTS}.
 */
export interface AiConversationFacts {
  /** Texts the user typed or pasted into the composer, oldest first. */
  readonly userTexts: readonly string[];
  /** Answers the user chose on question cards, and the targets they typed into a form they sent, oldest first. */
  readonly answers: readonly string[];
  /**
   * The targets that stood in the form the user sent, for the one command of it that runs under `toolCallId`: also those
   * that the assistant had filled in and the user left, since the card showed them and the user sent it.
   */
  readonly submittedFor?: (toolCallId: string) => readonly string[];
  /** What the user had entered in the last form for commands of it that did not succeed; never a secret. */
  readonly unfinished?: readonly SubmittedCommand[];
  /** The id of the user turn the call belongs to; null for a host with no turns. */
  readonly turnId: string | null;
  /**
   * The requestId the dispatcher runs one of this conversation's calls under (ai-chat-tools.ts
   * `toolRequestId`, `<conversation>:<toolCallId>`): the repeat ledger (ledger.ts) is keyed over it,
   * so two conversations never share a ledger and each recorded outcome names the run it came from.
   * Null for a host with no conversation (the hosted MCP route, a test), which keeps no ledger.
   */
  readonly requestIdOf: ((toolCallId: string) => string) | null;
  /** The clock every time-bound guard reads (recovery-point age, budgets), in epoch milliseconds. */
  readonly now: () => number;
  /**
   * The approval tokens' record of target state (GR25, guards/state.ts), lent by a chat host that
   * issues approval cards. Absent: no call carries an approved state, so the state digest passes.
   */
  readonly approvalState?: AiApprovalStateHost;
  /**
   * Where a guard's own question card goes (GR4, guards/provenance.ts): the chat host streams it after
   * the stopped call's result and keeps it, so its answer is judged like any card's. Absent: a stop
   * with candidates answers the model alone.
   */
  readonly questions?: AiQuestionHost;
}

/** How a chat host takes a question card the executor built (never the model). */
export interface AiQuestionHost {
  /** Show `questions` to the user for the stopped call `toolCallId`. */
  ask(toolCallId: string, questions: AiQuestion[]): void;
}

/** How the state digest (state.ts) reaches the approval tokens of a chat host (approvals.ts). */
export interface AiApprovalStateHost {
  /** Keep the state of a held call's target for the token its card gets (the turn loop's `issueApproval`). */
  held(toolCallId: string, state: ApprovalState): void;
  /** The state the token behind the grant this command just spent recorded; undefined when none stands behind it. */
  approved(command: AiApprovalCommand): ApprovalState | undefined;
}

/** No user-authored text, no turn, the wall clock: a guard reading these names no target. */
export const NO_CONVERSATION_FACTS: AiConversationFacts = Object.freeze({
  userTexts: Object.freeze([]) as readonly string[],
  answers: Object.freeze([]) as readonly string[],
  turnId: null,
  requestIdOf: null,
  now: () => Date.now(),
});

/** One checked call as every guard slot reads it. */
export interface GuardCall extends AiGateCall {
  principal: SessionPrincipal;
  config: RdcConfig;
  /** The caller may not see every name of the config, so no refusal lists them (tools/types.ts). */
  namesHidden?: boolean;
  facts: AiConversationFacts;
  /** The gate the call runs under, for a slot that needs its own card (the placeholder slot, SC5). */
  gate?: AiToolGate;
  /** The session's reverse map of secret placeholders; absent on a host that holds none. */
  placeholders?: PlaceholderResolver;
  /** An approval grant for exactly this command was spent in this run, so the mode's hold is not asked again. */
  grantSpent?: boolean;
}

/** A slot's answer that stops the call: refused outright, or held for an approval card. */
export interface GuardStop {
  verdict: 'refused' | 'held';
  code: string;
  reason: string;
  next?: DecisionNext;
  /**
   * The resources the user picks from when the stop is a question about which one is meant (GR4), and
   * the question card the executor built of them; the pipeline hands the card to the chat host
   * ({@link AiConversationFacts.questions}).
   */
  candidates?: { readonly names: readonly string[]; readonly questions: AiQuestion[] };
}

/** One call `decide()` allowed, as the autonomy gate reads it. */
export interface AiGateCall {
  /** The model's id of the call; joins the judge's audit record to the run (`<conversation>:<toolCallId>`). */
  toolCallId: string;
  command: AiApprovalCommand;
  entry: ContractCommand;
  target: DecisionTarget;
  risk: AiApprovalRisk;
}

/** The seam a chat host lends the tools: the mode's hold, and the grants approved tokens left. */
export interface AiToolGate {
  /** Whether the conversation's mode holds a call `decide()` allowed; null runs it. */
  hold(call: AiGateCall): Promise<{ code: string; reason: string } | null>;
  /** Consume the grant an approval left for exactly this command; false when there is none. */
  takeGrant(command: AiApprovalCommand): boolean;
  /** Whether that grant was given with the person's passkey, read before it is spent; absent where nobody can give one. */
  isPasskeyGrant?(command: AiApprovalCommand): boolean;
  /** The grant this gate lends is a person's yes to delete one original, given with their passkey and its typed name (serve/mcp-delete.ts). */
  readonly deletes?: true;
  /**
   * The fix hold of a call in a fix conversation (autonomy.ts `fixHold`), read before any grant is
   * spent; absent or null outside a fix conversation.
   */
  fixHold?(call: AiGateCall): Promise<{ code: string; reason: string } | null>;
  /** Whether a call runs only since the person switched the questions off for its copy; the page marks it. */
  unasked?(call: AiGateCall): boolean;
  /**
   * The conversation facts the guard pipeline reads (guards/pipeline.ts): the user-authored texts
   * and answers, the turn id and the clock. Absent: {@link NO_CONVERSATION_FACTS}, so a guard that
   * reads them finds no target named.
   */
  facts?: AiConversationFacts;
}

/** A gate of a host with no chat mode, named for the reason it holds nothing. */
export interface FixedAiToolGate extends AiToolGate {
  /** Why this host runs with no mode hold and no grant. */
  readonly reason: string;
}

/** The refusal code of a call whose context carries no usable gate: nothing runs. */
export const GATE_MISSING = 'GATE_MISSING';

function fixedGate(reason: string): FixedAiToolGate {
  return Object.freeze({
    reason,
    hold: () => Promise.resolve(null),
    takeGrant: () => false,
  });
}

/**
 * The gate of the hosted MCP route (mcp-call-route.ts). That route has no chat mode and no approval
 * card: the calling agent is the principal, so `decide()` and the guard pipeline answer alone, and a
 * confirmation `decide()` asks for is returned as an approval request, never granted (remote-mcp D18).
 */
export const MCP_GATE: FixedAiToolGate = fixedGate(
  'The hosted MCP route has no chat mode and no approval card: decide() and the guard pipeline answer alone, and a confirmation is returned to the calling agent, never granted (remote-mcp D18).'
);

/**
 * The gate of a unit test that drives the tools with no chat mode: no mode hold and no grant, so the
 * test exercises `decide()` and the guard pipeline alone.
 */
export const TEST_GATE: FixedAiToolGate = fixedGate(
  'A unit test that drives the tools with no chat mode: no mode hold and no grant, so decide() and the guard pipeline answer alone.'
);

/** Whether a run-time context carries a gate with both of its methods (a JavaScript caller, a cast). */
export function usableGate(gate: unknown): gate is AiToolGate {
  const candidate = gate as Partial<AiToolGate> | null | undefined;
  return typeof candidate?.hold === 'function' && typeof candidate.takeGrant === 'function';
}

/** A guard stop as the tool result the model reads. */
export function answerOf(
  stop: GuardStop,
  command: AiApprovalCommand,
  risk: AiApprovalRisk
): AiToolResult {
  const { code, reason, next } = stop;
  if (stop.verdict === 'refused') {
    return { status: 'refused', code, reason, ...(next ? { next } : {}) };
  }
  return { status: 'approval_required', code, reason, ...(next ? { next } : {}), command, risk };
}

/**
 * A mode's hold on a call `decide()` allowed: none runs it, a grant an approved token left for
 * exactly this command runs it once, and a fix hold (data loss, team admin) is never cleared by a
 * grant, only by the fix run context.
 */
export function modeHold(
  gate: AiToolGate,
  command: AiApprovalCommand,
  hold: { code: string; reason: string } | null | undefined
): GuardStop | null {
  if (!hold) return null;
  if (UNGRANTABLE_HOLDS.has(hold.code)) return { verdict: 'held', ...hold };
  if (gate.takeGrant(command)) return null;
  return { verdict: 'held', ...hold };
}

/** What policy answers a call it does not allow; the chat's own question about an original has a code of its own. */
export type PolicyAnswer = Omit<PolicyDenied['decision'], 'code'> & { code: string };

/**
 * The `decide` core step: policy's refusal first (an unknown name only adds its note), then the fix
 * hold, read before any grant is spent, a policy confirmation's included, so a grant an approval
 * token left never stands in for a data-loss card or a team admin's plan approval; then a
 * confirmation policy asks for, satisfied only by a grant for exactly this command. `policy`
 * records a confirmation a grant satisfied, so the mode's hold is not asked again for it.
 */
export async function decideStep(
  gate: AiToolGate,
  call: GuardCall,
  policyAnswer: (granted: boolean) => PolicyAnswer | null,
  unknownRef: string | false | undefined,
  policy: { confirmedByGrant: boolean }
): Promise<GuardStop | null> {
  const { command } = call;
  const decision = policyAnswer(false);
  const refused = refusalFirst(decision, unknownRef);
  if (refused) return refused;
  const fixHeld = await gate.fixHold?.(call);
  if (fixHeld) return { verdict: 'held', code: fixHeld.code, reason: fixHeld.reason };
  if (!decision) return null;
  if (!gate.takeGrant(command)) {
    const { code, reason, next } = decision;
    return { verdict: 'held', code, reason, ...(next ? { next } : {}) };
  }
  const confirmed = policyAnswer(true);
  if (confirmed) return { verdict: 'refused', code: confirmed.code, reason: confirmed.reason };
  policy.confirmedByGrant = true;
  return null;
}

/** The refusal of a policy answer before any hold or grant, as a guard stop. */
function refusalFirst(
  decision: PolicyAnswer | null,
  unknownRef: string | false | undefined
): GuardStop | null {
  if (decision && decision.verdict !== 'needs_confirmation') {
    const { code, reason, next } = decision;
    const said = unknownRef ? `${reason} ${unknownRef}` : reason;
    return { verdict: 'refused', code, reason: said, ...(next ? { next } : {}) };
  }
  return unknownRef ? { verdict: 'refused', code: COMMAND_REJECTED, reason: unknownRef } : null;
}

/**
 * One guard module: `check` before dispatch (null passes), `held` when any slot held the call for an
 * approval card (the state digest records what the card's token covers), `shape` on the run's result
 * after it.
 */
export interface GuardModule {
  /** The slot the module fills; registry.ts places it, and its test pins that the two agree. */
  readonly slot: GuardSlot;
  check?(call: GuardCall): GuardStop | null | Promise<GuardStop | null>;
  held?(call: GuardCall): void | Promise<void>;
  shape?(call: GuardCall, result: AiToolResult): AiToolResult;
}

/** The core steps the tool host implements in their place in the order. */
export interface CoreGuardSteps {
  decide(call: GuardCall): Promise<GuardStop | null>;
  'mode-hold'(call: GuardCall): Promise<GuardStop | null>;
}

function isCore(slot: string): slot is CoreGuardSlot {
  return (CORE_GUARD_SLOTS as readonly string[]).includes(slot);
}

/** One slot's check; a slot that throws refuses the call. */
async function checked(
  slot: string,
  check: () => GuardStop | null | Promise<GuardStop | null>
): Promise<GuardStop | null> {
  try {
    return await check();
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    return {
      verdict: 'refused',
      code: GUARD_FAILED,
      reason: `The ${slot} guard failed, so the call was not run: ${why}`,
    };
  }
}

/**
 * Run every slot's check in order; the first stop ends the run, null lets the call dispatch. A stop
 * with candidates hands its question card to the chat host. A stop that holds the call for a card
 * is handed to every slot's `held` before it is answered; a `held`
 * that throws is passed over and the hold stands (a slot whose record matters records its own failure,
 * as state.ts does).
 */
export async function runGuardChecks(
  call: GuardCall,
  core: CoreGuardSteps,
  modules: Readonly<Record<PluggableGuardSlot, GuardModule>> = GUARD_MODULES
): Promise<GuardStop | null> {
  const stop = await firstStop(call, core, modules);
  if (stop?.candidates) call.facts.questions?.ask(call.toolCallId, stop.candidates.questions);
  if (stop?.verdict === 'held') {
    for (const slot of GUARD_SLOTS) {
      if (isCore(slot)) continue;
      try {
        await modules[slot].held?.(call);
      } catch {
        // The hold stands either way.
      }
    }
  }
  return stop;
}

async function firstStop(
  call: GuardCall,
  core: CoreGuardSteps,
  modules: Readonly<Record<PluggableGuardSlot, GuardModule>>
): Promise<GuardStop | null> {
  for (const slot of GUARD_SLOTS) {
    if (isCore(slot)) {
      const step = core[slot];
      const stop = await checked(slot, () => step(call));
      if (stop) return stop;
      continue;
    }
    const module = modules[slot];
    if (!module.check) continue;
    const stop = await checked(slot, () => module.check?.(call) ?? null);
    if (stop) return stop;
  }
  return null;
}

/** Hand the run's result through every slot's `shape`, in order (the result envelope, GR5). */
export function shapeGuardResult(
  call: GuardCall,
  result: AiToolResult,
  modules: Readonly<Record<PluggableGuardSlot, GuardModule>> = GUARD_MODULES
): AiToolResult {
  let shaped = result;
  for (const slot of GUARD_SLOTS) {
    if (isCore(slot)) continue;
    const module = modules[slot];
    if (module.shape) shaped = module.shape(call, shaped);
  }
  return shaped;
}
