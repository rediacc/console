/**
 * How long an app was away during `repo migrate`, and what that time was made of. The machine that it leaves measures the stop
 * and the last copy, and notes when the app was stopped, also by an attempt that was cut off. The rest runs here until the first start
 * at the new home is done, which waits for the health checks.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { formatElapsed } from '@rediacc/shared/formatters/elapsed';
import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import type { MoveState } from '../services/repo/deleted-contract.js';
import { getOutputFormat } from '../utils/errors.js';
import type { MigrateJobResult } from './repo-migrate-result.js';

/** Below this, the time between the last copy and the start belongs to the start. */
const NOTICEABLE_WAIT_MS = 5000;

export interface Away {
  repository: string;
  /** From the stop until the last copy was closed on the old machine, in this attempt. The meaning of the machine's own field. */
  downtimeMs?: number;
  /** From the stop until the app was up at the new home. The parts below add up to it. */
  awayMs: number;
  /** The time is a lower bound: the machine did not say when the app was stopped, and an earlier attempt can have done it. */
  isAtLeast?: true;
  /** An earlier attempt had stopped it and was cut off: the time from that stop until this attempt stopped it. */
  earlierMs?: number;
  stopMs?: number;
  lastCopyMs?: number;
  /** Nobody started it: a family is stopped one by one, and a start can wait for `rdc job wait`. */
  waitedMs?: number;
  startMs?: number;
}

/** What the old machine says of the stop: {@link MoveState}. */
type Stop = Pick<MoveState, 'ran' | 'downForMs'>;

export function awayOf(
  repository: string,
  result: MigrateJobResult | undefined,
  at: { copied: number; startBegan: number; started: number },
  { ran, downForMs }: Stop
): Away | undefined {
  const downtimeMs = result?.downtimeMs;
  // One that did not run before the move was not taken away from anybody.
  if (downtimeMs === undefined || ran === false) return undefined;
  const copy = result?.phases.find((phase) => phase.name === 'cutover')?.transferMs ?? 0;
  const lastCopyMs = Math.min(copy, downtimeMs);
  // Two clocks when the job was seen later; a machine that runs ahead gives no time below zero.
  const waited = Math.max(at.startBegan - at.copied, 0);
  const waitedMs = waited < NOTICEABLE_WAIT_MS ? 0 : waited;
  const startMs = at.started - at.startBegan + (waited - waitedMs);
  const earlier = (downForMs ?? 0) - downtimeMs;
  const earlierMs = earlier < NOTICEABLE_WAIT_MS ? 0 : earlier;
  return {
    repository,
    downtimeMs,
    awayMs: earlierMs + downtimeMs + waitedMs + startMs,
    ...(downForMs === undefined && { isAtLeast: true as const }),
    ...(earlierMs > 0 && { earlierMs }),
    stopMs: downtimeMs - lastCopyMs,
    lastCopyMs,
    waitedMs,
    startMs,
  };
}

/** For a run that found the disk aside already and only had to start it: what the old machine said, and `sinceMs` since then. */
export function awaySince(
  repository: string,
  { ran, downForMs }: Stop,
  sinceMs: number
): Away | undefined {
  if (ran !== true || downForMs === undefined) return undefined;
  return { repository, awayMs: downForMs + sinceMs, startMs: sinceMs };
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
  const time = (ms = 0) => formatElapsed(ms);
  const whole = t(
    away.isAtLeast ? 'commands.repo.migrate.awayAtLeast' : 'commands.repo.migrate.awayFor',
    {
      name: away.repository,
      away: time(away.awayMs),
    }
  );
  const parts = [
    away.earlierMs !== undefined &&
      t('commands.repo.migrate.awayPart.earlier', { time: time(away.earlierMs) }),
    away.stopMs !== undefined &&
      t('commands.repo.migrate.awayPart.stop', { time: time(away.stopMs) }),
    away.lastCopyMs !== undefined &&
      t('commands.repo.migrate.awayPart.copy', { time: time(away.lastCopyMs) }),
    (away.waitedMs ?? 0) > 0 &&
      t('commands.repo.migrate.awayPart.waited', { time: time(away.waitedMs) }),
    t('commands.repo.migrate.awayPart.start', { time: time(away.startMs) }),
  ].filter((part) => part !== false);
  outputService.info(`  ${whole}: ${parts.join(', ')}`);
}
