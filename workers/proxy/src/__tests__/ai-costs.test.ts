/** The Worker that tells a company what its own AI calls cost, against a fake of Cloudflare's log API that filters as the real one does (tried 2026-12-24): a metadata key and a metadata value each on its own. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  WorkerEntrypoint: class {
    constructor(
      protected ctx: unknown,
      protected env: unknown
    ) {}
  },
}));

import worker, { AiCosts } from '../ai-costs';

const OURS = 'c0123456789abcdef';
const THEIRS = 'cfedcba9876543210';
const DAY = '2026-12-23';
const TOKEN = 'logs-secret';
const ENV = {
  AI_GATEWAY_LOGS_TOKEN: TOKEN,
  AI_GATEWAY_ID: 'rediacc-eu',
  AI_GATEWAY_ACCOUNT_ID: 'acct1',
};

interface Entry {
  cost?: number | null;
  success: boolean;
  metadata: unknown;
  [other: string]: unknown;
}

const call = (company: string, n: number, extra: Partial<Entry> = {}): Entry => ({
  cost: 0.01,
  success: true,
  model: 'SECRET-MODEL',
  path: 'SECRET-PATH',
  request: 'SECRET-PROMPT',
  metadata: JSON.stringify({
    company_id: company,
    org_id: `org-${company}`,
    user_id: 'SECRET-USER',
    conversation_id: 'SECRET-CONVERSATION',
    reservation_id: `r-${company}-${n}`,
    price_version: 5,
  }),
  ...extra,
});

let asked: { url: URL; headers: Headers }[] = [];

function log(entries: Entry[], info: Record<string, unknown> = {}) {
  vi.stubGlobal('fetch', (input: URL, init: RequestInit) => {
    const url = new URL(input);
    asked.push({ url, headers: new Headers(init.headers) });
    const filters = JSON.parse(url.searchParams.get('filters') ?? '[]') as {
      key: string;
      value: string[];
    }[];
    const wanted = (key: string) => filters.find((f) => f.key === key)?.value[0];
    const metadata = (entry: Entry): Record<string, unknown> =>
      typeof entry.metadata === 'string'
        ? JSON.parse(entry.metadata)
        : (entry.metadata as Record<string, unknown>);
    const found = entries.filter(
      (entry) =>
        Object.keys(metadata(entry)).includes(wanted('metadata.key') ?? '') &&
        Object.values(metadata(entry)).includes(wanted('metadata.value'))
    );
    const [page, size] = ['page', 'per_page'].map((k) => Number(url.searchParams.get(k)));
    return Promise.resolve(
      Response.json({
        success: true,
        result: found.slice((page - 1) * size, page * size),
        result_info: { total_count: found.length, ...info },
      })
    );
  });
}

const costs = (props: unknown = { companyId: OURS }, env: object = ENV) =>
  new AiCosts({ props } as never, env as never);

beforeEach(() => {
  asked = [];
  vi.useFakeTimers({ now: new Date('2026-12-24T03:00:00Z') });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('who gets an answer', () => {
  it('answers with the calls of the company its binding names, and no other', async () => {
    log([call(OURS, 1), call(THEIRS, 1), call(OURS, 2), call('shared', 1)]);
    const mine = await costs().page(DAY, 1);
    expect(mine).toMatchObject({ ok: true, more: false, truncated: false });
    expect(mine.ok && mine.rows.map((row) => row.reservationId)).toEqual([
      `r-${OURS}-1`,
      `r-${OURS}-2`,
    ]);
    const other = await costs({ companyId: THEIRS }).page(DAY, 1);
    expect(other.ok && other.rows.map((row) => row.reservationId)).toEqual([`r-${THEIRS}-1`]);
  });

  it('gives a caller no way to name another company', async () => {
    log([call(OURS, 1), call(THEIRS, 1)]);
    // Whatever a company's own code adds to the call is not read.
    const page = costs().page as unknown as (...args: unknown[]) => ReturnType<AiCosts['page']>;
    const answer = await page.call(costs(), DAY, 1, THEIRS, { companyId: THEIRS });
    expect(JSON.stringify(answer)).not.toContain(THEIRS);
    for (const day of [`${DAY}&company=${THEIRS}`, { companyId: THEIRS }, [DAY]]) {
      expect(await page.call(costs(), day, 1)).toEqual({ ok: false, reason: 'BAD_DAY' });
    }
  });

  it('drops an entry that holds the id of the company anywhere but under company_id', async () => {
    const planted = call(THEIRS, 1);
    planted.metadata = JSON.stringify({ company_id: THEIRS, conversation_id: OURS });
    log([planted, call(OURS, 1)]);
    const answer = await costs().page(DAY, 1);
    expect(answer.ok && answer.rows.map((row) => row.reservationId)).toEqual([`r-${OURS}-1`]);
  });

  it.each([
    null,
    'c0123456789abcdef',
    {},
    { companyId: '' },
    { companyId: 'shared' },
    { companyId: 'bench' },
    { companyId: `${OURS} ` },
    { companyId: [OURS] },
    { company_id: OURS },
  ])('asks nothing for a binding whose props are %j', async (props) => {
    log([call(OURS, 1), call('shared', 1)]);
    expect(await costs(props).page(DAY, 1)).toEqual({ ok: false, reason: 'NO_COMPANY' });
    expect(asked).toHaveLength(0);
  });

  it('answers 404 to a request, should one ever reach it', () => {
    expect(worker.fetch().status).toBe(404);
  });
});

describe('what an answer holds', () => {
  it('names the reservation, the org, the cost and the failure, and nothing else', async () => {
    log([call(OURS, 1), call(OURS, 2, { cost: null }), call(OURS, 3, { cost: 0, success: false })]);
    const answer = await costs().page(DAY, 1);
    const row = { orgId: `org-${OURS}`, failed: false };
    expect(answer).toEqual({
      ok: true,
      more: false,
      truncated: false,
      rows: [
        { ...row, reservationId: `r-${OURS}-1`, cost: 0.01 },
        { ...row, reservationId: `r-${OURS}-2`, cost: null },
        { ...row, reservationId: `r-${OURS}-3`, cost: 0, failed: true },
      ],
    });
    expect(JSON.stringify(answer)).not.toContain('SECRET');
  });

  it('asks for the one day and company, with the token in the header alone', async () => {
    log([]);
    await costs().page(DAY, 1);
    const [{ url, headers } = { url: new URL('x:'), headers: new Headers() }] = asked;
    expect(url.pathname).toBe('/client/v4/accounts/acct1/ai-gateway/gateways/rediacc-eu/logs');
    expect(url.searchParams.get('start_date')).toBe(`${DAY}T00:00:00.000Z`);
    expect(url.searchParams.get('end_date')).toBe(`${DAY}T23:59:59.999Z`);
    expect(headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(url.href).not.toContain(TOKEN);
  });

  it('says whether another page follows, by the total and not by the rows it kept', async () => {
    const planted = Array.from({ length: 50 }, () =>
      call(THEIRS, 1, { metadata: { company_id: THEIRS, conversation_id: OURS } })
    );
    log([...planted, call(OURS, 1)]);
    expect(await costs().page(DAY, 1)).toEqual({
      ok: true,
      rows: [],
      more: true,
      truncated: false,
    });
    const second = await costs().page(DAY, 2);
    expect(second).toMatchObject({ ok: true, more: false });
    expect(second.ok && second.rows).toHaveLength(1);
    log(planted, { total_count: undefined, truncated: true });
    expect(await costs().page(DAY, 1)).toMatchObject({ more: true, truncated: true });
  });
});

describe('what is refused', () => {
  it.each(['2026-12-24', '2026-12-25', '2026-12-13', '2026-02-30', '2026-12-23T00:00:00Z', ''])(
    'reads no day %j, which is not over, too old or no day',
    async (day) => {
      log([call(OURS, 1)]);
      expect(await costs().page(day, 1)).toEqual({ ok: false, reason: 'BAD_DAY' });
      expect(asked).toHaveLength(0);
      // Control: the oldest day it reads.
      expect(await costs().page('2026-12-14', 1)).toMatchObject({ ok: true });
    }
  );

  it.each([0, -1, 1.5, 1001, Number.NaN, '1'])('reads no page %j', async (page) => {
    log([call(OURS, 1)]);
    expect(await costs().page(DAY, page as number)).toEqual({ ok: false, reason: 'BAD_PAGE' });
    expect(asked).toHaveLength(0);
  });

  it.each(Object.keys(ENV))(
    'has no answer without %s, and does not call that no calls',
    async (name) => {
      log([]);
      const answer = await costs(undefined, { ...ENV, [name]: undefined }).page(DAY, 1);
      expect(answer).toEqual({ ok: false, reason: 'LOG_UNAVAILABLE' });
    }
  );

  it.each([
    ['an error', () => new Response(`denied for ${TOKEN}`, { status: 403 })],
    ['an answer that is not JSON', () => new Response('<html>')],
    ['an answer without a list', () => Response.json({ success: true })],
    ['no answer', () => Promise.reject(new Error(`network ${TOKEN}`))],
  ])('names no detail of %s, and never the token', async (_name, answer) => {
    vi.stubGlobal('fetch', async () => answer());
    expect(await costs().page(DAY, 1)).toEqual({ ok: false, reason: 'LOG_UNAVAILABLE' });
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(TOKEN);
  });

  it('passes on how long Cloudflare refuses the token', async () => {
    vi.stubGlobal(
      'fetch',
      async () => new Response('', { status: 429, headers: { 'retry-after': '17' } })
    );
    const limited = { ok: false, reason: 'RATE_LIMITED' };
    expect(await costs().page(DAY, 1)).toEqual({ ...limited, retryAfterS: 17 });
    vi.stubGlobal('fetch', async () => new Response('', { status: 429 }));
    expect(await costs().page(DAY, 1)).toEqual({ ...limited, retryAfterS: 300 });
  });
});
