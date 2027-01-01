/**
 * The executor's check of a relayed sealed AI request (shared ai/sealed-relay.ts): the account-only
 * fields come from verified relay claims on the account's attested leg alone, the judged summary
 * must be the opened body's, and an approval's minted allowance travels back clear beside the
 * sealed answer. A small app runs the real sealed channel and relay middlewares in front of echo
 * routes; the session store is a stand-in holding one sealed channel.
 */

import {
  AI_SEALED_ROUTES,
  aiSummaryOf,
  decodeRelayResult,
  encodeRelayedBody,
  encodeRelayResult,
  RELAY_RESULT_HEADER,
  RELAYED_REQUEST_CONTENT_TYPE,
  signRelayClaims,
} from '@rediacc/shared/ai/sealed-relay';
import { getCommand } from '@rediacc/shared/cli-contract';
import type { RunSlice } from '@rediacc/shared/config-crypto';
import {
  deriveExecChannelKeys,
  ExecChannelClient,
  ExecChannelExecutor,
  openResponseStream,
  SEALED_REQUEST_CONTENT_TYPE,
  sealRequest,
  toBase64,
} from '@rediacc/shared/config-crypto';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { aiSealedRelayMiddleware } from '../ai-sealed-relay.js';
import { sealedChannelMiddleware } from '../sealed-channel.js';
import type { SessionPrincipal, SessionStore } from '../sessions.js';
import { keyedSlice, RELAY_STEP_KEY } from './keyed-slice.js';

const SESSION = 'sess-ai';
const CONTEXT = { sessionId: SESSION, orgId: 'org-1', target: 'dev' };
const LEG = 'rdt_account_leg';
const MEMBER = 'rdt_member_own';

const PRINCIPALS: Record<string, SessionPrincipal> = {
  [LEG]: {
    orgId: 'org-1',
    teamId: null,
    userId: 'user-1',
    userEmail: 'u@example.com',
    orgRole: 'member',
    attested: true,
  },
  [MEMBER]: {
    orgId: 'org-1',
    teamId: null,
    userId: 'user-1',
    userEmail: 'u@example.com',
    orgRole: 'member',
  },
};

async function harness() {
  const keys = await deriveExecChannelKeys(new Uint8Array(32).fill(7), new Uint8Array(16), 'b');
  const executorChannel = new ExecChannelExecutor(keys, CONTEXT);
  const client = new ExecChannelClient(keys, CONTEXT);
  const sessions = {
    sealedChannel: (id: string) => (id === SESSION ? executorChannel : undefined),
    channelFor: (id: string) => (id === SESSION ? executorChannel : undefined),
  } as unknown as SessionStore;
  const authenticate = (header: string | undefined) => {
    const principal = PRINCIPALS[(header ?? '').replace(/^Bearer\s+/i, '')];
    return principal ? Promise.resolve(principal) : Promise.reject(new Error('unauthenticated'));
  };
  const seen: Record<string, unknown>[] = [];
  const app = new Hono();
  app.use('*', sealedChannelMiddleware(sessions, authenticate));
  app.use('/v1/ai/*', aiSealedRelayMiddleware(authenticate));
  for (const route of [AI_SEALED_ROUTES.chat, AI_SEALED_ROUTES.mode, AI_SEALED_ROUTES.approval]) {
    app.post(route, async (c) => {
      const body = (await c.req.json()) as Record<string, unknown>;
      seen.push(body);
      const minted = route === AI_SEALED_ROUTES.approval ? { allowance: { id: 'al-1' } } : {};
      return c.json(body, 200, {
        ...(route === AI_SEALED_ROUTES.approval
          ? { [RELAY_RESULT_HEADER]: encodeRelayResult(minted) }
          : {}),
      });
    });
  }
  app.post('/v1/ai/approvals', (c) => c.json({ clear: true }));
  return { app, client, seen };
}

type Harness = Awaited<ReturnType<typeof harness>>;

