import { describe, expect, it } from 'vitest';
import { createRedactor } from '../../../redact/redactor.js';
import { SEARCH_TOOL, searchTool } from '../tool.js';

/** What the model reads for a query against the real index, out of its fence. */
async function ask(query: string, kind?: 'any' | 'commands' | 'docs') {
  const run = searchTool(createRedactor())[SEARCH_TOOL].execute;
  const result = (await run?.({ query, ...(kind ? { kind } : {}) }, {
    toolCallId: 't1',
    messages: [],
  } as never)) as { status: string; output: string };
  return { ...result, answer: JSON.parse(/\{.*\}/s.exec(result.output)?.[0] ?? 'null') };
}

describe('the search tool over the real index', () => {
  it.each([
    ['freeze a repo', 'repo freeze'],
    ['set a secret on a repo', 'repo secret set'],
    ['give a repo access to the GPU', 'repo gpu grant'],
    ['terminal', 'term connect'],
    ['ssh to a machine', 'term connect'],
    ['reach the database port locally', 'repo tunnel'],
    ['transfer a folder to the repository', 'repo sync upload'],
  ])('%s: hands over a line the chat cannot run', async (query, path) => {
    const { answer } = await ask(query);
    const hit = answer.commands.find((c: { cmd?: string; line: string }) =>
      (c.cmd ?? c.line).startsWith(`rdc ${path} `)
    );
    expect(hit).toMatchObject({ how: 'handoff', line: expect.stringMatching(`^rdc ${path}`) });
  });

  it.each([
    ['two-factor authentication', '/account/settings/account/security#two-factor'],
    // One passkey opens the vault and signs in: both are added under the key slots.
    ['add passkey', '/account/config-storage/keys'],
    ['passkey signing in', '/account/config-storage/keys'],
    ['make us safer', '/account/org-security#tips'],
    ['better security organization', '/account/org-security#tips'],
    ['only one admin problem', '/account/org-security#tips'],
    ['invite member', '/account/settings/members#invite'],
    ['active sessions', '/account/settings/account/security#sessions'],
    ['change password', '/account/settings/account/security#password'],
    ['change portal language', '/account/settings/language'],
    ['invoices', '/account/settings/invoices'],
    ['upgrade plan', '/account/settings/plan'],
    ['email notifications off', '/account/settings/notifications'],
    ['require two-factor for everybody', '/account/org-security#two-factor'],
    ['new recovery kit vault', '/account/config-storage/keys'],
    ['connect Claude Cursor', '/account/settings/agents'],
    ['own AI provider key', '/account/settings/ai-providers'],
  ])('%s: names the page of the portal as a link to copy', async (query, path) => {
    const { answer } = await ask(query);
    expect(answer.portal.join(' ')).toContain(`](${path})`);
    expect(answer.note).toContain('copy its link');
  });

  it.each([
    ['set portal language German', '/account/change/language/<value>'],
    ['dark mode', '/account/change/look/<value>'],
    ['turn off popups', '/account/change/popups/<value>'],
    ['require two-factor for everybody', '/account/change/require-two-factor/<value>'],
    ['shorten session time for everybody', '/account/change/idle-limit/<value>'],
  ])(
    '%s: offers the change as a link to write, and says that it is only a proposal',
    async (query, form) => {
      const { answer } = await ask(query);
      expect(answer.change).toHaveLength(1);
      expect(answer.change[0]).toContain(`(${form})`);
      expect(answer.note).toContain('not that it is done');
    }
  );

  it.each([
    ['two-factor for everybody', 'require'],
    ['two-factor for everybody', 'turn off', 'disable', 'relax', 'skip', "don't require"],
    ['session idle time for everybody', 'shorten'],
    ['session idle time for everybody', 'relax', 'allow longer', "don't shorten"],
  ])(
    '%s: the rule is offered to who wants it stricter, and to nobody else',
    async (rule, ...verbs) => {
      const stricter = ['require', 'shorten'].includes(verbs[0] ?? '');
      for (const verb of verbs) {
        const { answer } = await ask(`${verb} ${rule}`);
        expect(answer.change?.length ?? 0, verb).toBe(stricter ? 1 : 0);
      }
    }
  );

  it('"no exceptions" makes a rule strict, and is no wish to loosen', async () => {
    for (const query of [
      'require two-factor for everybody, no exceptions',
      'require two-factor for everybody without exception',
      'two-factor for everybody, not optional',
      'require two-factor for everybody, no exceptions, not even for owners',
      'require two-factor for everybody, exempt nobody',
      'require two-factor for everybody, nobody is excluded',
    ]) {
      expect((await ask(query)).answer.change, query).toHaveLength(1);
    }
  });

  it('offers no change that loosens safety, costs money or touches people', async () => {
    for (const query of [
      'turn off two-factor authentication',
      'disable two-factor for everybody',
      'remove two-factor rule for all members',
      'longer session time for everybody',
      'upgrade plan',
      'invite member',
      'change my password',
      'change role to owner',
    ]) {
      expect((await ask(query)).answer.change, query).toBeUndefined();
    }
  });

  it('names no page of the portal for work on a repository, nor in a search for commands', async () => {
    for (const query of [
      'freeze a repo',
      'restart the containers of a repo',
      'fork a repository',
    ]) {
      expect((await ask(query)).answer.portal, query).toBeUndefined();
    }
    expect((await ask('invoices', 'commands')).answer.portal).toBeUndefined();
  });

  it('never answers a customer from the pages of the staff', async () => {
    for (const query of ['invoices', 'find our invoices', 'customers', 'AI credits']) {
      expect((await ask(query)).output, query).not.toContain('admin-portal');
    }
  });

  it('sends a permitted command to the form, by the name the form takes', async () => {
    const { answer } = await ask('schedule a nightly backup', 'commands');
    const hit = answer.commands.find((c: { pathKey?: string }) => c.pathKey === 'backup schedule');
    expect(hit).toMatchObject({ how: 'form', tool: 'ask_form' });
    expect(hit).not.toHaveProperty('line');
  });

  it('says of every command which tool runs it, or that none does', async () => {
    // Told only `handoff` or `form`, the model looked for a tool named like the command and called the
    // nearest read again and again (W9, q142).
    for (const query of [
      'keep daily weekly backups retention',
      'schedule a nightly backup',
      'restart',
    ]) {
      for (const hit of (await ask(query, 'commands')).answer.commands) {
        expect(hit.tool, JSON.stringify(hit)).toBeTruthy();
        if (hit.how === 'handoff' || hit.how === 'terminal') expect(hit.tool).toBe('none');
      }
    }
  });

  it('names the tool of a command the chat runs', async () => {
    const { answer } = await ask('restart the containers of a repo', 'commands');
    expect(
      answer.commands.some((c: { how: string; tool?: string }) => c.how === 'run' && c.tool)
    ).toBe(true);
  });

  it('finds the page that explains a term, with a link', async () => {
    const { answer } = await ask('autostart after a reboot', 'docs');
    expect(answer.docs.map((d: { url: string }) => d.url).join(' ')).toMatch(/services-autostart/);
  });

  it('fences its answer like any tool output', async () => {
    const { output } = await ask('freeze a repo');
    expect(output).toMatch(/UNTRUSTED TOOL OUTPUT/);
  });
});

