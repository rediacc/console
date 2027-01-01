/** The nightly clean-up against a fake of Cloudflare's log API whose switches are the ways an answer can be wrong. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({ WorkerEntrypoint: class {} }));

import config from '../../../../.ci/config/ai-gateway.json' with { type: 'json' };
import opsHealth from '../../../../.ci/config/ops-health.json' with { type: 'json' };
import { heartbeatSource } from '../../../../private/account/src/services/cron-heartbeat.js';
import worker, { AiCosts } from '../ai-costs';
import { limitFor } from '../ai-gateway-log';
import { type CleanUpEnv, cleanUp } from '../ai-log-cleanup';
import { DAY_MS, KEEP_DAYS, READ_BACK_DAYS } from '../ai-log-days';

const NOW = Date.parse('2027-02-01T05:43:00.000Z');
const KNOWN = Object.keys(config.gateways);
const DELETES = 'token-that-deletes';
const READS = 'token-that-reads';
const INGEST = 'https://ops-health.example/v1/ingest';
const ENV = {
  AI_LOG_CLEANUP_TOKEN: DELETES,
  AI_GATEWAY_LOGS_TOKEN: READS,
  AI_GATEWAY_ACCOUNT_ID: 'acct1',
  AI_GATEWAY_ID: 'rediacc-eu',
  AI_LOG_KNOWN_GATEWAYS: '',
  REGION: 'eu',
  ENVIRONMENT: 'production',
  OPS_HEALTH_INGEST_URL: INGEST,
  OPS_HEALTH_INGEST_TOKEN: 'ingest-token',
};
const WATCHER = { ...ENV, AI_LOG_KNOWN_GATEWAYS: KNOWN.join(',') };

const at = (days: number) => new Date(NOW - days * DAY_MS).toISOString();
const many = (n: number, days: number) => Array.from({ length: n }, (_, i) => days + i / 1000);

interface Report {
  source: string;
  state: string;
  detail: string;
}

/** The gateways and their logs, given as days of age. */
class Cloudflare {
  logs: Record<string, string[]>;
  calls: { method: string; gateway: string; limit: string | null }[] = [];
  reports: Report[] = [];
  tokens = new Set<string | null>();
  answers: Record<string, unknown> = {};
  readonly faults = new Set<'reads-all'>();
  /** A delete that ignores the filter, and takes the oldest or the newest first. */
  deletes: 'filtered' | 'oldest' | 'newest' | 'nothing' = 'filtered';
  /** Reads that still show a log as it was before a delete. */
  lag: string[][] = [];

  constructor(ages: Record<string, number[]> = {}) {
    const names = [...new Set([...KNOWN, 'default', ...Object.keys(ages)])];
    this.logs = Object.fromEntries(names.map((n) => [n, (ages[n] ?? []).map(at).sort()]));
    vi.stubGlobal('fetch', (input: string | URL, init: RequestInit) =>
      Promise.resolve(this.answer(new URL(input), init))
    );
  }

  onDelete?: (before: string[]) => void;

  private answer(url: URL, init: RequestInit): Response {
    if (url.href === INGEST) {
      this.reports.push(JSON.parse(String(init.body)) as Report);
      return Response.json({ ok: true });
    }
    this.tokens.add(new Headers(init.headers).get('authorization'));
    const method = init.method === 'DELETE' ? 'DELETE' : 'GET';
    const [gateway = '', logs] = (url.pathname.split('/ai-gateway/gateways')[1] ?? '')
      .split('/')
      .slice(1);
    this.calls.push({ method, gateway, limit: url.searchParams.get('limit') });
    const planned = this.answers[`${method} ${gateway}`];
    if (planned !== undefined) return Response.json(planned);
    if (!gateway) {
      return Response.json({ success: true, result: this.names().map((id) => ({ id })) });
    }
    expect(logs).toBe('logs');
    return Response.json(this.log(method, gateway, url.searchParams));
  }

  private readonly names = () => Object.keys(this.logs);

