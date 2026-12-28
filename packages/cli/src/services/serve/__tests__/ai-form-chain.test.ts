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
      sliceRecorderOf(handle.config)?.markSaved(2);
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
async function sent(commands = CHAIN) {
  const links = commands.length === LINKS.length ? { links: [LINKS] } : {};
  const talk = conversation(
    [calls('f1', ASK_FORM, { ...form(...commands), ...links }), says('Good.')],
    served
  );
  const asked = formOf(await talk.say('add my new server web1 with 10.9.9.9 and root'));
  const { events } = await talk.send(asked, []);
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
