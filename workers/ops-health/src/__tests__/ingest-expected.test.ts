import { describe, expect, it } from 'vitest';

import { CONFIG, ingestExpected, type OpsHealthConfig } from '../config';
import type { Env } from '../env';
import { companyIngestToken, handleFetch, runCron } from '../index';
import { fakeFetch, fakeSocket, HOUR, harness, MIN, runtime, T0 } from './helpers';

const TARGETS = JSON.stringify({
  version: 1,
  probes: [{ id: 'app', kind: 'https', host: 'app.example.test' }],
});
const KEY = '0a1b2c3d';
const OTHER = 'ffee0011';
// The same vector is pinned in .ci/rediacc_ci/tests/test_enterprise_secrets.py, so the two derivations cannot drift apart.
const KEY_TOKEN = '31609fa3b6cb16419097c972ad8781f9e0c8e02c589938e3f25b94f9b3abeba3';

const noSocket = () => fakeSocket({ handshake: new Error('no socket in this suite') });

interface Mail {
  subject: string;
  text: string;
}

function mailer(mails: Mail[]) {
  return fakeFetch((url, init) => {
    if (url.hostname.startsWith('email.')) {
      const payload = JSON.parse(String(init?.body));
      mails.push({
        subject: payload.Content.Simple.Subject.Data,
        text: payload.Content.Simple.Body.Text.Data,
      });
      return Response.json({ MessageId: `msg-${mails.length}` });
    }
    if (url.pathname === '/account/api/v1/portal/me') return new Response('', { status: 401 });
    return new Response('', { status: 200 });
  });
}

async function cron(env: Env, mails: Mail[], at: number) {
  await runCron(env, runtime(mailer(mails).fn, noSocket, at));
}

async function post(env: Env, body: unknown, at: number, token: string, raw?: string) {
  const res = await handleFetch(
    new Request('https://ops.example.test/v1/ingest', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: raw ?? JSON.stringify(body),
    }),
    env,
    runtime(fakeFetch(() => new Response('')).fn, noSocket, at)
  );
  return res.status;
}

async function view(env: Env, at: number) {
  const res = await handleFetch(
    new Request('https://ops.example.test/v1/status', {
      headers: { authorization: 'Bearer read-token' },
    }),
    env,
    runtime(fakeFetch(() => new Response('')).fn, noSocket, at)
  );
  return (await res.json()) as {
    verdict: string;
    ingest: { source: string; state: string; at: string; detail: string }[];
  };
}

function beat(source: string, at: number, state = 'green') {
  return { source, state, detail: '4 jobs ok', at: new Date(at).toISOString() };
}

/** Every region and bench cron source the shipped config must expect: 3 regions x (prod, bench) x 3 jobs. */
function cronSources(): string[] {
  const scopes = ['eu', 'us', 'asia'].flatMap((region) => [region, `bench-${region}`]);
  const jobs = ['hourly', 'daily', 'detect'];
  return scopes.flatMap((scope) => jobs.map((job) => `cron-${scope}-${job}`));
}

describe('ingestExpected', () => {
  const config: OpsHealthConfig = {
    ...CONFIG,
    ingest: {
      ...CONFIG.ingest,
      max_age_h: { default: 24 },
      expected: ['cron-eu-hourly', 'cron-ent-hourly-*'],
    },
  };

  it('tells an exact key from a pattern key, and leaves the rest unexpected', () => {
    expect(ingestExpected('cron-eu-hourly', config)).toBe('exact');
    expect(ingestExpected(`cron-ent-hourly-${KEY}`, config)).toBe('pattern');
    expect(ingestExpected('cron-eu-daily', config)).toBeNull();
    expect(ingestExpected('cron-ent-hourly-*', config)).toBe('pattern');
    expect(
      ingestExpected('x', {
        ...CONFIG,
        ingest: { max_age_h: {}, first_report_h: CONFIG.ingest.first_report_h },
      })
    ).toBeNull();
  });

  it('the shipped config expects every region, bench and company cron job, each with its own age limit', () => {
    const sources = cronSources();
    expect(sources).toHaveLength(18);
    for (const source of sources) {
      expect(ingestExpected(source)).toBe('exact');
      expect(Object.hasOwn(CONFIG.ingest.max_age_h, source)).toBe(true);
    }
    for (const job of ['hourly', 'daily', 'detect', 'ai-costs']) {
      expect(ingestExpected(`cron-ent-${job}-${KEY}`)).toBe('pattern');
    }
    expect(ingestExpected('local-machines')).toBeNull();
  });
});

