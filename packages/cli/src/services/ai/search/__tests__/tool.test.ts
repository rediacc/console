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
    ['schedule a nightly backup', 'backup schedule'],
  ])('%s: hands over a line the chat cannot run', async (query, path) => {
    const { answer } = await ask(query);
    const hit = answer.commands.find((c: { cmd: string }) => c.cmd.startsWith(`rdc ${path} `));
    expect(hit).toMatchObject({ how: 'handoff', line: expect.stringMatching(`^rdc ${path}`) });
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