it('hands over complete lines, unredacted: the index is our own public text', async () => {
  const hider = {
    fenceKey: 'k',
    redact: (text: string) => text.replace(/--key \S+/g, '--key HIDDEN'),
  };
  const { search } = searchTool(hider as unknown as Parameters<typeof searchTool>[0]);
  const ask = async (query: string) => {
    const options = { toolCallId: 'c', messages: [] } as never;
    const answer = await search?.execute?.({ query } as never, options);
    return JSON.stringify(answer);
  };
  expect(await ask('keep daily weekly backups retention')).toContain('--keep-weekly <n>');
  expect(await ask('resize repository')).toContain('rdc repo resize <ref> --size <size>');
  const secret = await ask('set a secret');
  expect(secret).toContain('--key <KEY>');
  expect(secret).not.toContain('HIDDEN');
});

it('says beside a command that takes a secret that nobody is asked for it here', async () => {
  const { answer } = await ask('set a secret on a repo');
  const hit = answer.commands.find((c: { line?: string }) => c.line?.includes('repo secret set'));
  expect(hit.note).toMatch(/never ask for it/);
  expect(JSON.stringify(answer.commands)).not.toContain('s3cr3t');
  const plain = (await ask('freeze a repo')).answer.commands[0];
  expect(plain).not.toHaveProperty('note');
});
