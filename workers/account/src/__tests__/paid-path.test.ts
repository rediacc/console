import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AI_CONSENT_VERSION,
  findPriceRow,
  PRICE_BUFFER,
  TIER_MARGIN,
} from '../../../../packages/shared/src/ai-credits/index.js';
import {
  type AnswerEnd,
  answerNames,
  anthropicAnswer,
  recorded,
} from './helpers/anthropic-provider.js';
import { FUTURE, MODEL } from './helpers/credit-requests.js';
import { runTurn } from './helpers/paid-client.js';

vi.mock('cloudflare:workers', () => import('./helpers/cloudflare-workers.js'));

/**
 * The paid path of one chat turn against recorded answers of Anthropic (helpers/anthropic-provider.ts): the chat
 * loop of the CLI calls the proxy's AiEgress, which reserves at the credit ledger, asks the provider, and has the
 * call charged or let go; the charge is written to the account database, where the credit page reads it, and the
 * loop's own report makes the row of the usage page. Everything is the real code but the provider and the network.
 */

const { CreditLedger, CreditLedgerGate } = await import('../credit-ledger.js');
const { AiEgress } = await import('../../../proxy/src/ai-egress.js');
const { executorName } = await import('../../../proxy/src/placement.js');
const { clearAllTables, createTestDb } = await import(
  '../../../../private/account/tests/integration/helpers/test-db.js'
);
const { AiCreditsService } = await import(
  '../../../../private/account/src/services/ai-credits.service.js'
);
const { AiReconcileService } = await import(
  '../../../../private/account/src/services/ai-reconcile.service.js'
);
const { AiUsageService } = await import(
  '../../../../private/account/src/services/ai-usage.service.js'
);

/** One database for the file, emptied for each server: its migrations take longer than a test. */
const { db, sqliteDb } = createTestDb();

const ORG = 'org-paid';
const USER = 'user-paid';
const CONVERSATION = 'conversation-paid';
const GRANTED = 100_000;
const GATEWAY = 'https://gateway.ai.cloudflare.com/';
const OPS_HEALTH = 'https://ops-health.test/v1/ingest';
const ENV = {
  REGION: 'eu',
  REDIACC_AI: 'on',
  OPS_HEALTH_INGEST_URL: OPS_HEALTH,
  OPS_HEALTH_INGEST_TOKEN: 'ingest-secret',
};
const row = findPriceRow(MODEL);
if (!row) throw new Error(`${MODEL} has no price`);

/** The binding `DB` of the account Worker, over the account server's own database and schema. */
function d1() {
  const prepare = (query: string) => {
    const bound = (...args: unknown[]) => ({
      run: () => Promise.resolve(sqliteDb.prepare(query).run(...args)),
      first: () => Promise.resolve(sqliteDb.prepare(query).get(...args) ?? null),
    });
    return { bind: bound, ...bound() };
  };
  return { prepare };
}

