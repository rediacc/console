import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_CONSENT_VERSION } from '../../../../packages/shared/src/ai-credits/index.js';
import { FUTURE, request } from './helpers/credit-requests.js';

vi.mock('cloudflare:workers', () => import('./helpers/cloudflare-workers.js'));

/**
 * Deleting a person changes names and no number. Two worlds are built alike, call for call, and live through the same
 * nights; in one of them two people are deleted. At every step the lots, the grants, the refunds, the corrections,
 * the balance of each ledger object and the sums per organization, day and model must be equal to the last digit,
 * and so must what the nightly check of the credits finds and gives back.
 */

const { world } = await import('./helpers/ledger-world.js');
type World = ReturnType<typeof world>;
const { accountLifecycleFor } = await import(
  '../../../../private/account/src/services/account-lifecycle/lifecycle.service.js'
);
const { ledgerPortFromNamespace } = await import(
  '../../../../private/account/src/services/ai-credits.service.js'
);
const { AiReconcileService, reconcilePortFromNamespace } = await import(
  '../../../../private/account/src/services/ai-reconcile.service.js'
);
const { AiUsageService } = await import(
  '../../../../private/account/src/services/ai-usage.service.js'
);

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The people work on this day; the nights after it do the rest. */
const NOON = Date.parse('2027-02-01T12:00:00.000Z');
const NIGHT = Date.parse('2027-02-02T03:00:00.000Z');
const ORGS = ['north', 'south'] as const;
type Org = (typeof ORGS)[number];
const PREMIUM = 'anthropic/claude-sonnet-5.6';
const STANDARD = 'workers-ai/@cf/google/gemma-4-26b-a4b-it';

const AT = "'2026-06-01T00:00:00.000Z'";

/** An organization with its owner. */
function organization(w: World, id: string, owner: string): void {
  w.run(
    `INSERT INTO organizations (id, name, customer_id, owner_user_id, created_at, updated_at) VALUES (?, ?, ?, ?, ${AT}, ${AT})`,
    id,
    id,
    `customer-${id}`,
    owner
  );
  w.run(
    `INSERT INTO org_memberships (id, org_id, user_id, role, joined_at) VALUES (?, ?, ?, 'owner', ${AT})`,
    `membership-${id}`,
    id,
    owner
  );
}

/** Lots and the rows beside them, two to an organization: one in use, one that was refunded. */
function credits(w: World, org: Org): void {
  const lots = [
    { id: `${org}-lot`, credits: 90_000, refunded: null },
    { id: `${org}-old`, credits: 5000, refunded: '2027-01-15T00:00:00.000Z' },
  ];
  const ledger = w.get(org);
  ledger.setEntitled(true);
  ledger.setAccess({ consentVersion: AI_CONSENT_VERSION, country: 'DE', asOf: 1 });
  for (const lot of lots) {
    w.run(
      "INSERT INTO ai_credit_lots (id, org_id, credits_granted, credits_remaining, payment_reference, granted_by_user_id, granted_at, expires_at, refunded_at) VALUES (?, ?, ?, ?, 'invoice', 'cleo', '2027-01-01T00:00:00.000Z', ?, ?)",
      lot.id,
      org,
      lot.credits,
      lot.refunded ? 0 : lot.credits,
      FUTURE.replace('2027', '2028'),
      lot.refunded
    );
    const row = (kind: string, amount: number, at: string) =>
      w.run(
        "INSERT INTO ai_credit_ledger (id, org_id, kind, credits, lot_id, actor_user_id, created_at) VALUES (?, ?, ?, ?, ?, 'cleo', ?)",
        `${lot.id}-${kind}`,
        org,
        kind,
        amount,
        lot.id,
        at
      );
    row('grant', lot.credits, '2027-01-01T00:00:00.000Z');
    if (lot.refunded) row('refund', -lot.credits, lot.refunded);
    else {
      const expiresAt = FUTURE.replace('2027', '2028');
      ledger.grant({ id: lot.id, credits: lot.credits, expiresAt, paymentReference: 'invoice' });
    }
  }
  w.run(
    "INSERT INTO ai_credit_ledger (id, org_id, kind, credits, lot_id, reservation_id, created_at) VALUES (?, ?, 'reconcile-adjust', 9, ?, 'an-earlier-call', '2027-01-20T03:00:00.000Z')",
    `${org}-adjusted`,
    org,
    `${org}-lot`
  );
}

