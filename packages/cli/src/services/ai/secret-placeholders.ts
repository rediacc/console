/**
 * The reverse map of the secret placeholders (PLAN-sma-secrets SC5, R21, Design 4). The fence
 * gives the model `⟦secret:<label>⟧` where a value was masked; this map is how that label goes
 * back to the value, and only guards/secrets.ts reads it, at dispatch, for a call the user
 * approved. It lives in executor RAM, is never logged or serialised, and forgets a value when the
 * approval TTL after its last sighting has passed.
 */

import { createHmac, randomBytes } from 'node:crypto';
import type { KnownSecret, RedactionSpan } from '../redact/redactor.js';
import { APPROVAL_TTL_MS } from './approval-time.js';

const PLACEHOLDER = /⟦secret:([A-Za-z0-9_./-]*)⟧/g;

/** The labels of the placeholders in `text`, in order of appearance. */
export function placeholderLabelsIn(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((match) => match[1] ?? '');
}

/** What the guard asks of the map: the value behind a label, undefined once unknown or expired. */
export interface PlaceholderResolver {
  valueOf(label: string): string | undefined;
}

export class PlaceholderMap implements PlaceholderResolver {
  readonly #values = new Map<string, { value: string; expiresAtMs: number }>();
  /** The key the aliases of shape-detected values are an HMAC under; per session, in RAM only. */
  readonly #key: Buffer;

  constructor(
    private readonly now: () => number = Date.now,
    private readonly ttlMs: number = APPROVAL_TTL_MS,
    key: Buffer = randomBytes(32)
  ) {
    this.#key = key;
  }

  /**
   * The label a masked region carries: a config pointer (it has a `/`) stays as it is; a
   * shape-detected value becomes `<kind>-<6 hex of an HMAC under the session key>`, so the same
   * value reads as the same placeholder for the whole session and no value is guessable from it.
   */
  labelOf(label: string, value: string): string {
    if (label.includes('/')) return label;
    const tag = createHmac('sha256', this.#key).update(value).digest('hex').slice(0, 6);
    return `${label}-${tag}`;
  }

  /**
   * Remember each value under its label; a label seen again lives a full TTL from now and keeps
   * the value it first had (a multi-line key labels its whole value and each line alike).
   */
  learn(secrets: readonly KnownSecret[]): void {
    const expiresAtMs = this.now() + this.ttlMs;
    for (const { value, label } of secrets) {
      if (value === '' || label === '') continue;
      const held = this.valueOf(label);
      this.#values.set(label, { value: held ?? value, expiresAtMs });
    }
  }

  /** Remember the regions of `text` a redaction masked, each under its span label. */
  learnSpans(text: string, spans: readonly RedactionSpan[]): void {
    this.learn(spans.map(({ start, end, label }) => ({ value: text.slice(start, end), label })));
  }

  valueOf(label: string): string | undefined {
    const entry = this.#values.get(label);
    if (!entry) return undefined;
    if (entry.expiresAtMs <= this.now()) {
      this.#values.delete(label);
      return undefined;
    }
    return entry.value;
  }
}
