/** What a model calls in one step runs side by side; the commands that change something run one after the other. */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { simulateReadableStream } from 'ai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AiToolResult } from '../../ai/tools.js';
import type { Fenced } from '../../ai/untrusted.js';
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
  const tags = {
    latest: { repositoryGuid: guid(1) },
    x: COPY,
    beta: { ...COPY, repositoryGuid: guid(3) },
  };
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
  return await conversation([step as never, says('Done.')], served, { list: false }).say(
    'start shop:x, copy it as y'
  );
}

const UP: [string, object] = ['repo_up', { ref: 'shop:x' }];
const FORK: [string, object] = ['repo_fork', { ref: 'shop:x', tag: 'z' }];

it('begins a change after the one before it has ended', async () => {
  await atOnce(UP, FORK);
  expect(seen.marks).toEqual([
    'repo up begins',
    'repo up ends',
    'repo fork begins',
    'repo fork ends',
  ]);
});

it('lets a read run beside a change', async () => {
  await atOnce(UP, ['machine_list', {}]);
  expect(seen.marks.slice(0, 2).sort()).toEqual(['machine list begins', 'repo up begins']);
});

describe('a change behind one that has not run', () => {
  const codes = (events: object[]) =>
    events.flatMap((event) => {
      const { type, toolCallId, output } = event as {
        type?: string;
        toolCallId?: string;
        output?: { code?: string };
      };
      if (type === 'approval_required') return [`${toolCallId} asks`];
      return type === 'tool_result' ? [`${toolCallId} ${output?.code ?? 'ran'}`] : [];
    });
  const DELETE: [string, object] = ['repo_delete', { ref: 'shop:x' }];
  const STOP: [string, object] = ['repo_down', { ref: 'shop:x' }];

  it('waits when the first one was refused: a delete never comes before its backup', async () => {
    const wrong: [string, object] = ['backup_run', { machine: 'shop', repo: 'shop:x' }];
    expect(codes(await atOnce(wrong, DELETE))).toEqual([
      't0 COMMAND_REJECTED',
      't1 AI_EARLIER_FIRST',
    ]);
    expect(seen.marks).toEqual([]);
  });

  it('waits when the first one asks the person, so that only one card is open', async () => {
    expect(codes(await atOnce(STOP, DELETE))).toEqual(['t0 asks', 't1 AI_EARLIER_FIRST']);
  });

  it('waits when the first one failed', async () => {
    Object.assign(seen, { fails: 'repo up' });
    const [, second] = codes(await atOnce(UP, FORK));
    expect(second).toBe('t1 AI_EARLIER_FIRST');
  });

  it('goes on behind one that ran, behind a read, and beside others of its own kind', async () => {
    expect(codes(await atOnce(UP, DELETE))).toEqual(['t0 ran', 't1 asks']);
    expect(codes(await atOnce(['repo_list', {}], DELETE))).toContain('t1 asks');
    // Several of one kind are one decision, and one of them that is wrong holds up no other.
    const wrong: [string, object] = ['repo_up', { ref: 'shop:x', bogus: 1 }];
    expect(codes(await atOnce(wrong, UP))).toEqual(['t0 COMMAND_REJECTED', 't1 ran']);
  });
});

const A = { step: {}, pathKey: 'a' };
const ok: AiToolResult = { status: 'ok', exitCode: 0, output: '' as Fenced };

it('hands on what each work answers and throws', async () => {
  const line = new OneByOne();
  const bad = line.run(A, () => Promise.reject(new Error('no')));
  const good = line.run(A, () => Promise.resolve(ok));
  await expect(bad).rejects.toThrow('no');
  await expect(good).resolves.toBe(ok);
});

it('starts nothing that waits when the person stops the reply', async () => {
  const line = new OneByOne();
  const stop = new AbortController();
  const second = vi.fn(() => Promise.resolve(ok));
  const work = () => {
    stop.abort();
    return Promise.resolve(ok);
  };
  const first = line.run(A, work, stop.signal);
  const waiting = line.run(A, second, stop.signal);
  await first;
  await expect(waiting).rejects.toThrow();
  expect(second).not.toHaveBeenCalled();
});

it('holds the later change also where the first one threw, or was stopped in the middle', async () => {
  const other = { pathKey: 'b', step: A.step };
  for (const cause of [new Error('no line'), new DOMException('stopped', 'AbortError')]) {
    const line = new OneByOne();
    const first = line.run(A, () => Promise.reject(cause));
    const later = vi.fn(() => Promise.resolve(ok));
    const second = line.run(other, later);
    await expect(first).rejects.toBe(cause);
    expect(await second).toMatchObject({ code: 'AI_EARLIER_FIRST' });
    expect(later).not.toHaveBeenCalled();
  }
});

it('forgets a change that did not run with its step: the next step may go on without it', async () => {
  const line = new OneByOne();
  const refused = { status: 'refused', code: 'X', reason: 'no' } as const;
  await line.run(A, () => Promise.resolve(refused));
  const other = { pathKey: 'b' };
  const same = await line.run({ ...other, step: A.step }, () => Promise.resolve(ok));
  expect(same).toMatchObject({ status: 'refused', code: 'AI_EARLIER_FIRST' });
  expect(await line.run({ ...other, step: {} }, () => Promise.resolve(ok))).toBe(ok);
});