interface Call {
  id: string;
  org: Org;
  who: string;
  conversation: string;
  model?: string;
  tokens: number;
}

const ask = (w: World, { id, org, who, conversation, model = PREMIUM }: Call) =>
  w.gate.reserve(org, { ...request(id, { conversationId: conversation, model }), userId: who });

const end = (w: World, { id, org, tokens }: Call) =>
  w.gate.commit(org, id, { promptTokens: tokens, completionTokens: 100 });

const report = (w: World, { org, who, conversation, model = PREMIUM, tokens }: Call) =>
  new AiUsageService(w.db as never).record(org, who, {
    conversationId: conversation,
    profile: 'rediacc:premium',
    provider: 'rediacc',
    format: 'anthropic-messages',
    calls: [
      {
        model,
        inputTokens: tokens,
        outputTokens: 100,
        cachedTokens: 7,
        latencyMs: 11,
        outcome: 'ok',
      },
    ],
  });

/** Ada works in both organizations, Ben in one, Cleo stays; Ada answers in a conversation of Cleo's, and Cleo in one of Ada's. */
const CALLS: Call[] = [
  { id: 'r1', org: 'north', who: 'ada', conversation: 'ada-1', tokens: 10_001 },
  { id: 'r2', org: 'north', who: 'ada', conversation: 'ada-2', model: STANDARD, tokens: 90_007 },
  { id: 'r3', org: 'north', who: 'cleo', conversation: 'cleo-1', tokens: 20_003 },
  { id: 'r4', org: 'north', who: 'ada', conversation: 'cleo-1', tokens: 3001 },
  { id: 'r5', org: 'north', who: 'cleo', conversation: 'ada-1', tokens: 4001 },
  { id: 'r6', org: 'south', who: 'ada', conversation: 'ada-3', tokens: 50_021 },
  { id: 'r7', org: 'south', who: 'ben', conversation: 'ben-1', tokens: 7919 },
  { id: 'r8', org: 'south', who: 'cleo', conversation: 'cleo-2', model: STANDARD, tokens: 65_537 },
];
/** Charged while D1 is down, so they wait in the object. */
const WAITING: Call[] = [
  { id: 'w1', org: 'north', who: 'ada', conversation: 'ada-1', tokens: 12_345 },
  { id: 'w2', org: 'north', who: 'cleo', conversation: 'cleo-1', tokens: 2345 },
  { id: 'w3', org: 'north', who: 'ada', conversation: 'ada-4', tokens: 345 },
];
/** Still open when the person is deleted: one that ends with its usage, one that nobody ends. */
const OPEN: Call = { id: 'o1', org: 'north', who: 'ada', conversation: 'ada-1', tokens: 8191 };
const LEFT: Call = { id: 'o2', org: 'north', who: 'ada', conversation: 'ada-5', tokens: 0 };

async function lived(): Promise<World> {
  const w = world();
  for (const who of ['ada', 'ben', 'cleo']) {
    w.run(
      `INSERT INTO users (id, email, email_hash, created_at, updated_at) VALUES (?, ?, ?, ${AT}, ${AT})`,
      who,
      `${who}@example.com`,
      `${who}@example.com`
    );
  }
  for (const org of ORGS) organization(w, org, 'cleo');
  for (const who of ['ada', 'ben']) organization(w, `${who}-own`, who);
  w.run(
    "INSERT INTO ai_conversations (id, org_id, user_id, cek_generation, created_at, updated_at) VALUES ('ada-1', 'north', 'ada', 1, 'x', 'x')"
  );
  for (const org of ORGS) credits(w, org);
  for (const call of CALLS) {
    expect((await ask(w, call)).ok).toBe(true);
    await end(w, call);
    await report(w, call);
  }
  w.d1.down = true;
  for (const call of WAITING) {
    expect((await ask(w, call)).ok).toBe(true);
    await end(w, call);
    await report(w, call);
  }
  for (const call of [OPEN, LEFT]) expect((await ask(w, call)).ok).toBe(true);
  w.d1.down = false;
  return w;
}

