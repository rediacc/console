/** One command of an answered form as the submit leaves it for the resume: approved with its handles, or settled. */
import type { AiFormCommandRun } from '@rediacc/shared/ai/form';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { ApprovalState } from '../ai/approvals.js';
import type { GuardCall } from '../ai/guards/pipeline.js';
import type { RequestProof } from '../core/request-context.js';

/** One command of an answered form as the resume runs it. */
export interface PlannedCommand {
  /** The masked command its grant and handles are bound to; absent when it does not run. */
  masked?: AiApprovalCommand;
  /** The handle of each secret field the user filled. */
  secrets: { field: string; handle: string }[];
  /** What the submit proved about this command: whether its secrets came sealed, and whether a person stepped up for it. */
  proof?: RequestProof;
  /** The call as it was approved, with the state of its target then; absent when none was recorded. */
  approved?: { call: GuardCall; state: ApprovalState };
  /** The outcome decided at submit: skipped, missing a value, or refused. */
  settled?: AiFormCommandRun;
  /** The person left this command out, so the ones after it go on. */
  skipped?: true;
  /** What the page and the model see of a settled command: masked, never run. */
  shown?: AiApprovalCommand;
}

/** A command that never starts, with the reason the page and the model read. */
export const settledAs = (
  outcome: 'refused' | 'not_run',
  why: string,
  shown?: AiApprovalCommand
): PlannedCommand => ({
  secrets: [],
  settled: { outcome, why },
  ...(shown ? { shown } : {}),
});
