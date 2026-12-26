import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';

vi.mock('cloudflare:workers', () => import('./cloudflare-workers.js'));

const { CreditLedger, CreditLedgerGate } = await import('../../credit-ledger.js');
const { createTestDb } = await import(
  '../../../../../private/account/tests/integration/helpers/test-db.js'
);

/** The account's database with every migration, and a ledger object for each organization that writes to it. `lost`: it writes and the answer never comes. */
export function world() {
  const { db, sqliteDb } = createTestDb();
  const run = (query: string, ...args: unknown[]) => sqliteDb.prepare(query).run(...args);
  const all = (query: string, ...args: unknown[]) =>
    sqliteDb.prepare(query).all(...args) as Record<string, unknown>[];
  const d1: { down: boolean; lost: boolean } = { down: false, lost: false };
  const env: Record<string, unknown> = {
    REGION: 'eu',
    REDIACC_AI: 'on',
    DB: {
      prepare: (query: string) => ({
        first: () => Promise.resolve(sqliteDb.prepare(query).get() ?? null),
        bind: (...args: unknown[]) => ({
          run: () => {
            if (d1.down) return Promise.reject(new Error('D1 is down'));
            const done = run(query, ...args);
            return d1.lost
              ? Promise.reject(new Error('the answer was lost'))
              : Promise.resolve(done);
          },
        }),
      }),
    },
  };
  const objects = new Map<
    string,
    { object: InstanceType<typeof CreditLedger>; store: DatabaseSync }
  >();
  const get = (name: string) => {
    const held = objects.get(name);
    if (held) return held.object;
    const store = new DatabaseSync(':memory:');
    let alarm: number | null = null;
    const storage = {
      sql: {
        exec: (query: string, ...bindings: never[]) => {
          const rows = store.prepare(query).all(...bindings);
          return { toArray: () => rows };
        },
      },
      getAlarm: () => Promise.resolve(alarm),
      setAlarm: (at: number) => {
        alarm = at;
        return Promise.resolve();
      },
      deleteAlarm: () => {
        alarm = null;
        return Promise.resolve();
      },
    };
    const object = new CreditLedger({ id: { name }, storage } as never, env as never);
    objects.set(name, { object, store });
    return object;
  };
  const namespace = { idFromName: (name: string) => name, get, jurisdiction: () => namespace };
  env.CREDIT_LEDGER = namespace;
  const gate = new CreditLedgerGate({} as never, env as never);
  const inside = (org: string, query: string) => objects.get(org)?.store.prepare(query).all() ?? [];
  return { db, sqliteDb, run, all, d1, get, namespace, gate, inside };
}
