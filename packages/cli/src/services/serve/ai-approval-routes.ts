/**
 * The approval-panel routes of the executor's AI surface: the autonomy mode, the answer to a held
 * command, the list of approved commands and standing allowances, and an allowance revoke.
 * ai-routes.ts registers them with the helpers every AI route shares.
 */

import { encodeRelayResult, RELAY_RESULT_HEADER } from '@rediacc/shared/ai/sealed-relay';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { Context, Hono } from 'hono';
import type { z } from 'zod';
import { auditModeChange, auditRefusal } from '../ai/approval-audit.js';
import type { AiAllowance } from '../ai/autonomy.js';
import { disabledModesFor, judgeApproval, recordApproval, recordRefusal } from './ai-approval.js';
import { AI_FIELD_NOT_ATTESTED } from './ai-request-schemas.js';
import {
  AI_MODE_DISABLED,
  type AiRouteDeps,
  AllowanceRevokeRequestSchema,
  type ApprovalRequest,
  ApprovalRequestSchema,
  ApprovalsListRequestSchema,
  ModeRequestSchema,
} from './ai-route-types.js';
import type { TaskRoutes } from './ai-task-routes.js';
import type { ServeDeps } from './deps.js';
import type { JobRouteHelpers } from './job-routes.js';
import type { SessionPrincipal } from './sessions.js';

/** Route paths of the approval panel; AI_ROUTES spreads them. */
export const AI_APPROVAL_ROUTES = {
  mode: '/v1/ai/mode',
  approval: '/v1/ai/approval',
  approvals: '/v1/ai/approvals',
  allowanceRevoke: '/v1/ai/allowances/revoke',
} as const;

/** The code of a revoke naming no allowance of the conversation. */
export const AI_ALLOWANCE_UNKNOWN = 'AI_ALLOWANCE_UNKNOWN';

/** What ai-routes.ts lends these routes. */
export interface ApprovalRouteContext {
  deps: ServeDeps;
  helpers: JobRouteHelpers;
  ai: AiRouteDeps;
  /** Authenticate, parse and open the config of the request's session. */
  admit: <T>(
    c: Context,
    schema: z.ZodType<T>
  ) => Promise<{ principal: SessionPrincipal; body: T; config: RdcConfig }>;
  refusal: (c: Context, error: unknown) => Response;
  tasks: Pick<TaskRoutes, 'answer'>;
}

/** The refusal of a step-up method named by a caller other than the account's own leg. */
const STEP_UP_NOT_ATTESTED = {
  error: 'Only the account server sets stepUpMethod; approve through the account',
  code: AI_FIELD_NOT_ATTESTED,
};

/**
 * Whether the approval's step-up method may be believed. It names the passkey tap the account ran
 * before forwarding, so only the account's own leg (`proxy:attest`, auth.ts) may name one: a
 * member's own `proxy:exec` token calling here directly would otherwise approve a destructive or
 * grand command with no tap at all. A null method claims nothing and is judged as usual.
 */
function stepUpTrusted(principal: SessionPrincipal, body: ApprovalRequest): boolean {
  return body.stepUpMethod === null || principal.attested === true;
}