  private log(method: string, gateway: string, query: URLSearchParams): unknown {
    const held = (method === 'GET' ? this.lag.shift() : undefined) ?? this.logs[gateway] ?? [];
    const [{ key, operator, value }] = JSON.parse(query.get('filters') ?? '') as [
      { key: string; operator: 'lt' | 'gt'; value: [string] },
    ];
    expect([key, query.get('order_by')]).toEqual(['created_at', 'created_at']);
    const hit = held.filter((t) => (operator === 'lt' ? t < value[0] : t > value[0]));
    if (method === 'DELETE') {
      expect([operator, query.get('order_by_direction')]).toEqual(['lt', 'asc']);
      const order = { filtered: hit, oldest: held, newest: [...held].reverse(), nothing: [] };
      const gone = new Set(order[this.deletes].slice(0, Number(query.get('limit'))));
      this.logs[gateway] = held.filter((t) => !gone.has(t));
      this.onDelete?.(held);
      return { success: true };
    }
    const seen = this.faults.has('reads-all') ? held : hit;
    const sorted = query.get('order_by_direction') === 'desc' ? [...seen].reverse() : seen;
    return {
      success: true,
      result: sorted.slice(0, Number(query.get('per_page'))).map((created_at) => ({ created_at })),
      result_info: { total_count: seen.length },
    };
  }

  deleted = () => this.calls.filter((c) => c.method === 'DELETE').map((c) => [c.gateway, c.limit]);
}

const night = async (env: CleanUpEnv = ENV) => {
  await cleanUp(env, () => Promise.resolve());
};

let errors: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a night', () => {
  it('deletes what is older than the limit in its own gateway alone, one entry first, and says so', async () => {
    const cloud = new Cloudflare({ 'rediacc-eu': [40, 30, 21.01, 20.99, 1], 'rediacc-us': [50] });
    await night();
    expect(cloud.logs['rediacc-eu']).toEqual([at(20.99), at(1)]);
    expect(cloud.logs['rediacc-us']).toHaveLength(1);
    expect(cloud.deleted()).toEqual([
      ['rediacc-eu', '1'],
      ['rediacc-eu', '2'],
    ]);
    expect(cloud.reports).toEqual([
      expect.objectContaining({
        source: 'cron-eu-ai-logs',
        state: 'green',
        detail: '3 entries older than 21 days deleted',
      }),
    ]);
  });

  it('reports green when there is nothing to delete, so that silence means it did not run', async () => {
    const cloud = new Cloudflare({ 'rediacc-eu': [1] });
    await night();
    expect(cloud.deleted()).toEqual([]);
    expect(cloud.reports.map((r) => r.state)).toEqual(['green']);
  });

  it('goes on in batches of what Cloudflare takes at most', async () => {
    const cloud = new Cloudflare({ 'rediacc-eu': many(12_000, 30) });
    await night();
    expect(cloud.logs['rediacc-eu']).toEqual([]);
    expect(cloud.deleted().map(([, limit]) => limit)).toEqual(['1', '10000', '1999']);
  });

  it('is what the cron of the Worker starts, and nothing else does', async () => {
    const cloud = new Cloudflare({ 'rediacc-eu': [40] });
    const waited: Promise<unknown>[] = [];
    worker.scheduled({} as never, ENV, {
      waitUntil: (p: Promise<unknown>) => waited.push(p),
    } as never);
    await Promise.all(waited);
    expect(cloud.reports).toHaveLength(1);
    expect(worker.fetch().status).toBe(404);
  });
});

