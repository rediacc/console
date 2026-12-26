import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_CONSENT_VERSION } from '../../../../packages/shared/src/ai-credits/index.js';
import { request } from './helpers/credit-requests.js';

vi.mock('cloudflare:workers', () => import('./helpers/cloudflare-workers.js'));

/**
 * The records of single AI calls go after 400 days (private/account/src/services/ai-ledger-history.ts). Two worlds are built
 * alike and one of them is swept. Whoever adds up the credits must read the same in both, on that day and on the day the
 * organization is deleted. And a call that the ledger writes late, or twice, counts once.
 */

const { world } = await import('./helpers/ledger-world.js');
const { sweepOldCalls } = await import(
  '../../../../private/account/src/services/ai-ledger-history.js'
);
const { AiCreditsService, ledgerPortFromNamespace } = await import(
  '../../../../private/account/src/services/ai-credits.service.js'
);
const { AiReconcileService, reconcilePortFromNamespace } = await import(
  '../../../../private/account/src/services/ai-reconcile.service.js'
);
const { ValueStatementService } = await import(
  '../../../../private/account/src/services/value-statement.service.js'
);
const { ORG_COPY } = await import('../../../../private/account/src/services/data-copy/org-copy.js');
const { orgReader } = await import(
  '../../../../private/account/src/services/data-copy/copy-reader.js'
);
const { accountLifecycleFor } = await import(
  '../../../../private/account/src/services/account-lifecycle/lifecycle.service.js'
);

type World = ReturnType<typeof world>;
const DAY = 86_400_000;
const NOW = new Date('2028-06-10T03:00:00.000Z');
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
const USAGE = { promptTokens: 1000, completionTokens: 200 };
/** What the grants of the companies' servers and of ours ask before a new grant. */
const SCRIPT = /^OUTSTANDING_SQL = "(.+)"$/m.exec(
  readFileSync(
    new URL('../../../../.ci/rediacc_ci/enterprise/ai_credits.py', import.meta.url),
    'utf8'
  )
)?.[1];

const port = (w: World) => ledgerPortFromNamespace(w.namespace as never, 'eu');
const sweep = (w: World) => sweepOldCalls(w.db as never, port(w), NOW);

type PutRow = (
  id: string,
  org: string,
  kind: string,
  credits: number,
  lot: string,
  days: number
) => unknown;

/** Calls on both sides of the 400 days, and every second one corrected. */
function calls(org: string, row: PutRow): void {
  for (const [i, days] of [690, 500, 401, 399, 200, 20, 3, 1].entries()) {
    row(`${org}-c${i}`, org, 'commit', -(1000 + i), `${org}-lot`, days);
    if (i % 2 === 0)
      row(`${org}-a${i}`, org, 'reconcile-adjust', 100 + i, `${org}-${i ? 'lot' : 'lapses'}`, days);
  }
}

