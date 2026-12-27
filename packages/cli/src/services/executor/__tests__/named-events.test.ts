import { beforeEach, expect, it, vi } from 'vitest';
import type { RenetEvent } from '../types.js';

const h = vi.hoisted(() => ({ shown: [] as unknown[], names: {} as Record<string, string> }));
vi.mock('../job-remote.js', () => ({ renderJobEvent: (event: unknown) => h.shown.push(event) }));
vi.mock('../../config/config-resources.js', () => ({
  configService: { getRepositoryGuidMap: () => Promise.resolve(h.names) },
}));

import { namedEventRenderer } from '../named-events.js';

const SHOP = '11111111-2222-4333-8444-555555555555';
const OTHER = '99999999-2222-4333-8444-555555555555';
const warning = (msg: string) => ({ type: 'log', level: 'warning', msg }) as RenetEvent;

beforeEach(() => {
  h.shown = [];
  h.names = { [SHOP]: 'shop:latest' };
});

it('a warning of the machine names the app as this config does, every time', async () => {
  (await namedEventRenderer())(warning(`Autostart is on for ${SHOP}: rdc repo up ${SHOP}`));
  expect(h.shown).toEqual([warning('Autostart is on for shop: rdc repo up shop')]);
});

it('a GUID that this config does not have stays', async () => {
  (await namedEventRenderer())(warning(`rdc repo up ${OTHER}`));
  expect(h.shown).toEqual([warning(`rdc repo up ${OTHER}`)]);
});

it('a coded refusal and what repeats it are not shown: the command says them, to a person and to an AI', async () => {
  const show = await namedEventRenderer();
  const text = `the takeover of ${SHOP} was cut off, and this is said at length so that a repetition is known. Run: sudo renet`;
  const coded = { code: 'unsettled', message: text, guid: SHOP, appStopped: false };
  show({ type: 'log', level: 'info', msg: JSON.stringify(coded) } as RenetEvent);
  show({
    type: 'log',
    level: 'error',
    msg: `Failed: exit status 1: ${text.slice(0, 90)}...`,
  } as RenetEvent);
  expect(h.shown).toEqual([]);
  show(warning('another thing'));
  expect(h.shown).toEqual([warning('another thing')]);
});

it('steps go on as they are, and the output of the machine is not shown', async () => {
  const show = await namedEventRenderer();
  const step = { type: 'step_done', name: 'mount' } as RenetEvent;
  show(step);
  show({ type: 'output', msg: '{"name":"x"}' } as RenetEvent);
  expect(h.shown).toEqual([step]);
});
