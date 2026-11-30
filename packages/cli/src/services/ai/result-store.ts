/**
 * The executor's store of full tool results (operator order 2026-11-30, assistant context
 * efficiency): the model reads a compact view (result-view.ts) and a handle, and the whole output
 * stays here, so `result_query` (result-query.ts) can filter, project or count it later without the
 * raw payload ever entering the conversation.
 *
 * Results are scoped to one principal's conversation: a handle names a result only inside the
 * scope that stored it, so one user's chat can never read another's. The store is bounded in
 * scopes, results per scope and bytes, evicting the least recently used scope first; an evicted
 * handle answers that it expired, never someone else's data.
 */

import type { SessionPrincipal } from '../serve/sessions.js';
import { type Json, parseJson } from './result-view.js';

/** One stored tool result. */
export interface StoredResult {
  handle: string;
  /** The registry tool that produced it, e.g. "repo_list". */
  tool: string;
  /** The model's input of the call, as given. */
  input: Record<string, unknown>;
  status: 'ok' | 'failed';
  /** The command's printed output, whole (ANSI stripped by the caller). */
  raw: string;
  /** The parsed JSON of `raw`, when it is JSON. */
  json?: Json;
  /** Row count of the view, when it had one. */
  rows?: number;
  /** The fields the main table offers, for the conversation ledger. */
  fields?: string[];
  storedAt: number;
}

export interface ResultStoreLimits {
  maxScopes: number;
  maxResultsPerScope: number;
  /** One result above this is stored cut, and says so. */
  maxResultBytes: number;
  maxTotalBytes: number;
}

export const DEFAULT_RESULT_STORE_LIMITS: ResultStoreLimits = {
  maxScopes: 64,
  maxResultsPerScope: 40,
  maxResultBytes: 4 * 1024 * 1024,
  maxTotalBytes: 64 * 1024 * 1024,
};

interface Scope {
  next: number;
  results: Map<string, StoredResult>;
}

/** The scope key of one principal's conversation. */
export function scopeKeyOf(principal: SessionPrincipal, conversationId: string): string {
  return JSON.stringify([principal.orgId, principal.teamId, principal.userId, conversationId]);
}

/** The handle shape the store mints: `r` and a decimal sequence number. */
export const HANDLE_PATTERN = /^r[0-9]{1,6}$/;

export class ResultStore {
  private readonly scopes = new Map<string, Scope>();
  private bytes = 0;
  /** The highest handle number any evicted scope reached: a scope created later counts on from it, so an evicted handle is never re-minted for another result. */
  private evictedFloor = 0;

  constructor(private readonly limits: ResultStoreLimits = DEFAULT_RESULT_STORE_LIMITS) {}

  /** Store one result in `scope` and return it with its new handle. */
  put(scope: string, entry: Omit<StoredResult, 'handle' | 'storedAt' | 'json'>): StoredResult {
    const held = this.touch(scope);
    let raw = entry.raw;
    if (raw.length > this.limits.maxResultBytes) {
      raw = `${raw.slice(0, this.limits.maxResultBytes)}\n[stored output cut at ${this.limits.maxResultBytes} characters of ${entry.raw.length}]`;
    }
    held.next += 1;
    const json = parseJson(raw);
    const stored: StoredResult = {
      ...entry,
      raw,
      handle: `r${held.next}`,
      storedAt: Date.now(),
      ...(json === undefined ? {} : { json }),
    };
    held.results.set(stored.handle, stored);
    this.bytes += raw.length;
    while (held.results.size > this.limits.maxResultsPerScope) {
      const oldest = held.results.keys().next().value as string;
      this.bytes -= held.results.get(oldest)?.raw.length ?? 0;
      held.results.delete(oldest);
    }
    this.evict(scope);
    return stored;
  }

  /** The result `handle` names in `scope`, or undefined when it never existed or was evicted. */
  get(scope: string, handle: string): StoredResult | undefined {
    const held = this.scopes.get(scope);
    if (!held) return undefined;
    this.touch(scope);
    return held.results.get(handle);
  }

  /** Every result `scope` still holds, oldest first. */
  list(scope: string): StoredResult[] {
    return [...(this.scopes.get(scope)?.results.values() ?? [])];
  }

  /** Bytes held across every scope (for tests and limits). */
  get totalBytes(): number {
    return this.bytes;
  }

  private touch(scope: string): Scope {
    const held = this.scopes.get(scope) ?? { next: this.evictedFloor, results: new Map() };
    this.scopes.delete(scope);
    this.scopes.set(scope, held);
    return held;
  }

  private evict(keep: string): void {
    for (const [key, held] of this.scopes) {
      if (this.scopes.size <= this.limits.maxScopes && this.bytes <= this.limits.maxTotalBytes) {
        return;
      }
      if (key === keep) continue;
      for (const result of held.results.values()) this.bytes -= result.raw.length;
      this.evictedFloor = Math.max(this.evictedFloor, held.next);
      this.scopes.delete(key);
    }
  }
}

/** The process-wide store the chat routes share. */
export const chatResultStore = new ResultStore();

/** One conversation's view of the store: what a chat's tools put and query. */
export interface ResultScope {
  put: (entry: Omit<StoredResult, 'handle' | 'storedAt' | 'json'>) => StoredResult;
  get: (handle: string) => StoredResult | undefined;
  list: () => StoredResult[];
}

export function resultScopeOf(store: ResultStore, scope: string): ResultScope {
  return {
    put: (entry) => store.put(scope, entry),
    get: (handle) => store.get(scope, handle),
    list: () => store.list(scope),
  };
}
