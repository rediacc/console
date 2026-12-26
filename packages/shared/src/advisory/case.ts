/**
 * The advisory case wire contract (PLAN-ai-security-fixes-mobile AD6, Design H1, H2, H6): the one shape the account
 * server answers and the portal board reads. A case row carries the advisory's own title, severity and KEV flag, the
 * claimer as a member object (user id and display name), the pending fix approvals and the per-repo verdicts, so the board renders from one page
 * without a second request. The detail adds the advisory's summary, components, fixed versions and references.
 *
 * A pending question is not part of the contract: the model's question cards ride the sealed chat messages, so the
 * server never sees which card waits.
 */
import { z } from 'zod';
import { lazySchema } from './lazy-schema.js';
import { advisorySeveritySchema } from './schema.js';
import { STRATEGY_IDS } from './strategies.js';

export const ADVISORY_CASE_STATES = [
  'new',
  'checking',
  'not_affected',
  'affected',
  'in_progress',
  'awaiting_approval',
  'fixed',
  'skipped',
  'snoozed',
  'failed',
] as const;
export type AdvisoryCaseState = (typeof ADVISORY_CASE_STATES)[number];

/**
 * What a case is for (PLAN-fu-detection DT10): a security fix (every case before kinds existed), an upgrade or
 * maintenance. A row without a kind reads as a security fix.
 */
export const ADVISORY_CASE_KINDS = ['security_fix', 'upgrade', 'maintenance'] as const;
export type AdvisoryCaseKind = (typeof ADVISORY_CASE_KINDS)[number];

export const ADVISORY_CASE_VERDICTS = [
  'exposed',
  'vulnerable-unreachable',
  'unaffected',
  'unknown',
] as const;
export type AdvisoryCaseVerdict = (typeof ADVISORY_CASE_VERDICTS)[number];

/** A member as the board names them: the id and the display name (the account name, else the email). */
export const caseMemberSchema = lazySchema(() =>
  z.object({ userId: z.string(), name: z.string() })
);
type CaseMember = z.infer<typeof caseMemberSchema>;

export type { CaseMember };

export const caseRepoSchema = lazySchema(() =>
  z.object({
    repoRef: z.string(),
    verdict: z.enum(ADVISORY_CASE_VERDICTS),
    component: z.string().nullable(),
    version: z.string().nullable(),
    checkedAt: z.string().nullable(),
  })
);
type CaseRepo = z.infer<typeof caseRepoSchema>;

export type { CaseRepo };

export const advisoryCaseRowSchema = lazySchema(() =>
  z.object({
    id: z.string(),
    advisoryId: z.string(),
    advisoryRevision: z.number().int(),
    /** What the case is for; a row without a kind is a security fix. */
    kind: z.enum(ADVISORY_CASE_KINDS).default('security_fix'),
    /** The advisory's title; empty when the advisory row is gone. */
    title: z.string(),
    /** The advisory's severity; null when the advisory row is gone, never a guessed level. */
    severity: advisorySeveritySchema.nullable(),
    kev: z.boolean(),
    state: z.enum(ADVISORY_CASE_STATES),
    snoozeUntil: z.string().nullable(),
    claimedBy: caseMemberSchema.nullable(),
    claimExpiresAt: z.string().nullable(),
    conversationId: z.string().nullable(),
    strategy: z.enum(STRATEGY_IDS).nullable(),
    pendingApprovals: z.array(z.object({ id: z.string() })),
    repos: z.array(caseRepoSchema),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
);
type AdvisoryCaseRow = z.infer<typeof advisoryCaseRowSchema>;

export type { AdvisoryCaseRow };

export const advisoryCaseDetailSchema = lazySchema(() =>
  advisoryCaseRowSchema.extend({
    summary: z.string(),
    components: z.array(z.string()),
    fixedVersions: z.array(z.string()),
    references: z.array(z.string()),
    decidedBy: caseMemberSchema.nullable(),
    decidedAt: z.string().nullable(),
    reason: z.string().nullable(),
  })
);
type AdvisoryCaseDetail = z.infer<typeof advisoryCaseDetailSchema>;

export type { AdvisoryCaseDetail };

export const advisoryCaseListResponseSchema = lazySchema(() =>
  z.object({
    cases: z.array(advisoryCaseRowSchema),
    nextCursor: z.string().nullable(),
  })
);
export const advisoryCaseResponseSchema = lazySchema(() =>
  z.object({ case: advisoryCaseRowSchema })
);
export const advisoryCaseDetailResponseSchema = lazySchema(() =>
  z.object({ case: advisoryCaseDetailSchema })
);
export const advisoryCaseConversationResponseSchema = lazySchema(() =>
  z.object({
    case: advisoryCaseRowSchema,
    conversationId: z.string(),
    bound: z.boolean(),
    shared: z.number().int(),
    unshared: z.number().int(),
  })
);
