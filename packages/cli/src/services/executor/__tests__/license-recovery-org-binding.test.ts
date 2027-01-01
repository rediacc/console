/**
 * PLAN-free-tier-org-binding D6: the CLI explains a repository licence that belongs to another organization,
 * the clock-rollback refusal and the shortened grace of a never-paid free licence.
 */
import { describe, expect, it } from 'vitest';
import { resolveLicenseRecoveryGuidance } from '../license-recovery-guidance.js';

const failure = (reason: string) => ({ code: 'LICENSE_REQUIRED', reason });

describe('org-binding licence refusals (D6)', () => {
  it('explains a licence bound to another organization', () => {
    const g = resolveLicenseRecoveryGuidance(failure('org_bound'), 'vm1');
    expect(g.errorCode).toBe('REPO_LICENSE_ORG_MISMATCH');
    expect(g.failFastMessage).toContain('another organization');
    expect(g.failFastMessage).toContain('transfer');
    expect(g.guidance).toContain('paid license');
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

describe('runtime status labels for the new reasons', () => {
  it('labels org_bound and clock_rollback instead of unknown', async () => {
    const { formatRuntimeRepoLicenseStatus } = await import(
      '../../../commands/subscription-output.js'
    );
    expect(formatRuntimeRepoLicenseStatus({ status: 'org_bound', runtimeValid: false })).toBe(
      'bound to another organization'
    );
    expect(formatRuntimeRepoLicenseStatus({ status: 'clock_rollback', runtimeValid: false })).toBe(
      'clock set back'
    );
  });
});
