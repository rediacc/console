import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ProviderOutcome,
  ProviderReport,
} from '../../../../packages/shared/src/ai-credits/provider-report.js';

vi.mock('cloudflare:workers', () => import('./helpers/cloudflare-workers.js'));

const { CreditLedger, CreditLedgerGate } = await import('../credit-ledger.js');

/** The news ops-health gets about a provider: said once when it turns bad and once when it is over. */

const T0 = Date.parse('2026-12-24T12:00:00.000Z');
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const URL_ = 'https://ops-health.test/v1/ingest';
const REGION = { REGION: 'eu', ENVIRONMENT: 'edge' };

interface Post {
  source: string;
  state: string;
  detail: string;
  at: string;
}

/** One provider's object behind the gate, over real SQLite, and what ops-health was sent. */
function health(vars: Record<string, unknown> = REGION) {
  const sqlite = new DatabaseSync(':memory:');
  let alarm: number | null = null;
  const posts: Post[] = [];
  const tokens: (string | null)[] = [];
  const ingest: { status: number; gate?: Promise<void>; refuses?: string } = { status: 200 };
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    if (input !== URL_) throw new Error(`unexpected request to ${input}`);
    await ingest.gate;
    if (ingest.status !== 200) return new Response('', { status: ingest.status });
    if (ingest.refuses && String(init.body).includes(ingest.refuses)) {
      return new Response('', { status: 401 });
    }
    tokens.push(new Headers(init.headers).get('authorization'));
    posts.push(JSON.parse(String(init.body)) as Post);
    return Response.json({ ok: true });
  });
  const objects = new Map<string, InstanceType<typeof CreditLedger>>();
  const env: Record<string, unknown> = {
    OPS_HEALTH_INGEST_URL: URL_,
    OPS_HEALTH_INGEST_TOKEN: 'ingest-secret',
    ...vars,
  };
  const make = (name: string) =>
    new CreditLedger(
      {
        id: { name },
        storage: {
          sql: {
            exec: (query: string, ...bindings: never[]) => {
              const rows = sqlite.prepare(query).all(...bindings);
              return { toArray: () => rows };
            },
          },
          getAlarm: () => Promise.resolve(alarm),
          setAlarm: (at: number) => {
            alarm = at;
            return Promise.resolve();
          },
        },
      } as never,
      env as never
    );
  const namespace = {
    idFromName: (name: string) => name,
    get: (name: string) => {
      const object = objects.get(name) ?? make(name);
      objects.set(name, object);
      return object;
    },
    jurisdiction: () => namespace,
  };
  env.CREDIT_LEDGER = namespace;
  const gate = new CreditLedgerGate({} as never, env as never);
  let lag = 0;
  const say = (outcome: ProviderOutcome, extra: Partial<ProviderReport> = {}) =>
    gate.reportProvider({ provider: 'anthropic', sentAtMs: Date.now() - lag, outcome, ...extra });
  return {
    posts,
    tokens,
    ingest,
    objects,
    say,
    lagBy: (ms: number) => {
      lag = ms;
    },
    alarmAt: () => alarm,
    ring: async () => {
      if (alarm === null) throw new Error('no alarm is set');
      vi.setSystemTime(alarm);
      alarm = null;
      for (const object of objects.values()) await object.alarm();
    },
  };
}

const NO_CREDIT: ProviderOutcome = { kind: 'refused', reason: 'credit', status: 402 };
const DOWN: ProviderOutcome = { kind: 'failed', status: 529 };
const OK: ProviderOutcome = { kind: 'ok' };

