/**
 * A route that answers a null-body status (204, 205, 304) on a sealed session: the real status rides
 * inside the sealed frame, the outer response is a 200 that carries the stream (review 73c9da8d.3).
 */

import {
  deriveExecChannelKeys,
  ExecChannelClient,
  ExecChannelExecutor,
  encodeFrameHeader,
  openResponseStream,
  SEALED_REQUEST_HEADER,
  sealRequest,
} from '@rediacc/shared/config-crypto';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { sealedChannelMiddleware } from '../sealed-channel.js';
import type { SessionPrincipal, SessionStore } from '../sessions.js';

const SESSION = 'sess-null';
const CONTEXT = { sessionId: SESSION, orgId: 'org-1', target: 'dev' };
const TOKEN = 'rdt_member';
const PRINCIPAL: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-1',
  userEmail: 'u@example.com',
  orgRole: 'member',
};

async function harness() {
  const keys = await deriveExecChannelKeys(new Uint8Array(32).fill(5), new Uint8Array(16), 'n');
  const executor = new ExecChannelExecutor(keys, CONTEXT);
  const client = new ExecChannelClient(keys, CONTEXT);
  const sessions = {
    sealedChannel: (id: string) => (id === SESSION ? executor : undefined),
    channelFor: (id: string) => (id === SESSION ? executor : undefined),
  } as unknown as SessionStore;
  const app = new Hono();
  app.use(
    '*',
    sealedChannelMiddleware(sessions, () => Promise.resolve(PRINCIPAL))
  );
  for (const status of [204, 205, 304] as const) {
    app.get(`/null/${status}`, (c) => c.body(null, status));
  }
  app.get('/ok', (c) => c.text('fine'));
  return { app, client };
}

async function sealedGet(path: string) {
  const { app, client } = await harness();
  const frame = await sealRequest(client, { method: 'GET', path });
  const res = await app.request(path, {
    headers: {
      authorization: `Bearer ${TOKEN}`,
      'x-config-session': SESSION,
      [SEALED_REQUEST_HEADER]: encodeFrameHeader(frame),
    },
  });
  if (!res.body) throw new Error('no answer body');
  const opened = await openResponseStream(client, frame.n, res.body);
  return {
    outer: res.status,
    inner: opened.head.status,
    text: await new Response(opened.body).text(),
  };
}

describe('a null-body status on a sealed session', () => {
  it.each([204, 205, 304])(
    'seals a %i answer: the status rides inside the frame',
    async (status) => {
      const answer = await sealedGet(`/null/${status}`);
      expect(answer.outer).toBe(200);
      expect(answer.inner).toBe(status);
      expect(answer.text).toBe('');
    }
  );

  it('control: an ordinary answer keeps its own status outside and inside', async () => {
    const answer = await sealedGet('/ok');
    expect(answer.outer).toBe(200);
    expect(answer.inner).toBe(200);
    expect(answer.text).toBe('fine');
  });
});
