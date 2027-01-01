/**
 * The one output redactor (PLAN-sma-secrets Design 1). A redactor holds the exact values of
 * the session's known secrets (each expanded into its spellings and matched longest first by
 * one automaton), the names of the registered repo secrets, and the pattern rules of rules.ts.
 * It masks a text and names each masked region of the input with a label, so the page can
 * render the real value while the model reads a placeholder.
 *
 * The value list lives only in the redactor's private fields: it is never logged, serialised
 * or returned, grows as values are added and is never narrowed.
 */
import { randomBytes } from 'node:crypto';
import { Automaton } from './automaton.js';
import { announcedSecrets, isInnerSecret } from './containers.js';
import {
  type Candidate,
  flagCandidates,
  isPairSecret,
  keyValueCandidates,
  NON_VALUES,
  PRIORITY_CONTEXT,
  PRIORITY_EXACT,
  shapeCandidates,
  userinfoCandidates,
} from './rules.js';
import { secretSpellings } from './spellings.js';
import { writtenFormCandidates } from './written-forms.js';
import { blockCandidates } from './yaml-blocks.js';

/** A known secret value and the label its placeholder carries (a config pointer, a runtime name). */
export interface KnownSecret {
  value: string;
  label: string;
}

/** A masked region of the input text and its label. */
export interface RedactionSpan {
  start: number;
  end: number;
  label: string;
}

export interface RedactedText {
  text: string;
  /** Over the INPUT text, ascending and disjoint. */
  spans: RedactionSpan[];
}

export interface RedactorInput {
  secrets?: readonly KnownSecret[];
  /** Names of registered repo secrets: the value of `NAME=...` is masked however the name sounds. */
  secretNames?: readonly string[];
  /** The key fence tokens are an HMAC under (services/ai/untrusted.ts); a fresh random one when omitted. */
  fenceKey?: Uint8Array;
}

/** A value shorter than this is masked only as the whole value of a `KEY=value` pair. */
export const MIN_EXACT_LENGTH = 6;

/** A value shorter than this is no secret. */
const MIN_KNOWN_LENGTH = 3;

/** The rule passes over the masked copy; each pass masks only new regions, so a few suffice. */
const MAX_RULE_ROUNDS = 8;

const LABEL_UNSAFE = /[^A-Za-z0-9_./-]/g;
const PLACEHOLDER = /⟦secret:[A-Za-z0-9_./-]*⟧/g;

/** The placeholder a masked region becomes. */
export function placeholderOf(label: string): string {
  return `⟦secret:${label.replace(LABEL_UNSAFE, '_')}⟧`;
}

/** `[start, end)` minus every region in `holes` (ascending, disjoint). */
function clip(candidate: Candidate, holes: readonly [number, number][]): Candidate[] {
  let pieces: Candidate[] = [candidate];
  for (const [holeStart, holeEnd] of holes) {
    if (holeStart >= candidate.end) break;
    if (holeEnd <= candidate.start) continue;
    pieces = pieces.flatMap((piece) => {
      if (holeEnd <= piece.start || holeStart >= piece.end) return [piece];
      const parts: Candidate[] = [];
      if (holeStart > piece.start) parts.push({ ...piece, end: holeStart });
      if (holeEnd < piece.end) parts.push({ ...piece, start: holeEnd });
      return parts;
    });
  }
  return pieces;
}

/** `text` with each region replaced by line breaks of the same length. */
function blankOut(text: string, regions: readonly [number, number][]): string {
  if (regions.length === 0) return text;
  const sorted = [...regions].sort((a, b) => a[0] - b[0]);
  let out = '';
  let at = 0;
  for (const [start, end] of sorted) {
    if (end <= at) continue;
    const from = Math.max(start, at);
    out += text.slice(at, from) + '\n'.repeat(end - from);
    at = end;
  }
  return out + text.slice(at);
}

/** Overlapping candidates merged into one span, labelled by the strongest rule among them. */
function merge(candidates: Candidate[]): Candidate[] {
  const sorted = candidates
    .filter((c) => c.end > c.start)
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: Candidate[] = [];
  for (const candidate of sorted) {
    const last = merged[merged.length - 1];
    if (last && candidate.start < last.end) {
      const stronger =
        candidate.priority > last.priority ||
        (candidate.priority === last.priority &&
          candidate.end - candidate.start > last.end - last.start);
      merged[merged.length - 1] = {
        start: last.start,
        end: Math.max(last.end, candidate.end),
        label: stronger ? candidate.label : last.label,
        priority: Math.max(last.priority, candidate.priority),
      };
    } else {
      merged.push({ ...candidate });
    }
  }
  return merged;
}

/** The placeholders already in `text`: regions no rule masks again. */
function holesOf(text: string): [number, number][] {
  return [...text.matchAll(PLACEHOLDER)].map((m) => [m.index, m.index + m[0].length]);
}

/** The placeholder of one region as it goes into the text: in quotes where a number of JSON stood, which had none. */
export function placedIn(text: string, { start, end, label }: RedactionSpan): string {
  const isNumber = /^-?\d+(?:\.\d+)?$/.test(text.slice(start, end));
  const isJson =
    isNumber &&
    /(?:"\s{0,8}:|[[,])\s{0,8}$/.test(text.slice(Math.max(0, start - 20), start)) &&
    /^\s{0,8}[,}\]]/.test(text.slice(end, end + 10));
  return isJson ? `"${placeholderOf(label)}"` : placeholderOf(label);
}

