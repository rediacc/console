import { beforeEach, describe, expect, it, vi } from 'vitest';

const entries = vi.hoisted(() => ({ live: {} as Record<string, object> }));
const removeRepository = vi.hoisted(() => vi.fn());
const warn = vi.hoisted(() => vi.fn());

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: (key: string) => Promise.resolve(entries.live[key]),
    removeRepository,
  },
}));
vi.mock('../../services/core/output.js', () => ({ outputService: { warn } }));

const { dropRegistrationAfterFailure, removeRestoredEntry } = await import(
  '../registration-cleanup.js'
);

const MINE = { repositoryGuid: 'g-restored', restored: { from: 'g-shop', at: '2026-12-25' } };

beforeEach(() => {
  entries.live = { 'web:latest': MINE };
  removeRepository.mockReset().mockResolvedValue(undefined);
  warn.mockReset();
});

describe('the entry of a failed restore', () => {
  it('goes, under a bare name and under a tag', async () => {
    await removeRestoredEntry('web', 'g-restored');
    entries.live = { 'web:test': MINE, 'web:latest': { repositoryGuid: 'g-web' } };
    await removeRestoredEntry('web:test', 'g-restored');
    expect(removeRepository.mock.calls).toEqual([['web:latest'], ['web:test']]);
  });

  it('stays when the name is that of another app by now, which has the only disk key of its data', async () => {
    entries.live = { 'web:latest': { repositoryGuid: 'g-new' } };
    await removeRestoredEntry('web', 'g-restored');
    entries.live = {};
    await removeRestoredEntry('web', 'g-restored');
    expect(removeRepository).not.toHaveBeenCalled();
  });

  it('of a ticket without a GUID stays, since nothing says whose it is, and is named with the command', async () => {
    await removeRestoredEntry('web', undefined);
    expect(removeRepository).not.toHaveBeenCalled();
    const line = String(warn.mock.calls[0]?.[0]);
    expect(line).toContain('web:latest');
    expect(line).toContain('g-restored');
    expect(line).toContain('rdc repo delete web:latest --archive-config');
  });

  it('of a ticket without a GUID is not spoken of when nothing restored has the name', async () => {
    entries.live = { 'web:latest': { repositoryGuid: 'g-new' } };
    await removeRestoredEntry('web', undefined);
    entries.live = {};
    await removeRestoredEntry('web', undefined);
    expect(removeRepository).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('dropRegistrationAfterFailure', () => {
  it('stays quiet when it works', async () => {
    await dropRegistrationAfterFailure('web', 'g-restored');
    expect(removeRepository).toHaveBeenCalledWith('web:latest');
    expect(warn).not.toHaveBeenCalled();
  });

  it('never throws, and warns with the name and the cause when the cleanup fails', async () => {
    removeRepository.mockRejectedValue(new Error('config write refused'));
    await expect(dropRegistrationAfterFailure('web', 'g-restored')).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    const line = String(warn.mock.calls[0]?.[0]);
    expect(line).toContain('web');
    expect(line).toContain('config write refused');
  });
});
