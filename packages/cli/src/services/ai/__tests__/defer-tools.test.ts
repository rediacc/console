/**
 * Tools a Claude model loads only when a search names them, seen in the bodies that leave for the provider: which tools are
 * deferred, where the cache marker sits, and that a reference stands alone in its result, once, in the same place on
 * every later step. The provider refuses text beside a reference and counts each reference anew.
 */

import { createAnthropic } from '@ai-sdk/anthropic';
import { buildRediaccProfile, type Profile } from '@rediacc/shared/ai';
import {
  WK_ANTHROPIC_API_BASE,
  WK_OPENAI_API_BASE,
} from '@rediacc/shared/config/well-known.generated';
import { ESSENTIAL_TOOLS } from '@rediacc/shared/mcp/essentials';
import { jsonSchema, type ModelMessage, tool } from 'ai';
import { describe, expect, it } from 'vitest';
import {
  DEFERS_TOOLS,
  deferrableTools,
  deferredFor,
  moreToolsNote,
  takesDeferredTools,
} from '../defer-tools.js';
import { runAiTurn } from '../loop.js';

interface Block {
  type: string;
  text?: string;
  tool_name?: string;
  tool_use_id?: string;
  content?: string | Block[];
}
interface Sent {
  tools: { name: string; description?: string; defer_loading?: boolean; cache_control?: object }[];
  messages: { role: string; content: string | Block[] }[];
}

const HIT = { cmd: 'rdc repo push', does: 'Pushes', how: 'run', tool: 'repo_push' };
const found = (...tools: string[]) =>
  JSON.stringify({ commands: tools.map((name) => ({ ...HIT, tool: name })) });
const LONG = 'x'.repeat(600);

const host = (output: () => string) =>
  tool({
    description: 'A tool.',
    inputSchema: jsonSchema<object>({ type: 'object', properties: {} }),
    execute: () => Promise.resolve({ status: 'ok', output: output() }),
  });

/** One turn against a provider that makes `calls` one step after the other, then answers. */
async function turn(
  calls: string[],
  over: { messages?: ModelMessage[]; deferred?: ReadonlySet<string> | null } = {}
): Promise<Sent[]> {
  const sent: Sent[] = [];
  const sse = (events: object[]) =>
    events
      .map(
        (event) => `event: ${(event as { type: string }).type}\ndata: ${JSON.stringify(event)}\n\n`
      )
      .join('');
  const model = createAnthropic({
    apiKey: 'k',
    fetch: (_url, init) => {
      sent.push(JSON.parse(init?.body as string) as Sent);
      const name = calls[sent.length - 1];
      const block = name
        ? { type: 'tool_use', id: `call-${sent.length}`, name, input: {} }
        : { type: 'text', text: '' };
      const delta = name
        ? { type: 'input_json_delta', partial_json: '{}' }
        : { type: 'text_delta', text: 'done' };
      const usage = { input_tokens: 1, output_tokens: 1 };
      const message = {
        id: 'm',
        type: 'message',
        role: 'assistant',
        model: 'x',
        content: [],
        usage,
      };
      return Promise.resolve(
        new Response(
          sse([
            { type: 'message_start', message },
            { type: 'content_block_start', index: 0, content_block: block },
            { type: 'content_block_delta', index: 0, delta },
            { type: 'content_block_stop', index: 0 },
            {
              type: 'message_delta',
              delta: { stop_reason: name ? 'tool_use' : 'end_turn', stop_sequence: null },
              usage,
            },
            { type: 'message_stop' },
          ]),
          { headers: { 'content-type': 'text/event-stream' } }
        )
      );
    },
  })('claude-sonnet-5-6');
  await runAiTurn({
    model,
    tools: {
      search: host(() => found('repo_push', 'repo_list')),
      repo_list: host(() => LONG),
      repo_push: host(() => LONG),
      zz_rare: host(() => LONG),
    },
    messages: over.messages ?? [{ role: 'user', content: 'push it' }],
    emit: () => undefined,
    issueApproval: () => 'tok',
    ...(over.deferred === null
      ? {}
      : { deferred: over.deferred ?? new Set(['repo_push', 'zz_rare']) }),
  });
  return sent;
}

const blocksOf = ({ messages }: Sent): Block[] =>
  messages.flatMap(({ content }) => (typeof content === 'string' ? [] : content));
const resultOf = (sent: Sent, id: string) =>
  blocksOf(sent).find((block) => block.type === 'tool_result' && block.tool_use_id === id);
/** Every reference of a request, by the call whose result holds it; fails for one that is not alone. */
const referencesIn = (sent: Sent): [string, string[]][] =>
  blocksOf(sent).flatMap(({ type, tool_use_id: id = '', content }) => {
    if (type !== 'tool_result' || typeof content === 'string' || !content) return [];
    const names = content.flatMap(({ tool_name: name }) => (name ? [name] : []));
    if (names.length > 0)
      expect(content.every((part) => part.type === 'tool_reference')).toBe(true);
    return names.length > 0 ? [[id, names] as [string, string[]]] : [];
  });

