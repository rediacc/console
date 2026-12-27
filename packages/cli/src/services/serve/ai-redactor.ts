/**
 * The session redactor (PLAN-sma-security-first SC3): the one place the AI executor decides what
 * counts as a secret. It wraps the output redactor of services/redact/ with the values of the
 * decrypted config, the executor's runtime secrets (a form-typed value, a repo secret the
 * executor lists) and the registered secret names, and masks every string of a value.
 *
 * The value list lives only in the wrapped redactor's private fields: it is never logged,
 * serialised into a result, a span or an error, and is dropped with the session. It grows as
 * config slices open and is never narrowed. A failure inside the redactor throws a fixed message
 * with no cause, so no value rides an error.
 */
import type { AiConfig } from '@rediacc/shared/ai';
import { type RdcConfig, walkSensitive } from '@rediacc/shared/config-schema';
import { stripFingerprintSuffix } from '../../schema/fingerprint.js';
import { PlaceholderMap } from '../ai/secret-placeholders.js';
import {
  createRedactor,
  type KnownSecret,
  MIN_EXACT_LENGTH,
  placeholderOf,
  type RedactedText,
  type SecretRedactor,
} from '../redact/redactor.js';
import { holdsSecrets } from '../redact/rules.js';

/** The fixed message of every failure inside the session redactor. */
export const SESSION_REDACTION_FAILED = 'secret redaction failed';

const PEM_FENCE = /^-{5}(BEGIN|END) [A-Z ]+-{5}$/;

/** A pointer-shaped label: which config field a value came from, never the value. */
function pointer(...parts: string[]): string {
  return parts.join('/');
}

/** A multi-line key: the whole value and each body line, so a line printed alone is still masked. */
function keyValues(label: string, value: string): KnownSecret[] {
  const whole = value.trim();
  const lines = whole
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length >= MIN_EXACT_LENGTH && !PEM_FENCE.test(line));
  return [whole, ...lines].map((v) => ({ value: v, label }));
}

function pushKnown(into: KnownSecret[], label: string, value: string | undefined): void {
  if (value !== undefined && value !== '') into.push(...keyValues(label, value));
}

/** The strings in a value of the config: itself, or every one inside it. */
function stringsIn(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value !== 'object' || value === null) return [];
  return Object.values(value).flatMap(stringsIn);
}

/**
 * Every value the sensitivity table (shared config-schema/sensitivity.ts) calls a secret or a credential and that
 * `known` does not hold yet, labelled by its pointer. Read from the table, so a new secret field is masked from
 * the day it is registered, and the schema check refuses a field with no entry.
 */
function restOfTable(config: object, known: readonly KnownSecret[]): KnownSecret[] {
  const seen = new Set(known.map(({ value }) => value.trim()));
  const found: KnownSecret[] = [];
  for (const { pointer: at, value, meta } of walkSensitive(config)) {
    if (meta.kind !== 'secret' && meta.kind !== 'credential') continue;
    for (const text of stringsIn(value)) {
      if (!seen.has(text.trim())) pushKnown(found, at.slice(1), text);
    }
  }
  return found;
}

/** Every secret value a decrypted config holds, each labelled by the config pointer it came from. */
export function secretsOfConfig(config: RdcConfig): KnownSecret[] {
  const found: KnownSecret[] = [];
  pushKnown(found, 'credentials/ssh/privateKey', config.credentials?.ssh?.privateKey);
  pushKnown(found, 'credentials/cfDnsApiToken', config.credentials?.cfDnsApiToken);
  for (const [name, provider] of Object.entries(config.resources?.cloudProviders ?? {})) {
    pushKnown(found, pointer('cloud', name, 'apiToken'), provider.apiToken);
  }
  for (const [repo, family] of Object.entries(config.resources?.repositories ?? {})) {
    for (const [tag, record] of Object.entries(family.tags)) {
      const base = pointer('repo', repo, tag);
      pushKnown(found, pointer(base, 'credential'), record.credential);
      pushKnown(found, pointer(base, 'sshPrivateKey'), record.sshPrivateKey);
      for (const [key, entry] of Object.entries(record.secrets ?? {})) {
        pushKnown(found, pointer(base, 'secrets', key), entry.value);
      }
    }
  }
  return [...found, ...restOfTable(config, found)];
}

