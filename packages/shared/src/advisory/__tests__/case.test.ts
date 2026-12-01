import { describe, expect, it } from 'vitest';
import {
  ADVISORY_CASE_STATES,
  advisoryCaseDetailSchema,
  advisoryCaseListResponseSchema,
  advisoryCaseRowSchema,
} from '../case.js';

const row = {
  id: 'c1',
  advisoryId: 'RDC-2026-0001',
  advisoryRevision: 1,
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

  it('refuses the bare claimer id and an unknown state, so a drifted server fails here', () => {
    expect(advisoryCaseRowSchema.safeParse({ ...row, claimedBy: 'u1' }).success).toBe(false);
    expect(advisoryCaseRowSchema.safeParse({ ...row, state: 'open' }).success).toBe(false);
    expect(
      advisoryCaseRowSchema.safeParse({ ...row, advisory: { title: 't' }, title: undefined })
        .success
    ).toBe(false);
    expect(ADVISORY_CASE_STATES).toContain('awaiting_approval');
  });
});
