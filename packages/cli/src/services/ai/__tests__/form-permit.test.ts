/**
 * The commands a form may carry although the chat has no tool for them (operator ruling of 2026-12-23): a
 * backup schedule, as a form the person starts. The three limits the ruling came with each have a test here.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { describe, expect, it } from 'vitest';
import type { SessionPrincipal } from '../../serve/sessions.js';
import {
  type AiFormToolContext,
  ASK_FORM_TOOL,
  buildFormTool,
  checkAskForm,
  FORM_PERMIT_LIST,
} from '../form-tool.js';
import { NO_CONVERSATION_FACTS } from '../guards/pipeline.js';
import { uiEventOf } from '../ui-tools.js';

const CONFIG = {
  schemaVersion: 3,
  id: '00000000-0000-4000-8000-0000000000cd',
  version: 1,
  resources: {
    machines: {
      'server-1': {
        ...{ ip: '10.1.1.1', user: 'root', port: 22 },
        backupStrategies: ['nightly', 'weekly'],
      },
      'prod-1': { ip: '10.1.1.2', user: 'root', port: 22, backupStrategies: ['nightly'] },
      'spare-1': { ip: '10.1.1.3', user: 'root', port: 22 },
    },
    backupStrategies: {
      nightly: { schedule: '0 3 * * *', destinations: [{ name: 'hosted' }] },
      weekly: { schedule: '0 3 * * 0', destinations: [{ name: 'hosted' }] },
    },
  },
  encryption: { mode: 'plaintext' },
  policy: { version: 1, defaults: { commands: { allow: ['*'] } } },
} as unknown as RdcConfig;

const PRINCIPAL = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
} as SessionPrincipal;

const contextOf = (said?: string): AiFormToolContext => ({
  principal: PRINCIPAL,
  config: CONFIG,
  ...(said ? { facts: { ...NO_CONVERSATION_FACTS, turnId: '1', userTexts: [said] } } : {}),
});

const SCHEDULE = {
  title: 'Nightly backup',
  commands: [
    {
      pathKey: 'backup strategy set',
      values: { strategy: 'daily', cron: '0 2 * * *', mode: 'hot', destination: 'hosted' },
    },
    { pathKey: 'backup strategy bind', values: { strategy: 'daily', machine: 'server-1' } },
    { pathKey: 'backup schedule', values: { machine: 'server-1' } },
  ],
};

/** The card the page gets for one ask_form call. */
async function cardOf(input: object, said?: string) {
  const tool = buildFormTool(contextOf(said))[ASK_FORM_TOOL];
  const output = await tool?.execute?.(input as never, { toolCallId: 'c1', messages: [] } as never);
  const part = { toolCallId: 'c1', toolName: ASK_FORM_TOOL, input, output };
  return { output, event: uiEventOf(part, undefined, () => 'tok') };
}