async function send(
  h: Harness,
  route: string,
  body: Record<string, unknown>,
  opts: {
    bearer?: string;
    claims?: { summary: unknown; fields: Record<string, unknown> };
    /** The sealed slice; null seals none. */
    slice?: RunSlice | null;
  } = {}
) {
  const bearer = opts.bearer ?? LEG;
  const frame = await sealRequest(h.client, {
    method: 'POST',
    path: route,
    contentType: 'application/json',
    body: toBase64(new TextEncoder().encode(JSON.stringify(body))),
    ...(opts.slice === null ? {} : { slice: opts.slice ?? keyedSlice() }),
  });
  const token = opts.claims
    ? await signRelayClaims(
        {
          route,
          userId: 'user-1',
          orgId: 'org-1',
          sessionId: SESSION,
          expiresAt: Date.now() + 60_000,
          summary: opts.claims.summary as Record<string, unknown>,
          fields: opts.claims.fields,
        },
        bearer
      )
    : undefined;
  const res = await h.app.request(route, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${bearer}`,
      'x-config-session': SESSION,
      'content-type': token ? RELAYED_REQUEST_CONTENT_TYPE : SEALED_REQUEST_CONTENT_TYPE,
    },
    body: token ? encodeRelayedBody(frame, token) : JSON.stringify(frame),
  });
  if (!res.body) throw new Error('no answer body');
  const opened = await openResponseStream(h.client, frame.n, res.body);
  return {
    status: opened.head.status,
    json: (await new Response(opened.body).json()) as Record<string, unknown>,
    result: decodeRelayResult(res.headers.get(RELAY_RESULT_HEADER)),
  };
}

const CHAT = {
  conversationId: 'conv-1',
  model: 'gpt-x',
  messages: [{ role: 'user', content: 'hello' }],
};

describe('aiSealedRelayMiddleware', () => {
  it('puts verified claim fields into the body the route reads', async () => {
    const h = await harness();
    const summary = await aiSummaryOf(AI_SEALED_ROUTES.chat, CHAT, getCommand);
    const fields = { allowances: [], author: { userId: 'user-1', name: 'Ada' } };
    const answer = await send(h, AI_SEALED_ROUTES.chat, CHAT, { claims: { summary, fields } });
    expect(answer.status).toBe(200);
    expect(h.seen[0]).toEqual({ ...CHAT, ...fields });
  });

  it('strips account-only fields the browser sealed into the body', async () => {
    const h = await harness();
    const forged = { ...CHAT, answerer: { approver: true }, allowances: [{ id: 'x' }] };
    const summary = await aiSummaryOf(AI_SEALED_ROUTES.chat, forged, getCommand);
    await send(h, AI_SEALED_ROUTES.chat, forged, { claims: { summary, fields: {} } });
    // Without claims too: a sealed body never carries an account field to the route.
    await send(h, AI_SEALED_ROUTES.chat, forged);
    expect(h.seen).toEqual([CHAT, CHAT]);
  });

  it('takes who writes, and the rule about commands typed by hand, from the claims and never from the page', async () => {
    const h = await harness();
    const said = { caller: { role: 'member' }, keepsOwnRuns: true };
    const forged = { ...CHAT, caller: { role: 'owner' }, keepsOwnRuns: false };
    const summary = await aiSummaryOf(AI_SEALED_ROUTES.chat, forged, getCommand);
    await send(h, AI_SEALED_ROUTES.chat, forged, { claims: { summary, fields: said } });
    await send(h, AI_SEALED_ROUTES.chat, forged, { claims: { summary, fields: {} } });
    expect(h.seen).toEqual([{ ...CHAT, ...said }, CHAT]);
  });

  it('refuses a summary that is not the opened body', async () => {
    const h = await harness();
    const lie = await aiSummaryOf(
      AI_SEALED_ROUTES.mode,
      { conversationId: 'conv-1', mode: 'ask' },
      getCommand
    );
    const answer = await send(
      h,
      AI_SEALED_ROUTES.mode,
      { conversationId: 'conv-1', mode: 'auto' },
      { claims: { summary: lie, fields: {} } }
    );
    expect(answer.status).toBe(403);
    expect(answer.json.code).toBe('AI_RELAY_SUMMARY_MISMATCH');
    expect(h.seen).toHaveLength(0);
  });

  it("refuses claims on a member's own token, even when they verify under it", async () => {
    const h = await harness();
    const summary = await aiSummaryOf(AI_SEALED_ROUTES.chat, CHAT, getCommand);
    const answer = await send(h, AI_SEALED_ROUTES.chat, CHAT, {
      bearer: MEMBER,
      claims: { summary, fields: { answerer: { approver: true } } },
    });
    expect(answer.status).toBe(403);
    expect(answer.json.code).toBe('AI_RELAY_UNATTESTED');
    expect(h.seen).toHaveLength(0);
  });

  it('takes the step-up method only from claims, and returns the minted allowance clear', async () => {
    const h = await harness();
    const approval = {
      conversationId: 'conv-1',
      toolCallId: 'call-1',
      approvalToken: 'tok',
      decision: 'approve',
      command: { pathKey: 'repo delete', params: {}, positionals: { ref: 'shop' } },
      stepUpMethod: 'passkey',
      // The page's grand marking rides the summary for the relay; the executor decides grand itself.
      grand: true,
    };
    const summary = await aiSummaryOf(
      AI_SEALED_ROUTES.approval,
      approval,
      getCommand,
      RELAY_STEP_KEY
    );
    const answer = await send(h, AI_SEALED_ROUTES.approval, approval, {
      claims: { summary, fields: {} },
    });
    expect(answer.status).toBe(200);
    expect(h.seen[0]).not.toHaveProperty('stepUpMethod');
    expect(h.seen[0]).not.toHaveProperty('grand');
    expect(answer.result).toEqual({ allowance: { id: 'al-1' } });
    await send(h, AI_SEALED_ROUTES.approval, approval, {
      claims: { summary, fields: { stepUpMethod: 'passkey' } },
    });
    expect(h.seen[1]).toMatchObject({ stepUpMethod: 'passkey' });
    // AP17: the digest is keyed under the sealed slice's step key; a request sealed under another config key, or with
    // no slice, recomputes another summary (or none) and is refused before the route reads it.
    const rotated = { ...RELAY_STEP_KEY, configKeyVersion: 2 };
    for (const slice of [keyedSlice(rotated), null]) {
      const refused = await send(h, AI_SEALED_ROUTES.approval, approval, {
        claims: { summary, fields: {} },
        slice,
      });
      expect(refused.status).toBe(403);
      expect(refused.json).toMatchObject({ code: 'AI_RELAY_SUMMARY_MISMATCH' });
    }
    expect(h.seen).toHaveLength(2);
  });

  it('serves a relay-authored route in clear on the attested leg only', async () => {
    const h = await harness();
    const post = (bearer: string) =>
      h.app.request('/v1/ai/approvals', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${bearer}`,
          'x-config-session': SESSION,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ conversationId: 'conv-1' }),
      });
    const leg = await post(LEG);
    expect(leg.status).toBe(200);
    expect(await leg.json()).toEqual({ clear: true });
    const member = await post(MEMBER);
    expect(member.status).toBe(400);
    expect(((await member.json()) as { code: string }).code).toBe('EXEC_CHANNEL_CLEAR_REFUSED');
  });
});
