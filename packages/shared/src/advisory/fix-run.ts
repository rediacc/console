/**
 * The fix run context (PLAN-ai-security-fixes-mobile Design G3, H3-H4): what the account hands the
 * executor with every turn of a fix conversation, beside the allowances. The page's own request
 * schema refuses the field; only the account attaches it, from its own rows:
 *
 *   - `plan` and `planHash`: the plan the conversation is working, bound by {@link planHash};
 *   - `dataLossAnswered`: the step digests whose data-loss card a team admin answered (the
 *     approver-routed claim, Design H3);
 *   - `approval`: the fix approval a team admin decided for exactly this plan hash, with the role
 *     the worker re-checked when it attested the decision (Design H4).
 *
 * The executor's holds read it (packages/cli autonomy.ts `fixHoldState`): a data-loss step clears
 * only on an answered card plus an approval, and a production change clears only on an attested
 * team-admin approval. Nothing here is read as a standing permission: an allowance, a grant or an
 * unattended window never stands in for it.
 */
import { z } from 'zod';
import { FIX_COVERAGES, fixPlanSchema } from './fix-plan.js';

const sha256HexSchema = z.string().regex(/^[0-9a-f]{64}$/);

/** The role a worker re-checked when it attested an approval (Design H5). */
export const FIX_APPROVER_ROLES = ['team_admin', 'org_admin', 'owner'] as const;
export type FixApproverRole = (typeof FIX_APPROVER_ROLES)[number];

export const fixRunApprovalSchema = z.strictObject({
  approvalId: z.string().min(1).max(128),
  planHash: sha256HexSchema,
  coverage: z.enum(FIX_COVERAGES),
  decidedBy: z.strictObject({
    userId: z.string().min(1).max(128),
    name: z.string().min(1).max(200),
    role: z.enum(FIX_APPROVER_ROLES),
  }),
  decidedAt: z.iso.datetime(),
  /** Set by the worker after it re-read the decider's role; an unattested approval clears nothing. */
  attested: z.literal(true),
});
type FixRunApproval = z.infer<typeof fixRunApprovalSchema>;

export type { FixRunApproval };

export const fixRunContextSchema = z.strictObject({
  /** The advisory case or finding the run works (`advisory_cases.id` or the `ops_findings` row). */
  caseId: z.string().min(1).max(128),
  plan: fixPlanSchema,
  planHash: sha256HexSchema,
  dataLossAnswered: z.array(sha256HexSchema).max(64),
  approval: fixRunApprovalSchema.nullable(),
});
type FixRunContext = z.infer<typeof fixRunContextSchema>;

export type { FixRunContext };