describe('a permitted command', () => {
  it('goes on a form and is no tool, so nothing runs before the person submits', async () => {
    const { output, event } = await cardOf(SCHEDULE, 'daily backups at 2am on server-1');
    expect(output).toMatchObject({ status: 'form_shown', permit: [0, 1, 2] });
    expect(event).toMatchObject({ type: 'form', formToken: 'tok' });
    const tools = listProxyTools().map((entry) => entry.command);
    for (const pathKey of FORM_PERMIT_LIST) expect(tools).not.toContain(pathKey);
  });

  it('shows a machine empty when the person did not name it', async () => {
    const { event } = await cardOf(SCHEDULE, 'set up daily backups at 2am');
    const { commands } = (event as unknown as { form: typeof SCHEDULE }).form;
    expect(commands[1]?.values).toEqual({ strategy: 'daily' });
    expect(commands[2]?.values).toEqual({});
    // What is no target stays as the model filled it.
    expect(commands[0]?.values).toEqual(SCHEDULE.commands[0]?.values);
  });

  it('does not take another machine than the one named', async () => {
    const { event } = await cardOf(
      { title: 'x', commands: [{ pathKey: 'backup schedule', values: { machine: 'prod-1' } }] },
      'activate the backups on server-1'
    );
    expect((event as unknown as { form: typeof SCHEDULE }).form.commands[0]?.values).toEqual({});
  });

  it('takes no new strategy that would back up nothing', async () => {
    const ask = async (values: Record<string, unknown>) =>
      (
        await checkAskForm(contextOf(), {
          title: 'x',
          commands: [
            { pathKey: 'backup strategy set', values },
            { pathKey: 'backup schedule', values: { machine: 'server-1' } },
          ],
        })
      ).join(' ');
    // The command saves both, and a deploy then skips the strategy: no backup, and no error either.
    expect(await ask({ strategy: 'daily', cron: '0 2 * * *' })).toMatch(/needs destination/);
    expect(await ask({ strategy: 'daily', destination: 'hosted' })).toMatch(/needs cron/);
    expect(await ask({ strategy: 'daily', destination: 'hosted', cron: '0 2 * * *' })).toBe('');
    // A strategy that is there keeps what the form does not change.
    expect(await ask({ strategy: 'nightly', cron: '0 4 * * *' })).toBe('');
  });

  it('takes no change of a strategy without the step that puts it on the machine', async () => {
    const valuesOf: Record<string, Record<string, string>> = {
      'backup strategy set': { strategy: 'nightly' },
      'backup schedule': { machine: 'server-1' },
    };
    const both = { strategy: 'nightly', machine: 'server-1' };
    const ask = async (...pathKeys: string[]) => {
      const commands = pathKeys.map((pathKey) => ({ pathKey, values: valuesOf[pathKey] ?? both }));
      return (await checkAskForm(contextOf(), { title: 'x', commands })).join(' ');
    };
    // Each of these changes only the config; the chat then told the user that the backup was scheduled.
    for (const pathKey of [
      'backup strategy set',
      'backup strategy bind',
      'backup strategy unbind',
    ]) {
      expect(await ask(pathKey)).toMatch(/add "backup schedule"/);
      expect(await ask(pathKey, 'backup schedule')).toBe('');
      // The order counts: a deploy before the change deploys what was there before.
      expect(await ask('backup schedule', pathKey)).toMatch(/add "backup schedule"/);
    }
    expect(await ask('backup schedule')).toBe('');
    const elsewhere = [
      { pathKey: 'backup strategy bind', values: both },
      { pathKey: 'backup schedule', values: { machine: 'prod-1' } },
    ];
    const problems = await checkAskForm(contextOf(), { title: 'x', commands: elsewhere });
    expect(problems.join(' ')).toMatch(/add "backup schedule" .*server-1/);
  });

  it('takes no last schedule off a machine: nobody would read that its backups stop', async () => {
    const unbind = (strategy: string) => ({
      ...{ pathKey: 'backup strategy unbind', values: { strategy, machine: 'server-1' } },
    });
    const deploy = (machine = 'server-1') => ({ pathKey: 'backup schedule', values: { machine } });
    const ask = async (...commands: object[]) =>
      (await checkAskForm(contextOf(), { title: 'x', commands })).join(' ');
    const refused =
      /stops every backup of server-1.*person.*terminal.*rdc backup schedule -m server-1/;
    expect(await ask(unbind('nightly'), deploy())).toBe('');
    expect(await ask(unbind('nightly'), unbind('weekly'), deploy())).toMatch(refused);
    const off = { pathKey: 'backup strategy set', values: { strategy: 'weekly', disable: true } };
    expect(await ask(unbind('nightly'), off, deploy())).toMatch(refused);
    const bind = {
      pathKey: 'backup strategy bind',
      values: { strategy: 'nightly', machine: 'server-1' },
    };
    expect(await ask(unbind('nightly'), unbind('weekly'), bind, deploy())).toBe('');
    // A removal takes the binding on every machine with it, whether or not a form may carry it.
    const remove = (strategy: string) => ({
      ...{ pathKey: 'backup strategy remove', values: { strategy, unbind: true } },
    });
    expect(await ask(remove('nightly'), remove('weekly'), deploy())).toMatch(refused);
    expect(await ask(remove('nightly'), unbind('weekly'), deploy())).toMatch(refused);
    expect(await ask(remove('nightly'), deploy())).not.toMatch(refused);
    // Nothing is bound there: what an earlier unbind has left running would go.
    expect(await ask(deploy('spare-1'))).toMatch(/stops every backup of spare-1/);
  });

  it('takes no --retention: that decides which backups are deleted', async () => {
    const values = { strategy: 'nightly', retention: 'last=1' };
    const form = { title: 'x', commands: [{ pathKey: 'backup strategy set', values }] };
    // The same check runs on the values the person submits, with no facts in its context.
    expect((await checkAskForm(contextOf(), form)).join(' ')).toMatch(/retention.*terminal/);
  });

  it('control: a tool of the chat keeps its prefilled target', async () => {
    const form = {
      title: 'x',
      commands: [{ pathKey: 'machine status', values: { name: 'prod-1' } }],
    };
    const { event } = await cardOf(form, 'how is it going?');
    expect((event as unknown as { form: typeof SCHEDULE }).form.commands[0]?.values).toEqual({
      name: 'prod-1',
    });
  });
});
