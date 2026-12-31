/** A machine name leaves the config. The server keeps its place in the plan while the config has it under another name. */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const [CODE, OTHER] = ['a'.repeat(64), 'b'.repeat(64)];

const h = vi.hoisted(() => ({
  config: {} as { resources: { machines: object }; state: { machines: object } },
  fetch: vi.fn(),
  said: [] as string[],
}));

vi.mock('../account-client.js', () => ({ accountServerFetch: h.fetch }));
vi.mock('../subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({ kind: 'ready' }),
}));
vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));
vi.mock('../../core/output.js', () => ({
  outputService: { info: (line: string) => h.said.push(line), warn: vi.fn() },
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve(structuredClone(h.config)),
    getEffectiveConfigName: () => 'dev',
    removeMachine: (name: string) => {
      const { resources, state } = h.config;
      const without = (all: object) =>
        Object.fromEntries(Object.entries(all).filter(([one]) => one !== name));
      h.config = {
        resources: { machines: without(resources.machines) },
        state: { machines: without(state.machines) },
      };
      return Promise.resolve();
    },
  },
}));

import * as licensed from '../licensed-machines.js';

const freed = () => h.fetch.mock.calls.map(([path]) => String(path).split('/').at(-2));
const at = (ip: string, port?: number) => ({ ip, user: 'u', ...(port && { port }) });

/** The servers by name, and the code that each name was licensed under. */
function have(machines: Record<string, object>, codes: Record<string, string>): void {
  h.config = {
    resources: { machines },
    state: {
      machines: Object.fromEntries(
        Object.entries(codes).map(([name, machineCode]) => [name, { machineCode }])
      ),
    },
  };
}

beforeEach(() => {
  h.fetch.mockReset().mockResolvedValue({ machines: [] });
  h.said.length = 0;
});

describe('the place in the plan of a machine name that leaves the config', () => {
  it.each([
    ['the same address', { web: at('10.0.0.1'), again: at('10.0.0.1', 22) }, { again: CODE }],
    [
      'another address and the same code',
      { web: at('10.0.0.1'), again: at('web.example.com') },
      { web: CODE, again: CODE },
    ],
  ])('stays while another name has %s', async (_what, machines, codes) => {
    have(machines, codes);
    await licensed.removeMachineAndPlace('again');
    expect(freed()).toEqual([]);
    expect(h.said.join()).toMatch(/placeStays:.*"name":"again","others":"web"/);
    // With the last name the server leaves the plan.
    have({ web: at('10.0.0.1') }, { web: CODE });
    await licensed.removeMachineAndPlace('web');
    expect(freed()).toEqual([CODE]);
  });

  it('is free when the other name is another server at the same address', async () => {
    have({ web: at('10.0.0.1'), again: at('10.0.0.1', 2222) }, { web: OTHER, again: CODE });
    await licensed.removeMachineAndPlace('again');
    expect(freed()).toEqual([CODE]);
  });

  it('is free when the server at that address was set up anew and has another code', async () => {
    have({ web: at('10.0.0.1'), again: at('10.0.0.1') }, { web: OTHER, again: CODE });
    expect(await licensed.removalNoteFor('again')).toContain('placeNote');
    await licensed.removeMachineAndPlace('again');
    expect(freed()).toEqual([CODE]);
  });

  it('is free under every name when the server itself is gone', async () => {
    have({ web: at('10.0.0.1'), again: at('10.0.0.1') }, { web: CODE, again: CODE });
    await licensed.removeMachineAndPlace('again', CODE);
    expect(freed()).toEqual([CODE]);
  });

  it('the question before it says the same', async () => {
    have({ web: at('10.0.0.1'), again: at('10.0.0.1') }, { again: CODE });
    expect(await licensed.removalNoteFor('again')).toContain('placeStays');
    have({ web: at('10.0.0.1'), again: at('10.0.0.2') }, { again: CODE });
    expect(await licensed.removalNoteFor('again')).toContain('placeNote');
  });
});
