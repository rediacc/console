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
import { HOLDS_VALUE, isInnerNumber, SAYS_NAME } from '../redact/containers.js';
import {
  createRedactor,
  type KnownSecret,
  MIN_EXACT_LENGTH,
  placedIn,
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
    out += text.slice(at, span.start) + placedIn(text, span);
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
  /** The names in the fields beside it, for a value: `{"name": "DB_PASSWORD", "value": "x"}`. */
  beside?: readonly string[];
  /** The name of the secret it stands below, however deep. */
  below?: string;
  named?: boolean;
}

// A number longer than JavaScript can hold would be written back as another one, so it goes through as a text.
const KEPT = '\ue000';
const LONG_NUMBER = /([:[,]\s{0,64})(-?\d{16,}(?:\.\d+)?)(?=\s{0,64}[,}\]])/g;
const KEPT_NUMBER = new RegExp(`"${KEPT}(-?[\\d.]+)${KEPT}"`, 'g');

/** A word nobody would choose as a name: long, with small and capital letters and digits. */
const GENERATED = /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])[^\s_-]{12,}$/;

/** `key`, or the first numbered form of it that `taken` does not hold: two hidden keys stay two entries. */
function free(key: string, taken: Record<string, unknown>): string {
  let name = key;
  for (let n = 2; Object.hasOwn(taken, name); n++) name = `${key} (${n})`;
  return name;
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

  /** Whether `text` is the secret that its own key or a name beside it announces. */
  #isNamed(text: string, { key, beside = [] }: Place): boolean {
    return [...(key === undefined ? [] : [key]), ...beside].some((name) =>
      this.#redactor.holdsPair(name, text)
    );
  }

  #leaf(text: string, place: Place): string | undefined {
    const { key, below, named } = place;
    const secret =
      this.#isNamed(text, place) ||
      (below !== undefined && this.#redactor.holdsInner(text, key, named === true));
    return secret ? this.#hidden(text) : undefined;
  }

  #number(value: number, place: Place): number | string {
    const text = String(value);
    if (
      this.#isNamed(text, place) ||
      (place.below !== undefined && isInnerNumber(text, place.key, place.below))
    ) {
      return this.#hidden(text);
    }
    const known = this.#redactor.redactKnown(text).text;
    return known === text ? value : withoutSuffix({ text: known, spans: [] }).text;
  }

  #walk(inner: unknown, open: WeakSet<object>, place: Place): unknown {
    if (typeof inner === 'string') {
      return this.#leaf(inner, place) ?? this.#text(inner, open, place);
    }
    if (typeof inner === 'number') return this.#number(inner, place);
    if (inner === null || typeof inner !== 'object') return inner;
    if (open.has(inner)) throw new Error(SESSION_REDACTION_FAILED);
    open.add(inner);
    const names = [...(place.key === undefined ? [] : [place.key]), ...(place.beside ?? [])];
    const below = place.below ?? names.find(holdsSecrets);
    const out = Array.isArray(inner)
      ? this.#list(inner, open, below)
      : this.#entries(inner as Record<string, unknown>, open, below);
    open.delete(inner);
    return out;
  }

  /** A list; one of two texts whose first is a name is a name and its value. */
  #list(items: unknown[], open: WeakSet<object>, below: string | undefined): unknown[] {
    const [first] = items;
    // Below the name of a secret every item is judged as one already, and a list of two names is no pair.
    // Two everyday words are the names of two columns.
    const isWords = items.every((item) => typeof item === 'string' && /^[a-z]{1,16}$/.test(item));
    const isPair = items.length === 2 && below === undefined && !isWords;
    const key = isPair && typeof first === 'string' ? first : undefined;
    return items.map((item, index) =>
      this.#walk(item, open, { below, ...(index === 1 && key !== undefined ? { key } : {}) })
    );
  }

  /** An object: a value is judged by its own key, or by the name that stands beside it. */
  #entries(
    inner: Record<string, unknown>,
    open: WeakSet<object>,
    below: string | undefined
  ): Record<string, unknown> {
    const beside = Object.entries(inner).flatMap(([key, value]) =>
      SAYS_NAME.test(key) && typeof value === 'string' ? [value] : []
    );
    const named = Object.keys(inner).some((key) => key.toLowerCase() === 'name');
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(inner)) {
      // A key can carry a pair, or a value where the keys below `secrets` are none of its names.
      const clean =
        below !== undefined && GENERATED.test(key)
          ? this.#hidden(key)
          : this.redactWithSpans(key).text;
      out[free(clean, out)] = this.#walk(value, open, {
        ...{ key, named },
        ...(HOLDS_VALUE.test(key) ? { beside } : {}),
        ...(below === undefined ? {} : { below }),
      });
    }
    return out;
  }

  /** A text: one that is JSON itself, as a whole or line by line, is cleaned as what it holds. */
  #text(text: string, open: WeakSet<object>, place: Place): string {
    const { below } = place;
    // The rules for texts read it in every case: two equal keys are one for the reader of JSON.
    if (!/(?:^|\n)[ \t]{0,64}[[{]/.test(text)) return this.redactWithSpans(text).text;
    const read =
      this.#json(text, open, below) ??
      text
        .split('\n')
        .map((line) => this.#json(line, open, below) ?? line)
        .join('\n');
    return this.redactWithSpans(read).text;
  }

  #json(text: string, open: WeakSet<object>, below: string | undefined): string | undefined {
    if (!/^\s*[[{]/.test(text)) return undefined;
    let read: unknown;
    try {
      read = JSON.parse(text.replace(LONG_NUMBER, `$1"${KEPT}$2${KEPT}"`));
    } catch {
      return undefined;
    }
    const clean = JSON.stringify(
      this.#walk(read, open, below === undefined ? {} : { below })
    ).replace(KEPT_NUMBER, '$1');
    // Written as it was where there was nothing to hide.
    return clean === JSON.stringify(read).replace(KEPT_NUMBER, '$1') ? text : clean;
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