/** Two organizations: one goes on, with a lot in use, one used up and one refunded; the other was closed 31 days ago. */
function lived(): World {
  const w = world();
  const row = (id: string, org: string, kind: string, credits: number, lot: string, days: number) =>
    w.run(
      "INSERT INTO ai_credit_ledger (id, org_id, kind, credits, lot_id, reservation_id, user_id, conversation_id, model, tier, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'talk', ?, 'premium', ?)",
      ...[id, org, kind, credits, lot, /commit|adjust/.test(kind) ? `r-${id}` : null],
      ...[kind === 'commit' ? 'ada' : null, kind === 'commit' ? 'm' : null, ago(days)]
    );
  w.run(
    "INSERT INTO users (id, email, email_hash, created_at, updated_at) VALUES ('ada', 'a@example.com', 'a', 'x', 'x')"
  );
  for (const org of ['on', 'closed']) {
    w.run(
      `INSERT INTO organizations (id, name, customer_id, owner_user_id, created_at, updated_at) VALUES (?, ?, ?, 'ada', ?, ?)`,
      ...[org, org, `customer-${org}`, ago(900), ago(900)]
    );
    const lots = [
      { id: `${org}-lot`, days: 700, until: ago(-300), refunded: null },
      { id: `${org}-over`, days: 800, until: ago(100), refunded: null },
      { id: `${org}-back`, days: 750, until: ago(-300), refunded: ago(600) },
      { id: `${org}-lapses`, days: 700, until: ago(2), refunded: null },
    ];
    for (const { id, days, until, refunded } of lots) {
      w.run(
        "INSERT INTO ai_credit_lots (id, org_id, credits_granted, credits_remaining, payment_reference, granted_by_user_id, granted_at, expires_at, refunded_at) VALUES (?, ?, 10000, 10000, ?, 'root', ?, ?, ?)",
        ...[id, org, `invoice ${id}`, ago(days), until, refunded]
      );
      row(`grant-${id}`, org, 'grant', 10_000, id, days);
    }
    calls(org, row);
    row(`${org}-e`, org, 'expire', -4000, `${org}-over`, 99);
    row(`refund-${org}-back`, org, 'refund', -9000, `${org}-back`, 600);
    row(`${org}-b`, org, 'commit', -1000, `${org}-back`, 650);
    row(`${org}-o`, org, 'commit', -6000, `${org}-over`, 480);
  }
  w.run(
    "INSERT INTO ai_funding (id, amount_usd_milli, reference, recorded_by_user_id, recorded_at) VALUES ('f', 20000, 'bill', 'root', 'x')"
  );
  return w;
}

/** The ledger objects of a world, as the calls left them. */
function ledgers(w: World): void {
  for (const org of ['on', 'closed']) {
    for (const [id, credits] of [
      ['lot', 2700],
      ['lapses', 100],
    ] as const) {
      const lot = { id: `${org}-${id}`, credits, paymentReference: 'p' };
      w.get(org).grant({ ...lot, expiresAt: id === 'lot' ? ago(-300) : ago(2) });
    }
  }
}

async function copyTotal(w: World): Promise<number> {
  const reader = await orgReader(w.db as never, ORG_COPY, 'on');
  const part = reader?.partsOf('licenses').find((named) => named.table === 'aiCreditLedger');
  let total = 0;
  if (reader && part) for await (const row of reader.rows(part)) total += Number(row.credits);
  return total;
}

/** What each reader of the history says. */
async function read(w: World) {
  const credits = new AiCreditsService(w.db as never, () => port(w));
  const told: { subject: string; body: string }[] = [];
  const check = new AiReconcileService(
    w.db as never,
    { fetchDay: () => Promise.resolve({ entries: [], pages: 1, truncated: false }) },
    () => reconcilePortFromNamespace(w.namespace, 'eu'),
    { enqueue: (alert: (typeof told)[number]) => Promise.resolve(void told.push(alert)) } as never,
    'trust'
  );
  const statement = Object.create(ValueStatementService.prototype) as {
    db: unknown;
    creditsCommitted(org: string, start: string, end: string): Promise<{ used: number }>;
    inactiveIn(org: string, customer: string, period: object): Promise<boolean>;
  };
  statement.db = w.db;
  const month = { periodStart: new Date(ago(40)), periodEnd: new Date(ago(10)) };
  const quiet = { periodStart: new Date(ago(199)), periodEnd: new Date(ago(170)) };
  const start = { outstanding: await credits.outstandingCredits(), script: w.all(String(SCRIPT)) };
  return {
    ...start,
    copy: await copyTotal(w),
    year: await credits.usage('on', 366, true, NOW),
    statement: await statement.creditsCommitted('on', ago(40), ago(10)),
    inactive: [
      await statement.inactiveIn('on', 'customer-on', month),
      await statement.inactiveIn('on', 'customer-on', quiet),
    ],
    refundAgain: await credits.refundOnce('on', 'on-back', 'root', NOW),
    grants: w.all("SELECT lot_id FROM ai_credit_ledger WHERE kind = 'grant' ORDER BY lot_id"),
    check: await check.run(NOW),
    told,
    after: await credits.outstandingCredits(),
  };
}

let same: World;
let swept: World;
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  [same, swept] = [lived(), lived()];
  for (const w of [same, swept]) ledgers(w);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const w of [same, swept]) w.sqliteDb.close();
});

