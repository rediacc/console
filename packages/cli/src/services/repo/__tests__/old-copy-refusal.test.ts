import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ repos: {} as Record<string, string>, unreadable: false }));

vi.mock('../../config/config-resources.js', () => ({
  configService: {
    listRepositories: () =>
      m.unreadable
        ? Promise.reject(new Error('no config'))
        : Promise.resolve(
            Object.entries(m.repos).map(([name, repositoryGuid]) => ({
              name,
              config: { repositoryGuid },
            }))
          ),
  },
}));

const { oldCopyRefusal } = await import('../old-copy-refusal.js');

const APP = 'a1111111-1111-4111-8111-111111111111';
const OLD = 'a1111111-1111-4111-8111-111111111112';
/** The sentences of renet, each GUID more than once. */
const said = (app: string, copy: string) =>
  `${app} was not started. It is ${copy}. What the promote was to bring is in ${app} only. To run it: rdc repo up ${app} --take-network-back ${copy}`;
const line = (more: object = {}) =>
  JSON.stringify({
    grand: APP,
    guid: OLD,
    code: 'old_copy_serves',
    message: said(APP, OLD),
    ...more,
  });

beforeEach(() => {
  m.unreadable = false;
  m.repos = { 'shop:latest': APP, 'shop:old': OLD };
});

describe('the refusal of a start while the old copy runs in the place of the app', () => {
  it.each(['stderr', 'stdout', 'error'])('has the names of this config (%s)', async (where) => {
    const refusal = await oldCopyRefusal({ [where]: `first\nrenet: ${line()}\nlast` });
    expect(refusal).toBe(said('shop:latest', 'shop:old'));
  });

  it('keeps the GUID of a copy that this config has no entry for', async () => {
    m.repos = { 'shop:latest': APP };
    expect(await oldCopyRefusal({ stderr: line() })).toBe(said('shop:latest', OLD));
  });

  it('keeps every GUID when no config can be read', async () => {
    m.unreadable = true;
    expect(await oldCopyRefusal({ stderr: line() })).toBe(said(APP, OLD));
  });

  it.each([
    '',
    'old_copy_serves',
    '{"code":"old_copy_serves"',
    '{"code":"old_copy_serves"}',
    line({ code: 'other', was: 'old_copy_serves' }),
  ])('leaves every other failure alone: %s', async (stderr) => {
    expect(await oldCopyRefusal({ stderr })).toBeUndefined();
  });
});
