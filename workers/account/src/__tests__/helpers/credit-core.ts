import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import { AI_CONSENT_VERSION } from '../../../../../packages/shared/src/ai-credits/index.js';
import { FUTURE } from './credit-requests.js';

vi.mock('cloudflare:workers', () => import('./cloudflare-workers.js'));

const { CreditLedgerCore, DEFAULT_LIMITS } = await import('../../credit-ledger.js');

/** The ledger core over a real SQLite database, as the ledger suites ask it. */

export const NOW = Date.parse('2026-11-25T10:00:00.000Z');

/** An org that has accepted the text in force, in a country of the list. */
export const ACCESS = { consentVersion: AI_CONSENT_VERSION, country: 'DE', asOf: 1 };

/** `db`: an object that already ran, opened again. */
export function opened(limits = DEFAULT_LIMITS, db = new DatabaseSync(':memory:')) {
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
  core.setAccess(ACCESS);
  return { core, db };
}

export const ledger = (limits = DEFAULT_LIMITS) => opened(limits).core;

export function funded(credits = 100_000, limits = DEFAULT_LIMITS) {
  const core = ledger(limits);
  core.grant({ id: 'lot1', credits, expiresAt: FUTURE, paymentReference: 'pay1' });
  return core;
}
