/**
 * What an assistant gets of a file: its text, in whole lines. Half a value, or a value without the name before it, is
 * recognised by no rule. What was left out is said, with the place to go on at.
 */
import type { DispatchOutcome } from '../serve/command-dispatch.js';
import { placeholderOf, type RedactedText } from './redactor.js';
import { fieldOf } from './settings-files.js';

/** The one command that prints a file as it is, without an envelope. */
export const PRINTS_A_FILE = 'repo cat';

/** What it reads when nobody says how much (renet, catDefaultMaxBytes). */
const DEFAULT_MAX = 1 << 20;
const LINE_BREAK = 0x0a;

type Params = Readonly<Record<string, unknown>>;

/** Where a piece was read from, and the most it was to hold. */
function askedOf(params: Params): { offset: number; max: number } {
  const max = fieldOf(params, 'max-bytes');
  return { offset: Number(params.offset ?? 0) || 0, max: Number(max ?? 0) || DEFAULT_MAX };
}

const NOTHING_HERE = 'The file ends before this offset.';
const TOO_SMALL =
  'No whole line fits in this piece, and part of a line is not shown. Read again with a larger max-bytes.';
const CUT_AT_START =
  'What stood before the first line break is left out, since a line may have been cut there.';

/** So much is read before the place a piece starts at: a name, or the first line of a key, can stand there. */
const LOOK_BEHIND = 4096;

const behind = (offset: number): number => Math.min(offset, LOOK_BEHIND);

/** The fields to read a piece with, so that what stands before it comes along; undefined where nothing does. */
export function withLookBehind(pathKey: string, params: Params): Params | undefined {
  const { offset, max } = askedOf(params);
  if (pathKey !== PRINTS_A_FILE || offset === 0 || isByLines(params)) return undefined;
  const back = behind(offset);
  const isField = (name: string) => !/^(?:offset|max[-_]?bytes)$/i.test(name);
  const rest = Object.fromEntries(Object.entries(params).filter(([name]) => isField(name)));
  return { ...rest, offset: String(offset - back), 'max-bytes': String(max + back) };
}

/**
 * Whether the answer holds whole lines counted from either end, or no line at all (`--stat`). renet counts lines from a
 * number above 0 on and reads bytes for anything else, so `head: "0"` is a piece like any other.
 */
const isByLines = (params: Params): boolean =>
  params.stat === true ||
  [params.head, params.tail].some((count) => /^[1-9]\d*$/.test(String(count ?? '').trim()));

/** Where the whole lines of a piece start and end; `goesOn` when the file may hold more behind it. */
function linesIn(piece: Buffer, isInside: boolean, max: number) {
  // A piece as long as was asked for is one that the file may go on behind.
  const goesOn = piece.length >= max;
  const first = isInside ? piece.indexOf(LINE_BREAK) + 1 : 0;
  const last = goesOn ? piece.lastIndexOf(LINE_BREAK) + 1 : piece.length;
  const isEmpty = (isInside && first === 0) || (goesOn && last <= first);
  return { first, last, goesOn, isEmpty };
}

/** What marks the secrets of a text by their places. */
export interface Masker {
  redactWithSpans(text: string): RedactedText;
}

/** `text` from `start` on, with every secret masked that the whole text shows to be one. */
function maskedFrom(text: string, start: number, masker: Masker): string {
  let out = '';
  let at = start;
  for (const span of masker.redactWithSpans(text).spans) {
    if (span.end <= at) continue;
    out += text.slice(at, Math.max(at, span.start)) + placeholderOf(span.label);
    at = span.end;
  }
  return out + text.slice(at);
}

/**
 * The whole lines of a piece asked for at `offset` with at most `max` bytes, and a note on what is missing. `bytes`
 * starts up to {@link LOOK_BEHIND} before it, which is masked along and not shown. The offset to go on at lies one byte
 * early, on a line break, so that a piece which starts there loses nothing.
 */
export function wholeLines(
  bytes: Uint8Array,
  params: Params,
  masker: Masker
): { text: string; note?: string } {
  const { offset, max } = askedOf(params);
  const all = Buffer.from(bytes);
  const back = behind(offset);
  const piece = all.subarray(back);
  if (piece.length === 0) return { text: '', ...(offset > 0 ? { note: NOTHING_HERE } : {}) };
  const { first, last, goesOn, isEmpty } = linesIn(piece, offset > 0, max);
  if (isEmpty) return { text: '', note: TOO_SMALL };
  const note = [
    ...(first > 1 ? [CUT_AT_START] : []),
    ...(goesOn ? [`The file may go on: read on at offset ${offset + last - 1}.`] : []),
  ].join(' ');
  const read = all.subarray(0, back + last).toString('utf8');
  const before = all.subarray(0, back + first).toString('utf8').length;
  const text = before === 0 ? read : maskedFrom(read, before, masker);
  return note === '' ? { text } : { text, note };
}

/** A file read by an assistant: whole lines with a note, or how long it is when it holds no text. */
export function pieceFor(params: Params, bytes: Uint8Array, masker: Masker): string {
  if (bytes.includes(0)) return `[${bytes.byteLength} bytes of binary output]`;
  if (isByLines(params)) return Buffer.from(bytes).toString('utf8');
  const { text, note } = wholeLines(bytes, params, masker);
  if (note === undefined) return text;
  const gap = text === '' || text.endsWith('\n') ? '' : '\n';
  return `${text}${gap}[${note}]`;
}

/** The outcome of a finished read with its file as text; every other outcome, and a failure, as it is. */
export function pieceOf(
  pathKey: string,
  params: Params,
  outcome: DispatchOutcome,
  masker: Masker
): DispatchOutcome {
  const { result, stdoutBytes, ...rest } = outcome;
  if (pathKey !== PRINTS_A_FILE || !result.success) return outcome;
  const printed = stdoutBytes ?? Buffer.from(outcome.stdout || (result.stdout ?? ''), 'utf8');
  const stdout = pieceFor(params, printed, masker);
  return { ...rest, stdout, result: { ...result, stdout } };
}
