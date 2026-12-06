import { beforeEach, describe, expect, it, vi } from 'vitest';

// `repo resize` is offline. On a mounted repo the CLI refuses up front with a STATE_MISMATCH code and the unmount command, instead of a bare renet failure.

const { mockProbe, mockGetRepository } = vi.hoisted(() => ({
  mockProbe: vi.fn(),
  mockGetRepository: vi.fn(),
}));

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));
vi.mock('../../services/repo/repo-mount-check.js', () => ({ probeRepoMounted: mockProbe }));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getRepository: mockGetRepository },
}));
vi.mock('../../utils/repo-executor.js', () => ({
  executeRepoFunction: vi.fn(),
  recordedDatastoreMount: () => Promise.resolve(undefined),
}));

const { assertRepoUnmountedForResize } = await import('../repo-extended.js');
const { PreconditionValidationError } = await import('../../utils/errors.js');

beforeEach(() => {
  vi.clearAllMocks();
  mockGetRepository.mockResolvedValue({ repositoryGuid: 'guid-1' });
});

describe('assertRepoUnmountedForResize', () => {
  it('refuses a mounted repo with STATE_MISMATCH and the unmount command', async () => {
    mockProbe.mockResolvedValue(true);
    const err = await assertRepoUnmountedForResize('shop', 'shop', 'vm1').catch((e) => e);
    expect(err).toBeInstanceOf(PreconditionValidationError);
    expect(err.code).toBe('STATE_MISMATCH');
    expect(err.next.options[0].run).toBe('rdc repo down shop --unmount');
    expect(mockProbe).toHaveBeenCalledWith('guid-1', 'vm1', {});
  });

  it('passes an unmounted repo', async () => {
    mockProbe.mockResolvedValue(false);
    await expect(assertRepoUnmountedForResize('shop', 'shop', 'vm1')).resolves.toBeUndefined();
  });

  it('passes when the probe fails, leaving renet to refuse', async () => {
    mockProbe.mockResolvedValue(undefined);
    await expect(assertRepoUnmountedForResize('shop', 'shop', 'vm1')).resolves.toBeUndefined();
  });
});
