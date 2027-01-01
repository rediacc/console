/**
 * `SpentApprovals`: an approval is used once, whatever forgets it in between: a restarted instance, an executor that slept,
 * an organization moved to another placement or named otherwise. The SQL is a real SQLite engine; the fake's storage calls yield, so a spend
 * that waited between reading and writing would let two in.
 */
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => {
  class Base {
    constructor(
      protected ctx: unknown,
      protected env: unknown
    ) {}
  }
  return { DurableObject: Base, WorkerEntrypoint: Base };
});

import { WK_ACCOUNT_EGRESS_HOST } from '../../../../packages/shared/src/config/well-known.generated.js';
import { AccountEgress } from '../egress';
import { executorName } from '../placement';
import { SPENT_MEMORY_MS, SpentApprovals } from '../spent-approvals';
import { spentApprovalsOf } from '../spent-approvals-door';

const T0 = Date.UTC(2026, 11, 26, 9, 0, 0);
const SEAL = 'A'.repeat(43);
const OTHER = 'B'.repeat(43);
const turn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The storage of one object, which outlives its instances. */
function storage(db = new DatabaseSync(':memory:')) {
  let alarm: number | null = null;
  return {
    db,
    alarmAt: () => alarm,
    sql: {
      exec: (query: string, ...bindings: (string | number)[]) => {
        const rows = db.prepare(query).all(...bindings);
        return { toArray: () => rows };
      },
    },
    sync: turn,
    getAlarm: async () => {
      await turn();
      return alarm;
    },
    setAlarm: async (at: number) => {
      await turn();
      alarm = at;
    },
    deleteAll: async () => {
      await turn();
      db.exec('DROP TABLE spent');
    },
  };
}
type Storage = ReturnType<typeof storage>;
const instance = (held: Storage) =>
  new SpentApprovals({ storage: held } as unknown as DurableObjectState, {});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('SpentApprovals', () => {
  it('is true once for a seal, also for a new instance over the same storage', async () => {
    const held = storage();
    expect(await instance(held).spend(SEAL)).toBe(true);
    expect(await instance(held).spend(SEAL)).toBe(false);
    expect(await instance(held).spend(OTHER)).toBe(true);
  });

  it('two calls at the same instant: one is the first', async () => {
    const memory = instance(storage());
    const answers = await Promise.all([1, 2, 3].map(() => memory.spend(SEAL)));
    expect(answers.filter(Boolean)).toHaveLength(1);
  });

  it('keeps no seal, only its hash, and forgets after an hour', async () => {
    const held = storage();
    const memory = instance(held);
    await memory.spend(SEAL);
    const rows = () => held.db.prepare('SELECT * FROM spent').all();
    expect(JSON.stringify(rows())).not.toContain(SEAL);
    expect(held.alarmAt()).toBe(T0 + SPENT_MEMORY_MS);
    vi.setSystemTime(T0 + SPENT_MEMORY_MS - 1);
    expect(await memory.spend(SEAL)).toBe(false);
    vi.setSystemTime(T0 + SPENT_MEMORY_MS);
    await memory.alarm();
    // Nothing is left behind, the table included.
    expect(rows).toThrow(/no such table/);
  });

  it('the alarm goes on to the next one', async () => {
    const held = storage();
    const memory = instance(held);
    await memory.spend(SEAL);
    vi.setSystemTime(T0 + 1000);
    await memory.spend(OTHER);
    vi.setSystemTime(T0 + SPENT_MEMORY_MS);
    await memory.alarm();
    expect(held.alarmAt()).toBe(T0 + 1000 + SPENT_MEMORY_MS);
  });

  it('is named by the hash of the seal alone', async () => {
    const names: string[] = [];
    const namespace = {
      idFromName: (name: string) => names.push(name),
      get: () => undefined,
    } as unknown as Parameters<typeof spentApprovalsOf>[0];
    await spentApprovalsOf(namespace, SEAL);
    await spentApprovalsOf(namespace, OTHER);
    expect(names[0]).toMatch(/^spent:[0-9a-f]{64}$/);
    expect(names[1]).not.toBe(names[0]);
  });
});

describe('the way to it', () => {
  function egress(
    over: {
      memory?: SpentApprovals | null;
      containerId?: string;
      org?: string;
      /** Where the instances live, for two containers over one namespace. */
      held?: Map<string, SpentApprovals>;
    } = {}
  ) {
    const names: string[] = [];
    const { org = 'org-1', held = new Map<string, SpentApprovals>() } = over;
    const env = {
      ORG_EXECUTOR: { idFromName: (name: string) => ({ toString: () => `id:${name}` }) },
      ACCOUNT: { fetch: vi.fn() },
      ...(over.memory === null
        ? {}
        : {
            SPENT_APPROVALS: {
              idFromName: (name: string) => {
                names.push(name);
                return name;
              },
              get: (name: string) => {
                if (over.memory) return over.memory;
                const known = held.get(name) ?? instance(storage());
                held.set(name, known);
                return known;
              },
            },
          }),
    };
    const props = {
      orgId: org,
      placement: 1,
      containerId: over.containerId ?? `id:${executorName('org-1', 1 as never)}`,
    };
    const door = new AccountEgress({ props } as never, env as never);
    const ask = async (body: unknown, path = '/executor/v1/spend-approval', method = 'POST') => {
      const init = method === 'POST' ? { method, body: JSON.stringify(body) } : { method };
      const res = await door.fetch(new Request(`http://${WK_ACCOUNT_EGRESS_HOST}${path}`, init));
      return { status: res.status, body: await res.json() };
    };
    return { ask, names, env };
  }

  it('knows a used approval whatever organization it is told, and forwards nothing', async () => {
    const held = new Map<string, SpentApprovals>();
    const { ask, names, env } = egress({ held });
    expect(await ask({ seal: SEAL })).toEqual({ status: 200, body: { first: true } });
    const elsewhere = egress({
      held,
      org: 'org-2',
      containerId: `id:${executorName('org-2', 1 as never)}`,
    });
    expect((await elsewhere.ask({ seal: SEAL })).body).toEqual({ first: false });
    expect(await ask({ seal: SEAL })).toEqual({ status: 200, body: { first: false } });
    expect(new Set(names).size).toBe(1);
    expect(env.ACCOUNT.fetch).not.toHaveBeenCalled();
  });

  it('refuses another container, another body, another method and a query', async () => {
    const { ask } = egress({ org: 'org-2' });
    expect((await ask({ seal: SEAL })).status).toBe(403);
    const own = egress();
    for (const body of [{}, { seal: 'short' }, { seal: `${SEAL}A` }, null, 'x'.repeat(600)]) {
      expect((await own.ask(body)).status, JSON.stringify(body).slice(0, 40)).toBe(400);
    }
    expect((await own.ask({ seal: SEAL }, '/executor/v1/spend-approval?x=1')).status).toBe(403);
    expect((await own.ask(null, '/executor/v1/spend-approval', 'GET')).status).toBe(403);
    expect(own.names).toEqual([]);
  });

  it('says so when there is no memory or it fails, and never that it was the first', async () => {
    expect(await egress({ memory: null }).ask({ seal: SEAL })).toMatchObject({
      status: 503,
      body: { reason: 'approval-memory-missing' },
    });
    const broken = { spend: () => Promise.reject(new Error('storage')) } as never;
    expect(await egress({ memory: broken }).ask({ seal: SEAL })).toMatchObject({
      status: 503,
      body: { reason: 'approval-memory-failed' },
    });
  });
});