/** The whole server side for one organization with credits, whose provider gives `answers` one after the other. */
function server(answers: [name: string, how?: AnswerEnd][]) {
  clearAllTables(sqliteDb);
  // The rows below name an organization and a user that have none of their own.
  sqliteDb.pragma('foreign_keys = OFF');
  const objects = new Map<string, InstanceType<typeof CreditLedger>>();
  const env: Record<string, unknown> = { ...ENV, DB: d1() };
  const object = (name: string) => {
    const held = objects.get(name);
    if (held) return held;
    const store = new DatabaseSync(':memory:');
    const sql = {
      exec: (query: string, ...bindings: never[]) => {
        const rows = store.prepare(query).all(...bindings);
        return { toArray: () => rows };
      },
    };
    const storage = {
      sql,
      getAlarm: () => Promise.resolve(null),
      setAlarm: () => Promise.resolve(),
    };
    const made = new CreditLedger({ id: { name }, storage } as never, env as never);
    objects.set(name, made);
    return made;
  };
  const namespace = {
    idFromName: (name: string) => name,
    get: object,
    jurisdiction: () => namespace,
  };
  env.CREDIT_LEDGER = namespace;

  const lot = { id: 'lot-paid', expiresAt: FUTURE, paymentReference: 'invoice-1' };
  const ledger = object(ORG);
  ledger.setEntitled(true);
  ledger.setAccess({ consentVersion: AI_CONSENT_VERSION, country: 'DE', asOf: 1 });
  ledger.grant({ ...lot, credits: GRANTED });
  sqliteDb
    .prepare(
      "INSERT INTO ai_credit_lots (id, org_id, credits_granted, credits_remaining, expires_at, payment_reference, granted_by_user_id, granted_at) VALUES (?, ?, ?, ?, ?, ?, 'root', '2026-12-01T00:00:00.000Z')"
    )
    .run(lot.id, ORG, GRANTED, GRANTED, lot.expiresAt, lot.paymentReference);

  const asked: Request[] = [];
  const news: { source: string; state: string }[] = [];
  vi.stubGlobal('fetch', (input: string, init: RequestInit) => {
    if (input === OPS_HEALTH) {
      news.push(JSON.parse(String(init.body)));
      return Promise.resolve(Response.json({ ok: true }));
    }
    if (!input.startsWith(GATEWAY)) throw new Error(`unexpected request to ${input}`);
    const answer = answers[asked.length];
    asked.push(new Request(input, init));
    if (!answer) throw new Error('the provider was asked more often than expected');
    return Promise.resolve(anthropicAnswer(...answer));
  });

  const pending: Promise<unknown>[] = [];
  const egress = new AiEgress(
    {
      props: { orgId: ORG, placement: 0, containerId: executorName(ORG, 0) },
      waitUntil: (work: Promise<unknown>) => void pending.push(work),
    } as never,
    {
      ORG_EXECUTOR: { idFromName: (name: string) => name },
      CREDITS: new CreditLedgerGate({} as never, env as never),
      AI_GATEWAY_TOKEN: 'gateway-secret',
      AI_ANTHROPIC_KEY: 'provider-secret',
      AI_GATEWAY_ID: 'rediacc-eu',
      AI_GATEWAY_ACCOUNT_ID: 'account',
      AI_COMPANY_ID: 'shared',
    } as never
  );

  const usage = new AiUsageService(db as never);
  const credits = new AiCreditsService(db as never, () => undefined, true);
  return {
    ledger,
    asked,
    news,
    async turn(abortSignal?: AbortSignal) {
      const ids = { userId: USER, conversationId: CONVERSATION };
      const turn = await runTurn((request) => egress.fetch(request), ids, abortSignal);
      // Settling may start further work.
      while (pending.length > 0) await Promise.all(pending.splice(0));
      if (turn.report) await usage.record(ORG, USER, turn.report);
      return turn;
    },
    /** The three places a charge shows, which must agree: the ledger, the account database and the credit page. */
    async charged() {
      const rows = sqliteDb
        .prepare("SELECT credits, reservation_id AS id FROM ai_credit_ledger WHERE kind = 'commit'")
        .all() as { credits: number; id: string }[];
      const page = await credits.usage(ORG, 7, false);
      return {
        ledger: GRANTED - ledger.balance(),
        database: rows.reduce((sum, r) => sum - r.credits, 0),
        page: page.byModel.reduce((sum, r) => sum + r.credits, 0),
        calls: rows.map((r) => r.id),
      };
    },
    /** The rows of the usage page, oldest first. */
    async usageRows() {
      const rows = await usage.recentCalls({ orgId: ORG }, 50);
      return rows
        .reverse()
        .map((r) => [r.outcome, r.inputTokens, r.cachedTokens, r.cacheWriteTokens, r.outputTokens]);
    },
  };
}

