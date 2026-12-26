import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ warn: vi.fn(), info: vi.fn(), listRepositories: vi.fn() }));
vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, vars: Record<string, string>) =>
    `${key.split('.').at(-1)} ${Object.values(vars).join(' ')}`,
}));
vi.mock('../../core/output.js', () => ({ outputService: { warn: m.warn, info: m.info } }));
vi.mock('../../config/config-resources.js', () => ({
  configService: { listRepositories: m.listRepositories },
}));

const { sealForksAfterUpload } = await import('../seal-forks.js');

const run = async (answer: object | Error) => {
  const exec = vi.fn(() =>
    answer instanceof Error ? Promise.reject(answer) : Promise.resolve(JSON.stringify(answer))
  );
  await sealForksAfterUpload({ exec } as never, '/r', 'm1');
  return exec.mock.calls.map((call) => String((call as unknown[])[0]));
};

beforeEach(() => {
  vi.clearAllMocks();
  m.listRepositories.mockResolvedValue([
    { name: 'shop:latest', config: { repositoryGuid: 'g' } },
    { name: 'shop:test', config: { repositoryGuid: 'f', grandGuid: 'g', parentGuid: 'g' } },
    { name: 'shop:old', config: { repositoryGuid: 'r', grandGuid: 'g', tag: 'old' } },
    { name: 'back:latest', config: { repositoryGuid: 'a', grandGuid: 'g', tag: 'latest' } },
  ]);
});

describe('after a new renet is on the machine', () => {
  it('names the forks repo fork made and the restored apps, and nothing it is not sure of', async () => {
    const [command] = await run({ sealed: [], failed: {}, unproven: [] });
    expect(command).toContain('repository policy forks');
    expect(command.match(/--fork/g)).toHaveLength(1);
    expect(command).toContain('f:g');
    expect(command.match(/--original \S+/g)).toEqual(["--original 'a'"]);
    expect(m.warn).not.toHaveBeenCalled();
  });

  it('says what was sealed, what was not, and what nobody can prove', async () => {
    await run({ sealed: ['f'], failed: { g: 'boom' }, unproven: [{ guid: 'r', grand: 'g' }] });
    expect(m.info.mock.calls).toEqual([['forksSealed shop:test']]);
    expect(m.warn.mock.calls).toEqual([
      ['forkNotSealed shop:latest boom'],
      ['unprovenUnchanged shop:old shop:latest'],
    ]);
  });

  it('names a fork that nobody ruled on, once, and one that the machine knows for an app', async () => {
    await run({
      sealed: ['f'],
      failed: {},
      unproven: [],
      unruled: [
        { guid: 'f', grand: 'g', open: false },
        { guid: 'o', grand: 'g', open: true },
        { guid: 's', grand: 'g', open: false },
        { guid: 'c', grand: 'g', open: true, old_copy: true },
      ],
      serving: [{ guid: 'c', grand: 'f', since: 'S' }],
      contradicting: [{ guid: 'r', grand: 'g' }],
    });
    expect(m.info.mock.calls).toEqual([
      ['forksSealed shop:test'],
      ['unruledOpen o shop:latest'],
      ['unruledSealed s shop:latest'],
    ]);
    expect(m.warn.mock.calls).toEqual([
      ['lineageContradicted shop:old'],
      ['unruledOldCopy c shop:latest'],
      ['oldCopyServes shop:test c S'],
    ]);
  });

  it('warns and goes on when the machine cannot answer', async () => {
    await run(new Error('no such command'));
    expect(m.warn.mock.calls).toEqual([['forksNotChecked m1 no such command']]);
  });
});