describe('a stopped cron goes red (expected sources)', () => {
  it('turns red past its max_age_h, mails once, and mails "recovered" on the next heartbeat', async () => {
    const { env } = harness({ OPS_HEALTH_TARGETS: TARGETS });
    const mails: Mail[] = [];
    expect(await post(env, beat('cron-eu-hourly', T0), T0, 'ingest-token')).toBe(200);
    await cron(env, mails, T0 + MIN);
    expect(mails).toHaveLength(0);
    expect((await view(env, T0 + 2 * MIN)).verdict).not.toBe('red');

    const late = T0 + 2 * HOUR + 10 * MIN;
    await cron(env, mails, late);
    expect(mails).toHaveLength(0); // a cron source is routine (D-mail): it waits for the daily digest
    const stale = await view(env, late + MIN);
    expect(stale.verdict).toBe('red');
    const row = stale.ingest.find((r) => r.source === 'cron-eu-hourly');
    // The row carries the read time, so a reader judging freshness by `at` counts it red too.
    expect(row).toMatchObject({ state: 'red', at: new Date(late + MIN).toISOString() });

    const digest1 = Date.parse('2026-11-05T06:00:00.000Z');
    await cron(env, mails, digest1);
    expect(mails).toHaveLength(1);
    expect(mails[0].text).toContain('cron-eu-hourly');
    expect(mails[0].text).toContain('stale: no heartbeat since');

    await cron(env, mails, digest1 + 10 * MIN);
    expect(mails).toHaveLength(1); // no remail inside remail_hours

    const back = digest1 + 20 * MIN;
    expect(await post(env, beat('cron-eu-hourly', back), back, 'ingest-token')).toBe(200);
    await cron(env, mails, back + MIN);
    expect(mails).toHaveLength(1); // the recovery waits for the next daily digest
    const next = digest1 + 24 * HOUR;
    expect(await post(env, beat('cron-eu-hourly', next - MIN), next - MIN, 'ingest-token')).toBe(
      200
    );
    await cron(env, mails, next);
    expect(mails).toHaveLength(2);
    expect(mails[1].subject).toContain('1 recovered');
  });

  it('an unexpected source never turns red for age alone', async () => {
    const { env } = harness({ OPS_HEALTH_TARGETS: TARGETS });
    const mails: Mail[] = [];
    await post(env, beat('local-machines', T0), T0, 'ingest-token');
    await cron(env, mails, T0 + 30 * HOUR);
    expect(mails).toHaveLength(0);
    const row = (await view(env, T0 + 30 * HOUR)).ingest.find((r) => r.source === 'local-machines');
    expect(row?.state).toBe('green');
  });

  it('a company source retires after retire_h; a region source never does', async () => {
    const { env } = harness({ OPS_HEALTH_TARGETS: TARGETS });
    const mails: Mail[] = [];
    const company = `cron-ent-daily-${KEY}`;
    await post(env, beat(company, T0), T0, 'ingest-token');
    await post(env, beat('cron-us-daily', T0), T0, 'ingest-token');
    const week = (CONFIG.ingest.retire_h ?? 0) * HOUR;
    expect(week).toBeGreaterThan(0);
    await cron(env, mails, T0 + week - HOUR);
    expect((await view(env, T0 + week - HOUR)).ingest.map((r) => r.source)).toContain(company);
    await cron(env, mails, T0 + week + HOUR);
    const sources = (await view(env, T0 + week + HOUR)).ingest.map((r) => r.source);
    expect(sources).not.toContain(company);
    expect(sources).toContain('cron-us-daily');
  });
});

