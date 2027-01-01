import { describe, expect, it } from 'vitest';
import {
  ADVISORY_CASE_KINDS,
  ADVISORY_CASE_STATES,
  advisoryCaseConversationResponseSchema,
  advisoryCaseDetailResponseSchema,
  advisoryCaseDetailSchema,
  advisoryCaseListResponseSchema,
  advisoryCaseResponseSchema,
  advisoryCaseRowSchema,
} from '../case.js';

const row = {
  id: 'c1',
  advisoryId: 'RDC-2026-0001',
  advisoryRevision: 1,
  kind: 'security_fix',
  title: 'OpenSSH',
  severity: 'critical',
  kev: true,
  state: 'in_progress',
  snoozeUntil: null,
  claimedBy: { userId: 'u1', name: 'Ada' },
  claimExpiresAt: null,
  conversationId: null,
  strategy: null,
  pendingApprovals: [{ id: 'a1' }],
  repos: [{ repoRef: 'web', verdict: 'unknown', component: null, version: null, checkedAt: null }],
  createdAt: '2026-11-20T00:00:00.000Z',
  updatedAt: '2026-11-21T00:00:00.000Z',
};

describe('advisory case contract', () => {
  it('accepts a board row and its detail, the claimer as a member object', () => {
    expect(advisoryCaseRowSchema.parse(row)).toEqual(row);
    const detail = {
      ...row,
      summary: 's',
      components: ['openssh'],
      fixedVersions: ['9.8'],
      references: [],
      decidedBy: null,
      decidedAt: null,
      reason: null,
    };
    expect(advisoryCaseDetailSchema.parse(detail)).toEqual(detail);
    expect(
      advisoryCaseListResponseSchema.parse({ cases: [row], nextCursor: null }).cases
    ).toHaveLength(1);
  });

  it('parses the single-case and conversation response wrappers, and refuses a drifted one', () => {
    const detail = {
      ...row,
      summary: 's',
      components: [],
      fixedVersions: [],
      references: [],
      decidedBy: null,
      decidedAt: null,
      reason: null,
    };
    expect(advisoryCaseResponseSchema.parse({ case: row }).case).toEqual(row);
    expect(advisoryCaseDetailResponseSchema.parse({ case: detail }).case).toEqual(detail);
    const conversation = {
      case: row,
      conversationId: 'conv-1',
      bound: true,
      shared: 2,
      unshared: 1,
    };
    expect(advisoryCaseConversationResponseSchema.parse(conversation)).toEqual(conversation);
    expect(
      advisoryCaseResponseSchema.safeParse({ case: { ...row, claimedBy: 'u1' } }).success
    ).toBe(false);
    expect(advisoryCaseDetailResponseSchema.safeParse({ case: row }).success).toBe(false);
    expect(
      advisoryCaseConversationResponseSchema.safeParse({ ...conversation, shared: 1.5 }).success
    ).toBe(false);
    expect(
      advisoryCaseConversationResponseSchema.safeParse({ case: row, conversationId: 'c' }).success
    ).toBe(false);
  });

  it('refuses the bare claimer id and an unknown state, so a drifted server fails here', () => {
    expect(advisoryCaseRowSchema.safeParse({ ...row, claimedBy: 'u1' }).success).toBe(false);
    expect(advisoryCaseRowSchema.safeParse({ ...row, state: 'open' }).success).toBe(false);
    expect(
      advisoryCaseRowSchema.safeParse({ ...row, advisory: { title: 't' }, title: undefined })
        .success
    ).toBe(false);
    expect(ADVISORY_CASE_STATES).toContain('awaiting_approval');
  });

  it('carries a case kind, defaults a row without one to a security fix, and refuses an unknown kind', () => {
    expect(ADVISORY_CASE_KINDS).toEqual(['security_fix', 'upgrade', 'maintenance']);
    expect(advisoryCaseRowSchema.parse({ ...row, kind: 'upgrade' }).kind).toBe('upgrade');
    const legacy: Partial<typeof row> = { ...row };
    delete legacy.kind;
    expect(advisoryCaseRowSchema.parse(legacy).kind).toBe('security_fix');
    expect(advisoryCaseRowSchema.safeParse({ ...row, kind: 'rollback' }).success).toBe(false);
  });
});
