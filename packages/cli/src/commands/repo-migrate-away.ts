/**
 * How long an app was away during `repo migrate`, and what that time was made of. The machine that it leaves measures the stop
 * and the last copy; the rest runs here until the first start at the new home is done, which waits for the health checks.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { formatElapsed } from '@rediacc/shared/formatters/elapsed';
import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { getOutputFormat } from '../utils/errors.js';
import type { MigrateJobResult } from './repo-migrate-result.js';

/** Below this, the time between the last copy and the start belongs to the start. */
const NOTICEABLE_WAIT_MS = 5000;

export interface Away {
  repository: string;
  /** From the stop until the last copy was closed on the old machine. The meaning of the machine's own field. */
  downtimeMs: number;
  /** From the stop until the app was up at the new home. The four parts below add up to it. */
  awayMs: number;
  stopMs: number;
  lastCopyMs: number;
  /** Nobody started it: a family is stopped one by one, and a start can wait for `rdc job wait`. */
  waitedMs: number;
  startMs: number;
}

export function awayOf(
  repository: string,
  result: MigrateJobResult | undefined,
  at: { copied: number; startBegan: number; started: number }
): Away | undefined {
  const downtimeMs = result?.downtimeMs;
  if (downtimeMs === undefined) return undefined;
  const copy = result?.phases.find((phase) => phase.name === 'cutover')?.transferMs ?? 0;
  const lastCopyMs = Math.min(copy, downtimeMs);
  // Two clocks when the job was seen later; a machine that runs ahead gives no time below zero.
  const waited = Math.max(at.startBegan - at.copied, 0);
  const waitedMs = waited < NOTICEABLE_WAIT_MS ? 0 : waited;
  const startMs = at.started - at.startBegan + (waited - waitedMs);
  return {
    repository,
    downtimeMs,
    awayMs: downtimeMs + waitedMs + startMs,
    stopMs: downtimeMs - lastCopyMs,
    lastCopyMs,
    waitedMs,
    startMs,
  };
}

const kept = new AsyncLocalStorage<Away[]>();

/** Run a move, and print its times as data at the end when the output is not a table. */
export async function withAwayAsData<T>(
  about: { name: string; from: string; to: string },
  move: () => Promise<T>
): Promise<T> {
  const members: Away[] = [];
  const result = await kept.run(members, move);
  const format = getOutputFormat();
  if (format !== 'table' && members.length > 0) outputService.print({ ...about, members }, format);
  return result;
}

/** Whether this is the call that started the move, so that the job has ended just now. */
export const sawTheCopyEnd = (): boolean => kept.getStore() !== undefined;

/** Say it, also from `rdc job wait`, which has data of its own to print. */
export function sayAway(away: Away | undefined): void {
  if (!away) return;
  kept.getStore()?.push(away);
  const time = (ms: number) => formatElapsed(ms);
  outputService.info(
    `  ${t(away.waitedMs > 0 ? 'commands.repo.migrate.awayWaited' : 'commands.repo.migrate.away', {
      name: away.repository,
      away: time(away.awayMs),
      stop: time(away.stopMs),
      copy: time(away.lastCopyMs),
      waited: time(away.waitedMs),
      start: time(away.startMs),
    })}`
  );
}
