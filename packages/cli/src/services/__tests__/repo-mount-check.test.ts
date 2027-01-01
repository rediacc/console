import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockExecute } = vi.hoisted(() => ({
  mockExecute: vi.fn(),
}));

vi.mock('../executor/local-executor.js', () => ({
  localExecutorService: {
    execute: mockExecute,
  },
}));

const { notWhereExpected } = vi.hoisted(() => ({ notWhereExpected: vi.fn() }));
vi.mock('../repo/not-where-expected.js', () => ({ notWhereExpected }));

const { assertRepoMountedOnMachine } = await import('../repo/repo-mount-check.js');
const { ValidationError } = await import('../../utils/errors.js');

const REPO_NAME = 'mail';
const REPO_GUID = 'repo-guid-001';
const MACHINE = 'host-1';

function listResultStdout(repos: { name: string; mounted: boolean }[]): string {
  return JSON.stringify(repos);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('assertRepoMountedOnMachine', () => {
  it('does not throw when the repo is mounted', async () => {
    mockExecute.mockResolvedValue({
      success: true,
      exitCode: 0,
      stdout: listResultStdout([
        { name: 'other-guid', mounted: true },
        { name: REPO_GUID, mounted: true },
      ]),
    });

    await expect(
      assertRepoMountedOnMachine(REPO_NAME, REPO_GUID, MACHINE)
    ).resolves.toBeUndefined();
    expect(mockExecute).toHaveBeenCalledTimes(1);
  });

  it('throws ValidationError when the repo is present but not mounted', async () => {
    mockExecute.mockResolvedValue({
      success: true,
      exitCode: 0,
      stdout: listResultStdout([{ name: REPO_GUID, mounted: false }]),
    });

    await expect(assertRepoMountedOnMachine(REPO_NAME, REPO_GUID, MACHINE)).rejects.toBeInstanceOf(
      ValidationError
    );
  });

  it('refuses an undeployed fork and names `repo up` for that fork ref', async () => {
    // A fork's image is a reflink copy, mounted only by its first `repo up`: an upload before that would write under the unmounted path on the host disk.
    mockExecute.mockResolvedValue({
      success: true,
      exitCode: 0,
      stdout: listResultStdout([{ name: REPO_GUID, mounted: false }]),
    });

    await expect(assertRepoMountedOnMachine('mail:x', REPO_GUID, MACHINE)).rejects.toThrow(
      /rdc repo up mail:x\b/
    );
  });

  it('throws ValidationError when the repo is absent from the list', async () => {
    mockExecute.mockResolvedValue({
      success: true,
      exitCode: 0,
      stdout: listResultStdout([{ name: 'someone-else', mounted: true }]),
    });

    await expect(assertRepoMountedOnMachine(REPO_NAME, REPO_GUID, MACHINE)).rejects.toBeInstanceOf(
      ValidationError
    );
  });

  it('one that has moved away: the refusal names where it lives, and `repo up` is no advice', async () => {
    const known = new Error('the move of "mail" from "host-1" to "host-2" is not complete');
    notWhereExpected.mockResolvedValueOnce(known);
    const stdout = listResultStdout([{ name: 'someone-else', mounted: true }]);
    mockExecute.mockResolvedValue({ success: true, exitCode: 0, stdout });
    await expect(assertRepoMountedOnMachine(REPO_NAME, REPO_GUID, MACHINE)).rejects.toBe(known);
    expect(notWhereExpected).toHaveBeenCalledWith({ guid: REPO_GUID, machine: MACHINE });
  });

  it.each([true, false])(
    'one that is there (mounted: %s) costs no further call',
    async (mounted) => {
      const stdout = listResultStdout([{ name: REPO_GUID, mounted }]);
      mockExecute.mockResolvedValue({ success: true, exitCode: 0, stdout });
      await assertRepoMountedOnMachine(REPO_NAME, REPO_GUID, MACHINE).catch(() => undefined);
      expect(mockExecute).toHaveBeenCalledTimes(1);
      expect(notWhereExpected).not.toHaveBeenCalled();
    }
  );

  it('silently passes when the executor reports failure', async () => {
    mockExecute.mockResolvedValue({
      success: false,
      exitCode: 1,
      error: 'machine unreachable',
    });

    await expect(
      assertRepoMountedOnMachine(REPO_NAME, REPO_GUID, MACHINE)
    ).resolves.toBeUndefined();
  });

  it('silently passes when stdout is empty', async () => {
    mockExecute.mockResolvedValue({ success: true, exitCode: 0, stdout: '' });

    await expect(
      assertRepoMountedOnMachine(REPO_NAME, REPO_GUID, MACHINE)
    ).resolves.toBeUndefined();
  });

  it('silently passes when the parser cannot extract a JSON array', async () => {
    mockExecute.mockResolvedValue({
      success: true,
      exitCode: 0,
      stdout: 'renet warning: not even close to JSON',
    });

    await expect(
      assertRepoMountedOnMachine(REPO_NAME, REPO_GUID, MACHINE)
    ).resolves.toBeUndefined();
  });
});
