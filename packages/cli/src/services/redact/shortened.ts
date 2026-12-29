/**
 * A text of a machine or a program, made shorter. It is masked first, as a whole. A text that fits stays as it came, for whoever
 * shows it.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { t } from '../../i18n/index.js';
import { stripFingerprintSuffix } from '../../schema/fingerprint.js';
import { currentRequestContext } from '../core/request-context.js';
import {
  createSessionRedactor,
  SESSION_REDACTION_FAILED,
  type SessionRedactor,
} from '../serve/ai-redactor.js';
import { placedIn, type RedactedText } from './redactor.js';

/** Outside a dispatch the process is one invocation; inside one, each request has its own config. */
let ofProcess: RdcConfig | undefined;
const redactors = new WeakMap<object, SessionRedactor>();
const WITHOUT_CONFIG = {};

/** Stands where something was left out. */
export const LEFT_OUT = '…';

/** The config of this invocation, whose values are masked. Without one the shapes and the names are left. */
export function maskValuesOf(config: RdcConfig | null): void {
  ofProcess = config ?? undefined;
}

function redactorAtHand(): SessionRedactor {
  const context = currentRequestContext();
  const config = context ? context.config?.config : ofProcess;
  const key = config ?? WITHOUT_CONFIG;
  const known = redactors.get(key);
  if (known) return known;
  const made = createSessionRedactor(config ? { config } : {});
  redactors.set(key, made);
  return made;
}

/** A line that is nothing but a part of a JSON text written over several lines. */
const JSON_LINE =
  /^\s*(?:[[\]{}]+,?|(?:"(?:[^"\\]|\\.)*"\s*:\s*)?(?:"(?:[^"\\]|\\.)*"|[-\w.]+|[[{][\]}]?),?)\s*$/;
const HAS_JSON_SIGN = /["[\]{}]/;

/** Whether every bracket that these lines open is closed in them, and none before it is opened. */
function isWhole(lines: readonly string[]): boolean {
  const open: string[] = [];
  for (const sign of lines
    .join('\n')
    .replaceAll(/"(?:[^"\\]|\\.)*"/g, '')
    .match(/[[\]{}]/g) ?? []) {
    if (sign === '{' || sign === '[') open.push(sign);
    else if (open.pop() !== (sign === '}' ? '{' : '[')) return false;
  }
  return open.length === 0;
}

/** For each line whether it belongs to a JSON text over several lines that has lost its beginning or its end. */
function halfJson(lines: readonly string[]): boolean[] {
  const half = lines.map(() => false);
  let first = 0;
  const close = (end: number) => {
    if (!isWhole(lines.slice(first, end))) half.fill(true, first, end);
    first = end + 1;
  };
  lines.forEach((line, at) => {
    if (!JSON_LINE.test(line) || !HAS_JSON_SIGN.test(line)) close(at);
  });
  close(lines.length);
  return half;
}

/** The lines with one sign in the place of each half JSON: at its first line, and undefined at the others. */
function withoutHalf(
  lines: readonly (string | undefined)[],
  half: readonly boolean[]
): (string | undefined)[] {
  const signAt = (at: number) => (half[at - 1] ? undefined : LEFT_OUT);
  return lines.map((line, at) => (half[at] ? signAt(at) : line));
}

const asText = (lines: readonly (string | undefined)[]): string =>
  lines.filter((line) => line !== undefined).join('\n');

/** `text` without a JSON text over several lines that has lost its beginning or its end. */
export function withoutHalfJson(text: string): string {
  const lines = text.split('\n');
  return asText(withoutHalf(lines, halfJson(lines)));
}

/** `text` with every secret masked: the values of the config at hand, and what a name or a shape shows to be one. */
export function masked(text: string): string {
  try {
    const lines = text.split('\n');
    const half = halfJson(lines);
    return half.includes(true) ? asText(cleanLines(lines, half)) : redactorAtHand().redact(text);
  } catch {
    return SESSION_REDACTION_FAILED;
  }
}

type Span = RedactedText['spans'][number];

/** What is left of `text` between `start` and `end`. A masked region that began before it has its label there. */
function pieceWithout(text: string, start: number, end: number, spans: readonly Span[]): string {
  let out = '';
  let at = start;
  for (const span of spans) {
    if (span.end <= at || span.start >= end) continue;
    out += text.slice(at, Math.max(at, span.start));
    if (span.start >= start) out += placedIn(text, span);
    at = Math.min(end, span.end);
  }
  return out + text.slice(at, end);
}

/** `text` without the values of the config at hand, and nothing else hidden. */
export function withoutConfigValues(text: string): string {
  try {
    return redactorAtHand().redactKnown(text).text;
  } catch {
    return SESSION_REDACTION_FAILED;
  }
}

/**
 * The lines masked as the one text they are, without the half JSON. A line of which nothing is left is undefined.
 *
 * The whole text is masked first and the half JSON left out after it: a value can begin in a line that is left out and go on behind it,
 * and only the whole text shows it. Which lines are half JSON is judged on them as they came, since a mask can cover a bracket.
 */
function cleanLines(lines: readonly string[], half: readonly boolean[]): (string | undefined)[] {
  const text = lines.join('\n');
  const { spans } = redactorAtHand().redactWithSpans(text);
  let start = 0;
  const clean = lines.map((line) => {
    const from = start;
    start += line.length + 1;
    const piece = stripFingerprintSuffix(pieceWithout(text, from, from + line.length, spans));
    return piece === '' && line !== '' ? undefined : piece;
  });
  return withoutHalf(clean, half);
}

/** Lines that came one by one, each cleaned in its place. One that is a part of a value or of half a JSON, and no more, is empty. */
export function maskedLines(lines: readonly string[]): string[] {
  try {
    return cleanLines(lines, halfJson(lines)).map((line) => line ?? '');
  } catch {
    return lines.map((_, at) => (at === 0 ? SESSION_REDACTION_FAILED : ''));
  }
}

/** What stands for a text without a place to cut it. It takes the masked text, so the number is never the one of a masked value. */
const oneWord = ({ length }: string): string =>
  `${LEFT_OUT} ${t('errors.oneWordLeftOut', { characters: length })}`;

/** The beginning of a text, up to `width`, that ends between two words. */
export function beginningOf(text: string, width: number): string {
  if (text.length <= width) return text;
  const clean = masked(text);
  if (clean.length <= width) return clean;
  const kept = clean.slice(0, width + 1);
  const begins = kept.slice(0, kept.search(/\s\S*$/) + 1).trimEnd();
  return begins ? `${begins}${LEFT_OUT}` : oneWord(clean);
}

/** The end of a text, up to `width`, that begins between two words. */
export function endOf(text: string, width: number): string {
  if (text.length <= width) return text;
  const clean = masked(text);
  if (clean.length <= width) return clean;
  const kept = clean.slice(-width - 1);
  const gap = kept.search(/\s/);
  return gap < 0 ? oneWord(clean) : `${LEFT_OUT}${kept.slice(gap + 1)}`;
}
