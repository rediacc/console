import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  calls: [] as object[],
  result: {} as object | Error,
  record: undefined as object | undefined,
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: { getRepository: () => Promise.resolve(h.record) },
}));
vi.mock('../../executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (call: object) => {
      h.calls.push(call);
      return h.result instanceof Error ? Promise.reject(h.result) : Promise.resolve(h.result);
    },
  }),
}));
vi.mock('../../../utils/repo-executor.js', () => ({
  recordedDatastoreMount: () => Promise.resolve('/mnt/fast'),
}));

const { canKeepDeleted } = await import('../can-keep-deleted.js');
const example = (name: string): string =>
  readFileSync(join(import.meta.dirname, 'fixtures/deleted-week', `${name}.json`), 'utf8');
const failed = (more: object) => ({ success: false, exitCode: 1, ...more });

beforeEach(() => {
  h.calls = [];
  h.record = undefined;
  h.result = { success: true, exitCode: 0, stdout: example('delete_check') };
});

describe('canKeepDeleted', () => {
  it('asks once, about the place of the repository, and brings no renet and no job', async () => {
    expect(await canKeepDeleted('m1', 'shop')).toEqual({ ok: true });
    expect(h.calls).toEqual([
      expect.objectContaining({
        functionName: 'repository_delete_check',
        machineName: 'm1',
        datastore: '/mnt/fast',
        params: { repository: 'shop' },
        asIs: true,
        probe: true,
      }),
    ]);
  });

  it('says what this config takes it for, so that the answer is that of the delete', async () => {
    h.record = { repositoryGuid: 'f', grandGuid: 'a', parentGuid: 'a' };
    h.result = failed({ stderr: JSON.stringify(JSON.parse(example('refusal-not-as-expected'))) });
    expect(await canKeepDeleted('m1', 'shop:test')).toMatchObject({
      ok: false,
      code: 'not_as_expected',
    });
    const expected = JSON.stringify({ name: 'shop:test', lineage: 'fork', grand: 'a' });
    expect(h.calls).toMatchObject([{ params: { repository: 'shop:test', expect: expected } }]);
  });

  it.each([
    ['too old', failed({ error: 'unknown function: repository_delete_check' }), 'machine_too_old'],
    ['away', failed({ error: 'no route to host' }), 'machine_unreachable'],
    ['away with an exception', new Error('timeout'), 'machine_unreachable'],
    [
      'refusing',
      failed({ stderr: JSON.stringify(JSON.parse(example('refusal-already-aside'))) }),
      'already_aside',
    ],
    [
      'refusing with a code of a later renet',
      failed({ stderr: JSON.stringify({ ...JSON.parse(example('refusal')), code: 'later' }) }),
      'later',
    ],
  ])(
    'a machine that is %s: no, with a code and a sentence that names no delete at once',
    async (_what, result, code) => {
      h.result = result;
      const answer = await canKeepDeleted('m1', 'shop');
      expect(answer).toMatchObject({ ok: false, code });
      expect(answer).toHaveProperty('message', expect.stringMatching(/m1/));
      expect(JSON.stringify(answer)).not.toMatch(/--now|undefined|services\./);
    }
  );
});
