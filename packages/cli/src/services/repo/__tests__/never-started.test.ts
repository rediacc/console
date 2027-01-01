/** What rdc says of a copy that nobody has started on this machine: only a command that goes to the right machine. */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const GUID = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const m = vi.hoisted(() => ({
  home: 'box1',
  said: [] as string[],
  person: false,
  start: false,
  asked: 0,
  started: [] as string[],
}));
vi.mock('../../../commands/repo-policy-lineage.js', () => ({ isPersonAtTerminal: () => m.person }));
vi.mock('../../../utils/prompt.js', () => ({
  askInPerson: () => Promise.resolve(++m.asked > 0 && m.start),
}));
vi.mock('../../../commands/repo-backup.js', () => ({
  postPullDeploy: (name: string, machine: string) =>
    Promise.resolve(void m.started.push(`${name} ${machine}`)),
}));
vi.mock('../../config/config-resources.js', () => {
  const config = () => ({ repositoryGuid: GUID, placement: { machine: m.home } });
  return {
    configService: {
      listRepositories: () => Promise.resolve([{ name: 'shop:latest', config: config() }]),
      getRepository: () => Promise.resolve(config()),
    },
  };
});
vi.mock('../../core/output.js', () => {
  const say = (text: string) => void m.said.push(text);
  return { outputService: { info: say, success: say, warn: say, print: vi.fn() } };
});

const { afterPush, startWayOf } = await import('../never-started.js');
const { resolveStepHandler } = await import('../../jobs/steps.js');

const step = async (
  name: 'reportPushStats' | 'reportTransfer',
  params: object,
  output = '',
  own = true
) => {
  const handler = await resolveStepHandler(name);
  await handler({ params, own, machine: 'box1', jobId: 'j1', output } as never);
  return m.said.join('\n');
};

beforeEach(
  () =>
    void Object.assign(m, {
      home: 'box1',
      said: [],
      person: false,
      start: false,
      asked: 0,
      started: [],
    })
);

describe('a copy that nobody has started here', () => {
  it('on the machine of the config its name starts it', async () => {
    expect(await startWayOf(GUID.toUpperCase(), 'box1')).toBe('To start it: rdc repo up shop');
  });

  it('on another one the config has to learn the place first: the name alone goes to the old machine', async () => {
    const way = await startWayOf(GUID, 'box2');
    expect(way.indexOf('reconcile --accept-observed')).toBeGreaterThan(0);
    expect(way.indexOf('rdc repo up shop')).toBeGreaterThan(way.indexOf('reconcile'));
    // `shop@box2` is refused while the config has the app on box1.
    expect(way).not.toContain('@box2');
  });

  it('without an entry it has no command', async () => {
    expect(await startWayOf('another', 'box1')).not.toContain('rdc ');
  });
});

describe('the last sentence', () => {
  it('of a push to a machine says that the copy does not start there', async () => {
    const params = { repo: 'shop', target: 'box2', format: 'table', entry: 'shop' };
    expect(await step('reportPushStats', { ...params, targetType: 'machine' })).toBe(
      await afterPush('shop', 'box2')
    );
    m.said = [];
    expect(await step('reportPushStats', { ...params, targetType: 'storage' })).toBe('');
  });

  it('of a pull says that it does not run yet, unless a start follows', async () => {
    const output = JSON.stringify({ pull_result: { repository: GUID } });
    const params = { repo: 'shop', format: 'table' };
    expect(await step('reportTransfer', params, output)).toBe('');
    expect(await step('reportTransfer', { ...params, isLeftStopped: true }, output)).toContain(
      'rdc repo up shop'
    );
  });
});

describe('a pull over an app that ran here', () => {
  const params = { repo: 'shop', format: 'table', isLeftStopped: true, entry: 'shop' };
  const pulled = (notStarted: object) =>
    JSON.stringify({ pull_result: { repository: GUID, notStarted } });
  const RAN = pulled({ command: `rdc repo up ${GUID}`, autostart: true, ranHere: true });

  it('says that no boot starts it, with its name and not its GUID', async () => {
    const said = await step('reportTransfer', params, RAN);
    expect(said).toMatch(/Autostart is on for it, but no boot starts it.*rdc repo up shop$/);
    expect(said).not.toContain(GUID);
    expect(m.asked).toBe(0);
  });

  it('without autostart it says that it ran here', async () => {
    const output = pulled({ autostart: null, ranHere: true });
    expect(await step('reportTransfer', params, output)).toContain('ran here before');
  });

  it.each([true, false])('a person is asked, and the answer counts: %s', async (start) => {
    Object.assign(m, { person: true, start });
    await step('reportTransfer', params, RAN);
    expect(m.asked).toBe(1);
    expect(m.started).toEqual(start ? ['shop box1'] : []);
  });

  it.each([
    ['one that finds the step later', params, RAN, false],
    ['a structured output', { ...params, format: 'json' }, RAN, true],
    ['a copy of an app that never ran here', params, pulled({ autostart: false }), true],
    ['an older renet', params, JSON.stringify({ pull_result: {} }), true],
    ['one that `--up` starts anyway', { ...params, isLeftStopped: false }, RAN, true],
  ])('nobody is asked: %s', async (_what, about, output, own) => {
    Object.assign(m, { person: true, start: true });
    await step('reportTransfer', about, output, own);
    expect([m.asked, m.started]).toEqual([0, []]);
  });
});