/** `text` with each span (ascending, disjoint) replaced by its placeholder, and the spans. */
function applied(text: string, spans: readonly Candidate[]): RedactedText {
  let out = '';
  let at = 0;
  for (const span of spans) {
    out += text.slice(at, span.start) + placedIn(text, span);
    at = span.end;
  }
  out += text.slice(at);
  return { text: out, spans: spans.map(({ start, end, label }) => ({ start, end, label })) };
}

const saysNothing = (value: string): boolean =>
  value.length < MIN_KNOWN_LENGTH || NON_VALUES.has(value.toLowerCase());

export class SecretRedactor {
  readonly #spellings: string[] = [];
  readonly #spellingLabels: string[] = [];
  readonly #seenSpellings = new Set<string>();
  readonly #shortValues = new Set<string>();
  readonly #secretNames = new Set<string>();
  #automaton: Automaton | null = null;
  /** The per-session key of the fence token: secret, so the author of an output cannot compute it. */
  readonly #fenceKey: Uint8Array;

  constructor(input: RedactorInput = {}) {
    this.#fenceKey = input.fenceKey ? Uint8Array.from(input.fenceKey) : randomBytes(32);
    this.addSecrets(input.secrets ?? []);
    this.addSecretNames(input.secretNames ?? []);
  }

  /** The fence key; an accessor, so no serialisation of the redactor carries it. */
  get fenceKey(): Uint8Array {
    // A copy: a caller that writes into it must not change the session's later fence tokens.
    return Uint8Array.from(this.#fenceKey);
  }

  /** Learn more values; a value once learned is masked for the redactor's whole life. */
  addSecrets(secrets: readonly KnownSecret[]): void {
    for (const { value, label } of secrets) {
      // `true`, `on` or `1` as the value of a setting says nothing, and hiding it would hide half an answer.
      if (saysNothing(value)) continue;
      if (value.length < MIN_EXACT_LENGTH) {
        this.#shortValues.add(value);
        continue;
      }
      for (const spelling of secretSpellings(value)) {
        if (this.#seenSpellings.has(spelling)) continue;
        this.#seenSpellings.add(spelling);
        this.#spellings.push(spelling);
        this.#spellingLabels.push(label);
        this.#automaton = null;
      }
    }
  }

  /** Learn more registered secret names. */
  addSecretNames(names: readonly string[]): void {
    for (const name of names) if (name !== '') this.#secretNames.add(name.toLowerCase());
  }

  /** Whether `value` under the name `key` is a secret, as in a pair of a text. */
  holdsPair(key: string, value: string): boolean {
    return this.#shortValues.has(value) || isPairSecret(key, value, this.#secretNames);
  }

  /** Whether `value` is one, below the name of a secret (containers.ts). */
  holdsInner(value: string, key: string | undefined, named: boolean): boolean {
    return isInnerSecret(value, key, named, this.#secretNames);
  }

  /** `text` with every secret masked. */
  redact(text: string): string {
    return this.redactWithSpans(text).text;
  }

  /**
   * `text` with only the known values masked, every spelling of each, and no pattern rule run: the
   * exact-value pass of the second net (PLAN-sma-secrets Design 3), which reads the value list as
   * it stands at the call.
   */
  redactKnown(text: string): RedactedText {
    const holes = holesOf(text);
    return applied(text, merge(this.#exactCandidates(text).flatMap((c) => clip(c, holes))));
  }

  /** `text` masked, and the masked regions of the input with their labels. */
  redactWithSpans(text: string): RedactedText {
    const holes = holesOf(text);
    // The pattern rules read a copy in which every placeholder and every region already masked is a run of line breaks of the same length, so a placeholder's own text never matches a rule. The rules run again over the masked copy until they find nothing new: a second pass, which sees each masked region as a placeholder, then reads the same structure and finds nothing either, which is what makes redact(redact(x)) equal redact(x).
    const announced = announcedSecrets(text, (name, value) => this.holdsPair(name, value)).map(
      ({ start, end }) => ({ start, end, label: 'key-value', priority: PRIORITY_CONTEXT })
    );
    let spans = merge(
      [...this.#exactCandidates(text), ...announced].flatMap((c) => clip(c, holes))
    );
    for (let round = 0; round < MAX_RULE_ROUNDS; round++) {
      const scan = blankOut(text, [
        ...holes,
        ...spans.map((c): [number, number] => [c.start, c.end]),
      ]);
      const found = [
        ...shapeCandidates(scan),
        ...userinfoCandidates(scan),
        ...flagCandidates(scan, this.#secretNames),
        ...keyValueCandidates(scan, this.#secretNames, this.#shortValues),
        ...writtenFormCandidates(scan, this.#secretNames),
        ...blockCandidates(scan, this.#secretNames),
      ].flatMap((c) => clip(c, holes));
      if (found.length === 0) break;
      spans = merge([...spans, ...found]);
    }
    return applied(text, spans);
  }

  #exactCandidates(text: string): Candidate[] {
    if (this.#spellings.length === 0) return [];
    this.#automaton ??= new Automaton(this.#spellings);
    return this.#automaton.scan(text).map((m) => ({
      start: m.start,
      end: m.end,
      label: this.#spellingLabels[m.pattern]!,
      priority: PRIORITY_EXACT,
    }));
  }
}

/** A redactor over `input`'s values and names; empty, it applies only the pattern rules. */
export function createRedactor(input: RedactorInput = {}): SecretRedactor {
  return new SecretRedactor(input);
}
