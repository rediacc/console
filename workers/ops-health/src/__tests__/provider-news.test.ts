import { describe, expect, it } from 'vitest';

import { companySource } from '../companies';
import { ingestExpected, ingestMaxAgeHours } from '../config';
import type { Env } from '../env';
import { companyIngestToken, handleFetch, runCron } from '../index';
import { fakeFetch, fakeSocket, HOUR, harness, MIN, runtime } from './helpers';

/** The news about a provider of Rediacc AI (workers/account/src/provider-health.ts): mailed within one cron run, once, and again when it is over. */

const KEY = '0a1b2c3d';
const START = Date.parse('2026-12-24T10:07:00.000Z');
const iso = (at: number) => new Date(at).toISOString();
const connect = (() => fakeSocket({ handshake: new Error('no socket') })) as never;
const ACCOUNT = 'ai-account-anthropic-eu';

function post(env: Env, path: string, at: number, body: object, token = 'ingest-token') {
  const request = new Request(`https://ops-health.example${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return handleFetch(request, env, runtime(fakeFetch(() => new Response('')).fn, connect, at));
}

const say = (env: Env, source: string, at: number, state: string, token?: string) =>
  post(env, '/v1/ingest', at, { source, state, detail: `${state} words`, at: iso(at) }, token);

/** The mails of one cron run that name `source`. */
async function mailsOf(env: Env, source: string, at: number): Promise<string[]> {
  const mails: string[] = [];
  const { fn } = fakeFetch((url, init) => {
    if (!url.hostname.startsWith('email.')) return new Response('ok');
    mails.push(String(init?.body));
    return Response.json({ MessageId: 'm' });
  });
  await runCron(env, runtime(fn, connect, at));
  return mails.filter((mail) => mail.includes(source));
}

describe('news about a provider', () => {
  it('is mailed at the next cron run as an emergency, once, and again when it is over', async () => {
    const { env } = harness();
    await say(env, ACCOUNT, START, 'red');
    const [first, ...more] = await mailsOf(env, ACCOUNT, START + 3 * MIN);
    expect(more).toEqual([]);
    expect(first).toContain('[EMERGENCY]');
    expect(first).toContain('red words');
    expect(await mailsOf(env, ACCOUNT, START + 13 * MIN)).toEqual([]);
    await say(env, ACCOUNT, START + 20 * MIN, 'green');
    const [over] = await mailsOf(env, ACCOUNT, START + 23 * MIN);
    expect(over).toContain('RECOVERED');
  });

  it('is repeated each day for a week while nothing says that it is over', async () => {
    const { env } = harness();
    await say(env, ACCOUNT, START, 'red');
    await mailsOf(env, ACCOUNT, START + 3 * MIN);
    for (const day of [1, 2, 6]) {
      expect(await mailsOf(env, ACCOUNT, START + 3 * MIN + day * 24 * HOUR)).toHaveLength(1);
    }
  });

  it('is no heartbeat: silence is not red', () => {
    for (const source of [ACCOUNT, 'ai-outage-cloudflare-us', `ai-account-anthropic-ent-${KEY}`]) {
      expect(ingestExpected(source)).toBeNull();
      expect(ingestMaxAgeHours(source)).toBe(168);
    }
  });

  it('of a bench waits for the morning', async () => {
    const { env } = harness();
    // The digest of this morning is out.
    await mailsOf(env, ACCOUNT, START);
    await say(env, `bench-${ACCOUNT}`, START, 'red');
    expect(await mailsOf(env, ACCOUNT, START + 3 * MIN)).toEqual([]);
    const [morning, ...more] = await mailsOf(env, ACCOUNT, START + 24 * HOUR);
    expect(morning).toContain('red words');
    expect(morning).not.toContain('[EMERGENCY]');
    expect(more).toEqual([]);
  });
});

describe("a company's own token", () => {
  it('says it for that company alone, and for the known providers', async () => {
    const { env } = harness();
    const own = await companyIngestToken('ingest-token', KEY);
    const status = async (source: string) => (await say(env, source, START, 'red', own)).status;
    expect(await status(`ai-account-anthropic-ent-${KEY}`)).toBe(200);
    expect(await status(`ai-outage-cloudflare-ent-${KEY}`)).toBe(200);
    for (const source of [
      'ai-account-anthropic-ent-ffffffff',
      ACCOUNT,
      `ai-account-other-ent-${KEY}`,
      `ai-news-anthropic-ent-${KEY}`,
    ]) {
      expect(await status(source)).toBe(401);
    }
  });

  it('owes no such report, and is not judged on one once the company is suspended', async () => {
    const { env } = harness();
    const source = `ai-account-anthropic-ent-${KEY}`;
    expect(companySource(source)).toEqual({ job: null, key: KEY });
    const company = { key: KEY, region: 'eu', since: iso(START) };
    await post(env, '/v1/companies', START, { ...company, state: 'active' });
    await say(env, source, START, 'red');
    expect(await mailsOf(env, source, START + MIN)).toHaveLength(1);
    const later = START + 2 * MIN;
    await post(env, '/v1/companies', later, { ...company, state: 'suspended', since: iso(later) });
    expect(await mailsOf(env, source, START + 30 * HOUR)).toEqual([]);
  });
});