describe('the two tokens', () => {
  it('never meet: the clean-up uses the one that deletes, a company the one that reads', async () => {
    const cloud = new Cloudflare({ 'rediacc-eu': [40] });
    await night(WATCHER);
    expect([...cloud.tokens]).toEqual([`Bearer ${DELETES}`]);
    cloud.tokens.clear();
    const costs = new AiCosts({} as never, {} as never);
    Object.assign(costs, { ctx: { props: { companyId: 'c0123456789' } }, env: ENV });
    cloud.answers['GET rediacc-eu'] = { success: true, result: [] };
    expect((await costs.page('2027-01-31', 1)).ok).toBe(true);
    expect([...cloud.tokens]).toEqual([`Bearer ${READS}`]);
  });

  it('without the one that deletes, the night is red and touches nothing', async () => {
    const cloud = new Cloudflare({ 'rediacc-eu': [40] });
    await night({ ...ENV, AI_LOG_CLEANUP_TOKEN: undefined });
    expect(cloud.calls).toEqual([]);
    expect(cloud.reports).toMatchObject([{ state: 'red', detail: /token that deletes/ }]);
  });

  it('are in no report and no log line', async () => {
    const cloud = new Cloudflare({ 'rediacc-eu': [40] });
    cloud.answers['GET rediacc-eu'] = { success: false, errors: [{ message: 'no' }] };
    await night();
    const said = JSON.stringify([cloud.reports, errors.mock.calls]);
    expect(said).toContain('refused');
    expect(said).not.toMatch(/token-that|ingest-token/);
  });
});

describe('an answer that proves nothing is red, never nothing to delete', () => {
  it.each([
    [{ success: false, errors: [{ message: 'Authentication error' }] }, 'Authentication error'],
    [{}, 'refused'],
    [{ success: true, result: [] }, 'no count'],
    [{ success: true, result_info: { total_count: 0 } }, 'no list'],
    [{ success: true, result: [], result_info: { total_count: 4 } }, 'shows none'],
    [{ success: true, result: [{}], result_info: { total_count: 1 } }, 'no time'],
  ])('%j', async (answer, said) => {
    const cloud = new Cloudflare({ 'rediacc-eu': [40] });
    cloud.answers['GET rediacc-eu'] = answer;
    await night();
    expect(cloud.deleted()).toEqual([]);
    expect(cloud.reports).toHaveLength(1);
    expect(cloud.reports[0]?.state).toBe('red');
    expect(cloud.reports[0]?.detail).toContain(said);
  });

  it('a read that ignores the filter deletes nothing', async () => {
    const cloud = new Cloudflare({ 'rediacc-eu': [40, 1] });
    cloud.faults.add('reads-all');
    await night();
    expect(cloud.deleted()).toEqual([]);
    expect(cloud.reports[0]?.detail).toContain('newer than the limit');
  });

  it('a delete that ignores the filter and takes the newest is stopped after one entry', async () => {
    const cloud = new Cloudflare({ 'rediacc-eu': [40, 35, 3, 2, 1] });
    cloud.deletes = 'newest';
    await night();
    expect(cloud.deleted()).toEqual([['rediacc-eu', '1']]);
    expect(cloud.reports[0]?.detail).toContain('took a newer entry');
  });

  it('a delete that ignores the filter and keeps the order takes no newer entry', async () => {
    const cloud = new Cloudflare({ 'rediacc-eu': [40, 35, 33, 3, 2, 1] });
    cloud.deletes = 'oldest';
    await night();
    expect(cloud.logs['rediacc-eu']).toEqual([at(3), at(2), at(1)]);
    expect(cloud.reports[0]?.state).toBe('green');
  });

  it('a delete that shows only after a while is waited for, not repeated', async () => {
    const cloud = new Cloudflare({ 'rediacc-eu': [40] });
    cloud.onDelete = (before) => cloud.lag.push(before, before);
    await night();
    expect(cloud.deleted()).toEqual([['rediacc-eu', '1']]);
    expect(cloud.reports[0]?.state).toBe('green');
  });

  it('a delete that changes nothing ends and is red', async () => {
    const cloud = new Cloudflare({ 'rediacc-eu': [40, 35] });
    cloud.deletes = 'nothing';
    await night();
    expect(cloud.deleted()).toHaveLength(1);
    expect(cloud.reports[0]?.detail).toContain('2 are still there');
  });
});

