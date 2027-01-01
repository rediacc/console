/**
 * A form that makes a machine and then works on it (operator report 2026-12-28, bench eu): it was approved when that
 * machine did not exist, and its second command stopped on "the target changed", which was the form's own work. What an
 * earlier command of the same form made is expected; every other move still stops. Driven through the real routes,
 * approvals and guards; only the run of a command is a stand-in, which writes to the run's config as the command does.
 */
import { AI_ASK_FORM_TOOL as ASK_FORM } from '@rediacc/shared/ai/form';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PreparedCommand } from '../command-dispatch.js';
import type { DispatchCall } from '../mcp-call-dispatch.js';
import { SliceIntentRecorder, sliceRecorderOf } from '../sliced-config.js';
import {
  CONFIG,
  type Command,
  calls,
  conversation,
  form,
  formOf,
  says,
} from './form-conversation.js';

const ran = vi.hoisted(() => ({
  step: vi.fn<(path: string, args: unknown) => Promise<boolean>>(),
}));

// Both ends of a run are taken from the module that starts it: the command itself, and the page that saves its change.
vi.mock('../mcp-call-dispatch.js', async (original) => ({
  ...(await original<typeof import('../mcp-call-dispatch.js')>()),
  dispatcher:
    ({ handle }: DispatchCall) =>
    async ({ prepared }: { prepared: PreparedCommand }) => {
      const success = await ran.step(prepared.entry.pathKey, handle);
      const recorder = sliceRecorderOf(handle.config);
      const change = recorder?.intents();
      if (recorder && change) recorder.markSaved(2, change);
      const result = { success, exitCode: success ? 0 : 1, durationMs: 1 };
      return { result, stdout: JSON.stringify({ success }), stderr: '' };
    },
}));

afterEach(() => void ran.step.mockReset());

type Machines = NonNullable<NonNullable<RdcConfig['resources']>['machines']>;
const target = { storeId: 's', configId: 'c', teamId: null };
/** A config a run can write to, as the client seals one for each request. */
const served = () =>
  new SliceIntentRecorder(structuredClone(CONFIG), target, 1, {} as never).config;

/** Change the machines of the config the run works on. */
const change = async (args: unknown, edit: (machines: Machines) => Machines) => {
  const { config } = args as DispatchCall['handle'];
  await sliceRecorderOf(config)?.write((c) => ({
    ...c,
    resources: { ...c.resources, machines: edit(c.resources?.machines ?? {}) },
  }));
};
const adds = (args: unknown, name = 'web1') =>
  change(args, (all) => ({ ...all, [name]: { ip: '10.9.9.9', user: 'root', port: 22 } }));

const ADD = { pathKey: 'machine add', values: { name: 'web1', ip: '10.9.9.9', user: 'root' } };
const CHAIN: Command[] = [
  ADD,
  { pathKey: 'machine scan-keys', values: { name: 'web1' } },
  { pathKey: 'machine setup', values: { name: 'web1' } },
];
const LINKS = [0, 1, 2].map((command) => ({ command, field: 'name' }));

/** Send the form and tell which commands ran, and what the page read of the others. */
async function sent(commands = CHAIN, passkey: string | null = 'passkey') {
  const links = commands.length === LINKS.length ? { links: [LINKS] } : {};
  const talk = conversation(
    [calls('f1', ASK_FORM, { ...form(...commands), ...links }), says('Good.')],
    served
  );
  const asked = formOf(await talk.say('add my new server web1 with 10.9.9.9 and root'));
  // `machine setup` asks for the passkey: the page takes one for each such command when the form is sent.
  const confirmed = commands.map(({ pathKey }) => (pathKey === 'machine setup' ? passkey : null));
  const { events } = await talk.send(asked, [], undefined, confirmed);
  const text = JSON.stringify(events);
  return { paths: ran.step.mock.calls.map(([path]) => path), text };
}