/** The keys and header values of the AI providers of one config, which a turn on another config may use. */
export function secretsOfProviders(ai: AiConfig | undefined): KnownSecret[] {
  return ai ? restOfTable({ ai }, []) : [];
}

/** The names of every registered repo secret of a config. */
export function secretNamesOfConfig(config: RdcConfig): string[] {
  const names = new Set<string>();
  for (const family of Object.values(config.resources?.repositories ?? {})) {
    for (const record of Object.values(family.tags)) {
      for (const key of Object.keys(record.secrets ?? {})) names.add(key);
    }
  }
  return [...names];
}

export interface SessionRedactorInput {
  /** The decrypted config: its values and registered secret names. */
  config?: RdcConfig;
  /** The executor's runtime secrets: a form-typed value, a value a command printed. */
  secrets?: readonly KnownSecret[];
  secretNames?: readonly string[];
}

/** `text` with each span (over `text`, ascending, disjoint) replaced by its placeholder. */
function respanned(text: string, spans: readonly RedactedText['spans'][number][]): string {
  let out = '';
  let at = 0;
  for (const span of spans) {
    out += text.slice(at, span.start) + placeholderOf(span.label);
    at = span.end;
  }
  return out + text.slice(at);
}

/**
 * A redaction stub's 8-hex suffix is a stable digest of the secret, so nothing a model reads carries it
 * (PLAN-fu-foundation FD4). Spans stay over the input text, so stripping the output text moves none.
 */
function withoutSuffix(redacted: RedactedText): RedactedText {
  return { ...redacted, text: stripFingerprintSuffix(redacted.text) };
}

/** Where a leaf stands: its key, whether it is below the name of a secret, and whether its object has a name. */
interface Place {
  key?: string;
  below?: boolean;
  named?: boolean;
}

export class SessionRedactor {
  readonly #redactor: SecretRedactor;
  /**
   * The reverse map of the placeholders this session handed out (PLAN-sma-secrets SC5): config and
   * runtime values under their labels, and each shape-detected region under its HMAC alias. Only
   * the guard at dispatch reads it, and it forgets a value after the approval TTL.
   */
  readonly placeholders = new PlaceholderMap();