describe('whoever adds up the credits', () => {
  it('reads the same on the day the old records go, and on the days after', async () => {
    const first = await sweep(swept);
    expect(first).toEqual({ deleted: 14, waiting: 0 });
    const [plain, other] = [await read(same), await read(swept)];
    expect(other).toEqual(plain);
    // The readers do read something: credits that we owe, a warning, a lot that lapsed, a month with calls.
    expect(plain.outstanding).toBeGreaterThan(0);
    expect(plain.script).toEqual([{ credits: plain.outstanding }]);
    expect(plain.check).toMatchObject({ lowBalance: true, lapsedLots: 2, pushFailures: 0 });
    expect(plain.told.filter((one) => one.subject.includes('balance'))).toHaveLength(1);
    expect(plain.statement.used).toBe(1005);
    expect(plain.refundAgain).toMatchObject({ refunded: 9000, repeated: true });
    expect(plain.copy).not.toBe(0);

    await sweep(swept);
    expect(await read(swept)).toEqual(await read(same));
  });

  it('reads the same when an organization is deleted afterwards, and so does the paper of its lots', async () => {
    await sweep(swept);
    for (const w of [same, swept]) {
      w.run(
        "UPDATE organizations SET closed_at = ?, purge_after = ? WHERE id = 'closed'",
        ...[ago(31), ago(1)]
      );
      w.run(
        "INSERT INTO account_closures (id, org_id, closed_at, reason, recipients, reminded_at) VALUES ('x', 'closed', ?, 'owner', '[]', ?)",
        ...[ago(31), ago(4)]
      );
      const service = accountLifecycleFor(w.db as never, {
        proofKey: 'k'.repeat(40),
        aiLedger: port(w),
      });
      expect((await service.purgeDue(NOW)).map((one) => one.orgId)).toEqual(['closed']);
    }
    const lots = 'SELECT * FROM ai_credit_lots ORDER BY id';
    const paper = (w: World) => w.all(lots).filter((lot) => lot.org_id === 'closed');
    expect(paper(swept)).toEqual(paper(same));
    expect(paper(same).map((lot) => lot.credits_corrected)).toEqual([0, 100, 312, 0]);
    expect(await read(swept)).toEqual(await read(same));
  });
});

describe('a call that the ledger has not finished writing', () => {
  /** A call of 401 days ago whose write went wrong, beside others that are just as old. */
  async function late(how: 'down' | 'lost') {
    const w = swept;
    const ledger = w.get('on');
    vi.setSystemTime(new Date(ago(401)));
    ledger.setEntitled(true);
    ledger.setAccess({ consentVersion: AI_CONSENT_VERSION, country: 'DE', asOf: 1 });
    expect((await w.gate.reserve('on', { ...request('late'), userId: 'ada' })).ok).toBe(true);
    w.d1[how] = true;
    const done = await w.gate.commit('on', 'late', USAGE);
    vi.setSystemTime(NOW);
    const charged = done.ok ? done.charged : 0;
    expect(charged).toBeGreaterThan(0);
    return { w, ledger, charged };
  }
  const total = (w: World) =>
    w.all("SELECT sum(credits) AS c FROM ai_credit_ledger WHERE org_id = 'on'")[0]?.c;

  it.each(['down', 'lost'] as const)(
    'counts once in the sum when the database was %s, whenever it comes',
    async (how) => {
      const before = Number(total(swept));
      const { w, ledger, charged } = await late(how);
      // The other organization is not held up, and this one keeps its records.
      expect(await sweep(w)).toEqual({ deleted: 7, waiting: 1 });
      await ledger.alarm();
      expect(await sweep(w)).toEqual({ deleted: 0, waiting: 1 });
      w.d1[how] = false;
      await ledger.alarm();
      expect(await sweep(w)).toEqual({ deleted: 8, waiting: 0 });
      expect(total(w)).toBe(before - charged);
      await ledger.alarm();
      await sweep(w);
      expect(total(w)).toBe(before - charged);
      expect(w.all("SELECT id FROM ai_credit_ledger WHERE reservation_id = 'late'")).toEqual([]);
    }
  );
});