beforeEach(() => {
  vi.useFakeTimers({ now: T0, toFake: ['Date'] });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

type Say = ReturnType<typeof health>['say'];

/** Five failures over a minute: an outage. */
async function goDown(say: Say) {
  for (let call = 0; call < 4; call++) await say(DOWN);
  later(MINUTE);
  await say(DOWN);
}

/** Two answers that serve nothing: the outage is over, and our account is as it was. */
async function comeBack(say: Say) {
  await say({ kind: 'answered' });
  await say({ kind: 'answered' });
}

describe('a provider that refuses our account', () => {
  it('is told at the first refusal, once, with the reason, and again when it is over', async () => {
    const { posts, tokens, say } = health();
    for (let i = 0; i < 20; i++) {
      await say(NO_CREDIT);
      later(SECOND);
    }
    expect(posts).toEqual([
      {
        source: 'ai-account-anthropic-eu',
        state: 'red',
        detail: expect.stringMatching(/no credit is left.*HTTP 402/),
        at: new Date(T0).toISOString(),
      },
    ]);
    expect(tokens).toEqual(['Bearer ingest-secret']);
    await say(OK);
    await say(OK);
    expect(posts.map((p) => p.state)).toEqual(['red', 'green']);
    expect(posts[1]?.detail).toContain('again');
    // And the next time is news again.
    later(MINUTE);
    await say(NO_CREDIT);
    expect(posts.map((p) => p.state)).toEqual(['red', 'green', 'red']);
  });

  it('is not over because a call from before the refusal ends well', async () => {
    const { posts, say, lagBy } = health();
    await say(NO_CREDIT);
    later(MINUTE);
    lagBy(2 * MINUTE);
    await say(OK);
    expect(posts.map((p) => p.state)).toEqual(['red']);
    lagBy(0);
    await say(OK);
    expect(posts.map((p) => p.state)).toEqual(['red', 'green']);
  });

  it('is not over because the provider answers a call with another error', async () => {
    const { posts, say } = health();
    await say(NO_CREDIT);
    later(MINUTE);
    await say({ kind: 'answered' });
    await say(DOWN);
    expect(posts.map((p) => p.state)).toEqual(['red']);
  });

  it('names a new reason when it changes', async () => {
    const { posts, say } = health();
    const reasons = [
      ['credit', 402, /no credit is left/],
      ['key', 401, /key is not accepted/],
      ['blocked', 400, /organization is disabled/],
      ['spend-limit', 429, /spend limit/],
      ['permission', 403, /may not/],
      ['gateway', 401, /gateway/],
      ['budget', 429, /budget/],
    ] as const;
    for (const [reason, status] of reasons) {
      await say({ kind: 'refused', reason, status });
      await say({ kind: 'refused', reason, status });
      later(MINUTE);
    }
    expect(posts).toHaveLength(reasons.length);
    for (const [i, [, status, words]] of reasons.entries()) {
      expect(posts[i]?.detail).toMatch(words);
      expect(posts[i]?.detail).toContain(`HTTP ${status}`);
    }
  });

  it('is told again after a day of refusals, so that the report does not grow old', async () => {
    const { posts, say } = health();
    await say(NO_CREDIT);
    later(23 * 60 * MINUTE);
    await say(NO_CREDIT);
    expect(posts).toHaveLength(1);
    later(2 * 60 * MINUTE);
    await say(NO_CREDIT);
    expect(posts.map((p) => p.state)).toEqual(['red', 'red']);
  });
});

describe('reports that come while one is being posted', () => {
  it('post nothing twice and lose no change', async () => {
    const { posts, ingest, say } = health();
    let open = () => {};
    ingest.gate = new Promise((resolve) => {
      open = resolve;
    });
    const said = [say(NO_CREDIT)];
    // The first post is on its way.
    await new Promise((resolve) => setTimeout(resolve, 5));
    said.push(say(NO_CREDIT), say(NO_CREDIT));
    later(SECOND);
    said.push(say(OK));
    await new Promise((resolve) => setTimeout(resolve, 5));
    open();
    await Promise.all(said);
    expect(posts.map((p) => p.state)).toEqual(['red', 'green']);
  });
});

describe('a provider that is down', () => {
  it('is told after five failures in a row over a minute, apart from our account', async () => {
    const { posts, say } = health();
    for (let i = 0; i < 4; i++) {
      await say(DOWN);
      later(20 * SECOND);
    }
    expect(posts).toEqual([]);
    await say(DOWN);
    await say(DOWN);
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ source: 'ai-outage-anthropic-eu', state: 'red' });
    expect(posts[0]?.detail).toMatch(/5 calls in a row.*HTTP 529.*not about our account/);
    // One answer may be luck; two in a row are the end.
    later(MINUTE);
    await say(OK);
    expect(posts).toHaveLength(1);
    await say(OK);
    expect(posts.map((p) => p.state)).toEqual(['red', 'green']);
  });

  it('is not told for a burst of retries, or while calls between them are answered', async () => {
    const { posts, say } = health();
    for (let i = 0; i < 10; i++) await say(DOWN);
    expect(posts).toEqual([]);
    for (let i = 0; i < 10; i++) {
      later(MINUTE);
      await say(DOWN);
      await say(DOWN);
      later(SECOND);
      await say({ kind: 'answered' });
    }
    // The burst and the first failures of the loop were one row until the first answer.
    expect(posts.filter((p) => p.state === 'red').length).toBeLessThanOrEqual(1);
  });

  it('does not count a call that hung while later ones were answered', async () => {
    const { posts, say, lagBy } = health();
    later(10 * MINUTE);
    await say(OK);
    lagBy(5 * MINUTE);
    for (let i = 0; i < 6; i++) {
      await say({ kind: 'failed', status: 0 });
      later(20 * SECOND);
    }
    expect(posts).toEqual([]);
  });

  it('says so when no answer came at all', async () => {
    const { posts, say } = health();
    for (let i = 0; i < 6; i++) {
      await say({ kind: 'failed', status: 0 });
      later(20 * SECOND);
    }
    expect(posts[0]?.detail).toContain('no answer');
  });
});