  constructor(input: SessionRedactorInput = {}) {
    const known = [
      ...(input.config ? secretsOfConfig(input.config) : []),
      ...(input.secrets ?? []),
    ];
    this.placeholders.learn(known);
    this.#redactor = createRedactor({
      secrets: known,
      secretNames: [
        ...(input.config ? secretNamesOfConfig(input.config) : []),
        ...(input.secretNames ?? []),
      ],
    });
  }

  /** The session's fence key (services/ai/untrusted.ts); an accessor, so no serialisation carries it. */
  get fenceKey(): Uint8Array {
    return this.#redactor.fenceKey;
  }

  /** Learn more values; a value once learned stays masked for the session's life. */
  learn(secrets: readonly KnownSecret[], secretNames: readonly string[] = []): void {
    this.#guard(() => {
      this.placeholders.learn(secrets);
      this.#redactor.addSecrets(secrets);
      this.#redactor.addSecretNames(secretNames);
    });
  }

  redact(text: string): string {
    return this.redactWithSpans(text).text;
  }

  /**
   * The masked text and its spans. A shape-detected region is named by its HMAC alias and learned
   * into the reverse map; a known value keeps its pointer label, whose value the map already holds.
   */
  redactWithSpans(text: string): RedactedText {
    return this.#guard(() => {
      const found = this.#redactor.redactWithSpans(text);
      const spans = found.spans.map((span) => ({
        ...span,
        label: this.placeholders.labelOf(span.label, text.slice(span.start, span.end)),
      }));
      this.placeholders.learn(
        spans
          .filter((span) => !span.label.includes('/'))
          .map((span) => ({ value: text.slice(span.start, span.end), label: span.label }))
      );
      return withoutSuffix({ text: respanned(text, spans), spans });
    });
  }

  /** `text` with only the session's known values masked, as the list stands now (provider.ts's second net). */
  redactKnown(text: string): RedactedText {
    return this.#guard(() => withoutSuffix(this.#redactor.redactKnown(text)));
  }

  /**
   * `value` with every secret it holds masked; objects and arrays are copied. A key judges what stands under it, also
   * in a list or an object below, so the result can be written as JSON and read again.
   */
  scrub<T>(value: T): T {
    return this.#guard(() => this.#walk(value, new WeakSet(), {}) as T);
  }

  /** {@link scrub} for the result of a tool: a text that is JSON itself is cleaned as an object and written again. */
  scrubResult<T extends object>(result: T): T {
    const { content, ...rest } = result as T & { content?: unknown };
    if (!Array.isArray(content)) return this.scrub(result);
    return { ...this.scrub(rest), content: content.map((part) => this.#part(part)) } as T;
  }

  #part(part: unknown): unknown {
    const text = (part as { text?: unknown } | null)?.text;
    if (typeof text !== 'string' || !/^\s*[[{]/.test(text)) return this.scrub(part);
    try {
      const written = JSON.stringify(this.scrub(JSON.parse(text)), null, 2);
      return { ...(part as object), text: this.redactKnown(written).text };
    } catch {
      return this.scrub(part);
    }
  }

  /** One leaf masked as a whole, under the name a masked pair of a text gets. */
  #hidden(value: string): string {
    const label = this.placeholders.labelOf('key-value', value);
    this.placeholders.learn([{ value, label }]);
    return withoutSuffix({ text: placeholderOf(label), spans: [] }).text;
  }

  #leaf(text: string, { key, below, named }: Place): string | undefined {
    const secret =
      (key !== undefined && this.#redactor.holdsPair(key, text)) ||
      (below === true && this.#redactor.holdsInner(text, key, named === true));
    return secret ? this.#hidden(text) : undefined;
  }

  #number(value: number, place: Place): number | string {
    const text = String(value);
    if (place.key !== undefined && this.#redactor.holdsPair(place.key, text)) {
      return this.#hidden(text);
    }
    const known = this.#redactor.redactKnown(text).text;
    return known === text ? value : withoutSuffix({ text: known, spans: [] }).text;
  }

  #walk(inner: unknown, open: WeakSet<object>, place: Place): unknown {
    if (typeof inner === 'string') {
      return this.#leaf(inner, place) ?? this.redactWithSpans(inner).text;
    }
    if (typeof inner === 'number') return this.#number(inner, place);
    if (inner === null || typeof inner !== 'object') return inner;
    if (open.has(inner)) throw new Error(SESSION_REDACTION_FAILED);
    open.add(inner);
    const below = place.below === true || (place.key !== undefined && holdsSecrets(place.key));
    const named = 'name' in inner;
    const out = Array.isArray(inner)
      ? inner.map((item) => this.#walk(item, open, { below }))
      : Object.fromEntries(
          Object.entries(inner).map(([key, v]) => [key, this.#walk(v, open, { key, below, named })])
        );
    open.delete(inner);
    return out;
  }

  #guard<R>(run: () => R): R {
    try {
      return run();
    } catch {
      throw new Error(SESSION_REDACTION_FAILED);
    }
  }
}

/** A session redactor over a config and the executor's runtime secrets. */
export function createSessionRedactor(input: SessionRedactorInput = {}): SessionRedactor {
  return new SessionRedactor(input);
}

/** `value` with each of `secrets` (and every spelling of it) masked: a one-shot session redactor. */
export function scrubSecrets<T>(value: T, secrets: readonly string[]): T {
  if (secrets.length === 0) return value;
  const session = createSessionRedactor({
    secrets: secrets.map((secret) => ({ value: secret, label: 'form-secret' })),
  });
  return session.scrub(value);
}
