/**
 * The AI conversation recorder (D7, D8 of agent/plans/PLAN-console-ai-assistant.md): each message
 * sealed under the session key and posted with its parent id and seq, in order per conversation,
 * and an unreachable account route that never fails the turn.
 */

import { createHash } from 'node:crypto';
import { openAiMessage, openAiTitle } from '@rediacc/shared/ai/seal';
import { randomBytes } from '@rediacc/shared/config-crypto';
import { omitKey } from '@rediacc/shared/utils/omit-key';
import { describe, expect, it } from 'vitest';
import type { SessionPrincipal } from '../../serve/sessions.js';
import {
  AI_MESSAGE_ATTEMPTS,
  type AiMessageRecord,
  AiTranscripts,
  createAiRecorder,
  type TranscriptTurn,
  transcriptIdKey,
  transcriptMessageId,
} from '../recorder.js';

const PRINCIPAL: SessionPrincipal = {
  userId: 'user-1',
  orgId: 'org-1',
  teamId: 'team-1',
  userEmail: 'u@example.com',
  orgRole: 'owner',
  tokenId: 'tok-1',
};

const CEK = randomBytes(32);

interface Posted {
  conversationId: string;
  messageId: string;
  parentId: string | null;
  seq: number;
  body: string;
  cekGeneration: number;
  titleSealed?: string;
  onBehalfOfTokenId: string;
}

function capture(answer: () => Response | Promise<Response> = () => Response.json({ ok: true })) {
  const posted: Posted[] = [];
  const headers: Headers[] = [];
  let calls = 0;
  const fetchImpl = ((url: string | URL, init?: RequestInit) => {
    calls++;
    expect(String(url)).toBe('https://account.test/account/api/v1/console/ai/messages');
    posted.push(JSON.parse(init?.body as string) as Posted);
    headers.push(new Headers(init?.headers));
    return Promise.resolve(answer());
  }) as typeof fetch;
  return { posted, headers, fetchImpl, calls: () => calls };
}

function message(overrides: Partial<AiMessageRecord> = {}): AiMessageRecord {
  return {
    principal: PRINCIPAL,
    conversationId: 'conv-1',
    parentId: null,
    seq: 0,
    body: { role: 'user', text: 'list my machines' },
    cekGeneration: 2,
    key: () => Promise.resolve(CEK),
    ...overrides,
  };
}

