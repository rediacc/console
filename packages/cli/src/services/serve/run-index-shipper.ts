/**
 * The shipping side of the run recorder, shared by every run: one event or one sealed result
 * delivered to the account server with retries, never throwing (split out of run-index.ts, which
 * re-exports {@link RUN_EVENT_ATTEMPTS}).
 */

import { deadlineFetch } from './account-fetch.js';
import type { RunEvent, RunIndexOptions } from './run-index-types.js';

const DEFAULT_RUN_METHOD = 'POST';
const DEFAULT_RUN_CONTENT_TYPE = 'application/json';

/** Where the executor posts run events, relative to the account server. */
const RUN_EVENTS_PATH = '/account/api/v1/console/runs/events';

/** Deliveries per event: the first attempt and two retries. */
export const RUN_EVENT_ATTEMPTS = 3;

/** The shipping side shared by every run: one delivery with retries, never throwing. */
export class Shipper {
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly url: string;

  constructor(private readonly options: RunIndexOptions) {
    this.fetchImpl = deadlineFetch(options.fetchImpl ?? globalThis.fetch);
    this.url = `${options.accountUrl.replace(/\/+$/, '')}${RUN_EVENTS_PATH}`;
  }

  /** One attempt: undefined when accepted, else why not and whether a retry could help. */
  private async attempt(
    body: string,
    target: { url?: string; method?: string; contentType?: string } = {}
  ): Promise<{ reason: string; retry: boolean } | undefined> {
    try {
      const response = await this.fetchImpl(target.url ?? this.url, {
        method: target.method ?? DEFAULT_RUN_METHOD,
        headers: {
          authorization: `Bearer ${this.options.executorToken}`,
          'content-type': target.contentType ?? DEFAULT_RUN_CONTENT_TYPE,
        },
        body,
      });
      if (response.ok) return undefined;
      return {
        reason: `the account server answered ${response.status}`,
        retry: response.status >= 500 || response.status === 429,
      };
    } catch (error) {
      return { reason: error instanceof Error ? error.message : String(error), retry: true };
    }
  }

  async deliver(event: RunEvent): Promise<void> {
    const body = JSON.stringify(event);
    let failed: { reason: string; retry: boolean } | undefined;
    for (let attempt = 1; attempt <= RUN_EVENT_ATTEMPTS; attempt++) {
      failed = await this.attempt(body);
      if (!failed?.retry) break;
    }
    if (failed) this.report(failed.reason, event);
  }

  /** Upload a run's sealed result object (the account's `PUT .../runs/:id/result`), retried like an event; never throws. */
  async upload(
    event: Pick<RunEvent, 'runId' | 'state' | 'seq' | 'onBehalfOfTokenId'>,
    sealed: string,
    partial: boolean
  ): Promise<void> {
    const query = new URLSearchParams();
    if (event.onBehalfOfTokenId) query.set('onBehalfOfTokenId', event.onBehalfOfTokenId);
    if (partial) query.set('partial', '1');
    const suffix = query.size > 0 ? `?${query.toString()}` : '';
    const url = `${this.url.replace(/\/events$/, '')}/${encodeURIComponent(event.runId)}/result${suffix}`;
    let failed: { reason: string; retry: boolean } | undefined;
    for (let attempt = 1; attempt <= RUN_EVENT_ATTEMPTS; attempt++) {
      failed = await this.attempt(sealed, {
        url,
        method: 'PUT',
        contentType: 'text/plain',
      });
      if (!failed?.retry) break;
    }
    if (failed) this.report(`uploading its result failed: ${failed.reason}`, event);
  }

  report(reason: string, event: Pick<RunEvent, 'runId' | 'state' | 'seq'>): void {
    try {
      this.options.onFailure?.(reason, { runId: event.runId, state: event.state, seq: event.seq });
    } catch {
      // A reporter that throws must not reach the command.
    }
  }
}
