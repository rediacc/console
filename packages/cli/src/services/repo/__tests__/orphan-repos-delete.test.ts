/**
 * deleteRepoImageByGuid, the one delete of `machine prune` and `repo admin orphan delete`: a deleted image's licence
 * is retired on the account server, so it does not stay tracked and hard-expire there (worklist #32096ded).
 */
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  fetch: vi.fn(),
  warn: vi.fn(),
  said: [] as string[],
  marks: [] as unknown[],
  tokenKind: { value: 'ready' },
}));

vi.mock('../../executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: mocks.execute }),
}));
vi.mock('../../account/account-client.js', () => ({ accountServerFetch: mocks.fetch }));
vi.mock('../../account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({ kind: mocks.tokenKind.value, token: {} }),
}));
vi.mock('../../core/output.js', () => ({
  outputService: { warn: mocks.warn, info: (text: string) => void mocks.said.push(text) },
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    setArchivedAside: (news: object[]) => Promise.resolve(void mocks.marks.push(news)),
  },
}));

import { deleteRepoImageByGuid } from '../orphan-repos.js';

const GUID = '9a8b7c6d-1111-4222-8333-444455556666';
const retirePath = `/account/api/v1/licenses/repos/${GUID}/retire`;

const refusal = (code: string) => ({
  success: false,
  exitCode: 1,
  stderr: JSON.stringify({ code, message: 'no', guid: GUID, appStopped: false }),
});

/** What renet answers to a delete with the week, and to one at once. Without the second it is a copy. */
function answer(atOnce: object, withWeek: object = refusal('is_a_copy')): void {
  mocks.execute
    .mockReset()
    .mockImplementation(({ functionName }: { functionName: string }) =>
      Promise.resolve(functionName === 'repository_delete_keep' ? withWeek : atOnce)
    );
}
const called = () => mocks.execute.mock.calls.map(([call]) => call.functionName);

describe('deleteRepoImageByGuid', () => {
  beforeEach(() => {
    mocks.said.length = 0;
    mocks.marks.length = 0;
    answer({ success: true, exitCode: 0 });
    mocks.fetch.mockReset().mockResolvedValue({ repositoryGuid: GUID, retired: true });
    mocks.warn.mockReset();
    mocks.tokenKind.value = 'ready';
  });

  it('deletes a copy at once, by GUID, only after renet has called it one, then retires that GUID', async () => {
    const result = await deleteRepoImageByGuid('m1', GUID);
    expect(result.success).toBe(true);
    expect(mocks.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: 'repository_delete',
        machineName: 'm1',
        params: { repository: GUID },
      })
    );
    expect(called()).toEqual(['repository_delete_keep', 'repository_delete']);
    expect(mocks.fetch).toHaveBeenCalledWith(retirePath, { method: 'POST' });
  });

  it('leaves an original its week: nobody is asked, and the config of another person can have its key', async () => {
    const until = '2027-01-01T20:15:00Z';
    const datastore = WK_DATASTORE_PATH;
    const kept = { guid: GUID, until, earliestEnd: until, datastore };
    answer({ success: true }, { success: true, exitCode: 0, stdout: JSON.stringify(kept) });
    expect(await deleteRepoImageByGuid('m1', GUID)).toMatchObject({ keptUntil: until });
    expect(mocks.said).toEqual([expect.stringContaining(`setAside:{"guid":"${GUID}"`)]);
    expect(called()).toEqual(['repository_delete_keep']);
    // An old record of it in this config would else expire while the disk lies there.
    expect(mocks.marks).toEqual([
      [
        {
          guid: GUID,
          machine: 'm1',
          aside: { asideUntil: until, asideOn: 'm1', asideIn: datastore },
        },
      ],
    ]);
  });

  it('deletes nothing on a machine whose renet does not know the week', async () => {
    const error = 'unknown function: repository_delete_keep (no command builder registered)';
    answer({ success: true }, { success: false, exitCode: 1, error });
    await expect(deleteRepoImageByGuid('m1', GUID)).rejects.toThrow('weekUnknown');
    expect(mocks.execute).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('a week without a readable end is a failure that names the list, and retires nothing', async () => {
    answer({ success: true }, { success: true, exitCode: 0, stdout: '{"until":"soon"}' });
    const result = await deleteRepoImageByGuid('m1', GUID);
    expect(result).toMatchObject({ success: false, exitCode: 1 });
    expect(result.error).toContain('prune.keepNotKnown');
    expect(called()).toEqual(['repository_delete_keep', 'repository_deleted_list']);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.marks).toEqual([]);
  });

  it.each([
    ['has the disk', false, true],
    ['says that the app is in its place', true, false],
  ])(
    'without a readable end the list of the machine decides: it %s',
    async (_what, lives, success) => {
      const until = '2027-01-01T20:15:00Z';
      const entry = { guid: GUID, until, earliestEnd: until, datastore: WK_DATASTORE_PATH };
      const list = { deleted: [entry], error: null, lives };
      answer(
        { success: true, exitCode: 0, stdout: JSON.stringify(list) },
        { success: true, exitCode: 0 }
      );
      const result = await deleteRepoImageByGuid('m1', GUID);
      expect(result.success).toBe(success);
      expect(result.keptUntil).toBe(success ? until : undefined);
      expect(mocks.fetch).toHaveBeenCalledTimes(success ? 1 : 0);
    }
  );

  it('any other refusal deletes nothing', async () => {
    answer({ success: true }, refusal('busy'));
    expect(await deleteRepoImageByGuid('m1', GUID)).toMatchObject({ success: false });
    expect(called()).toEqual(['repository_delete_keep']);
  });

  it('retires nothing when the delete failed: the image, and its licence, are still there', async () => {
    answer({ success: false, exitCode: 1, error: 'busy' });
    const result = await deleteRepoImageByGuid('m1', GUID);
    expect(result.success).toBe(false);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('keeps the delete a success and warns by GUID when the account server refuses the retire', async () => {
    mocks.fetch.mockRejectedValue(new Error('503 unavailable'));
    const result = await deleteRepoImageByGuid('m1', GUID);
    expect(result.success).toBe(true);
    expect(mocks.warn).toHaveBeenCalledTimes(1);
    expect(String(mocks.warn.mock.calls[0][0])).toContain('licenseRetireFailed');
    expect(String(mocks.warn.mock.calls[0][0])).toContain(GUID);
    expect(String(mocks.warn.mock.calls[0][0])).toContain('503 unavailable');
  });

  it('posts nothing without an account token (control)', async () => {
    mocks.tokenKind.value = 'missing';
    await deleteRepoImageByGuid('m1', GUID);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
