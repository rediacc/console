/**
 * PLAN-free-tier-org-binding D6: the CLI explains a repository licence that belongs to another organization,
 * the transfer refusals and the shortened grace of a never-paid free licence.
 */
import { describe, expect, it } from 'vitest';
import { resolveLicenseRecoveryGuidance } from '../license-recovery-guidance.js';

const failure = (reason: string) => ({ code: 'LICENSE_REQUIRED', reason });

describe('org-binding licence refusals (D6)', () => {
  it('explains a licence bound to another organization', () => {
    const g = resolveLicenseRecoveryGuidance(failure('org_mismatch'), 'vm1');
    expect(g.errorCode).toBe('REPO_LICENSE_ORG_MISMATCH');
    expect(g.failFastMessage).toContain('another organization');
    expect(g.failFastMessage).toContain('transfer');
  });

  it('explains a transfer that needs a paid organization', () => {
    const g = resolveLicenseRecoveryGuidance(failure('transfer_unpaid'), 'vm1');
    expect(g.errorCode).toBe('REPO_LICENSE_TRANSFER_UNPAID');
    expect(g.failFastMessage).toContain('paid');
  });

  it('explains a transfer whose source organization does not match', () => {
    const g = resolveLicenseRecoveryGuidance(failure('transfer_source_mismatch'), 'vm1');
    expect(g.errorCode).toBe('REPO_LICENSE_TRANSFER_SOURCE_MISMATCH');
    expect(g.failFastMessage).toContain('bound');
  });

  it('explains a clock set back below the last time seen', () => {
    const g = resolveLicenseRecoveryGuidance(failure('clock_rollback'), 'vm1');
    expect(g.errorCode).toBe('REPO_LICENSE_CLOCK_ROLLBACK');
    expect(g.failFastMessage).toContain('clock');
  });

  it('states the shortened grace of a never-paid free licence in hours', () => {
    const g = resolveLicenseRecoveryGuidance(failure('expired_free_grace'), 'vm1');
    expect(g.errorCode).toBe('REPO_LICENSE_REFRESH_REQUIRED');
    expect(g.recoveryFailedMessage).toContain('72 hours');
    expect(g.recoveryFailedMessage).toContain('rdc plan refresh -m vm1');
  });
});
