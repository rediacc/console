import { beforeEach, describe, expect, it, vi } from 'vitest';

const { setExitCode, report, warn } = vi.hoisted(() => ({
  setExitCode: vi.fn(),
  report: vi.fn(),
  warn: vi.fn(),
}));

vi.mock('../../services/core/request-context.js', () => ({ setExitCode }));
vi.mock('../../services/core/output.js', () => ({
  outputService: { report, warn },
}));
vi.mock('../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../services/account/license-batch.js', () => ({
  UNTRACKED_REPO_ERROR: 'Repository exists on target machine but is not tracked in local config',
}));

import { renderRepoBatchRefreshSummary } from '../subscription-output.js';

const UNTRACKED = 'Repository exists on target machine but is not tracked in local config';

function summary(over: Record<string, unknown>) {
  return {
    scanned: 0,
    issued: 0,
    refreshed: 0,
    unchanged: 0,
    failed: 0,
    valid: 0,
    invalidSignatureDetected: 0,
    failures: [],
    recoveryFailureMode: null,
    ...over,
  } as Parameters<typeof renderRepoBatchRefreshSummary>[0];
}

describe('plan refresh -m exit code', () => {
  beforeEach(() => vi.clearAllMocks());

  it('exits 0 when every tracked repo succeeds', () => {
    renderRepoBatchRefreshSummary(summary({ scanned: 3, issued: 1, refreshed: 1, unchanged: 1 }));
    expect(setExitCode).not.toHaveBeenCalled();
  });

  it('exits non-zero when every repo fails', () => {
    const failures = ['a', 'b'].map((g) => ({ repositoryGuid: g, error: 'server said no' }));
    renderRepoBatchRefreshSummary(summary({ scanned: 2, failed: 2, failures }));
    expect(setExitCode).toHaveBeenCalledWith(1);
  });

  it('exits non-zero when one repo fails among successes', () => {
    renderRepoBatchRefreshSummary(
      summary({
        scanned: 3,
        issued: 2,
        failed: 1,
        failures: [{ repositoryGuid: 'c', error: 'boom' }],
      })
    );
    expect(setExitCode).toHaveBeenCalledWith(1);
  });

  it('skips untracked repos with a reason and does not fail the run for them', () => {
    const failures = ['u1', 'u2'].map((g) => ({ repositoryGuid: g, error: UNTRACKED }));
    renderRepoBatchRefreshSummary(summary({ scanned: 2, failed: 2, failures }));
    expect(setExitCode).not.toHaveBeenCalled();
    const line = report.mock.calls.map((c) => String(c[0])).join('\n');
    expect(line).toContain('failed 0');
    expect(line).toContain('skipped 2');
  });

  it('still fails when an untracked repo sits beside a failed tracked one', () => {
    renderRepoBatchRefreshSummary(
      summary({
        scanned: 2,
        failed: 2,
        failures: [
          { repositoryGuid: 'u1', error: UNTRACKED },
          { repositoryGuid: 't1', error: 'boom' },
        ],
      })
    );
    expect(setExitCode).toHaveBeenCalledWith(1);
  });
});
