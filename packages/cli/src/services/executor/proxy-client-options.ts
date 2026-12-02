/**
 * The option and target types of the `--proxy` client (split out of proxy-client.ts to keep it
 * within the file size budget).
 */

import type { TicketStore } from '../jobs/ticket-store.js';
import type { ProxySessionCache } from './proxy-session-cache.js';
import type { ProxySlicer } from './proxy-slice.js';

export interface ProxyClientOptions {
  /** Base URL of the executor, e.g. https://proxy.rediacc.com or http://localhost:8080 */
  baseUrl: string;
  /** Resolves the bearer token presented to the executor. */
  getToken: () => Promise<string>;
  /** Contract version this client was built against. */
  contractVersion: string;
  /** Injectable for tests. */
  fetchImpl?: typeof fetch;
  /** Milliseconds the executor has to answer a request. Defaults to REDIACC_PROXY_TIMEOUT_MS, then 60s. */
  timeoutMs?: number;
  /**
   * Unwraps this device's config key (CEK). Read only when the executor is a
   * CONTAINER, and never sent to it: the slices and run tail keys each sealed
   * request carries derive from it here (proxy-slice.ts). A daemon derives its
   * own key and is sent none of them.
   */
  getCek?: () => Promise<CryptoKey>;
  /**
   * Cuts the config slice of each sealed request and saves the write intents a
   * run comes back with (proxy-slice.ts). Absent, sealed requests carry no slice,
   * which a container executor refuses for any request that reads the config.
   */
  slicer?: ProxySlicer;
  /**
   * The organization of this login, from the stored token. A container grant verifies the
   * executor's signed session offer against it and binds the sealed key to it; a grant without it
   * is refused (EXECUTOR_IDENTITY_ORG_UNKNOWN).
   */
  getOrgId?: () => Promise<string | undefined>;
  /** Test seams: the poll pacing and the ticket store (`null` writes no ticket). */
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  /** How long consecutive failed polls are retried before the follow is given up with the ticket kept. */
  lostBudgetMs?: number;
  ticketStore?: TicketStore | null;
  /**
   * Where a granted session is kept for the next run. Absent keeps none beyond
   * this process; the `rdc --proxy` entry (proxy-command.ts) passes the file
   * cache beside the config tokens.
   */
  sessionCache?: ProxySessionCache;
}

/** Where to re-attach a dropped stream: the machine the command ran on. */
export interface ReattachTarget {
  machine: string;
}
