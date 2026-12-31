/** `machine health` on the machine that a cut move has sent a copy to: the app by its name, and the two ways on. */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const APP = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const FORK = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';

const h = vi.hoisted(() => ({
  live: [] as { name: string; config: object }[],
  deleted: [] as object[],
  covered: undefined as string[] | undefined,
  unreadable: false,
  ai: false,
  person: true,
}));

vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    listRepositories: () =>
      h.unreadable ? Promise.reject(new Error('locked')) : Promise.resolve(h.live),
    listArchivedRepositories: () => Promise.resolve(h.deleted),
    getCurrent: () => Promise.resolve(undefined),
  },
}));
vi.mock('../../../services/core/outside-names.js', async (original) => ({
  ...(await original<object>()),
  coverage: () => (guid: string) => h.covered?.includes(guid) ?? true,
}));
vi.mock('../../../utils/ai-asking.js', () => ({ isAiAsking: () => h.ai }));
vi.mock('../../repo-policy-lineage.js', () => ({
  isPersonAtTerminal: () => h.person && !h.ai,
}));

const { foldRepoHealthResult } = await import('../health-folds.js');
const { leftDisksFields, leftDisksLines } = await import('../left-disks.js');
const { withNamedCopies } = await import('../repo-health-read.js');

const OF_THE_MACHINE = '3 copies of moves wait here';
const waiting = (guid: string) => ({ kind: 'waiting', guid, app: guid, bytes: 1024 });

/** What `machine health` says about the disks of box2. */
async function said() {
  const stdout = JSON.stringify({
    repositories: [],
    left_disks: [waiting(APP), waiting(FORK), waiting(OTHER)],
    left_disks_text: [OF_THE_MACHINE],
  });
  const fold = await withNamedCopies(foldRepoHealthResult({ success: true, stdout }), 'box2');
  if (fold.status !== 'ok' || !fold.leftDisks) throw new Error('the disks are lost');
  return {
    lines: leftDisksLines(fold.leftDisks),
    fields: leftDisksFields(fold.leftDisks) as { left_disks: { guid: string; name?: string }[] },
  };
}

const at = (machine: string) => {
  h.live = [
    { name: 'shop:latest', config: { repositoryGuid: APP, placement: { machine } } },
    { name: 'shop:test', config: { repositoryGuid: FORK, placement: { machine } } },
  ];
};

beforeEach(() => {
  Object.assign(h, { deleted: [], covered: undefined, unreadable: false, ai: false, person: true });
  at('box1');
});

const GO_ON = 'rdc repo migrate shop --to box2';

describe('a copy that waits', () => {
  it('has the name of its app and both ways on, a fork by the move of its family', async () => {
    const { lines, fields } = await said();
    expect(lines[0]).toBe(OF_THE_MACHINE);
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain(`${APP} is the copy of "shop"`);
    expect(lines[2]).toContain(`${FORK} is the copy of "shop:test"`);
    for (const line of lines.slice(1)) {
      expect(line).toContain(`To go on with the move: ${GO_ON}.`);
      expect(line).toMatch(new RegExp(`has not left its machine: ${GO_ON} --abandon$`));
    }
    expect(fields.left_disks[1]).toEqual({
      ...{ kind: 'waiting', guid: FORK, app: FORK, bytes: 1024 },
      ...{ name: 'shop:test', go_on: GO_ON, give_up: `${GO_ON} --abandon` },
    });
  });

  it('is not to be given up once the config has the app here', async () => {
    at('box2');
    const { lines, fields } = await said();
    expect(lines[1]).toContain(GO_ON);
    expect(JSON.stringify([lines, fields])).not.toContain('--abandon');
  });

  it('of an app that this config does not have, or this connection does not cover, stays a GUID', async () => {
    h.covered = [FORK];
    const { lines, fields } = await said();
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('"shop:test"');
    expect(fields.left_disks.map(({ name }) => name)).toEqual([undefined, 'shop:test', undefined]);
  });

  it('of a deleted app can only be given up', async () => {
    h.live = [];
    h.deleted = [{ name: 'shop', tag: 'latest', repositoryGuid: APP, deletedAt: 'x' }];
    const { lines, fields } = await said();
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatch(/"shop" as deleted\..*rdc repo migrate shop --to box2 --abandon$/);
    expect(lines[1]).not.toContain('To go on');
    expect(fields.left_disks[0]).not.toHaveProperty('go_on');
  });

  it('is said to an AI too, with nothing that deletes', async () => {
    h.ai = true;
    const { lines, fields } = await said();
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain(GO_ON);
    expect(JSON.stringify([lines, fields])).not.toMatch(/delete|--abandon|remove/);
  });

  it.each(['an AI', 'a script'])(
    '%s hears what goes on with it, and not what removes it',
    async (who) => {
      Object.assign(h, { ai: who === 'an AI', person: false });
      h.live = h.live.slice(1);
      h.deleted = [{ name: 'shop', tag: 'latest', repositoryGuid: APP, deletedAt: 'x' }];
      const { lines, fields } = await said();
      expect(lines[1]).toMatch(/is the copy of "shop" .*This config has "shop" as deleted$/);
      expect(lines[2]).toMatch(new RegExp(`To go on with the move: ${GO_ON}$`));
      expect(fields.left_disks[0]).toMatchObject({ name: 'shop' });
      expect(fields.left_disks[1]).toMatchObject({ name: 'shop:test', go_on: GO_ON });
      expect(JSON.stringify([lines, fields])).not.toMatch(/give_up|--abandon/);
    }
  );

  it('keeps the line of the machine when the config cannot be read', async () => {
    h.unreadable = true;
    expect((await said()).lines).toEqual([OF_THE_MACHINE]);
  });
});