export function registerApprovalRoutes(app: Hono, ctx: ApprovalRouteContext): void {
  const { deps, helpers, ai, admit, refusal, tasks } = ctx;
  app.post(AI_APPROVAL_ROUTES.mode, async (c) => {
    try {
      const { principal, body, config } = await admit(c, ModeRequestSchema);
      const disabled = disabledModesFor(config, principal);
      if ((disabled as readonly string[]).includes(body.mode)) {
        await auditRefusal(deps.audit, { principal, destructive: false });
        return c.json(
          {
            error: `The ${body.mode} mode is disabled by your organization's policy (aiModesDisabled).`,
            code: AI_MODE_DISABLED,
            disabled,
          },
          403
        );
      }
      const previous = ai.modes.get(principal, body.conversationId);
      ai.modes.set(principal, body.conversationId, body.mode);
      if (previous !== body.mode) {
        try {
          await auditModeChange(deps.audit, { principal, destructive: false, mode: body.mode });
        } catch (error) {
          // No record, no change: the mode goes back to what the audit trail still says.
          ai.modes.set(principal, body.conversationId, previous);
          throw error;
        }
      }
      return c.json({ conversationId: body.conversationId, mode: body.mode });
    } catch (error) {
      return refusal(c, error);
    }
  });

  /**
   * Record one approval (`ai.modes.recordApproved`) and mint the "don't ask" it carries when the command's card
   * offers one: for a copy, on what can be undone, unless the organization disabled it.
   */
  function recordApproved(
    principal: SessionPrincipal,
    body: ApprovalRequest,
    judged: { dontAskFor: string | undefined; repo: string | null },
    remember: ApprovalRequest['remember']
  ): AiAllowance | undefined {
    if (body.decision !== 'approve') return undefined;
    const { pathKey } = body.command;
    const { repo } = judged;
    // Only what the card offered: this copy, and never where every run has to ask.
    const offered = judged.dontAskFor;
    const allowance =
      remember && offered !== undefined && remember.repos[0] === offered
        ? ai.modes.allow(principal, body.conversationId, { repo: offered, hours: remember.hours })
        : undefined;
    ai.modes.recordApproved(principal, body.conversationId, {
      toolCallId: body.toolCallId,
      pathKey,
      repo,
      ...(allowance ? { allowanceId: allowance.id } : {}),
    });
    return allowance;
  }

  /**
   * The verdict of an answered approval. The account keeps a minted allowance with the conversation
   * and hands it to every later turn; a sealed answer is opaque to it, so the allowance also travels
   * clear beside it in X-Exec-Relay-Result.
   */
  function approvalAnswer(
    c: Context,
    body: z.infer<typeof ApprovalRequestSchema>,
    allowance: ReturnType<typeof recordApproved>
  ): Response {
    return c.json(
      {
        conversationId: body.conversationId,
        toolCallId: body.toolCallId,
        decision: body.decision,
        stepUpMethod: body.stepUpMethod,
        ...(allowance ? { allowance } : {}),
      },
      200,
      {
        'Cache-Control': 'no-store',
        ...(allowance ? { [RELAY_RESULT_HEADER]: encodeRelayResult({ allowance }) } : {}),
      }
    );
  }

  app.post(AI_APPROVAL_ROUTES.approval, async (c) => {
    try {
      const { principal, body, config } = await admit(c, ApprovalRequestSchema);
      if (!stepUpTrusted(principal, body)) return c.json(STEP_UP_NOT_ATTESTED, 403);
      const judged = await judgeApproval(body, helpers.requestScopedConfig(config));
      if ('refusal' in judged) {
        await recordRefusal(deps.audit, principal, body, judged.refusal);
        return c.json(judged.refusal, 403);
      }
      const { grand, destructive } = judged;

      const { remember, typedName: _, ...answer } = body;
      const verdict = await ai.approvals.submit({ ...answer, principal, destructive, grand });
      if (!verdict.ok) {
        return c.json({ error: verdict.message, code: verdict.code }, verdict.status);
      }
      await recordApproval(deps.audit, ai.approvals, principal, body, judged);
      const disabled = disabledModesFor(config, principal).includes('skip');
      const allowance = recordApproved(principal, body, judged, disabled ? undefined : remember);
      await tasks.answer(principal, body);
      return approvalAnswer(c, body, allowance);
    } catch (error) {
      return refusal(c, error);
    }
  });

  /** The panel's list of one conversation's approved commands and standing allowances. */
  app.post(AI_APPROVAL_ROUTES.approvals, async (c) => {
    try {
      const { principal, body } = await admit(c, ApprovalsListRequestSchema);
      return c.json(ai.modes.approvals(principal, body.conversationId), 200, {
        'Cache-Control': 'no-store',
      });
    } catch (error) {
      return refusal(c, error);
    }
  });

  /** Revoke one allowance from the panel; the next call it covered is held again. */
  app.post(AI_APPROVAL_ROUTES.allowanceRevoke, async (c) => {
    try {
      const { principal, body } = await admit(c, AllowanceRevokeRequestSchema);
      if (!ai.modes.revoke(principal, body.conversationId, body.allowanceId)) {
        return c.json(
          { error: 'No such allowance in this conversation.', code: AI_ALLOWANCE_UNKNOWN },
          404
        );
      }
      return c.json(ai.modes.approvals(principal, body.conversationId), 200, {
        'Cache-Control': 'no-store',
      });
    } catch (error) {
      return refusal(c, error);
    }
  });
}
