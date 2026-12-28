/** What a model calls in one step runs side by side; the commands that change something run one after the other. */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { simulateReadableStream } from 'ai';
import { afterEach, expect, it, vi } from 'vitest';
import type { PreparedCommand } from '../command-dispatch.js';
import { OneByOne } from '../one-by-one.js';
import { CONFIG, conversation, says } from './form-conversation.js';

const seen = vi.hoisted(() => ({ marks: [] as string[], fails: '' }));
vi.mock('../mcp-call-dispatch.js', async (original) => ({
  ...(await original<typeof import('../mcp-call-dispatch.js')>()),
  dispatcher:
    () =>
    async ({ prepared }: { prepared: PreparedCommand }) => {
      const name = prepared.entry.pathKey;
      seen.marks.push(`${name} begins`);
      await new Promise((done) => setTimeout(done, 30));
      seen.marks.push(`${name} ends`);
      const success = name !== seen.fails;
      const result = { success, exitCode: success ? 0 : 1, durationMs: 1 };
      return { result, stdout: JSON.stringify({ success }), stderr: '' };
    },
}));
afterEach(() => void Object.assign(seen, { marks: [], fails: '' }));

const guid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const COPY = { repositoryGuid: guid(2), grandGuid: guid(1), parentGuid: guid(1) };
const served = (): RdcConfig => {
  const shop = { grand: 'latest', placement: { machine: 'prod' } };
  const tags = { latest: { repositoryGuid: guid(1) }, x: COPY };
  const base = structuredClone(CONFIG);
  Object.assign(base.resources ?? {}, { repositories: { shop: { ...shop, tags } } });
  return base;
};

/** One step of the model that calls all of these at once. */
async function atOnce(...calls: [string, object][]) {
  const usage = { inputTokens: { total: 1, noCache: 1 }, outputTokens: { total: 1, text: 1 } };
  const chunks = [
    { type: 'stream-start', warnings: [] },
    ...calls.map(([toolName, input], at) => ({
      ...{ type: 'tool-call', toolCallId: `t${at}`, toolName, input: JSON.stringify(input) },
    })),
    { type: 'finish', usage, finishReason: { unified: 'tool-calls', raw: 'tool-calls' } },
  ];
  const step = { stream: simulateReadableStream({ chunks: chunks as never[] }) };
  return await conversation([step as never, says('Done.')], served).say(
    'start shop:x, copy it as y'
  );
}

const UP: [string, object] = ['repo_up', { ref: 'shop:x' }];
const FORK: [string, object] = ['repo_fork', { ref: 'shop:x', tag: 'y' }];

it('begins a change after the one before it has ended', async () => {
  await atOnce(UP, FORK);
  expect(seen.marks).toEqual([
    'repo up begins',
    'repo up ends',
    'repo fork begins',
    'repo fork ends',
  ]);
});

it('lets the rule for a change after a failed one see that failure', async () => {
  Object.assign(seen, { fails: 'repo up' });
  // The second change waits for the person, who reads why the first one failed.
  expect(JSON.stringify(await atOnce(UP, FORK))).toContain('AI_REPEAT_AFTER_FAILURE');
  expect(seen.marks).toEqual(['repo up begins', 'repo up ends']);
});

it('lets a read run beside a change', async () => {
  await atOnce(UP, ['machine_list', {}]);
  expect(seen.marks.slice(0, 2).sort()).toEqual(['machine list begins', 'repo up begins']);
});

it('hands on what each work answers and throws', async () => {
  const line = new OneByOne();
  const bad = line.run(() => Promise.reject(new Error('no')));
  const good = line.run(() => Promise.resolve(7));
  await expect(bad).rejects.toThrow('no');
  await expect(good).resolves.toBe(7);
});

it('starts nothing that waits when the person stops the reply', async () => {
  const line = new OneByOne();
  const stop = new AbortController();
  const second = vi.fn(() => Promise.resolve());
  const first = line.run(() => Promise.resolve(stop.abort()), stop.signal);
  const waiting = line.run(second, stop.signal);
  await first;
  await expect(waiting).rejects.toThrow();
  expect(second).not.toHaveBeenCalled();
});
