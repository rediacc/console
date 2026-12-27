/**
 * What an assistant gets of a file: its text, in whole lines. Half a value, or a value without the name before it, is
 * recognised by no rule. What was left out is said, with the place to go on at.
 */
import type { DispatchOutcome } from '../serve/command-dispatch.js';

/** The one command that prints a file as it is, without an envelope. */
export const PRINTS_A_FILE = 'repo cat';

/** What it reads when nobody says how much (renet, catDefaultMaxBytes). */
const DEFAULT_MAX = 1 << 20;
const LINE_BREAK = 0x0a;

type Params = Readonly<Record<string, unknown>>;

/** Where a piece was read from, and the most it was to hold. */
function askedOf(params: Params): { offset: number; max: number } {
  const max = params['max-bytes'] ?? params.max_bytes ?? params.maxBytes;
  return { offset: Number(params.offset ?? 0) || 0, max: Number(max ?? 0) || DEFAULT_MAX };
}

const NOTHING_HERE = 'The file ends before this offset.';
const TOO_SMALL =
  'No whole line fits in this piece, and part of a line is not shown. Read again with a larger max-bytes.';
const CUT_AT_START =
  'What stood before the first line break is left out, since a line may have been cut there.';

/** Where the whole lines of a piece start and end; `goesOn` when the file may hold more behind it. */
function linesIn(piece: Buffer, isInside: boolean, max: number) {
  // A piece as long as was asked for is one that the file may go on behind.
  const goesOn = piece.length >= max;
  const first = isInside ? piece.indexOf(LINE_BREAK) + 1 : 0;
  const last = goesOn ? piece.lastIndexOf(LINE_BREAK) + 1 : piece.length;
  const isEmpty = (isInside && first === 0) || (goesOn && last <= first);
  return { first, last, goesOn, isEmpty };
}

/**
 * The whole lines of `bytes`, read from `offset` with at most `max` bytes, and a note on what is missing. The offset to
 * go on at lies one byte early, on a line break, so that a piece which starts there loses nothing.
 */
export function wholeLines(bytes: Uint8Array, params: Params): { text: string; note?: string } {
  const { offset, max } = askedOf(params);
  const piece = Buffer.from(bytes);
  if (piece.length === 0) return { text: '', ...(offset > 0 ? { note: NOTHING_HERE } : {}) };
  const { first, last, goesOn, isEmpty } = linesIn(piece, offset > 0, max);
  if (isEmpty) return { text: '', note: TOO_SMALL };
  const note = [
    ...(first > 1 ? [CUT_AT_START] : []),
    ...(goesOn ? [`The file may go on: read on at offset ${offset + last - 1}.`] : []),
  ].join(' ');
  const text = piece.subarray(first, last).toString('utf8');
  return note === '' ? { text } : { text, note };
}

/** A file read by an assistant: whole lines with a note, or how long it is when it holds no text. */
export function pieceFor(params: Params, bytes: Uint8Array): string {
  if (bytes.includes(0)) return `[${bytes.byteLength} bytes of binary output]`;
  // Lines counted from either end are whole already, and `--stat` reads no file.
  const isWhole = params.stat === true || params.head !== undefined || params.tail !== undefined;
  if (isWhole) return Buffer.from(bytes).toString('utf8');
  const { text, note } = wholeLines(bytes, params);
  if (note === undefined) return text;
  const gap = text === '' || text.endsWith('\n') ? '' : '\n';
  return `${text}${gap}[${note}]`;
}

/** The outcome of a finished read with its file as text; every other outcome, and a failure, as it is. */
export function pieceOf(
  pathKey: string,
  params: Params,
  outcome: DispatchOutcome
): DispatchOutcome {
  const { result, stdoutBytes, ...rest } = outcome;
  if (pathKey !== PRINTS_A_FILE || !result.success) return outcome;
  const printed = stdoutBytes ?? Buffer.from(outcome.stdout || (result.stdout ?? ''), 'utf8');
  const stdout = pieceFor(params, printed);
  return { ...rest, stdout, result: { ...result, stdout } };
}
