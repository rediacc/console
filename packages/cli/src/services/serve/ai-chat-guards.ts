/**
 * Two guards of the chat routes (ai-routes.ts), split out with no change: the Auto-mode judge's verdict on one call
 * the policy allowed, audited with its mode fallback, and the audited `renet job cancel` of a job an aborted chat
 * started.
 */

import { getCommand } from '@rediacc/shared/cli-contract';
import { auditJudgment, auditModeChange } from '../ai/approval-audit.js';
import {
  buildJudgeInput,
  type createJudgeTally,
  type JudgeInput,
  type JudgeVerdict,
  judgeInAutoMode,
} from '../ai/judge.js';
import type { AiGateCall } from '../ai/tools.js';
import type { FenceRedactor } from '../ai/untrusted.js';
import { outputService } from '../core/output.js';
import type { AgentGrantHandle } from './agent-grant-session.js';
import { messagesOf } from './ai-chat-history.js';
import { judgeArgvOf, type StartedJob, toolRequestId } from './ai-chat-tools.js';
import type { ChatRequest } from './ai-request-schemas.js';
import type { AiRouteDeps } from './ai-route-types.js';
import type { ExecutorAuditEvent, ServeDeps } from './deps.js';
import { cancelOnMachine, type JobRouteHelpers } from './job-routes.js';
import type { SessionPrincipal } from './sessions.js';

/** What the judge of one call needs from the routes: the audit, the mode store, the tally and the judge itself. */
export interface JudgeContext {
  deps: Pick<ServeDeps, 'audit'>;
  ai: Pick<AiRouteDeps, 'modes'>;
  tally: ReturnType<typeof createJudgeTally>;
  judge: (input: JudgeInput) => Promise<JudgeVerdict>;
  /** The session's redactor, which the history the judge reads passes (ai-chat-history.ts). */
  redactor: FenceRedactor;
}

/** What the cancel of one job needs from the routes. */
export interface CancelContext {
  deps: Pick<ServeDeps, 'audit' | 'authorize'>;
  helpers: Pick<JobRouteHelpers, 'withRequestConfig' | 'requestScopedConfig'>;
  ai: Pick<AiRouteDeps, 'chat'>;
}

/** The Auto-mode judge's verdict on one call the policy allowed; true for an allow. */
export async function judgedCall(
  ctx: JudgeContext,
  principal: SessionPrincipal,
  body: ChatRequest,
  call: AiGateCall
): Promise<boolean> {
  const { deps, ai } = ctx;
  const input = buildJudgeInput(messagesOf(body, ctx.redactor), {
    pathKey: call.command.pathKey,
    argv: judgeArgvOf(call.command),
    target: {
      ...(call.target.machine ? { machine: call.target.machine } : {}),
      ...(call.target.repo ? { repo: call.target.repo } : {}),
    },
    severity: call.entry.severity,
    decision: { allowed: true },
  });
  const judgment = await judgeInAutoMode({
    conversationId: `${principal.orgId}\u0000${principal.userId}\u0000${body.conversationId}`,
    input,
    judge: ctx.judge,
    tally: ctx.tally,
    setAskMode: () => ai.modes.set(principal, body.conversationId, 'ask'),
  });
  const requestId = toolRequestId(body.conversationId, call.toolCallId);
  try {
    await auditJudgment(deps.audit, { principal, requestId, call, judgment });
  } catch (error) {
    // The judge already fell back to Ask, so the mode record is shipped on its own: the call still fails, the mode change is not left unrecorded.
    if (judgment.fallback) {
      await auditModeChange(deps.audit, {
        principal,
        requestId,
        destructive: call.entry.severity === 'destructive',
        mode: 'ask',
      }).catch((modeError: unknown) => {
        // Both records are lost and the mode is already Ask in memory: the judge failure is what the call answers, so the second loss is warned instead of dropped.
        const why = modeError instanceof Error ? modeError.message : String(modeError);
        outputService.warn(
          `AI judge fell back to Ask in conversation ${body.conversationId}, and the mode record could not be delivered: ${why}`
        );
      });
    }
    throw error;
  }
  // The hold itself says only that the judge did not allow the call, so the missing verdict is warned here.
  if (judgment.verdict.undecided) {
    outputService.warn(`AI judge on "rdc ${call.command.pathKey}": ${judgment.verdict.reason}`);
  }
  return judgment.verdict.verdict === 'allow';
}

/**
 * `renet job cancel` of one job an aborted chat started, as the cancel route runs it: authorized
 * for the session's principal, recorded as `started` before it runs (and skipped when that record
 * cannot be delivered), then recorded with its outcome.
 */
export async function cancelChatJob(
  ctx: CancelContext,
  handle: AgentGrantHandle,
  job: StartedJob
): Promise<void> {
  const { deps, helpers, ai } = ctx;
  const { principal, config, overrides } = handle;
  const commandPath = 'job cancel';
  deps.authorize({
    principal,
    commandPath,
    params: {},
    config,
    machineName: job.machine,
    agentGrant: overrides,
  });
  const startedAt = Date.now();
  const event = (success: boolean, outcome?: 'started'): ExecutorAuditEvent => ({
    principal,
    commandPath,
    machineName: job.machine,
    params: { id: job.jobId },
    success,
    exitCode: success ? 0 : 1,
    durationMs: outcome ? 0 : Date.now() - startedAt,
    destructive: getCommand(commandPath)?.destructive ?? true,
    ...(outcome ? { outcome } : {}),
  });
  await deps.audit?.(event(true, 'started'));
  const cancel = ai.chat?.cancelJob ?? cancelOnMachine;
  const ok = await helpers
    .withRequestConfig(helpers.requestScopedConfig(config), () => cancel(job.machine, job.jobId))
    .then(
      () => true,
      () => false
    );
  await deps.audit?.(event(ok));
}
