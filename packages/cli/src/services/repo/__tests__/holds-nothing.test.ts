/**
 * Only a datastore that is mounted and has nothing in use counts as empty. The answers are those of renet's `list all`, whose
 * section `repositories` is empty as well while nothing is mounted at the path.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  answer: {} as Record<string, unknown>,
  asked: [] as unknown[],
}));

vi.mock('../../config/config-resources.js', () => ({
  configService: { getLocalConfig: () => Promise.resolve({ machines: { m1: { ip: '1.2.3.4' } } }) },
}));
vi.mock('../../executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: ({ commandKind }: { commandKind: { args: unknown } }) => {
      m.asked.push(commandKind.args);
      return Promise.resolve(m.answer);
    },
  }),
}));

const { holdsNothing } = await import('../orphan-repos.js');
const PATH = '/mnt/usb';
const APP = { guid: '11111111-1111-4111-8111-111111111111', kubernetes: false };
const says = (section: object) => {
  const stdout = JSON.stringify({ repositories: null, ...section });
  m.answer = { success: true, exitCode: 0, stdout };
};
const all = (repositories: object[], error?: string) =>
  says({ all_repositories: { repositories, ...(error && { error }) } });

beforeEach(() => void (m.asked = []));

describe('a datastore holds nothing', () => {
  it('when it is mounted and no repository is there', async () => {
    all([]);
    await expect(holdsNothing('m1', PATH)).resolves.toBe(true);
    expect(m.asked).toEqual([{ datastore: PATH, sections: 'all-repositories' }]);
  });

  it('also with a deleted app that is kept there', async () => {
    all([{ ...APP, deleted: true }]);
    await expect(holdsNothing('m1', PATH)).resolves.toBe(true);
  });

  it.each([
    ['an app', APP],
    ['an app of a cluster', { ...APP, kubernetes: true }],
  ])('not with %s', async (_what, one) => {
    all([{ ...APP, deleted: true }, one]);
    await expect(holdsNothing('m1', PATH)).resolves.toBe(false);
  });

  it('and nobody says so of one that is not mounted', async () => {
    all([], `${PATH}: no datastore is mounted there`);
    await expect(holdsNothing('m1', PATH)).rejects.toThrow('no datastore is mounted there');
  });

  it('nor for a renet that does not know the section, or a machine that is silent', async () => {
    says({});
    await expect(holdsNothing('m1', PATH)).rejects.toThrow(PATH);
    m.answer = { success: false, exitCode: 255, error: 'ssh: no route to host' };
    await expect(holdsNothing('m1', PATH)).rejects.toThrow('no route to host');
  });
});