describe('a form that makes a machine and works on it', () => {
  it('runs to its end', async () => {
    ran.step.mockImplementation(async (path, args) => {
      if (path === 'machine add') await adds(args);
      return true;
    });
    const { paths, text } = await sent();
    expect(text).not.toContain('The target changed');
    expect(paths).toEqual(['machine add', 'machine scan-keys', 'machine setup']);
  });

  it('says that the passkey is missing where a caller brought none for the setup', async () => {
    ran.step.mockImplementation(async (path, args) => {
      if (path === 'machine add') await adds(args);
      return true;
    });
    const { paths, text } = await sent(CHAIN, null);
    expect(paths).not.toContain('machine setup');
    expect(text).toContain('Approving \\"rdc machine setup\\" needs a fresh re-authentication');
  });

  it('stops when something else took the machine away after it was made', async () => {
    ran.step.mockImplementation(async (path, args) => {
      if (path === 'machine add') await adds(args);
      if (path === 'machine scan-keys') await change(args, ({ web1: _gone, ...rest }) => rest);
      return true;
    });
    const { paths, text } = await sent();
    expect(paths).toEqual(['machine add', 'machine scan-keys']);
    expect(text).toContain('There is no machine');
  });

  it('stops when the machine is there and the step that should have made it failed', async () => {
    ran.step.mockImplementation(async (path, args) => {
      if (path === 'machine add') await adds(args);
      return path !== 'machine add';
    });
    const { paths } = await sent();
    expect(paths).toEqual(['machine add']);
  });

  const MOVES = { ip: '10.7.7.7', user: 'other', port: 2200 };
  it.each([
    ['address', { ip: MOVES.ip }, 'The address of web1 has'],
    ['user', { user: MOVES.user }, 'The user of web1 has'],
    ['port', { port: MOVES.port }, 'The port of web1 has'],
    [
      'address and port',
      { ip: MOVES.ip, port: MOVES.port },
      'The address and the port of web1 have',
    ],
  ])(
    'stops when the %s of the machine is not the one of the form any more',
    async (_what, move, says) => {
      ran.step.mockImplementation(async (path, args) => {
        if (path === 'machine add') await adds(args);
        if (path === 'machine scan-keys')
          await change(args, ({ web1, ...rest }) => ({ ...rest, web1: { ...web1, ...move } }));
        return true;
      });
      const { paths, text } = await sent();
      expect(paths).toEqual(['machine add', 'machine scan-keys']);
      expect(text).toContain(`${says} changed since this form was sent`);
      expect(text).toContain('rdc machine setup\\" did not run');
      // Who may start the form need not know where the machine is reached now, so only what differs is named.
      for (const value of [MOVES.ip, MOVES.user, String(MOVES.port)])
        expect(text).not.toContain(value);
    }
  );

  it('stops when the machine was not made as the form says', async () => {
    ran.step.mockImplementation(async (path, args) => {
      if (path === 'machine add') await adds(args);
      return true;
    });
    const [add, ...rest] = CHAIN;
    const elsewhere = { ...add, values: { ...add.values, port: '2222' } };
    const { paths, text } = await sent([elsewhere, ...rest]);
    expect(paths).toEqual(['machine add']);
    expect(text).toContain('The port of web1 has changed');
  });

  it('control: a form that makes no machine holds none to its values', async () => {
    ran.step.mockImplementation(async (path, args) => {
      if (path === 'machine scan-keys')
        await change(args, (all) => ({ ...all, prod: { ...all.prod, ip: MOVES.ip } }));
      return true;
    });
    const { paths } = await sent([
      { pathKey: 'machine scan-keys', values: { name: 'prod' } },
      { pathKey: 'machine setup', values: { name: 'prod' } },
    ]);
    expect(paths).toEqual(['machine scan-keys', 'machine setup']);
  });

  it('stops at a machine that the form did not make', async () => {
    ran.step.mockImplementation(async (path, args) => {
      if (path === 'machine add') {
        await adds(args);
        await change(args, ({ other: _gone, ...rest }) => rest);
      }
      return true;
    });
    const { paths, text } = await sent([
      ADD,
      { pathKey: 'machine setup', values: { name: 'other' } },
    ]);
    expect(paths).toEqual(['machine add']);
    expect(text).toContain('There is no machine');
  });
});