describe('who says it, and to whom', () => {
  it('keeps the providers apart, and an organization out of it', async () => {
    const { posts, say, objects } = health();
    await say(NO_CREDIT);
    await say({ kind: 'refused', reason: 'budget', status: 429 }, { provider: 'cloudflare' });
    expect(posts.map((p) => p.source)).toEqual([
      'ai-account-anthropic-eu',
      'ai-account-cloudflare-eu',
    ]);
    expect([...objects.keys()]).toEqual(['provider:anthropic', 'provider:cloudflare']);
  });

  it("speaks for a company under the company's own masked key alone", async () => {
    const { posts, say } = health({ REGION: 'eu', OPS_HEALTH_COMPANY_KEY: 'a1b2c3d4' });
    await say(NO_CREDIT);
    expect(posts.map((p) => p.source)).toEqual(['ai-account-anthropic-ent-a1b2c3d4']);
  });

  it('marks a bench, which wakes nobody', async () => {
    const { posts, say } = health({ REGION: 'eu', ENVIRONMENT: 'bench' });
    await say(NO_CREDIT);
    expect(posts.map((p) => p.source)).toEqual(['bench-ai-account-anthropic-eu']);
  });

  it('takes nothing but the fixed words, whatever the proxy sends', async () => {
    const { posts, objects, say } = health();
    const secret = 'customer text sk-ant-secret';
    for (const outcome of [
      { kind: 'refused', reason: secret, status: 402 },
      { kind: 'refused', reason: 'credit', status: secret },
      { kind: secret },
      null,
    ]) {
      await say(outcome as never);
    }
    await say(NO_CREDIT, { provider: secret as never });
    expect(posts).toEqual([]);
    expect(objects.size).toBe(0);
    await say({ ...NO_CREDIT, message: secret } as never, { note: secret } as never);
    expect(posts).toHaveLength(1);
    expect(JSON.stringify(posts)).not.toContain('secret');
  });
});

describe('an ops-health that does not take the report', () => {
  it('is asked again by the alarm, less and less often, until it does', async () => {
    const { posts, ingest, say, ring, alarmAt } = health();
    ingest.status = 503;
    await say(NO_CREDIT);
    const waits: number[] = [];
    for (let i = 0; i < 8; i++) {
      waits.push((alarmAt() ?? 0) - Date.now());
      await ring();
    }
    expect(waits.slice(0, 3)).toEqual([MINUTE, 2 * MINUTE, 4 * MINUTE]);
    expect(Math.max(...waits)).toBe(60 * MINUTE);
    ingest.status = 200;
    await ring();
    expect(posts.map((p) => p.state)).toEqual(['red']);
    expect(alarmAt()).toBeNull();
  });

  it('is asked less and less often for one kind of news also while it takes the other', async () => {
    const { posts, ingest, say, ring, alarmAt } = health();
    ingest.refuses = 'ai-account-';
    await say(NO_CREDIT);
    const waits: number[] = [];
    for (const outage of [true, false, true]) {
      waits.push((alarmAt() ?? 0) - Date.now());
      // Before each alarm an outage begins or ends, which is news of the other kind.
      await (outage ? goDown(say) : comeBack(say));
      await ring();
    }
    expect(waits).toEqual([MINUTE, 2 * MINUTE, 4 * MINUTE]);
    expect(posts.map((p) => [p.source, p.state])).toEqual(
      ['red', 'green', 'red'].map((state) => ['ai-outage-anthropic-eu', state])
    );
  });

  it('that comes back when the news is over is told of the next one at once', async () => {
    const { posts, ingest, say, ring } = health();
    ingest.status = 503;
    await say(NO_CREDIT);
    later(SECOND);
    await say(OK);
    ingest.status = 200;
    await ring();
    expect(posts).toEqual([]);
    later(MINUTE);
    await say(NO_CREDIT);
    expect(posts.map((p) => p.state)).toEqual(['red']);
  });

  it('is not asked between the alarms by the calls that go on failing', async () => {
    const { ingest, say, posts } = health();
    ingest.status = 503;
    await say(NO_CREDIT);
    ingest.status = 200;
    later(SECOND);
    await say(NO_CREDIT);
    expect(posts).toEqual([]);
  });

  it('is not missed where there is none', async () => {
    const { say, alarmAt, posts } = health({ ...REGION, OPS_HEALTH_INGEST_URL: undefined });
    await say(NO_CREDIT);
    expect(posts).toEqual([]);
    expect(alarmAt()).toBeNull();
  });
});
