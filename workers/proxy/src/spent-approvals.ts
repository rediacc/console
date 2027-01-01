/**
 * `SpentApprovals`: which approvals to delete an original were used already.
 *
 * The executor asks right before it runs such a delete. Its container forgets everything when it sleeps, and the account
 * server hands out receipts and so must not be the only one to remember them. There is one instance per APPROVAL, named
 * by the hash of its seal alone: the organization and the placement of an executor come from the account server, which could
 * otherwise lead the same approval to an instance that has not seen it.
 *
 * What is kept is a hash of the executor's own seal, for SPENT_MEMORY_MS by the clock here, then an alarm clears it. The
 * approval itself ends after ten minutes. Reading and writing are one step with no `await` between them, so of two calls
 * at the same instant one is the first. No route of the Worker leads here; only `AccountEgress` calls it.
 */
import { DurableObject } from 'cloudflare:workers';
import { isSeal, sealHash } from './spent-approvals-door';

/** Longer than any approval lives, by the executor's clock or by this one. */
export const SPENT_MEMORY_MS = 60 * 60_000;

export class SpentApprovals extends DurableObject {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS spent (seal TEXT PRIMARY KEY, until INTEGER NOT NULL)'
    );
  }

  /** Spends the approval under `seal`: true for the first call, false for every later one. */
  async spend(seal: string): Promise<boolean> {
    if (!isSeal(seal)) throw new TypeError('spend: a seal is required');
    const key = await sealHash(seal);
    // From here to the end of the insert nothing waits.
    const now = Date.now();
    this.sql.exec('DELETE FROM spent WHERE until <= ?', now);
    const known = this.sql.exec('SELECT 1 FROM spent WHERE seal = ?', key).toArray().length > 0;
    if (known) return false;
    const until = now + SPENT_MEMORY_MS;
    this.sql.exec('INSERT INTO spent (seal, until) VALUES (?, ?)', key, until);
    // A write that is not on disk yet is not a memory: the answer waits for it.
    await this.ctx.storage.sync();
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(until);
    return true;
  }

  async alarm(): Promise<void> {
    this.sql.exec('DELETE FROM spent WHERE until <= ?', Date.now());
    const next = this.sql.exec<{ until: number }>('SELECT until FROM spent ORDER BY until LIMIT 1');
    const [row] = next.toArray();
    if (row) await this.ctx.storage.setAlarm(row.until);
    // An approval's own instance is over: without this its empty table would stay for good.
    else await this.ctx.storage.deleteAll();
  }
}