describe('what a command of the turn has made', () => {
  const guid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const SHOP = {
    ...{ grand: 'latest', placement: { machine: 'prod' } },
    tags: { latest: { repositoryGuid: guid(1) } },
  };
  /** A config with one app, and a fork that writes its new tag into it, as the command does. */
  const withShop = () => {
    const base = structuredClone(CONFIG);
    Object.assign(base.resources ?? {}, { repositories: { shop: structuredClone(SHOP) } });
    return new SliceIntentRecorder(base, target, 1, {} as never).config;
  };
  const forks = async (path: string, args: unknown) => {
    if (path !== 'repo fork') return true;
    const { config } = args as DispatchCall['handle'];
    const copy = { repositoryGuid: guid(2), grandGuid: guid(1), parentGuid: guid(1) };
    await sliceRecorderOf(config)?.write((c) => ({
      ...c,
      resources: {
        ...c.resources,
        repositories: { shop: { ...SHOP, tags: { ...SHOP.tags, try: copy } } },
      },
    }));
    return true;
  };
  // Anew for each test: a scripted answer is read once.
  const fork = () => calls('k1', 'repo_fork', { ref: 'shop', tag: 'try' });

  it('can be offered on a button in the same turn', async () => {
    ran.step.mockImplementation(forks);
    const up = { suggestions: [{ tool: 'repo_up', input: { ref: 'shop:try' } }] };
    const talk = conversation([fork(), calls('s1', 'suggest', up), says('Done.')], withShop);
    const events = await talk.say('fork shop as try');
    expect(ran.step.mock.calls.map(([path]) => path)).toEqual(['repo fork']);
    const offered = events.find(({ type }) => type === 'suggest');
    expect(JSON.stringify(offered)).toContain('rdc repo up shop:try');
  });

  it('can be named in a form of the same turn', async () => {
    ran.step.mockImplementation(forks);
    const asks = form({ pathKey: 'repo up', values: { ref: 'shop:try' } });
    const talk = conversation([fork(), calls('f1', ASK_FORM, asks), says('Done.')], withShop);
    const events = await talk.say('fork shop as try and ask me before it starts');
    expect(formOf(events)).toBeDefined();
  });

  it('control: a copy that nobody made is still refused on a button', async () => {
    ran.step.mockImplementation(async () => true);
    const up = { suggestions: [{ tool: 'repo_up', input: { ref: 'shop:try' } }] };
    const talk = conversation([fork(), calls('s1', 'suggest', up), says('Done.')], withShop);
    const events = await talk.say('fork shop as try');
    expect(events.find(({ type }) => type === 'suggest')).toBeUndefined();
    expect(talk.heardByModel()).toContain('shop:try');
    expect(ran.step).toHaveBeenCalledTimes(1);
  });
});

describe('an update of the server software', () => {
  const SETUP = { suggestions: [{ tool: 'machine_setup', input: { name: 'prod' } }] };
  const offered = async (tool: string, input: object, success = true) => {
    ran.step.mockImplementation(async () => success);
    const talk = conversation([
      calls('k1', tool, input),
      calls('s1', 'suggest', SETUP),
      says('Done.'),
    ]);
    const events = await talk.say('look at prod');
    expect(ran.step).toHaveBeenCalledTimes(1);
    const heard = talk.heardByModel();
    return { isOffered: events.some(({ type }) => type === 'suggest'), heard };
  };

  it('is not offered under a list that the machine just gave', async () => {
    const { isOffered, heard } = await offered('repo_list', { machine: 'prod' });
    expect(isOffered).toBe(false);
    expect(heard).toContain('prod just did what was asked');
  });

  it('control: is offered where the command failed, and after a look at the machine itself', async () => {
    expect((await offered('repo_list', { machine: 'prod' }, false)).isOffered).toBe(true);
    ran.step.mockReset();
    expect((await offered('machine_health', { name: 'prod' })).isOffered).toBe(true);
  });
});