describe('deferred tools', () => {
  it('stay switched off, and leave out neither an essential tool nor a name that is none', () => {
    expect(DEFERS_TOOLS).toBe(false);
    const deferred = deferrableTools();
    expect(deferred.has('repo_push')).toBe(true);
    expect(ESSENTIAL_TOOLS.filter((name) => deferred.has(name))).toEqual([]);
    expect(deferred.has('search')).toBe(false);
  });

  it.each([
    ['Rediacc AI', buildRediaccProfile('premium'), true],
    ['Anthropic itself', { format: 'anthropic-messages', baseURL: WK_ANTHROPIC_API_BASE }, true],
    [
      'another service that speaks the same',
      { format: 'anthropic-messages', baseURL: 'https://api.example.com/anthropic' },
      false,
    ],
    [
      'a name that only begins like it',
      { format: 'anthropic-messages', baseURL: 'https://api.anthropic.com.example.com/v1' },
      false,
    ],
    ['an OpenAI model', { format: 'openai-chat', baseURL: WK_OPENAI_API_BASE }, false],
  ])('%s: takes them %#', (_name, profile, takes) => {
    expect(takesDeferredTools(profile as Profile)).toBe(takes);
    expect(deferredFor(profile as Profile)).toBeUndefined();
  });

  it('are sent and not loaded, and the cache marker sits on the last loaded tool', async () => {
    const [{ tools }] = await turn([]);
    const deferred = tools.filter((entry) => entry.defer_loading).map(({ name }) => name);
    expect(deferred).toEqual(['repo_push', 'zz_rare']);
    const loaded = tools.filter((entry) => !entry.defer_loading);
    expect(tools.filter((entry) => entry.cache_control)).toEqual([loaded.at(-1)]);
    expect(tools.find(({ name }) => name === 'search')?.description).toContain(
      moreToolsNote(['repo_push', 'zz_rare'])
    );
  });

  it('control: without a deferral the request is the one of today', async () => {
    const sent = await turn(['search'], { deferred: null });
    expect(JSON.stringify(sent)).not.toMatch(/defer_loading|tool_reference/);
    expect(sent[0].tools.at(-1)?.cache_control).toBeDefined();
    expect(JSON.stringify(sent)).not.toContain('More tools exist');
  });

  it('a search references what it found, alone in its result, with its words right behind', async () => {
    const [, second] = await turn(['search']);
    expect(referencesIn(second)).toEqual([['call-1', ['repo_push']]]);
    const blocks = blocksOf(second);
    const at = blocks.findIndex((block) => block.type === 'tool_result');
    expect(blocks[at + 1]).toMatchObject({ type: 'text' });
    expect(blocks[at + 1].text).toContain('rdc repo push');
    expect(second.messages.at(-1)?.role).toBe('user');
  });

  it('each tool is referenced once, in the same place on every later step, after its search was cleared too', async () => {
    const sent = await turn(['search', 'repo_push', 'search', 'repo_list', 'repo_push']);
    expect(sent).toHaveLength(6);
    for (const later of sent.slice(1)) {
      expect(referencesIn(later)).toEqual([['call-1', ['repo_push']]]);
    }
    // The result of a tool that was referenced before keeps its ordinary form.
    expect(typeof resultOf(sent[2], 'call-2')?.content).toBe('string');
    // What the steps were sent is not doubled by what the module put in.
    const words = blocksOf(sent[5]).filter((block) => block.text?.includes('result of search'));
    expect(words).toHaveLength(1);
  });

  it('a tool that was called without a search is referenced by its own first result', async () => {
    const [, second, third] = await turn(['zz_rare', 'zz_rare']);
    expect(referencesIn(second)).toEqual([['call-1', ['zz_rare']]]);
    expect(referencesIn(third)).toEqual([['call-1', ['zz_rare']]]);
  });

  it('an earlier reply whose search was kept in part finds its tool again', async () => {
    const text = `[result of search: ok. The command really ran]\n${found('repo_push').slice(0, -3)}`;
    const [first] = await turn([], {
      messages: [
        { role: 'user', content: 'how do I push?' },
        {
          role: 'assistant',
          content: [{ type: 'tool-call', toolCallId: 'old', toolName: 'search', input: {} }],
        },
        {
          role: 'tool',
          content: [
            {
              type: 'tool-result',
              toolCallId: 'old',
              toolName: 'search',
              output: { type: 'text', value: text },
            },
          ],
        },
        { role: 'assistant', content: 'With repo push.' },
        { role: 'user', content: 'do it' },
      ],
    });
    expect(referencesIn(first)).toEqual([['old', ['repo_push']]]);
    expect(blocksOf(first).some((block) => block.text === text)).toBe(true);
  });
});
