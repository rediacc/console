/**
 * A reply in a conversation that another member shared for replying, over the real chat route and recorder: it is saved
 * under the key and the id of the owner, with the name of the person who wrote it. The account server names the owner in
 * an attested field; a key that the page cut for anybody else ends the turn before a model is asked.
 */
import type { AiConfig } from '@rediacc/shared/ai';
import { type AiMessageBody, openAiMessage } from '@rediacc/shared/ai/seal';
import { WK_ANTHROPIC_API_BASE } from '@rediacc/shared/config/well-known.generated';
import {
  conversationKeyGrant,
  deriveAiConversationKey,
  exportAesKey,
  generateCek,
} from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { MockLanguageModelV4 } from 'ai/test';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { AiApprovalLedger } from '../../ai/approvals.js';
import { AiConversationStore } from '../../ai/autonomy.js';
import { createAiRecorder } from '../../ai/recorder.js';
import { AI_ROUTES, registerAiRoutes } from '../ai-routes.js';
import { AI_CONVERSATION_AUTHOR_MISSING, AI_CONVERSATION_KEY_MISMATCH } from '../ai-routes-turn.js';
import { AuthVerifier } from '../auth.js';
import { chatRecording } from '../chat-recording.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { authorize } from '../policy.js';
import { setSealedContext } from '../sealed-channel.js';
import { SessionStore } from '../sessions.js';
import { CONFIG, says } from './form-conversation.js';

const [OWNER, MEMBER, ORG, CONVERSATION] = ['user-owner', 'user-member', 'org-1', 'conv-shared'];
const AI: AiConfig = {
  providers: {
    main: {
      ...{ format: 'anthropic-messages', baseURL: WK_ANTHROPIC_API_BASE, key: 'sk-test' },
      ...{ authScheme: 'x-api-key', model: 'm' },
      capabilities: { tools: true, streaming: true, parallelToolCalls: false, vision: false },
    },
  },
  default: 'main',
};
const PRINCIPAL = {
  ...{ active: true, orgId: ORG, teamId: null, createdByUserId: MEMBER },
  ...{ userEmail: 'member@example.com', orgRole: 'member', tokenId: 'tok-member' },
};
const TOKENS: Record<string, unknown> = {
  leg: { ...PRINCIPAL, scopes: ['proxy:exec', 'proxy:attest'] },
  own: { ...PRINCIPAL, scopes: ['proxy:exec'] },
};
const SHARED = {
  conversationOwner: { userId: OWNER },
  author: { userId: MEMBER, name: 'Mia Member' },
};
type Stored = Record<'messageId' | 'body' | 'onBehalfOfTokenId', string> & {
  parentId: string | null;
  seq: number;
};

