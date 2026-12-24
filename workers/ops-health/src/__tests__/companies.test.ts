import { describe, expect, it } from 'vitest';

import { COMPANY_JOBS, companySource, parseCompany } from '../companies';
import { CONFIG, ingestExpected, ingestMaxAgeHours } from '../config';
import type { Env } from '../env';
import { companyIngestToken, handleFetch, runCron } from '../index';
import type { StatusView } from '../state';
import { fakeFetch, fakeSocket, HOUR, harness, MIN, runtime } from './helpers';

const KEY = '0a1b2c3d';
const OTHER = 'ffffffff';
const START = Date.parse('2026-12-24T10:07:00.000Z');
const DAY = 24 * HOUR;
const GRACE = { detect: 1, hourly: 2, daily: 26, 'ai-costs': 26 };
const iso = (at: number) => new Date(at).toISOString();
const connect = (() => fakeSocket({ handshake: new Error('no socket') })) as never;

function send(env: Env, path: string, at: number, body: unknown, token = 'ingest-token') {
  const request = new Request(`https://ops-health.example${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return handleFetch(request, env, runtime(fakeFetch(() => new Response('')).fn, connect, at));
}

const tell = (env: Env, at: number, state: string, since = at, key = KEY) =>
  send(env, '/v1/companies', at, { key, region: 'eu', state, since: iso(since) });

const beat = (env: Env, job: string, at: number, state = 'green', key = KEY) =>
  send(env, '/v1/ingest', at, { source: `cron-ent-${job}-${key}`, state, at: iso(at) });

/** The texts of the mails sent by cron runs at each time. */
async function cron(env: Env, ...times: number[]): Promise<string[]> {
  const mails: string[] = [];
  for (const at of times) {
    const { fn } = fakeFetch((url, init) => {
      if (!url.hostname.startsWith('email.')) return new Response('ok');
      mails.push(String(init?.body));
      return Response.json({ MessageId: 'm' });
    });
    await runCron(env, runtime(fn, connect, at));
  }
  return mails;
}

async function status(env: Env, at: number): Promise<StatusView> {
  const request = new Request('https://ops-health.example/v1/status', {
    headers: { authorization: 'Bearer read-token' },
  });
  const rt = runtime(fakeFetch(() => new Response('')).fn, connect, at);
  return (await handleFetch(request, env, rt)).json();
}

/** Probe id -> state of the company probes. */
async function owed(env: Env, at: number) {
  const { probes } = await status(env, at);
  return Object.fromEntries(
    probes.filter((p) => p.probe.startsWith('compan')).map((p) => [p.probe, p.state])
  );
}

describe('a company that never reported', () => {
  it.each(Object.entries(GRACE))(
    'turns red on %s once %i hours have passed',
    async (job, hours) => {
      const { env } = harness();
      expect((await tell(env, START, 'active')).status).toBe(200);
      const due = START + hours * HOUR;
      await cron(env, due - 10 * MIN, due);
      expect((await owed(env, due))[`company:${KEY}:${job}`]).toBe('green');
      await cron(env, due + 10 * MIN, due + 20 * MIN);
      expect((await owed(env, due + 20 * MIN))[`company:${KEY}:${job}`]).toBe('red');
    }
  );

  it('is named in the next morning mail by its masked key, and stays quiet once it reports', async () => {
    const { env } = harness();
    await tell(env, START, 'active');
    const morning = Date.parse('2026-12-25T06:00:00.000Z');
    const mails = await cron(env, morning - 10 * MIN, morning);
    expect(mails.join()).toContain(`company:${KEY}:hourly`);
    expect(mails.join()).toContain(
      'no report on record; active in eu since 2026-12-24T10:07:00.000Z'
    );
    for (const job of COMPANY_JOBS) await beat(env, job, morning + MIN);
    await cron(env, morning + 10 * MIN, morning + 20 * MIN);
    expect(Object.values(await owed(env, morning + 20 * MIN))).toEqual(Array(5).fill('green'));
  });

  it('counts from the time it became active and not from the report, so a repeated report grants no new grace', async () => {
    const { env } = harness();
    await tell(env, START, 'active');
    const late = START + 3 * HOUR;
    await tell(env, late, 'active', START);
    await cron(env, late, late + 10 * MIN);
    expect((await owed(env, late + 10 * MIN))[`company:${KEY}:hourly`]).toBe('red');
  });

  it('gets the grace per source that its first run needs, inside the age the source may reach', () => {
    expect(CONFIG.ingest.first_report_h).toEqual(GRACE);
    for (const job of COMPANY_JOBS) {
      expect(ingestExpected(`cron-ent-${job}-${KEY}`)).toBe('pattern');
      expect(GRACE[job]).toBeLessThanOrEqual(ingestMaxAgeHours(`cron-ent-${job}-${KEY}`));
    }
  });
});

describe('a company that is suspended or removed', () => {
  it.each(['suspended', 'removed'])(
    'raises nothing when %s, whatever it said or owes',
    async (state) => {
      const { env } = harness();
      await tell(env, START, 'active');
      await beat(env, 'hourly', START + HOUR, 'red');
      await tell(env, START + HOUR + MIN, state);
      // Its fresh red, its stale source and the three it never sent.
      for (const at of [START + HOUR + 10 * MIN, START + 2 * DAY]) {
        expect((await cron(env, at, at + 10 * MIN)).join()).not.toContain(KEY);
        expect(await owed(env, at + 10 * MIN)).toEqual({ companies: 'green' });
        const row = (await status(env, at + 10 * MIN)).ingest[0];
        expect(row).toMatchObject({ state: 'unknown' });
        expect(row.detail).toContain(`the company is ${state}`);
      }
    }
  );

  it('gets its grace again when it is resumed, also for a source it had', async () => {
    const { env } = harness();
    await tell(env, START, 'active');
    await beat(env, 'hourly', START + HOUR);
    await tell(env, START + 2 * HOUR, 'suspended');
    const back = START + 3 * DAY;
    await tell(env, back, 'active');
    await cron(env, back + HOUR, back + HOUR + 10 * MIN);
    const early = await status(env, back + HOUR + 10 * MIN);
    expect(early.ingest[0].state).toBe('green');
    expect(Object.values(await owed(env, back + HOUR + 10 * MIN))).not.toContain('red');
    await cron(env, back + 2 * HOUR + 10 * MIN, back + 2 * HOUR + 20 * MIN);
    // Heard of before, so its own source is the one that is stale.
    expect((await status(env, back + 2 * HOUR + 20 * MIN)).ingest[0].state).toBe('red');
  });

  it('is not brought back by a report repeated late', async () => {
    const { env } = harness();
    await tell(env, START, 'active');
    await tell(env, START + HOUR, 'removed');
    const answer = await tell(env, START + 2 * HOUR, 'active', START);
    expect(await answer.json()).toEqual({ ok: true, kept: true });
    expect((await status(env, START + 2 * HOUR)).companies).toEqual([
      { key: KEY, region: 'eu', state: 'removed', since: iso(START + HOUR) },
    ]);
  });
});

describe('the list itself', () => {
  it('is red when a company reports that is not on it, so a lost list never reads as no companies', async () => {
    const { env, storage } = harness();
    await tell(env, START, 'active');
    await beat(env, 'hourly', START + MIN);
    await cron(env, START + 10 * MIN, START + 20 * MIN);
    expect((await owed(env, START + 20 * MIN)).companies).toBe('green');
    storage.data.delete('companies');
    await cron(env, START + 30 * MIN, START + 40 * MIN);
    const view = await status(env, START + 40 * MIN);
    const probe = view.probes.find((p) => p.probe === 'companies');
    expect(probe?.state).toBe('red');
    expect(probe?.detail).toContain(KEY);
    expect(probe?.detail).toContain('./run.sh enterprise report --all');
    expect(view.verdict).toBe('red');
  });

  it('is green and empty when nobody is on it and nobody reports, and knows nothing of the other sources', async () => {
    const { env } = harness();
    await send(env, '/v1/ingest', START, {
      source: 'cron-bench-eu-hourly',
      state: 'green',
      at: iso(START),
    });
    await send(env, '/v1/ingest', START, {
      source: `cron-bench-ent-hourly-${KEY}`,
      state: 'red',
      at: iso(START),
    });
    await cron(env, START, START + 10 * MIN);
    expect(await owed(env, START + 10 * MIN)).toEqual({ companies: 'green' });
  });

  it('keeps an active company red after its last record was forgotten', async () => {
    const { env } = harness();
    await tell(env, START, 'active');
    for (const job of COMPANY_JOBS) await beat(env, job, START + MIN);
    const later = START + 9 * DAY;
    await cron(env, later, later + 10 * MIN, later + 20 * MIN);
    const view = await status(env, later + 20 * MIN);
    expect(view.ingest).toEqual([]);
    expect((await owed(env, later + 20 * MIN))[`company:${KEY}:hourly`]).toBe('red');
  });

  it('is kept however long nothing changes', async () => {
    const { env } = harness();
    await tell(env, START, 'active');
    const later = START + 400 * DAY;
    await cron(env, later, later + 10 * MIN);
    expect((await owed(env, later + 10 * MIN))[`company:${KEY}:daily`]).toBe('red');
  });
});

describe('POST /v1/companies', () => {
  it('takes the shared token alone, and answers nothing about a body before that', async () => {
    const { env } = harness();
    const own = await companyIngestToken('ingest-token', KEY);
    for (const token of [own, 'read-token', 'wrong', '']) {
      const answer = await send(env, '/v1/companies', START, 'not json', token);
      expect(answer.status).toBe(401);
    }
    const request = new Request('https://ops-health.example/v1/companies');
    const rt = runtime(fakeFetch(() => new Response('')).fn, connect, START);
    expect((await handleFetch(request, env, rt)).status).toBe(405);
    expect((await status(env, START)).companies).toEqual([]);
  });

  const good = { key: KEY, region: 'eu', state: 'active', since: iso(START) };
  it.each([
    [{ ...good, key: 'acme' }, 'key'],
    [{ ...good, key: `c${KEY}` }, 'key'],
    [{ ...good, region: 'bench' }, 'region'],
    [{ ...good, state: 'onboarding' }, 'state'],
    [{ ...good, since: 'yesterday' }, 'since'],
    [{ ...good, since: iso(START + HOUR) }, 'future'],
    [null, 'object'],
  ])('refuses %j', async (body, said) => {
    expect(parseCompany(good, START)).toEqual(good);
    const { env } = harness();
    const answer = await send(env, '/v1/companies', START, body);
    expect(answer.status).toBe(400);
    expect(JSON.stringify(await answer.json())).toContain(said);
  });

  it('keeps each company apart', async () => {
    const { env } = harness();
    await Promise.all([tell(env, START, 'active'), tell(env, START, 'suspended', START, OTHER)]);
    expect((await status(env, START)).companies.map((c) => [c.key, c.state])).toEqual([
      [KEY, 'active'],
      [OTHER, 'suspended'],
    ]);
  });
});

it('names the job and the key of a company source, and no other source', () => {
  expect(companySource(`cron-ent-ai-costs-${KEY}`)).toEqual({ job: 'ai-costs', key: KEY });
  for (const source of [
    `cron-ent-all-${KEY}`,
    `cron-ent-hourly-${KEY}0`,
    `cron-bench-ent-hourly-${KEY}`,
    'cron-eu-hourly',
  ]) {
    expect(companySource(source)).toBeNull();
  }
});