describe('the nightly AI cost check of a company', () => {
  const SOURCE = `cron-ent-ai-costs-${KEY}`;
  /** 03:00 of the night after the last checked day, whose end is the `at` of every later report. */
  const NIGHT = Date.parse('2026-12-24T03:00:00.000Z');
  const DAY_END = Date.parse('2026-12-24T00:00:00.000Z');
  const DAY = 24 * HOUR;
  const row = async (env: Env, at: number) =>
    (await view(env, at)).ingest.find((r) => r.source === SOURCE);

  it.each([
    ['the check fails, and each night says so', true],
    ['the company stops reporting', false],
  ])('turns red after two missed nights when %s, and mails that morning', async (_name, posts) => {
    const { env } = harness({ OPS_HEALTH_TARGETS: TARGETS });
    const mails: Mail[] = [];
    await post(env, beat(SOURCE, DAY_END), NIGHT, KEY_TOKEN);
    const miss = async (night: number) => {
      if (posts) await post(env, beat(SOURCE, DAY_END, 'unknown'), night, KEY_TOKEN);
      await cron(env, mails, night + 3 * HOUR);
    };
    await miss(NIGHT + DAY);
    expect(mails).toHaveLength(0);
    expect((await row(env, NIGHT + DAY + 20 * HOUR))?.state).toBe(posts ? 'unknown' : 'green');
    await miss(NIGHT + 2 * DAY);
    expect((await row(env, NIGHT + 2 * DAY + 3 * HOUR))?.state).toBe('red');
    expect(mails).toHaveLength(1);
    expect(mails[0].text).toContain(SOURCE);
  });

  it('stays red for as long as a failing check reports, and retires once nobody does', async () => {
    const { env } = harness({ OPS_HEALTH_TARGETS: TARGETS });
    const mails: Mail[] = [];
    let night = NIGHT;
    for (; night <= NIGHT + 12 * DAY; night += DAY) {
      await post(env, beat(SOURCE, DAY_END, 'unknown'), night, KEY_TOKEN);
      await cron(env, mails, night + 20 * HOUR);
    }
    // Far past retire_h by its own `at`, but heard of last night.
    expect((await row(env, night))?.state).toBe('red');
    await cron(env, mails, night + 8 * DAY);
    expect(await row(env, night + 8 * DAY)).toBeUndefined();
  });

  it('is green again with the next checked day', async () => {
    const { env } = harness({ OPS_HEALTH_TARGETS: TARGETS });
    await post(env, beat(SOURCE, DAY_END), NIGHT, KEY_TOKEN);
    expect((await row(env, NIGHT + 3 * DAY))?.state).toBe('red');
    await post(env, beat(SOURCE, DAY_END + 3 * DAY), NIGHT + 3 * DAY, KEY_TOKEN);
    expect((await row(env, NIGHT + 3 * DAY + HOUR))?.state).toBe('green');
  });
});

describe('per-company ingest tokens', () => {
  it('derives the pinned vector', async () => {
    expect(await companyIngestToken('ingest-token', KEY)).toBe(KEY_TOKEN);
  });

  it('a company token posts its own sources, and nothing else', async () => {
    const { env } = harness();
    for (const job of ['hourly', 'daily', 'detect', 'ai-costs']) {
      expect(await post(env, beat(`cron-ent-${job}-${KEY}`, T0), T0, KEY_TOKEN)).toBe(200);
    }
    expect(await post(env, beat(`cron-ent-hourly-${OTHER}`, T0), T0, KEY_TOKEN)).toBe(401);
    expect(await post(env, beat('cron-eu-hourly', T0), T0, KEY_TOKEN)).toBe(401);
    // The catch-all job `all` has no expected row, so a company token cannot store it (it would never alert).
    expect(await post(env, beat(`cron-ent-all-${KEY}`, T0), T0, KEY_TOKEN)).toBe(401);
    expect(await post(env, beat(`cron-ent-hourly-${KEY}x`, T0), T0, KEY_TOKEN)).toBe(401);
    // Nothing about the body is answered before a company caller is authorized.
    expect(await post(env, null, T0, KEY_TOKEN, 'not json')).toBe(401);
    expect(
      await post(env, { source: `cron-ent-hourly-${KEY}`, state: 'amber', at: 'x' }, T0, KEY_TOKEN)
    ).toBe(401);
    expect(await post(env, beat(`cron-ent-hourly-${KEY}`, T0), T0, 'wrong')).toBe(401);
    // The shared token still posts any source, and still gets its 400s.
    expect(await post(env, beat(`cron-ent-hourly-${OTHER}`, T0), T0, 'ingest-token')).toBe(200);
    expect(await post(env, null, T0, 'ingest-token', 'not json')).toBe(400);
  });

  it('no shared token configured: a company token is refused too', async () => {
    const { env } = harness({ OPS_HEALTH_INGEST_TOKEN: undefined });
    expect(await post(env, beat(`cron-ent-hourly-${KEY}`, T0), T0, KEY_TOKEN)).toBe(401);
    expect(await post(env, beat(`cron-ent-hourly-${KEY}`, T0), T0, '')).toBe(401);
  });
});