const purge = (w: World, at: number) =>
  accountLifecycleFor(w.db as never, {
    aiLedger: ledgerPortFromNamespace(w.namespace as never, 'eu'),
    proofKey: 'k'.repeat(40),
  }).purgeDue(new Date(at));

async function erase(w: World, at: number): Promise<void> {
  w.run(
    "UPDATE organizations SET closed_at = '2027-01-01T00:00:00.000Z', purge_after = '2027-01-31T00:00:00.000Z' WHERE id IN ('ada-own', 'ben-own')"
  );
  for (const who of ['ada', 'ben']) {
    w.run(
      "INSERT INTO account_closures (id, org_id, closed_at, reason, recipients, reminded_at) VALUES (?, ?, '2027-01-01T00:00:00.000Z', 'owner', '[]', '2027-01-28T00:00:00.000Z')",
      who,
      `${who}-own`
    );
  }
  const purged = await purge(w, at);
  expect(purged.flatMap((p) => p.usersPurged).sort((a, b) => a.localeCompare(b))).toEqual([
    'ada',
    'ben',
  ]);
}

/** Every number of the two organizations, and no name of a person or a conversation. */
function numbers(w: World) {
  const where = "org_id IN ('north', 'south')";
  return {
    lots: w.all(`SELECT * FROM ai_credit_lots WHERE ${where} ORDER BY id`),
    // Each row of the ledger but for the two names, in the order of their reservation.
    ledger: w.all(
      `SELECT org_id, kind, credits, lot_id, reservation_id, model, tier, input_tokens, output_tokens, price_version, actor_user_id, created_at FROM ai_credit_ledger WHERE ${where} ORDER BY org_id, kind, reservation_id, lot_id`
    ),
    credits: w.all(
      `SELECT org_id, substr(created_at, 1, 10) AS day, model, kind, count(*) AS n, sum(credits) AS credits, sum(input_tokens) AS i, sum(output_tokens) AS o FROM ai_credit_ledger WHERE ${where} GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 3, 4`
    ),
    days: w.all(
      `SELECT org_id, day, provider, model, sum(calls) AS calls, sum(errors) AS errors, sum(input_tokens) AS i, sum(output_tokens) AS o, sum(cached_tokens) AS cached, sum(cache_write_tokens) AS written, sum(latency_ms) AS ms FROM ai_usage_daily WHERE ${where} GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 3, 4`
    ),
    calls: w.all(
      `SELECT org_id, model, count(*) AS n, sum(input_tokens) AS i, sum(output_tokens) AS o, sum(latency_ms) AS ms FROM ai_usage_calls WHERE ${where} GROUP BY 1, 2 ORDER BY 1, 2`
    ),
    objects: ORGS.map((org) => ({
      balance: w.get(org).balance(),
      lots: w.inside(org, 'SELECT * FROM lots ORDER BY id'),
      open: w.inside(
        org,
        'SELECT id, credits, model, tier, est_tokens, price_version, created_ms FROM reservations ORDER BY id'
      ),
      today: w.inside(org, 'SELECT * FROM daily ORDER BY day'),
      // By amount, since the names differ: no conversation lost a call or a credit, and none was made or merged.
      conversations: w.inside(org, 'SELECT calls FROM conversations ORDER BY calls'),
      costs: w.inside(org, 'SELECT credits FROM conversation_costs ORDER BY credits'),
      waiting: w.inside(
        org,
        "SELECT json_remove(row_json, '$.userId', '$.conversationId') AS charge FROM history_outbox ORDER BY rowid"
      ),
    })),
  };
}

