/** A stop of an app that a cut move had left down, when the machine could not write the order beside the move. Its disk was full. */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const APP = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const GO_ON = 'rdc repo migrate shop --to box2';

const h = vi.hoisted(() => ({
  place: 'box1',
  covered: true,
  ai: false,
  limited: false,
  warned: [] as string[],
  printed: [] as Record<string, unknown>[],
}));

vi.mock('../../services/config/config-resources.js', () => {
  const all = () => [
    { name: 'shop', config: { repositoryGuid: APP, placement: { machine: h.place } } },
  ];
  return {
    configService: {
      getCurrent: () =>
        Promise.resolve({ resources: { repositories: {}, machines: { box1: {}, box2: {} } } }),
      getRepositoryGuidMap: () => Promise.resolve({ [APP]: 'shop' }),
      listRepositories: () => Promise.resolve(all()),
    },
  };
});
vi.mock('../../services/core/outside-names.js', async (original) => ({
  ...(await original<object>()),
  coverage: () => () => h.covered,
}));
vi.mock('../../utils/ai-asking.js', async (original) => ({
  ...(await original<object>()),
  isAiAsking: () => h.ai,
}));
vi.mock('../../services/core/request-context.js', async (original) => ({
  ...(await original<object>()),
  areNamesHidden: () => h.limited,
}));
vi.mock('../../services/core/output.js', async (original) => ({
  ...(await original<object>()),
  outputService: {
    print: (record: Record<string, unknown>) => void h.printed.push(record),
    warn: (line: string) => void h.warned.push(line),
    ...{ info: vi.fn(), success: vi.fn(), error: vi.fn() },
  },
}));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  getOutputFormat: () => 'json',
}));

import { readOrderNotNoted, warnOfOrderNotNoted } from '../repo-down-said.js';
import { reportDownAll } from '../repo-up-all-result.js';

const lost = (kept: boolean) => ({
  cut: {
    ...{ guid: APP, name: 'shop:latest', datastore: '/mnt/data', networkId: 2880, to: 'box2' },
    ...{ family: [{ guid: APP, name: 'shop:latest' }], since: null, byOrder: false },
    ...{ fact: 'a fact', start: `rdc repo up ${APP}`, goOn: GO_ON, text: 'a text' },
  },
  ...{ kept, error: 'no space left on device', text: 'the words of the machine' },
});
const line = (kept: boolean) =>
  `Stopping...\n${JSON.stringify({ order_not_noted: lost(kept) })}\n{"down_result":{"autostart":false}}\n`;

beforeEach(() => {
  Object.assign(h, { place: 'box1', covered: true, warned: [], printed: [] });
  Object.assign(h, { ai: false, limited: false });
});

describe('an order that the machine could not write down', () => {
  it('is said by the stop: nothing starts the app, nothing names it, and both ways on', async () => {
    const said = await warnOfOrderNotNoted(readOrderNotNoted(line(false)), 'box1');
    expect(h.warned).toEqual([
      expect.stringMatching(
        /^"shop" is stopped.*to box2: no space left on device\. No later attempt.*does not name it any more either\. Go on with the move: rdc repo migrate shop --to box2\. Only if "box2" does not come back, start it here: rdc repo up shop(@box1)?$/
      ),
    ]);
    expect(said.orderNotNoted?.text).toBe(h.warned[0]);
    expect(said.orderNotNoted?.commands).toEqual([
      GO_ON,
      expect.stringMatching(/^rdc repo up shop/),
    ]);
  });

  it('whose note stays: the move can start the app again', async () => {
    await warnOfOrderNotNoted(readOrderNotNoted(line(true)), 'box1');
    expect(h.warned[0]).toContain('A later attempt of the move can start it again');
    expect(h.warned[0]).not.toContain('does not name it');
  });

  it.each([
    [{ limited: true }, 'the reason is not given to this connection'],
    [{ ai: true }, 'its answer is for a person'],
    [{ ai: true, limited: true }, 'its answer is for a person'],
  ])('gives the reason of the machine to a person alone: %o', async (who, instead) => {
    Object.assign(h, who);
    const said = await warnOfOrderNotNoted(readOrderNotNoted(line(false)), 'box1');
    expect(h.warned[0]).toContain(`to box2: ${instead}. No later attempt`);
    expect(JSON.stringify(said)).not.toContain('no space left');
  });

  it('names no start when the config has the app on the other machine', async () => {
    h.place = 'box2';
    const said = await warnOfOrderNotNoted(readOrderNotNoted(line(false)), 'box1');
    expect(said.orderNotNoted?.commands).toEqual([GO_ON]);
    expect(h.warned[0]).not.toContain('repo up');
  });

  it('names no app that this connection does not cover', async () => {
    h.covered = false;
    await warnOfOrderNotNoted(readOrderNotNoted(line(false)), 'box1');
    expect(h.warned).toHaveLength(1);
    expect(h.warned[0]).not.toContain('shop');
  });

  it.each([undefined, '', '{"down_result":{"autostart":false}}', '{"order_not_noted":null}'])(
    'control: %j says nothing of it',
    async (stdout) => {
      expect(await warnOfOrderNotNoted(readOrderNotNoted(stdout), 'box1')).toEqual({});
      expect(h.warned).toEqual([]);
    }
  );

  it('is said by a stop of all as well, and stands beside the app in the answer', async () => {
    const results = [{ name: APP, status: 'skipped', order_not_noted: lost(false) }];
    const stdout = JSON.stringify({ total: 0, stopped: 0, skipped: 1, failed: 0, results });
    expect(await reportDownAll(stdout, 'box1')).toBe(true);
    expect(h.warned).toEqual([expect.stringContaining('does not name it any more either')]);
    expect(h.printed.at(-1)?.results).toEqual([
      expect.objectContaining({ status: 'skipped', orderNotNoted: expect.any(Object) }),
    ]);
  });
});