describe('AI conversation recorder', () => {
  it('posts a sealed message under the executor token that opens to the original body', async () => {
    const { posted, headers, fetchImpl } = capture();
    const recorder = createAiRecorder({
      accountUrl: 'https://account.test/',
      executorToken: 'rdt_executor',
      fetchImpl,
    });
    const outcome = await recorder.record(message({ messageId: 'm-1', title: 'Machines' }));

    expect(outcome).toEqual({ messageId: 'm-1', delivered: true });
    expect(headers[0]?.get('authorization')).toBe('Bearer rdt_executor');
    const [sent] = posted;
    expect(new Set(Object.keys(sent ?? {}))).toEqual(
      new Set([
        'body',
        'cekGeneration',
        'conversationId',
        'messageId',
        'onBehalfOfTokenId',
        'parentId',
        'seq',
        'titleSealed',
      ])
    );
    expect(sent?.body).not.toContain('machines');
    expect(JSON.stringify(sent)).not.toContain('list my machines');
    expect(sent).toMatchObject({
      conversationId: 'conv-1',
      parentId: null,
      seq: 0,
      cekGeneration: 2,
      onBehalfOfTokenId: 'tok-1',
    });
    const ctx = { orgId: 'org-1', userId: 'user-1', conversationId: 'conv-1', cekGeneration: 2 };
    expect(
      await openAiMessage(CEK, ctx, { messageId: 'm-1', parentId: null, seq: 0 }, sent?.body ?? '')
    ).toEqual({
      role: 'user',
      text: 'list my machines',
    });
    expect(await openAiTitle(CEK, ctx, sent?.titleSealed ?? '')).toBe('Machines');
  });

  it('carries the parent id and seq of a reply and of a sibling branch', async () => {
    const { posted, fetchImpl } = capture();
    const recorder = createAiRecorder({
      accountUrl: 'https://account.test',
      executorToken: 't',
      fetchImpl,
    });
    const root = await recorder.record(message({ messageId: 'm-1' }));
    await recorder.record(
      message({
        messageId: 'm-2',
        parentId: root.messageId,
        seq: 1,
        body: {
          role: 'assistant',
          text: 'one',
          runs: [{ toolCallId: 'c', runId: 'r', pathKey: 'machine list' }],
        },
      })
    );
    await recorder.record(
      message({
        messageId: 'm-3',
        parentId: root.messageId,
        seq: 2,
        body: { role: 'assistant', text: 'two' },
      })
    );
    expect(posted.map((p) => [p.messageId, p.parentId, p.seq])).toEqual([
      ['m-1', null, 0],
      ['m-2', 'm-1', 1],
      ['m-3', 'm-1', 2],
    ]);
  });

  it('delivers the messages of one conversation in order even when the first answers slowly', async () => {
    const order: string[] = [];
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetchImpl = (async (_url: string | URL, init?: RequestInit) => {
      const { messageId } = JSON.parse(init?.body as string) as Posted;
      if (messageId === 'm-1') await gate;
      order.push(messageId);
      return Response.json({ ok: true });
    }) as typeof fetch;
    const recorder = createAiRecorder({
      accountUrl: 'https://account.test',
      executorToken: 't',
      fetchImpl,
    });
    const first = recorder.record(message({ messageId: 'm-1' }));
    const second = recorder.record(message({ messageId: 'm-2', parentId: 'm-1', seq: 1 }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(order).toEqual([]);
    release();
    await Promise.all([first, second]);
    expect(order).toEqual(['m-1', 'm-2']);
  });

  it('never fails the turn when the account route is unreachable, after the retry budget', async () => {
    const failures: string[] = [];
    const fetchImpl = (() => Promise.reject(new TypeError('fetch failed'))) as typeof fetch;
    let calls = 0;
    const counting = ((url: string | URL, init?: RequestInit) => {
      calls++;
      return fetchImpl(url, init);
    }) as typeof fetch;
    const recorder = createAiRecorder({
      accountUrl: 'https://account.test',
      executorToken: 't',
      fetchImpl: counting,
      onFailure: (reason) => failures.push(reason),
    });
    await expect(recorder.record(message({ messageId: 'm-1' }))).resolves.toEqual({
      messageId: 'm-1',
      delivered: false,
      reason: 'fetch failed',
    });
    expect(calls).toBe(AI_MESSAGE_ATTEMPTS);
    expect(failures).toEqual(['fetch failed']);
  });

  it('retries a 503 and stops at a 409 refusal without retrying', async () => {
    const statuses = [503, 200];
    const retried = capture(() => new Response('{}', { status: statuses.shift() ?? 200 }));
    const recorder = createAiRecorder({
      accountUrl: 'https://account.test',
      executorToken: 't',
      fetchImpl: retried.fetchImpl,
    });
    expect((await recorder.record(message())).delivered).toBe(true);
    expect(retried.calls()).toBe(2);

    const failures: string[] = [];
    const refused = capture(() => Response.json({ code: 'AI_PARENT_MISSING' }, { status: 409 }));
    const strict = createAiRecorder({
      accountUrl: 'https://account.test',
      executorToken: 't',
      fetchImpl: refused.fetchImpl,
      onFailure: (reason) => failures.push(reason),
    });
    expect((await strict.record(message())).delivered).toBe(false);
    expect(refused.calls()).toBe(1);
    expect(failures[0]).toContain('409');
  });

  it('names a coded refusal in its own words: no inherited hint, and an empty sentence keeps the raw answer', async () => {
    const reasonFor = async (body: Record<string, unknown>) => {
      const { fetchImpl } = capture(() => Response.json(body, { status: 409 }));
      const recorder = createAiRecorder({
        accountUrl: 'https://account.test',
        executorToken: 'rdt_x',
        fetchImpl,
      });
      return (await recorder.record(message())).reason;
    };
    expect(await reasonFor({ error: 'Refused', code: 'toString' })).toBe(
      'Refused. (toString, HTTP 409)'
    );
    expect(await reasonFor({ error: 'Refused', code: 'constructor' })).toBe(
      'Refused. (constructor, HTTP 409)'
    );
    expect(await reasonFor({ error: '  ', code: 'AI_ORG_STORAGE_FULL' })).toBe(
      'the account server answered 409: {"error":"  ","code":"AI_ORG_STORAGE_FULL"}'
    );
    // Control: a known code still carries its hint.
    expect(await reasonFor({ error: 'Rotated', code: 'AI_STALE_CEK_GENERATION' })).toBe(
      'Rotated. Unlock the config again to save this conversation under the current key. (AI_STALE_CEK_GENERATION, HTTP 409)'
    );
  });

  it('posts nothing for a session without a config key, a principal without a token, or a throwing reporter', async () => {
    const { calls, fetchImpl } = capture();
    const failures: string[] = [];
    const recorder = createAiRecorder({
      accountUrl: 'https://account.test',
      executorToken: 't',
      fetchImpl,
      onFailure: (reason) => {
        failures.push(reason);
        throw new Error('reporter broke');
      },
    });
    const noKey = await recorder.record(message({ key: () => Promise.resolve(undefined) }));
    const keyThrows = await recorder.record(
      message({ conversationId: 'conv-2', key: () => Promise.reject(new Error('session gone')) })
    );
    const withoutToken = omitKey(PRINCIPAL, 'tokenId');
    const noToken = await recorder.record(
      message({ conversationId: 'conv-3', principal: withoutToken })
    );
    expect([noKey.delivered, keyThrows.delivered, noToken.delivered]).toEqual([
      false,
      false,
      false,
    ]);
    expect(calls()).toBe(0);
    expect(failures).toHaveLength(3);
  });

  it('reports a body the store would refuse instead of throwing', async () => {
    const { calls, fetchImpl } = capture();
    const failures: string[] = [];
    const recorder = createAiRecorder({
      accountUrl: 'https://account.test',
      executorToken: 't',
      fetchImpl,
      onFailure: (reason) => failures.push(reason),
    });
    const outcome = await recorder.record(
      message({ body: { role: 'user', text: 'x'.repeat(70 * 1024) } })
    );
    expect(outcome.delivered).toBe(false);
    expect(calls()).toBe(0);
    expect(failures[0]).toContain('could not be sealed');
  });

  it('keeps a pending conversation ordered while more than a thousand others are tracked', async () => {
    const { posted, fetchImpl } = capture();
    const recorder = createAiRecorder({
      accountUrl: 'https://account.test',
      executorToken: 't',
      fetchImpl,
    });
    let release: (key: Uint8Array) => void = () => undefined;
    const held = new Promise<Uint8Array>((resolve) => {
      release = resolve;
    });
    const parent = recorder.record(
      message({ conversationId: 'busy', messageId: 'parent', key: () => held })
    );
    const others = Array.from({ length: 1100 }, (_, n) =>
      recorder.record(message({ conversationId: `other-${n}`, messageId: `o-${n}` }))
    );
    const child = recorder.record(
      message({ conversationId: 'busy', messageId: 'child', parentId: 'parent', seq: 1 })
    );
    await Promise.all(others);
    expect(posted.some((p) => p.messageId === 'child')).toBe(false);
    release(CEK);
    await Promise.all([parent, child]);
    const order = posted.filter((p) => p.conversationId === 'busy').map((p) => p.messageId);
    expect(order).toEqual(['parent', 'child']);
  });

  it('drops a settled conversation from the chain map', async () => {
    const { fetchImpl } = capture();
    const recorder = createAiRecorder({
      accountUrl: 'https://account.test',
      executorToken: 't',
      fetchImpl,
    });
    const pending = recorder.record(message({ conversationId: 'done', messageId: 'm' }));
    expect(recorder.pendingConversations()).toBe(1);
    await pending;
    await Promise.resolve();
    expect(recorder.pendingConversations()).toBe(0);
  });

  it('settles a conversation whose key read never answers', async () => {
    const { calls, fetchImpl } = capture();
    const failures: string[] = [];
    const recorder = createAiRecorder({
      accountUrl: 'https://account.test',
      executorToken: 't',
      fetchImpl,
      keyTimeoutMs: 20,
      onFailure: (reason) => failures.push(reason),
    });
    const outcome = await recorder.record(
      message({ conversationId: 'stuck', key: () => new Promise<Uint8Array>(() => undefined) })
    );
    await Promise.resolve();
    expect(outcome.delivered).toBe(false);
    expect(failures[0]).toContain('timed out');
    expect(calls()).toBe(0);
    expect(recorder.pendingConversations()).toBe(0);
  });
});

describe('AI transcripts', () => {
  it('bounds the transcript key read by the recorder keyTimeoutMs', async () => {
    const { fetchImpl } = capture();
    const recorder = createAiRecorder({
      accountUrl: 'https://account.test',
      executorToken: 'rdt_x',
      fetchImpl,
      keyTimeoutMs: 20,
    });
    const told: string[] = [];
    const transcripts = new AiTranscripts(recorder).reporting((reason) => told.push(reason));
    const started = Date.now();
    await transcripts.opening({
      principal: PRINCIPAL,
      conversationId: 'stuck-key',
      messages: [{ role: 'user', content: 'hi' }],
      key: { cekGeneration: 1, key: () => new Promise<Uint8Array>(() => undefined) },
    });
    expect(Date.now() - started).toBeLessThan(5000);
    expect(told[0]).toContain('timed out');
  });

  const key = { cekGeneration: 2, key: () => Promise.resolve(CEK) };
  const turn = (messages: TranscriptTurn['messages']): TranscriptTurn => ({
    principal: PRINCIPAL,
    conversationId: 'conv-1',
    messages,
    key,
  });
  const recorderOn = (fetchImpl: typeof fetch) =>
    createAiRecorder({ accountUrl: 'https://account.test', executorToken: 'rdt_x', fetchImpl });

  it('records the transcript as a chain of content ids, titled by the first message', async () => {
    const { posted, fetchImpl } = capture();
    const transcripts = new AiTranscripts(recorderOn(fetchImpl));
    const first = turn([{ role: 'user', content: 'list my machines\nand their repos' }]);
    await transcripts.opening(first);
    await transcripts.reply(first, 'Two machines.', 'model-a');
    const idKey = transcriptIdKey(CEK);
    const root = transcriptMessageId(
      idKey,
      'conv-1',
      null,
      'user',
      'list my machines\nand their repos'
    );
    expect(posted.map((p) => [p.messageId, p.parentId, p.seq])).toEqual([
      [root, null, 0],
      [transcriptMessageId(idKey, 'conv-1', root, 'assistant', 'Two machines.'), root, 1],
    ]);
    const ctx = { orgId: 'org-1', userId: 'user-1', conversationId: 'conv-1', cekGeneration: 2 };
    expect(await openAiTitle(CEK, ctx, posted[0]?.titleSealed as string)).toBe('list my machines');
    expect(
      await openAiMessage(
        CEK,
        ctx,
        {
          messageId: posted[1]?.messageId as string,
          parentId: posted[0]?.messageId ?? null,
          seq: 1,
        },
        posted[1]?.body as string
      )
    ).toEqual({ role: 'assistant', text: 'Two machines.', model: 'model-a' });
    expect(root).toMatch(/^m[0-9a-f]{32}$/);
  });

  it("seals a shared conversation's turn under its owner, so the owner opens it and the writer's AAD does not", async () => {
    const { posted, fetchImpl } = capture();
    const transcripts = new AiTranscripts(recorderOn(fetchImpl));
    const shared: TranscriptTurn = {
      ...turn([{ role: 'user', content: 'restart the mail repo' }]),
      ownerUserId: 'owner-9',
    };
    await transcripts.opening(shared);
    await transcripts.reply(shared, 'Restarted.', 'model-a');
    // The ids do not depend on who writes: the owner's own turns compute the same ones.
    const root = transcriptMessageId(
      transcriptIdKey(CEK),
      'conv-1',
      null,
      'user',
      'restart the mail repo'
    );
    expect(posted[0]?.messageId).toBe(root);
    // The on-behalf token is still the writer's own.
    expect(posted.map((p) => p.onBehalfOfTokenId)).toEqual(['tok-1', 'tok-1']);
    const place = { messageId: posted[1]?.messageId as string, parentId: root, seq: 1 };
    const owner = { orgId: 'org-1', userId: 'owner-9', conversationId: 'conv-1', cekGeneration: 2 };
    expect(await openAiMessage(CEK, owner, place, posted[1]?.body as string)).toEqual({
      role: 'assistant',
      text: 'Restarted.',
      model: 'model-a',
    });
    // Control: the writer's own AAD no longer opens it.
    await expect(
      openAiMessage(CEK, { ...owner, userId: 'user-1' }, place, posted[1]?.body as string)
    ).rejects.toThrow();
  });

  it("seals a user message's author with it, and the id ignores the author", async () => {
    const { posted, fetchImpl } = capture();
    const transcripts = new AiTranscripts(recorderOn(fetchImpl));
    const author = { userId: 'user-1', name: 'Ada Lovelace' };
    await transcripts.opening(turn([{ role: 'user', content: 'list my machines', author }]));
    const ctx = { orgId: 'org-1', userId: 'user-1', conversationId: 'conv-1', cekGeneration: 2 };
    const id = transcriptMessageId(
      transcriptIdKey(CEK),
      'conv-1',
      null,
      'user',
      'list my machines'
    );
    expect(posted[0]?.messageId).toBe(id);
    expect(
      await openAiMessage(
        CEK,
        ctx,
        { messageId: id, parentId: null, seq: 0 },
        posted[0]?.body as string
      )
    ).toEqual({ role: 'user', text: 'list my machines', author });
  });

  it('records a failed reply with its error and runs, and chains the next turn through it', async () => {
    const { posted, fetchImpl } = capture();
    const transcripts = new AiTranscripts(recorderOn(fetchImpl));
    const asked = turn([{ role: 'user', content: 'what containers are in mail?' }]);
    await transcripts.opening(asked);
    const runs = [
      { toolCallId: 'c1', runId: 'conv-1:c1', pathKey: 'repo list', ok: true, rows: 17 },
    ];
    const error = { code: 'AI_PROVIDER_ERROR', message: 'The AI provider answered 429: slow down' };
    await transcripts.reply(asked, '', 'model-a', { runs, error });
    expect(posted).toHaveLength(2);
    const ctx = { orgId: 'org-1', userId: 'user-1', conversationId: 'conv-1', cekGeneration: 2 };
    const failed = posted[1];
    expect(
      await openAiMessage(
        CEK,
        ctx,
        { messageId: failed?.messageId as string, parentId: posted[0]?.messageId ?? null, seq: 1 },
        failed?.body as string
      )
    ).toEqual({ role: 'assistant', text: '', model: 'model-a', runs, error });
    // The page sends the failed reply back with its empty text: the next question chains under it.
    await transcripts.opening(
      turn([
        { role: 'user', content: 'what containers are in mail?' },
        { role: 'assistant', content: '', error },
        { role: 'user', content: 'what containers are in mail?' },
      ])
    );
    expect(posted).toHaveLength(3);
    expect(posted[2]?.parentId).toBe(failed?.messageId);
  });

  // Bench report 2026-11-30: the page left a new chat in the middle of a fork, the turn ended on
  // the abort before any text, and the conversation reopened with the question alone.
  it('records a stopped reply with no text once a command of it finished, and chains the next turn through it', async () => {
    const { posted, fetchImpl } = capture();
    const transcripts = new AiTranscripts(recorderOn(fetchImpl));
    const asked = turn([{ role: 'user', content: 'Fork mail on hostinger with the tag anim1' }]);
    await transcripts.opening(asked);
    const runs = [
      {
        toolCallId: 'f1',
        runId: 'conv-1:f1',
        pathKey: 'repo fork',
        commandLine: 'rdc repo fork mail@hostinger --tag anim1',
        ok: true,
      },
      { toolCallId: 'l1', runId: 'conv-1:l1', pathKey: 'repo list', ok: true, rows: 3 },
    ];
    await transcripts.reply(asked, '', 'model-a', { runs });
    expect(posted).toHaveLength(2);
    const ctx = { orgId: 'org-1', userId: 'user-1', conversationId: 'conv-1', cekGeneration: 2 };
    const stopped = posted[1];
    expect(
      await openAiMessage(
        CEK,
        ctx,
        { messageId: stopped?.messageId as string, parentId: posted[0]?.messageId ?? null, seq: 1 },
        stopped?.body as string
      )
    ).toEqual({ role: 'assistant', text: '', model: 'model-a', runs });
    // The page sends the stopped reply back with its runs: the next question chains under it.
    await transcripts.opening(
      turn([
        { role: 'user', content: 'Fork mail on hostinger with the tag anim1' },
        { role: 'assistant', content: '' },
        { role: 'user', content: 'did it work?' },
      ])
    );
    expect(posted).toHaveLength(3);
    expect(posted[2]?.parentId).toBe(stopped?.messageId);
  });

  it('control: a stopped reply whose only command never finished records nothing', async () => {
    const { posted, fetchImpl } = capture();
    const transcripts = new AiTranscripts(recorderOn(fetchImpl));
    const asked = turn([{ role: 'user', content: 'fork mail' }]);
    await transcripts.opening(asked);
    await transcripts.reply(asked, '', 'model-a', {
      runs: [{ toolCallId: 'f1', runId: 'conv-1:f1', pathKey: 'repo fork' }],
    });
    expect(posted).toHaveLength(1);
  });

  it('control: a stopped reply with no text and no error records nothing', async () => {
    const { posted, fetchImpl } = capture();
    const transcripts = new AiTranscripts(recorderOn(fetchImpl));
    const asked = turn([{ role: 'user', content: 'hi' }]);
    await transcripts.opening(asked);
    await transcripts.reply(asked, '', 'model-a', {});
    expect(posted).toHaveLength(1);
  });

  // Operator ruling 2026-12-01 (worklist 8de41bed): the question card survives a reload.
  it('records a reply that only asked a question, and seals the answering message with its answers', async () => {
    const { posted, fetchImpl } = capture();
    const transcripts = new AiTranscripts(recorderOn(fetchImpl));
    const questions = [
      {
        header: 'Target',
        question: 'Which repo should be deleted?',
        options: [{ label: 'mail' }, { label: 'shop' }],
      },
    ];
    const asked = turn([{ role: 'user', content: 'delete the old repo' }]);
    await transcripts.opening(asked);
    await transcripts.reply(asked, '', 'model-a', { question: { toolCallId: 'q1', questions } });
    expect(posted).toHaveLength(2);
    const ctx = { orgId: 'org-1', userId: 'user-1', conversationId: 'conv-1', cekGeneration: 2 };
    const reply = posted[1];
    expect(
      await openAiMessage(
        CEK,
        ctx,
        { messageId: reply?.messageId as string, parentId: posted[0]?.messageId ?? null, seq: 1 },
        reply?.body as string
      )
    ).toEqual({
      role: 'assistant',
      text: '',
      model: 'model-a',
      question: { toolCallId: 'q1', questions },
    });
    const questionAnswer = { toolCallId: 'q1', questions, answers: [{ selected: ['shop'] }] };
    await transcripts.opening(
      turn([
        { role: 'user', content: 'delete the old repo' },
        { role: 'assistant', content: '', question: { toolCallId: 'q1', questions } },
        { role: 'user', content: 'Target: shop', questionAnswer },
      ])
    );
    expect(posted).toHaveLength(3);
    const answer = posted[2];
    expect(answer?.parentId).toBe(reply?.messageId);
    expect(
      await openAiMessage(
        CEK,
        ctx,
        { messageId: answer?.messageId as string, parentId: reply?.messageId ?? null, seq: 2 },
        answer?.body as string
      )
    ).toEqual({ role: 'user', text: 'Target: shop', questionAnswer });
  });

  it('records a reply with no text that only carries model steps', async () => {
    const { posted, fetchImpl } = capture();
    const transcripts = new AiTranscripts(recorderOn(fetchImpl));
    const asked = turn([{ role: 'user', content: 'look at the fleet' }]);
    await transcripts.opening(asked);
    const steps = [{ textChars: 0 }];
    await transcripts.reply(asked, '', 'model-a', { steps });
    expect(posted).toHaveLength(2);
    const ctx = { orgId: 'org-1', userId: 'user-1', conversationId: 'conv-1', cekGeneration: 2 };
    const reply = posted[1];
    expect(
      await openAiMessage(
        CEK,
        ctx,
        { messageId: reply?.messageId as string, parentId: posted[0]?.messageId ?? null, seq: 1 },
        reply?.body as string
      )
    ).toEqual({ role: 'assistant', text: '', model: 'model-a', steps });
  });

  it('records a reply with no text that only asked a form', async () => {
    const { posted, fetchImpl } = capture();
    const transcripts = new AiTranscripts(recorderOn(fetchImpl));
    const asked = turn([{ role: 'user', content: 'fork mail' }]);
    await transcripts.opening(asked);
    const form = {
      toolCallId: 'f1',
      form: { title: 'Fork mail', commands: [{ pathKey: 'repo fork' }] },
      layout: { shared: [], sections: [{ command: 0, pathKey: 'repo fork', fields: ['ref'] }] },
    } as unknown as NonNullable<Parameters<AiTranscripts['reply']>[3]>['form'];
    await transcripts.reply(asked, '', 'model-a', { form });
    expect(posted).toHaveLength(2);
    const ctx = { orgId: 'org-1', userId: 'user-1', conversationId: 'conv-1', cekGeneration: 2 };
    const reply = posted[1];
    expect(
      await openAiMessage(
        CEK,
        ctx,
        { messageId: reply?.messageId as string, parentId: posted[0]?.messageId ?? null, seq: 1 },
        reply?.body as string
      )
    ).toEqual({ role: 'assistant', text: '', model: 'model-a', form });
  });

  it('control: a reply with no text and an empty steps list records nothing', async () => {
    const { posted, fetchImpl } = capture();
    const transcripts = new AiTranscripts(recorderOn(fetchImpl));
    const asked = turn([{ role: 'user', content: 'hi' }]);
    await transcripts.opening(asked);
    await transcripts.reply(asked, '', 'model-a', { steps: [] });
    expect(posted).toHaveLength(1);
  });

  it('keys each message id under the config key, so a server cannot confirm a guessed text', async () => {
    const text = 'restart the mail repo on prod-1';
    const rootUnder = async (cek: Uint8Array) => {
      const { posted, fetchImpl } = capture();
      await new AiTranscripts(recorderOn(fetchImpl)).opening({
        ...turn([{ role: 'user', content: text }]),
        key: { cekGeneration: 2, key: () => Promise.resolve(cek) },
      });
      return posted[0]?.messageId;
    };
    const id = await rootUnder(CEK);
    // What a server could compute from the clear ids and a guessed text, without the key.
    const guess = `m${createHash('sha256').update(`conv-1\u0000\u0000user\u0000${text}`).digest('hex').slice(0, 32)}`;
    expect(id).toMatch(/^m[0-9a-f]{32}$/);
    expect(id).not.toBe(guess);
    expect(await rootUnder(randomBytes(32))).not.toBe(id);
    // Control: the same key gives the same id, so a replay stays a no-op.
    expect(await rootUnder(CEK)).toBe(id);
  });

  it('posts an undelivered parent again on the next turn, then the reply recorded under it', async () => {
    const statuses = [503, 503, 503, 200];
    const { posted, fetchImpl } = capture(() =>
      Response.json({ ok: true }, { status: statuses.shift() ?? 200 })
    );
    const transcripts = new AiTranscripts(recorderOn(fetchImpl));
    const asked = turn([{ role: 'user', content: 'hi' }]);
    await transcripts.opening(asked);
    await transcripts.reply(asked, 'hello', undefined);
    const [question, reply] = [posted[0], posted.at(-1)];
    await transcripts.opening(
      turn([
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: 'hello' },
        { role: 'user', content: 'list machines' },
      ])
    );
    expect(posted.slice(-3).map((p) => p.messageId)).toEqual([
      question?.messageId,
      reply?.messageId,
      expect.any(String),
    ]);
  });

  it('records an edited message and everything after it as a new branch under the same parent', async () => {
    const { posted, fetchImpl } = capture();
    const transcripts = new AiTranscripts(recorderOn(fetchImpl));
    const asked = turn([{ role: 'user', content: 'list machines' }]);
    await transcripts.opening(asked);
    await transcripts.reply(asked, 'Two machines.', undefined);
    const followUp = turn([
      { role: 'user', content: 'list machines' },
      { role: 'assistant', content: 'Two machines.' },
      { role: 'user', content: 'restart mail' },
    ]);
    await transcripts.opening(followUp);
    await transcripts.reply(followUp, 'Restarted.', undefined);
    expect(posted).toHaveLength(4);

    // The page edits the third message and resends: a sibling of it, then a reply under the sibling.
    const edited = turn([
      { role: 'user', content: 'list machines' },
      { role: 'assistant', content: 'Two machines.' },
      { role: 'user', content: 'restart nextcloud' },
    ]);
    await transcripts.opening(edited);
    await transcripts.reply(edited, 'Restarted nextcloud.', undefined);
    const [, reply, original, , sibling, branchReply] = posted;
    expect(posted).toHaveLength(6);
    expect(sibling).toMatchObject({ parentId: reply?.messageId, seq: 2 });
    expect(sibling?.messageId).not.toBe(original?.messageId);
    expect(original).toMatchObject({ parentId: reply?.messageId, seq: 2 });
    expect(branchReply).toMatchObject({ parentId: sibling?.messageId, seq: 3 });

    // A regeneration of the last reply is one more sibling at seq 3, under the same message.
    await transcripts.reply(edited, 'Nextcloud restarted.', undefined);
    expect(posted).toHaveLength(7);
    expect(posted[6]).toMatchObject({ parentId: sibling?.messageId, seq: 3 });
    expect(posted[6]?.messageId).not.toBe(branchReply?.messageId);
  });

  it('posts only the messages a previous turn did not deliver, and replays all after a restart', async () => {
    const { posted, fetchImpl } = capture();
    const recorder = recorderOn(fetchImpl);
    const transcripts = new AiTranscripts(recorder);
    const opening = turn([{ role: 'user', content: 'hi' }]);
    await transcripts.opening(opening);
    await transcripts.reply(opening, 'hello', undefined);
    const second = turn([
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'hello' },
      { role: 'user', content: 'list machines' },
    ]);
    await transcripts.opening(second);
    expect(posted.map((p) => p.seq)).toEqual([0, 1, 2]);

    await new AiTranscripts(recorder).opening(second);
    expect(posted.map((p) => p.seq)).toEqual([0, 1, 2, 0, 1, 2]);
  });

  it('posts an undelivered message again on the next turn', async () => {
    const statuses = [403, 200];
    const { posted, fetchImpl } = capture(() =>
      Response.json({ ok: true }, { status: statuses.shift() ?? 200 })
    );
    const transcripts = new AiTranscripts(recorderOn(fetchImpl));
    const opening = turn([{ role: 'user', content: 'hi' }]);
    await transcripts.opening(opening);
    await transcripts.opening(opening);
    expect(posted.map((p) => p.seq)).toEqual([0, 0]);
  });

  it('reports each undelivered message of a turn through reporting(), sharing one delivered map', async () => {
    const statuses = [403, 403, 200, 200];
    const { posted, fetchImpl } = capture(() =>
      Response.json({ reason: 'route-not-allowed' }, { status: statuses.shift() ?? 200 })
    );
    const base = new AiTranscripts(recorderOn(fetchImpl));
    const told: string[] = [];
    const reported = base.reporting((reason) => told.push(reason));
    const opening = turn([{ role: 'user', content: 'hi' }]);
    await reported.opening(opening);
    await reported.reply(opening, 'hello', undefined);
    expect(told).toHaveLength(2);
    expect(told[0]).toContain('403');
    expect(told[0]).toContain('route-not-allowed');
    // The base shares the delivered map, so a later turn on it still posts the undelivered message.
    await base.opening(opening);
    expect(posted.map((p) => p.seq)).toEqual([0, 1, 0]);
    expect(told).toHaveLength(2);
  });

  it('reports a later refused message of the opening batch, not only the first', async () => {
    const answers = [
      () => Response.json({ reason: 'first-refusal' }, { status: 403 }),
      () => Response.json({ reason: 'second-refusal' }, { status: 403 }),
    ];
    const { fetchImpl } = capture(() => (answers.shift() ?? (() => Response.json({ ok: true })))());
    const told: string[] = [];
    const reported = new AiTranscripts(recorderOn(fetchImpl)).reporting((r) => told.push(r));
    await reported.opening(
      turn([
        { role: 'user', content: 'one' },
        { role: 'assistant', content: 'two' },
        { role: 'user', content: 'three' },
      ])
    );
    expect(told.join('\n')).toContain('first-refusal');
    expect(told.join('\n')).toContain('second-refusal');
  });

  it('control: a delivered turn reports nothing', async () => {
    const { fetchImpl } = capture();
    const told: string[] = [];
    const reported = new AiTranscripts(recorderOn(fetchImpl)).reporting((r) => told.push(r));
    const opening = turn([{ role: 'user', content: 'hi' }]);
    await reported.opening(opening);
    await reported.reply(opening, 'hello', undefined);
    expect(told).toEqual([]);
  });
});