/** The names of the two who are gone, wherever they stand in the three tables or wait in an object. */
function traces(w: World): string[] {
  const held = [
    ...['ai_usage_daily', 'ai_usage_calls', 'ai_credit_ledger'].map((t) =>
      w.all(`SELECT * FROM ${t}`)
    ),
    ...ORGS.flatMap((org) =>
      ['reservations', 'history_outbox'].map((t) => w.inside(org, `SELECT * FROM ${t}`))
    ),
  ];
  return [...new Set(JSON.stringify(held).match(/"(?:ada|ben)\\?"/g))];
}

/** What each call cost at the provider: Ada's `r1` and `r6` far less than was charged, so the check gives credits back. */
const COST: Record<string, number> = {
  r1: 0.001,
  r6: 0.0123,
  r3: 0.0301,
  r7: 0.011,
  w1: 0.0002,
  o1: 0.0174,
  o2: 0.0001,
};

function check(w: World, at: number) {
  const entries = [...CALLS, ...WAITING, OPEN, LEFT].map(({ id, org }) => ({
    cost: COST[id] ?? null,
    failed: false,
    metadata: { reservation_id: id, org_id: org },
  }));
  const alerts: unknown[] = [];
  const service = new AiReconcileService(
    w.db as never,
    {
      fetchDay: (from) =>
        Promise.resolve({
          entries: from.startsWith('2027-02-01') ? entries : [],
          pages: 1,
          truncated: false,
        }),
    },
    () => reconcilePortFromNamespace(w.namespace, 'eu'),
    { enqueue: (alert: unknown) => Promise.resolve(void alerts.push(alert)) } as never,
    'trust'
  );
  return service.run(new Date(at)).then((found) => ({ found, alerts }));
}

let same: World;
let erased: World;

// Two worlds with every migration take a while on a busy machine.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

beforeEach(async () => {
  vi.useFakeTimers({ now: NOON, toFake: ['Date'] });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  same = await lived();
  erased = await lived();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const w of [same, erased]) w.sqliteDb.close();
});

/** The object ends the open call and writes what waited. */
async function finish(w: World): Promise<void> {
  await end(w, OPEN);
  vi.setSystemTime(NOON + HOUR);
  for (const org of ORGS) await w.get(org).alarm();
}

