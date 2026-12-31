/** What the host of the chat loop (loop.ts) passes for one turn. */

import type { EffortLevel } from '@rediacc/shared/ai';
import type { AiApprovalCommand, AiEvent } from '@rediacc/shared/cli-contract/wire';
import type { LanguageModel, ModelMessage, StepResult, ToolSet } from 'ai';
import type { FeedbackOfferDeps } from './feedback-offer.js';
import type { SuggestionBudget } from './suggest.js';
import type { FormIssuer } from './ui-tools.js';
import type { AiModelCall } from './usage.js';

/** The host's half of the bug-report offer (AF4 of agent/plans/PLAN-console-ai-feedback.md). */
interface AiFeedbackHost {
  /** The offer's deps: the run reader, the session key's tail opener, the settings and the models. */
  deps: FeedbackOfferDeps;
  /** The run index id of one tool call's run (the request id the call ran under). */
  runIdOf: (toolCallId: string) => string;
}

export interface AiTurnInput {
  model: LanguageModel;
  tools: ToolSet;
  messages: ModelMessage[];
  /** The per-turn output token cap; `DEFAULT_MAX_OUTPUT_TOKENS` (loop.ts) when absent. */
  maxOutputTokens?: number;
  /** Aborted when the client disconnects; stops the provider stream and the running tools. */
  abortSignal?: AbortSignal;
  emit: (event: AiEvent) => void;
  /** The profile the model is called on, for a key it refuses; `ours`: Rediacc AI, whose key is no customer's matter. */
  provider?: { name: string; ours: boolean };
  /** Judges each failed tool run once for a bug-report offer; absent: no offer is made. */
  feedback?: AiFeedbackHost;
  /** Mints the single-use token of one held tool call, bound by the host to its principal and conversation. */
  issueApproval: (request: { toolCallId: string; command: AiApprovalCommand }) => string;
  /**
   * Mints the single-use token of one shown form (form-ledger.ts), bound by the host to its principal
   * and conversation; a host offering the `ask_form` tool passes it, and without it no form card shows.
   */
  issueForm?: FormIssuer;
  /**
   * The conversation's stored-result ledger (context-trim.ts), sent as a text block of the last user
   * message so the system prompt stays byte-identical from turn to turn and stays in the prompt cache.
   */
  context?: string;
  /** The clock of the turn, for the date the model reads (turn-clock.ts); the executor's own when absent. */
  now?: Date;
  /** The minutes the person's clock is ahead of UTC; absent, the date is the UTC one and says so. */
  utcOffsetMinutes?: number;
  /** Which model answers, for the model itself (turn-model.ts `modelLine`); absent, it is told nothing. */
  identity?: string;
  /** The conversation's prompt cache key (an OpenAI preset's `prompt_cache_key`); a hash, never the id. */
  cacheKey?: string;
  /** The command line a page shows for one tool call; absent or undefined: the page names the tool. */
  commandLineOf?: (name: string, input: unknown) => string | undefined;
  /** The effort the turn asks the provider for; the provider's default when absent. */
  effort?: EffortLevel;
  /** Told each model call as it ends (usage.ts); a call cut short by an abort is not told. */
  onModelCall?: (call: AiModelCall) => void;
  /** Told when a model call is sent and when its answer begins. */
  onStation?: (station: 'call_sent' | 'call_answered' | 'call_ended') => void;
  /** The unverified-facts guard (fact-guard.ts); absent: no guard. */
  factGuard?: { priorEvidence: boolean; names: readonly string[] };
  /**
   * The turn's next-step budget (suggest.ts), built by the host over the session config so a
   * suggestion naming a machine or repository that config does not hold is refused; absent, a
   * fresh budget checks the contract alone.
   */
  suggestions?: SuggestionBudget;
  /**
   * Whether the executor sent its own question card for a tool call (a guard stopped it with
   * candidates, GR4); the turn ends after the step that ran it, as after `ask_user`. Absent: none did.
   */
  askedByExecutor?: (toolCallId: string) => boolean;
  /**
   * The context window of the model in tokens (context-budget.ts). Absent, since nobody knows it, nothing is shrunk for size and
   * a request that is too long is refused by the provider.
   */
  contextTokens?: number;
  /** Told the window a provider named when it refused a request for its size; the next turn passes it as `contextTokens`. */
  onWindow?: (window: number) => void;
  /**
   * The tools a Claude model loads only when a search names them (defer-tools.ts). The same for a whole conversation:
   * a changed tool list ends its prompt cache. Absent, or on any other model, every tool is loaded.
   */
  deferred?: ReadonlySet<string>;
  /**
   * The tools a step does not offer, asked before each one: a host with a small context keeps a tool back
   * until a search names it. Absent, as in the served chat today: every tool is offered in every step.
   */
  withheld?: (steps: readonly StepResult<ToolSet>[]) => ReadonlySet<string>;
}