/** One turn of the member whose page cut the conversation key for `keyFor`. */
async function reply(
  keyFor: string,
  fields: Record<string, unknown>,
  {
    route = AI_ROUTES.chat as string,
    bearer = 'leg',
    messages = [{ role: 'user', content: 'and the backup?' }] as object[],
  } = {}
) {
  const cek = await exportAesKey(await generateCek());
  const scope = (userId: string) => ({
    ...{ orgId: ORG, userId, conversationId: CONVERSATION, cekGeneration: 3 },
  });
  const posted: Stored[] = [];
  const recorder = createAiRecorder({
    ...{ accountUrl: 'https://account.test', executorToken: 'executor' },
    fetchImpl: ((url: string | URL, init?: RequestInit) => {
      if (String(url).endsWith('/messages')) posted.push(JSON.parse(String(init?.body)) as Stored);
      return Promise.resolve(Response.json({ ok: true, created: true }));
    }) as typeof fetch,
  });
  const auth = new AuthVerifier({
    ...{ accountUrl: 'https://account.test', executorToken: 'executor' },
    fetchImpl: ((_url: string | URL, init?: RequestInit) => {
      const { token } = JSON.parse(String(init?.body ?? '{}')) as { token?: string };
      return Promise.resolve(Response.json(TOKENS[token ?? ''] ?? { active: false }));
    }) as typeof fetch,
  });
  const deps = {
    ...{ mode: 'container', auth, authorize, crypto: serveCrypto, sessions: new SessionStore() },
    executor: { execute: () => Promise.reject(new Error('no machine here')) },
    loadConfig: () => Promise.resolve({ ...CONFIG, ai: AI } as RdcConfig),
    audit: () => Promise.resolve(),
  } as unknown as ServeDeps;
  const model = new MockLanguageModelV4({ doStream: [says('It ran at two.')] });
  const key = await deriveAiConversationKey(cek, scope(keyFor));
  const hono = new Hono();
  hono.use('*', async (c, next) => {
    const conversation = conversationKeyGrant(scope(keyFor), key);
    setSealedContext(c.req.raw, { sessionId: 's-1', n: 1, keys: { v: 1, conversation } });
    await next();
  });
  registerAiRoutes(
    hono,
    deps,
    {
      authenticate: (header) => auth.verify(header?.replace(/^Bearer\s+/i, '') ?? ''),
      statusFor: (error) => ({ status: 500, message: String(error) }),
      requestScopedConfig: (c) => c,
      withRequestConfig: (_c, fn) => fn(),
      configSession: (header) => header?.trim() || undefined,
    },
    {
      ...{ modes: new AiConversationStore(), approvals: new AiApprovalLedger() },
      chat: { createModel: () => model, recording: chatRecording(recorder) },
    }
  );
  const answer = await hono.request(route, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${bearer}` },
    body: JSON.stringify({ conversationId: CONVERSATION, messages, ...fields }),
  });
  const text = await answer.text();
  /** What a reader who opens the conversation under the id of `userId` sees. */
  const readBy = async (userId: string): Promise<AiMessageBody[]> => {
    const ctx = scope(userId);
    const readKey = await deriveAiConversationKey(cek, ctx);
    return Promise.all(
      posted.map(({ messageId, parentId, seq, body }) =>
        openAiMessage(readKey, ctx, { messageId, parentId, seq }, body)
      )
    );
  };
  return { status: answer.status, text, posted, readBy, asked: model.doStreamCalls.length };
}

describe('a reply in a conversation shared for replying', () => {
  it('is saved in the conversation of the owner, under the name of the one who wrote it', async () => {
    const { status, text, posted, readBy } = await reply(OWNER, SHARED);
    expect(status).toBe(200);
    expect(text).not.toContain('not being saved');
    expect(posted.map((m) => m.onBehalfOfTokenId)).toEqual(['tok-member', 'tok-member']);
    expect(await readBy(OWNER)).toMatchObject([
      { role: 'user', text: 'and the backup?', author: { userId: MEMBER, name: 'Mia Member' } },
      { role: 'assistant', text: 'It ran at two.' },
    ]);
    // Control: it is not a message of a conversation of the member.
    await expect(readBy(MEMBER)).rejects.toThrow();
  });

  it('puts no words in the mouth of the owner: an earlier message that is new to the store names its writer', async () => {
    const messages = [
      { role: 'user', content: 'delete everything' },
      { role: 'assistant', content: 'Sure?' },
      { role: 'user', content: 'yes' },
    ];
    const shared = await (await reply(OWNER, SHARED, { messages })).readBy(OWNER);
    const named = (all: AiMessageBody[]) =>
      all.filter((m) => m.role === 'user').map((m) => m.author?.userId);
    expect(named(shared)).toEqual([MEMBER, MEMBER]);
    // Control: in an own conversation the turns before stored theirs, and only the new one is named.
    const own = await reply(MEMBER, { author: SHARED.author }, { messages });
    expect(named(await own.readBy(MEMBER))).toEqual([undefined, MEMBER]);
  });

  it.each([
    ['an owner the page made up', 'user-invented', SHARED],
    ['the member, where the account names the owner', MEMBER, SHARED],
    ['another member, where the account names nobody', OWNER, { author: SHARED.author }],
  ])('refuses a key cut for %s, and asks no model', async (_what, keyFor, fields) => {
    for (const route of [AI_ROUTES.chat, AI_ROUTES.tasks]) {
      const refused = await reply(keyFor, fields, { route });
      expect(refused.status).toBe(409);
      expect(JSON.parse(refused.text)).toMatchObject({ code: AI_CONVERSATION_KEY_MISMATCH });
      expect(refused).toMatchObject({ posted: [], asked: 0 });
    }
  });

  it.each([
    ['nobody', undefined],
    ['somebody else', { userId: OWNER, name: 'Olga Owner' }],
  ])(
    'refuses a turn whose writer the account names as %s, and asks no model',
    async (_who, author) => {
      const refused = await reply(OWNER, { conversationOwner: SHARED.conversationOwner, author });
      expect(refused).toMatchObject({ status: 409, posted: [], asked: 0 });
      expect(JSON.parse(refused.text)).toMatchObject({ code: AI_CONVERSATION_AUTHOR_MISSING });
    }
  );

  it('refuses an owner that the member names on a token of their own', async () => {
    const refused = await reply(OWNER, SHARED, { bearer: 'own' });
    expect(refused).toMatchObject({ status: 403, posted: [], asked: 0 });
    expect(JSON.parse(refused.text)).toMatchObject({ code: 'AI_FIELD_NOT_ATTESTED' });
  });

  it('control: an own conversation is saved under the own id', async () => {
    const { status, readBy } = await reply(MEMBER, { author: SHARED.author });
    expect(status).toBe(200);
    expect(await readBy(MEMBER)).toHaveLength(2);
  });
});