describe('the numbers of two organizations, with and without two people deleted', () => {
  it('begin alike, and with something of every kind', () => {
    const start = numbers(same);
    expect(numbers(erased)).toEqual(start);
    expect(new Set(start.ledger.map((r) => r.kind))).toEqual(
      new Set(['commit', 'grant', 'refund', 'reconcile-adjust'])
    );
    expect(start.objects[0]).toMatchObject({ open: { length: 2 }, waiting: { length: 3 } });
    expect(traces(erased)).toEqual(expect.arrayContaining(['"ada"', '"ben"']));
  });

  it('stay equal when the deletion meets open calls and waiting charges, and after these are written', async () => {
    await erase(erased, NOON + 1);
    expect(numbers(erased)).toEqual(numbers(same));
    expect(traces(erased)).toEqual([]);

    vi.setSystemTime(NOON);
    await finish(same);
    vi.setSystemTime(NOON);
    await finish(erased);
    const written = numbers(erased);
    expect(written).toEqual(numbers(same));
    expect(written.objects[0]).toMatchObject({ open: [], waiting: [] });
    expect(written.ledger.filter((r) => r.kind === 'commit')).toHaveLength(13);
    expect(traces(erased)).toEqual([]);
  });

  it('leaves the name out of a call that no table knew of, and keeps that of somebody who is still there', async () => {
    // Ben's only call in the north: its usage was never reported, and the database has no row of the conversation.
    const unseen: Call = { id: 'u1', org: 'north', who: 'ben', conversation: 'ben-9', tokens: 77 };
    erased.d1.down = true;
    expect((await ask(erased, unseen)).ok).toBe(true);
    await end(erased, unseen);
    erased.d1.down = false;
    await erase(erased, NOON + 1);
    expect(JSON.stringify(erased.inside('north', 'SELECT * FROM history_outbox'))).toContain('ben');
    vi.setSystemTime(NOON);
    await finish(erased);
    expect(traces(erased)).toEqual([]);
    expect(
      erased.all(
        "SELECT user_id, conversation_id, input_tokens FROM ai_credit_ledger WHERE reservation_id IN ('u1', 'w2') ORDER BY reservation_id"
      )
    ).toEqual([
      { user_id: null, conversation_id: null, input_tokens: 77 },
      { user_id: 'cleo', conversation_id: 'cleo-1', input_tokens: 2345 },
    ]);
  });

  it('leaves a row without a name no conversation either, and the rows of the others as they are', async () => {
    await erase(erased, NOON + 1);
    vi.setSystemTime(NOON);
    await finish(erased);
    const named = (w: World) =>
      w.all(
        "SELECT user_id, conversation_id FROM ai_credit_ledger WHERE kind = 'commit' AND org_id = 'north' ORDER BY reservation_id"
      );
    const rows = named(erased);
    expect(rows.filter((row) => row.user_id === null)).toHaveLength(7);
    for (const row of rows) expect(row.user_id === null).toBe(row.conversation_id === null);
    expect(rows.filter((row) => row.user_id !== null)).toEqual(
      expect.arrayContaining([{ user_id: 'cleo', conversation_id: 'cleo-1' }])
    );
    expect(
      erased.all("SELECT DISTINCT conversation_id AS c FROM ai_usage_calls WHERE user_id = ''")
    ).toEqual([{ c: '' }]);
  });
});

describe('the nightly check of the credits', () => {
  it.each([
    [
      'after the deletion',
      async (w: World) => {
        await erase(w, NIGHT);
        return check(w, NIGHT + 1);
      },
    ],
    [
      'before it',
      async (w: World) => {
        const result = await check(w, NIGHT + 1);
        await erase(w, NIGHT + 2);
        return result;
      },
    ],
  ])('finds and gives back the same when it runs %s', async (_when, night) => {
    for (const w of [same, erased]) {
      vi.setSystemTime(NOON);
      await finish(w);
      vi.setSystemTime(NIGHT);
    }
    const plain = await check(same, NIGHT + 1);
    const result = await night(erased);
    expect(result).toEqual(plain);
    // Something was given back, of a call Ada made among others.
    expect(plain.found.refundedCredits).toBeGreaterThan(0);
    expect(numbers(erased)).toEqual(numbers(same));
    expect(numbers(erased).ledger).toContainEqual(
      expect.objectContaining({ kind: 'reconcile-adjust', reservation_id: 'r6' })
    );
    expect(traces(erased)).toEqual([]);
    // Asked again the next night, neither gives anything back twice.
    for (const w of [same, erased]) {
      expect((await check(w, NIGHT + DAY)).found.refundedCredits).toBe(0);
    }
    expect(numbers(erased)).toEqual(numbers(same));
  });
});

describe('ai_credit_lots', () => {
  it('is never written by the deletion of a person', async () => {
    const written: string[] = [];
    for (const change of ['INSERT', 'UPDATE', 'DELETE']) {
      erased.sqliteDb.exec(
        `CREATE TRIGGER lots_${change} BEFORE ${change} ON ai_credit_lots BEGIN SELECT lot_was_written('${change}'); END`
      );
    }
    erased.sqliteDb.function('lot_was_written', (change: unknown) => {
      written.push(String(change));
      return 1;
    });
    await erase(erased, NOON + 1);
    await purge(erased, NOON + 9 * DAY);
    expect(written).toEqual([]);
    // Control: the trigger does see a write.
    erased.run("UPDATE ai_credit_lots SET note = 'x' WHERE id = 'north-lot'");
    expect(written).toEqual(['UPDATE']);
  });
});
