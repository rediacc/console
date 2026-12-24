import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import { FUTURE } from './credit-requests.js';

vi.mock('cloudflare:workers', () => import('./cloudflare-workers.js'));

const { CreditLedgerCore, DEFAULT_LIMITS } = await import('../../credit-ledger.js');

/** The ledger core over a real SQLite database, as the ledger suites ask it. */

export const NOW = Date.parse('2026-11-25T10:00:00.000Z');

export function opened(limits = DEFAULT_LIMITS) {
  const db = new DatabaseSync(':memory:');
  const core = new CreditLedgerCore(
    {
      // Eager, like the Durable Object's cursor: a statement runs when exec is called, not when its rows are read.
      exec: (query, ...bindings) => {
        const rows = db.prepare(query).all(...bindings);
        return { toArray: () => rows };
      },
    },
    limits
  );
  core.setEntitled(true);
  return { core, db };
}

export const ledger = (limits = DEFAULT_LIMITS) => opened(limits).core;

export function funded(credits = 100_000, limits = DEFAULT_LIMITS) {
  const core = ledger(limits);
  core.grant({ id: 'lot1', credits, expiresAt: FUTURE, paymentReference: 'pay1' });
  return core;
}
