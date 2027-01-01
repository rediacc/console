/**
 * The end-of-command line of the renet step under REDIACC_NO_PROVISION=1. It read "Renet provisioned"
 * although the provisioning was held back and the machine's renet was left as it was.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ acquire: vi.fn() }));

vi.mock('../renet-execution.js', () => ({
  acquireRemoteRenet: h.acquire,
  verifyMachineSetup: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../executor/license-recovery.js', () => ({
  ensureRepoLicenseForProvisioning: vi.fn().mockResolvedValue(undefined),
  ensureRepoLicenseForRestore: vi.fn().mockResolvedValue(undefined),
  maybeRefreshRepoLicenses: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../backup/backup-store-universe.js', () => ({
  assertBackupStoreUniverse: vi.fn().mockResolvedValue(undefined),
}));

const { provisionAndVerify } = await import('../../executor/local-executor-provision.js');
const { buildTimingBars, getDoneLine, getDoneText, getActiveLabel, STEP_FAILED_DETAIL } =
  await import('../../../utils/timeline.js');

async function renetStep(uploaded: boolean) {
  h.acquire.mockResolvedValue({ remotePath: '/r/renet', uploaded, drift: null });
  const cliSteps: { name: string; duration_ms: number; detail?: string }[] = [];
  await provisionAndVerify(
    { renetPath: 'renet' } as never,
    { ip: '10.0.0.1' } as never,
    'key',
    { functionName: 'repository_fork', machineName: 'm1', params: {} } as never,
    {} as never,
    cliSteps,
    true
  );
  return cliSteps.filter((s) => s.name === 'renet_provision')[0];
}

const saved = process.env.REDIACC_NO_PROVISION;

beforeEach(() => {
  vi.clearAllMocks();
  process.env.REDIACC_NO_PROVISION = '1';
});

afterEach(() => {
  if (saved === undefined) delete process.env.REDIACC_NO_PROVISION;
  else process.env.REDIACC_NO_PROVISION = saved;
});

describe('the renet step of a held run', () => {
  it('takes a detail that names no outcome as plain text', () => {
    expect(getDoneText('renet_provision', 'constructor')).toBe('Renet provisioned: constructor');
    expect(getDoneText('toString', 'name')).toBe('toString: name');
    expect(getActiveLabel('toString')).toBe('toString');
    expect(getDoneText('toString', STEP_FAILED_DETAIL)).toBe('toString failed');
  });

  it('says the renet was left unchanged, never that it was provisioned', async () => {
    const step = await renetStep(false);
    expect(getDoneLine(step.name, step.detail)).toBe('Renet left unchanged');
    const bars = buildTimingBars([{ ...step, duration_ms: 1000 }], 1000);
    expect(JSON.stringify(bars)).toContain('Renet left unchanged');
    expect(JSON.stringify(bars)).not.toContain('provisioned');
  });

  it('keeps the provisioned label for a binary that was uploaded', async () => {
    const step = await renetStep(true);
    expect(getDoneLine(step.name, step.detail)).toBe('Renet provisioned');
  });
});
