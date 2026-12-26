/**
 * The dispatch counter behind `GET /v1/busy` (agent/plans/PLAN-console-run-index.md D5).
 *
 * The proxy's OrgExecutor counts a request in flight only until its response body closes, so a
 * client that left mid-run lets the container's idle timer start while the dispatch still runs.
 * The executor therefore counts its own running dispatches, and the Durable Object's alarm asks for
 * the count before it stops the container.
 *
 * The answer also carries the kind of the work that settled last and the cards a user still has to
 * answer (agent/plans/PLAN-sma-executor-cost.md Design 1): the alarm stops a container sooner after
 * a chat turn than after command work, and holds it while an approval or form card is pending.
 */

import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import type { Hono } from 'hono';

/** The kind of one unit of work: a chat turn, or a command dispatch. */
export type WorkKind = 'chat' | 'command';

export interface BusyCounter {
  /** Run `work` counted as one running dispatch until it settles, however it settles; command work. */
  track<T>(work: () => Promise<T>): Promise<T>;
  /** Dispatches running now. */
  count(): number;
  /**
   * Run one chat turn; chat is the last work once it settles, however it settles. Not counted as a
   * dispatch: the proxy counts the turn's open stream itself, and its tool calls are tracked.
   */
  chatTurn<T>(turn: () => Promise<T>): Promise<T>;
  /** The kind of the work that settled last; chat (the shorter tail) before any work settled. */
  lastWork(): WorkKind;
}

export function createBusyCounter(): BusyCounter {
  let running = 0;
  let last: WorkKind = 'chat';
  return {
    async track(work) {
      running += 1;
      try {
        return await work();
      } finally {
        running -= 1;
        last = 'command';
      }
    },
    count: () => running,
    async chatTurn(turn) {
      try {
        return await turn();
      } finally {
        last = 'chat';
      }
    },
    lastWork: () => last,
  };
}

/** A ledger of cards waiting for a user's answer (the approval ledger, the form ledger). */
export interface PendingCards {
  /** Cards issued and not yet answered or expired. */
  pendingCount(): number;
}

/** The `GET /v1/busy` answer the proxy's alarm reads. */
export interface BusyAnswer {
  /** Running dispatches plus running unattended windows. */
  busy: number;
  lastWork: WorkKind;
  /** Approval and form cards waiting for an answer. */
  cardsPending: number;
}

/** What the busy route reads. */
export interface BusySource {
  counter: BusyCounter;
  /** Unattended windows running now; each counts as busy until it ends. */
  unattended?: () => number;
  cards: readonly PendingCards[];
}

export function busyAnswerOf(source: BusySource): BusyAnswer {
  return {
    busy: source.counter.count() + (source.unattended?.() ?? 0),
    lastWork: source.counter.lastWork(),
    cardsPending: source.cards.reduce((sum, cards) => sum + cards.pendingCount(), 0),
  };
}

/** `GET /v1/busy`; the container tier only, since a daemon has no Durable Object alarm to keep awake. */
export function registerBusyRoute(app: Hono, source: BusySource): void {
  app.get(PROXY_ROUTES.busy, (c) => c.json(busyAnswerOf(source)));
}