describe('the Worker that watches the account', () => {
  it('is green while `default` is empty and every gateway is known', async () => {
    const cloud = new Cloudflare();
    await night(WATCHER);
    expect(cloud.reports.map((r) => r.state)).toEqual(['green']);
  });

  it('is red night after night while `default` holds an entry, and names the newest', async () => {
    const cloud = new Cloudflare({ default: [3, 0.5] });
    await night(WATCHER);
    await night(WATCHER);
    expect(cloud.reports.map((r) => r.state)).toEqual(['red', 'red']);
    expect(cloud.reports[0]?.detail).toContain(
      `default has 2 entries, the newest of ${at(0.5)}: a call of ours names no gateway`
    );
    // Whoever looks for the caller still finds them.
    expect(cloud.logs.default).toHaveLength(2);
  });

  it('keeps the promise there too: an old entry goes, and that night is still red', async () => {
    const cloud = new Cloudflare({ default: [30] });
    await night(WATCHER);
    expect(cloud.logs.default).toEqual([]);
    expect(cloud.reports[0]).toMatchObject({ state: 'red' });
    expect(cloud.reports[0]?.detail).toContain(at(30));
  });

  it('is red for a gateway made by hand, and cleans it', async () => {
    const cloud = new Cloudflare({ 'made-by-hand': [30, 1] });
    await night(WATCHER);
    expect(cloud.logs['made-by-hand']).toEqual([at(1)]);
    expect(cloud.reports[0]?.detail).toContain('made-by-hand is not in our config');
  });

  it('is red when Cloudflare lists one of ours no longer, and when it answers no list', async () => {
    const cloud = new Cloudflare({ 'rediacc-eu': [40] });
    delete cloud.logs['rediacc-us'];
    await night(WATCHER);
    expect(cloud.reports[0]?.detail).toContain('no gateway rediacc-us');
    cloud.answers['GET '] = { success: true };
    await night(WATCHER);
    expect(cloud.reports[1]?.detail).toContain('no list of gateways');
    // Its own gateway was cleaned all the same.
    expect(cloud.logs['rediacc-eu']).toEqual([]);
  });

  it('is one of them: the others do not ask for the list', async () => {
    const cloud = new Cloudflare({ default: [3] });
    await night();
    expect(cloud.calls.every((c) => c.gateway === 'rediacc-eu')).toBe(true);
    expect(cloud.reports[0]?.state).toBe('green');
  });
});

describe('who hears of it', () => {
  it('a night nobody would hear of does not start', async () => {
    const cloud = new Cloudflare({ 'rediacc-eu': [40] });
    await night({ ...ENV, OPS_HEALTH_INGEST_TOKEN: '' });
    expect(cloud.calls).toEqual([]);
    expect(errors).toHaveBeenCalled();
  });

  it('ops-health expects each region and the bench that cleans, and is red after two days', () => {
    const { expected, max_age_h } = opsHealth.ingest as {
      expected: string[];
      max_age_h: Record<string, number>;
    };
    const sources = ['eu', 'us', 'asia'].map((REGION) => heartbeatSource({ REGION }, 'ai-logs'));
    sources.push(heartbeatSource({ REGION: 'eu', ENVIRONMENT: 'bench' }, 'ai-logs'));
    for (const source of sources) {
      expect(expected).toContain(source);
      expect(max_age_h[source ?? '']).toBe(48);
    }
    expect(expected.filter((s) => s.endsWith('-ai-logs'))).toHaveLength(sources.length);
  });
});

describe('the limit', () => {
  it('stays well above what the check of the costs reads back, and below what we promise', () => {
    expect(KEEP_DAYS).toBeGreaterThanOrEqual(READ_BACK_DAYS + 7);
    expect(KEEP_DAYS).toBeLessThanOrEqual(30 - 7);
  });

  it('by hand cannot take what that check still reads, and can clear any other gateway', () => {
    expect(() => limitFor('rediacc-eu', 13, KNOWN, NOW)).toThrow('at least 14');
    expect(limitFor('rediacc-eu', 14, KNOWN, NOW)).toBe(at(14));
    expect(limitFor('default', 0, KNOWN, NOW)).toBe(at(0));
    for (const days of [-1, 1.5, Number.NaN]) {
      expect(() => limitFor('default', days, KNOWN, NOW)).toThrow();
    }
  });
});
