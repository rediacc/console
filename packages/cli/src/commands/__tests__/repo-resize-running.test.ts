import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// `repo resize` is offline. On a mounted repo the CLI refuses up front with a STATE_MISMATCH code and the unmount command, instead of a bare renet failure.

const { mockProbe, mockGetRepository, mockExecute, mockHandleError } = vi.hoisted(() => ({
  mockProbe: vi.fn(),
  mockGetRepository: vi.fn(),
  mockExecute: vi.fn(),
  mockHandleError: vi.fn(),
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
  executeRepoFunction: mockExecute,
  recordedDatastoreMount: () => Promise.resolve(undefined),
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: () => Promise.resolve({ repoKey: 'shop', machineName: 'vm1' }),
}));
vi.mock('../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/errors.js')>()),
  handleError: mockHandleError,
}));

const { assertRepoUnmountedForResize, registerExtendedRepoCommands } = await import(
  '../repo-extended.js'
);
const { outputService } = await import('../../services/core/output.js');
const { Command } = await import('commander');
const { PreconditionValidationError } = await import('../../utils/errors.js');

beforeEach(() => {
  vi.clearAllMocks();
  mockExecute.mockResolvedValue({ success: true });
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

// Review e704539f.1: the guard must be wired into the `repo resize` action itself, not only exist as an export.
describe('repo resize action', () => {
  function program() {
    const root = new Command();
    root.exitOverride();
    const repo = root.command('repo');
    registerExtendedRepoCommands(repo, root.command('admin'));
    return root;
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stops on a mounted repo before any renet job starts', async () => {
    mockProbe.mockResolvedValue(true);
    await program().parseAsync(['repo', 'resize', 'shop', '--size', '20G'], { from: 'user' });
    expect(mockHandleError).toHaveBeenCalledTimes(1);
    expect(mockHandleError.mock.calls[0][0].code).toBe('STATE_MISMATCH');
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('runs the resize job on an unmounted repo', async () => {
    mockProbe.mockResolvedValue(false);
    await program().parseAsync(['repo', 'resize', 'shop', '--size', '20G'], { from: 'user' });
    expect(mockExecute).toHaveBeenCalledTimes(1);
    expect(mockExecute.mock.calls[0][0]).toBe('repository_resize');
  });

  it.each([
    ['done', { success: true }, ['services.neverStarted.notRunning:{"name":"shop"}']],
    ['failed', { success: false }, []],
    ['still at work', { success: true, state: 'running' }, []],
  ])('%s: says that the app does not run only when that is so', async (_how, result, said) => {
    const info = vi.spyOn(outputService, 'info').mockReturnValue(undefined);
    mockProbe.mockResolvedValue(false);
    mockExecute.mockResolvedValue(result);
    await program().parseAsync(['repo', 'resize', 'shop', '--size', '20G'], { from: 'user' });
    expect(info.mock.calls.flat()).toEqual(said);
    expect(mockHandleError).not.toHaveBeenCalled();
  });
});