const NOT_AVAILABLE = {
  message:
    'Rediacc AI is not available at the moment. The fault is on our side, and nothing has to be changed here.',
  code: 'AI_CREDITS_ai-unavailable',
};
const BUSY = {
  message: 'Rediacc AI is busy at the moment. Try again in a minute.',
  code: 'AI_CREDITS_ai-busy',
};

beforeEach(() => {
  for (const level of ['warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation(() => undefined);
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/**
 * Credits of a call by hand: tokens times the credits of a million, together, rounded up once. Fresh input 2,740,
 * output 13,700, read from the cache 137, written to it 3,425.
 */
describe('a call Anthropic answers', () => {
  it.each([
    // 18 x 2,740 + 4 x 13,700 = 104,120
    ['streamed', 1, 'ready', ['ok', 18, 0, 0, 4]],
    // 67 x 2,740 + 417 x 13,700 = 5,896,480: the thinking is output
    ['thinking', 6, 'CDBEA', ['ok', 67, 0, 0, 417]],
    // 16 x 2,740 + 3,383 x 3,425 + 4 x 13,700 = 11,685,415
    ['cache-write', 12, 'ready', ['ok', 3399, 0, 3383, 4]],
    // 16 x 2,740 + 3,383 x 137 + 4 x 13,700 = 562,111
    ['cache-read', 1, 'ready', ['ok', 3399, 3383, 0, 4]],
    // 19 x 2,740 + 12 x 13,700 = 216,460
    ['cut-off', 1, 'one, two', ['ok', 19, 0, 0, 12]],
  ] as const)(
    '%s costs %i credit(s), the same in every place',
    async (name, cost, said, usageRow) => {
      const path = server([[name]]);
      const turn = await path.turn();
      expect(turn.errors).toEqual([]);
      expect(turn.text.toLowerCase()).toContain(said.toLowerCase());
      expect(await path.charged()).toEqual({
        ledger: cost,
        database: cost,
        page: cost,
        calls: [expect.any(String)],
      });
      expect(await path.usageRows()).toEqual([usageRow]);
      expect(path.news).toEqual([]);
    }
  );

  it('with a tool call is two calls, each charged and shown', async () => {
    // 376 x 2,740 + 48 x 13,700 = 1,687,840, and `streamed` after the tool
    const path = server([['tool-call'], ['streamed']]);
    const turn = await path.turn();
    expect(turn.text).toContain('ready');
    const charged = await path.charged();
    expect(charged).toMatchObject({ ledger: 3, database: 3, page: 3 });
    expect(new Set(charged.calls).size).toBe(2);
    expect(await path.usageRows()).toEqual([
      ['ok', 376, 0, 0, 48],
      ['ok', 18, 0, 0, 4],
    ]);
  });

  it('leaves no credit held once it ended', async () => {
    const path = server([['streamed'], ['streamed'], ['streamed'], ['streamed']]);
    // More turns than calls may be open at once.
    for (let i = 0; i < 4; i++) expect((await path.turn()).errors).toEqual([]);
    expect(await path.charged()).toMatchObject({ ledger: 4, database: 4 });
  });
});

describe('a call Anthropic refuses', () => {
  it.each([
    ['rate-limited', BUSY, null],
    ['spend-cap', NOT_AVAILABLE, 'account'],
    ['no-credit', NOT_AVAILABLE, 'account'],
    ['no-credit-words', NOT_AVAILABLE, 'account'],
    ['organization-on-hold', NOT_AVAILABLE, 'account'],
    ['invalid-key', NOT_AVAILABLE, 'account'],
    ['overloaded', { message: expect.stringContaining('answered 529') }, null],
    ['server-error', { message: expect.stringContaining('answered 500') }, null],
    ['timed-out', { message: expect.stringContaining('answered 504') }, null],
    ['invalid-request', { message: expect.stringContaining('answered 400') }, null],
  ] as const)('%s costs nothing and is told in the right words', async (name, error, told) => {
    const path = server([[name], ['streamed']]);
    const turn = await path.turn();
    expect(turn.errors).toEqual([expect.objectContaining(error)]);
    expect(await path.charged()).toEqual({ ledger: 0, database: 0, page: 0, calls: [] });
    expect(await path.usageRows()).toEqual([['error', 0, null, null, 0]]);
    // We hear of a refusal of our account, and of nothing else at the first call.
    const news = { source: `ai-${told}-anthropic-eu`, state: 'red' };
    expect(path.news).toEqual(told ? [expect.objectContaining(news)] : []);
    // The next call is served and charged as ever, and ends the news.
    expect((await path.turn()).errors).toEqual([]);
    expect(await path.charged()).toMatchObject({ ledger: 1, database: 1, page: 1 });
    expect(path.news.map((n) => n.state)).toEqual(told ? ['red', 'green'] : []);
  });
});

/**
 * Whether the provider bills an answer that stopped half-way, and how much of it, is not known when it stops. The
 * call is booked with the prompt it reported and the word it had streamed. One its reader stopped is booked with 100
 * tokens more, and the nightly check gives back what the gateway's log shows was not used.
 */
describe('an answer that stops half-way', () => {
  // 18 x 2,740 + 103 x 13,700 = 1,460,420
  const BOOKED = 2;
  // 18 x 2,740 + 4 x 13,700 = 104,120: the four tokens the provider had reported, more than the word it had streamed
  const BROKEN = 1;

  async function reconciled(
    path: ReturnType<typeof server>,
    costUsd: number | null,
    trust: 'trust' | 'floor' = 'trust'
  ) {
    const [reservation] = (await path.charged()).calls;
    const entry = {
      cost: costUsd,
      failed: false,
      metadata: { reservation_id: reservation, org_id: ORG },
    };
    const logs = {
      fetchDay: () => Promise.resolve({ entries: [entry], pages: 1, truncated: false }),
    };
    const port = {
      adjustLot: (_org: string, lot: string, credits: number, id: string) =>
        Promise.resolve(path.ledger.adjustLot(lot, credits, id)),
      lapseLot: () => Promise.resolve(0),
    };
    const alerts = { enqueue: () => Promise.resolve() };
    const service = new AiReconcileService(db as never, logs, () => port, alerts as never, trust);
    return service.run(new Date(Date.now() + 86_400_000));
  }

  it.each([
    ['with an error of the provider', ['error-in-stream']],
    ['when the connection is lost', ['streamed', { end: 'breaks', parts: 4 }]],
  ] as const)(
    '%s is told and booked with what it had streamed, which the night leaves as it is',
    async (_, answer) => {
      const path = server([[...answer] as [string, AnswerEnd?]]);
      const turn = await path.turn();
      expect(turn.errors).toHaveLength(1);
      expect(await path.charged()).toMatchObject({
        ledger: BROKEN,
        database: BROKEN,
        page: BROKEN,
      });
      // After an error in the stream the chat loop reports the call a second time, as an empty one that went well.
      const [failed, ...rest] = await path.usageRows();
      expect(failed).toEqual(['error', 0, null, null, 0]);
      expect(rest.flat().filter((cell) => typeof cell === 'number' && cell > 0)).toEqual([]);
      // The log: 18 tokens in and 4 out, 0.000076 USD. With buffer and margin 0.104 credits, so one.
      const costUsd = (18 * row.providerUsdPerMTokIn + 4 * row.providerUsdPerMTokOut) / 1e6;
      expect(Math.ceil((costUsd / 0.001) * PRICE_BUFFER * TIER_MARGIN.premium)).toBe(1);
      expect(await reconciled(path, costUsd)).toMatchObject({
        refundedCredits: 0,
        costUnknown: 0,
        settled: true,
      });
      expect((await path.charged()).ledger).toBe(1);
    }
  );

  /** An answer that thought and is stopped after its first words, by when the provider has said nothing of how much. */
  async function stoppedAfterThinking() {
    const path = server([['thinking', { end: 'hangs', parts: 12 }]]);
    const reader = new AbortController();
    setTimeout(() => reader.abort(), 50);
    expect((await path.turn(reader.signal)).text).toContain('CDBEA');
    // 67 x 2,740 + 4,096 x 13,700 = 56,298,780
    expect(await path.charged()).toMatchObject({ ledger: 57, database: 57, page: 57 });
    return path;
  }

  it('after thinking is booked with its whole output cap, and lowered at night to the cost in the log', async () => {
    const path = await stoppedAfterThinking();
    // The log: 67 tokens in and 417 out, 0.004304 USD, 5.87 credits with buffer and margin.
    const costUsd = (67 * row.providerUsdPerMTokIn + 417 * row.providerUsdPerMTokOut) / 1e6;
    expect(await reconciled(path, costUsd)).toMatchObject({ refundedCredits: 51, costUnknown: 0 });
    expect((await path.charged()).ledger).toBe(6);
  });

  it('after thinking keeps its cap under `floor`, whatever cost the log names', async () => {
    const path = await stoppedAfterThinking();
    expect(await reconciled(path, 0.0001, 'floor')).toMatchObject({
      refundedCredits: 0,
      costUnknown: 0,
    });
    expect((await path.charged()).ledger).toBe(57);
  });

  it('after thinking keeps that cap when the log names no cost, and is counted for us to see', async () => {
    const path = await stoppedAfterThinking();
    expect(await reconciled(path, null)).toMatchObject({ refundedCredits: 0, costUnknown: 1 });
    expect((await path.charged()).ledger).toBe(57);
  });

  it('because it hangs is booked once its reader gives up, and blocks nothing after it', async () => {
    const path = server([['streamed', { end: 'hangs', parts: 4 }], ['streamed']]);
    const reader = new AbortController();
    setTimeout(() => reader.abort(), 50);
    const turn = await path.turn(reader.signal);
    expect(turn.text).toBe('ready');
    expect(await path.charged()).toMatchObject({ ledger: BOOKED, database: BOOKED });
    expect((await path.turn()).errors).toEqual([]);
    expect(await path.charged()).toMatchObject({ ledger: BOOKED + 1, database: BOOKED + 1 });
  });
});

describe('the recorded answers', () => {
  /** Every id and signature in `text`, without the word before it. */
  const marksIn = (text: string): (string | undefined)[] => [
    ...[...text.matchAll(/\b(?:msg|req|toolu|org)[_-]([A-Za-z0-9]{6,})/g)].map((m) => m[1]),
    ...[...text.matchAll(/signature\\*":\s*\\*"([^"\\]+)/g)].map((m) => m[1]),
  ];

  it.each(answerNames())(
    '%s says where it comes from and holds no id, key or signature',
    (name) => {
      const answer = recorded(name);
      expect(['recorded', 'documented']).toContain(answer.source);
      expect(answer.from).toMatch(
        answer.source === 'recorded' ? /bench/ : /^(?:platform|code)\.claude\.com\//
      );
      const text = JSON.stringify(answer);
      expect(text).not.toMatch(/sk-ant|wrkspc_|cf-aig|set-cookie/);
      for (const mark of marksIn(text)) {
        expect(['recorded', 'documented', 'c2lnbmF0dXJl']).toContain(mark);
      }
    }
  );

  it('reach the provider with our key and no name of the customer', async () => {
    const path = server([['streamed']]);
    await path.turn();
    const [sent] = path.asked;
    expect(sent?.url).toContain('/rediacc-eu/anthropic/v1/messages');
    expect(sent?.headers.get('x-api-key')).toBe('provider-secret');
    const body = (await sent?.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ model: 'claude-sonnet-5-6', max_tokens: 4096, stream: true });
    expect(JSON.stringify(body)).not.toContain(USER);
  });
});
