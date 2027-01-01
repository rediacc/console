/** The types an AI tool call is built from: the host's runner contract, the context, the result and the registry spec. */

import type { AiApprovalCard } from '@rediacc/shared/ai/approval-card';
import type { AiApprovalCommand, AiApprovalRisk } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { DecisionNext } from '@rediacc/shared/policy';
import type { RenetEvent } from '../../executor/types.js';
import type { RedactionSpan } from '../../redact/redactor.js';
import type { DispatchOutcome, PreparedCommand } from '../../serve/command-dispatch.js';
import type { AgentGrantOverrides, authorize } from '../../serve/policy.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import type { AiToolGate } from '../guards/pipeline.js';
import type { ResultScope } from '../result-store.js';
import type { PlaceholderResolver } from '../secret-placeholders.js';
import type { Fenced, FenceRedactor } from '../untrusted.js';

/** One prepared command handed to the loop host's runner. */
export interface AiToolRun {
  prepared: PreparedCommand;
  /** The model asked for `background`: each job returns its ticket at once. */
  background: boolean;
  /** Forwards one renet event of this call, for the `event` line tagged with its tool call id. */
  onEvent: (event: RenetEvent) => void;
  abortSignal?: AbortSignal;
  /**
   * Settles once the call's output is in the conversation's result store, with the stored (redacted) copy, or
   * with undefined when no entry was made (no store, or the call ended without an outcome). A host that records
   * the run's structured result waits for it before it ends the run, so the result is the store entry and
   * stdout stays the fallback; absent, the run ends at once.
   */
  stored?: Promise<string | undefined>;
}

/**
 * What the AI tools run against, set by the loop host from the request's
 * verified session and never from the request body.
 */
export interface AiToolContext {
  /** The principal the account server resolved for the session. */
  principal: SessionPrincipal;
  /** The session config every call resolves its target in and runs against. */
  config: RdcConfig;
  /** The caller may not see every name of the config (a limited agent grant), so no refusal lists them. */
  namesHidden?: boolean;
  /** The agent grant a grant-bound chat runs under; absent for a chat bound to none. */
  agentGrant?: AgentGrantOverrides;
  /**
   * The person sits at this chat and works on their own config, so a change to an original is held for their
   * approval instead of refused for a missing opt-in (CL13). Never set for a grant-bound chat or a hosted call.
   */
  askForOriginals?: true;
  /**
   * The person reads this chat right now. Only then their passkey on a card stands in for a policy that is missing
   * ({@link originalWithoutPolicy} of packages/shared); a task that runs on without them is refused as before.
   */
  isPersonPresent?: true;
  /** Dispatches an authorized command; the loop host passes `dispatchCommand` with its executor. */
  run: (run: AiToolRun) => Promise<DispatchOutcome>;
  /** The enforcement point of `decide`; the executor's own (`ServeDeps.authorize`) when a route passes it, else `authorize`. */
  authorize?: typeof authorize;
  /** Told how each command that ran has ended, and on which machine. */
  onEnded?: (pathKey: string, machine: string | undefined, status: AiToolResult['status']) => void;
  /** Receives every renet event a call streams, with the call's id. */
  onEvent?: (toolCallId: string, event: RenetEvent) => void;
  /**
   * The chat's autonomy gate and approval grants (autonomy.ts, approvals.ts), with the conversation
   * facts the guard pipeline reads. Required, so a host that forgets it fails to compile: a host
   * with no chat mode passes {@link MCP_GATE} or {@link TEST_GATE}, which name why.
   */
  gate: AiToolGate;
  /** The conversation's stored results (result-store.ts); absent: views carry no handle. */
  results?: ResultScope;
  /**
   * The session's secret redactor (serve/ai-redactor.ts): every output a call hands the model and
   * the stored copy pass it first. Required, like the gate, so a host that forgets it fails to compile.
   */
  redactor: FenceRedactor;
  /** The session's reverse map of secret placeholders (secret-placeholders.ts); absent: a placeholder is refused. */
  placeholders?: PlaceholderResolver;
}

/** The result a tool hands back to the model. */
export type AiToolResult =
  | {
      /**
       * `warnings`: the command exited non-zero only because its result reports warnings
       * (`isWarningsOnlyRun`), so the model reads findings to report, not a crash.
       */
      status: 'ok' | 'warnings' | 'failed';
      exitCode: number;
      errorCode?: string;
      /** The executor's own words about the result, outside the fence: only what it wrote or the config holds. */
      note?: string;
      /** The compact view of the command's redacted output, fenced (tool-results.ts). */
      output: Fenced;
      /** The stored result's handle, for `result_query`. */
      handle?: string;
      /** Row count of the main table; absent for a result that is not a table. */
      rows?: number;
      /** The raw printed output, for the page only: {@link modelOutputOf} keeps it from the model. */
      raw?: string;
      /** The regions of `raw` masked for the model, for the page only (tool-results.ts). */
      redactions?: RedactionSpan[];
      /** The bounded first lines of the view, which the page sends back and the stored reply keeps. */
      summary?: string;
      /** It ran since the person switched the questions off for its copy; for the page only. */
      unasked?: true;
    }
  | {
      /** The command handed its job over: it goes on, and how it ends is not known. */
      status: 'running';
      job: { id?: string; machine?: string };
      /** What the model has to know about it, outside the fence. */
      note: string;
      /** What it printed so far, fenced. */
      output: Fenced;
      raw?: string;
      redactions?: RedactionSpan[];
      /** The run index id, by which the page follows the run to its end; for the page only. */
      runId?: string;
      unasked?: true;
    }
  | {
      /** `decide()` refused it, or `prepareCommand` did (`COMMAND_REJECTED`); nothing ran. */
      status: 'refused';
      code: string;
      reason: string;
      next?: DecisionNext;
    }
  | {
      /** `decide()` answered `needs_confirmation`, or the mode held the call; nothing ran and the turn ends. */
      status: 'approval_required';
      code: string;
      reason: string;
      next?: DecisionNext;
      /** The exact command an approval covers; the approval token is bound to its hash. */
      command: AiApprovalCommand;
      risk: AiApprovalRisk;
      /** What the approval card shows (approval-card.ts), for the page only; absent on a host with no user turns. */
      card?: AiApprovalCard;
    };

/** The opt-ins of an agent bound to no grant: none, so `decide()` sees `source: 'none'`. */
export const NO_GRANT: AgentGrantOverrides = { allowGrandRepos: false, allowClusterOps: false };

/** The registry fields a tool call needs (a subset of McpToolEntry). */
export interface AiToolSpec {
  /** Registry tool name, e.g. "repo_up". */
  name: string;
  /** The contract pathKey the tool runs, e.g. "repo up". */
  command: string;
  /** The tool may start a machine job, so it takes the `background` field. */
  attachWindow: boolean;
  /** JSON Schema of the tool arguments; its `properties` are the only fields a call may carry. */
  inputSchema: Record<string, unknown>;
}
