/**
 * A piece of a file for an assistant holds whole lines: half a value, or a value without the name before it, is
 * recognised by no rule. What was cut off is said, with the place to go on at.
 */
import type { DispatchOutcome } from '../serve/command-dispatch.js';

/** What `repo cat` reads when nobody says how much (renet, catDefaultMaxBytes). */
const DEFAULT_MAX = 1 << 20;

const sizeOf = (text: string): number => Buffer.byteLength(text, 'utf8');

const NOTHING_WHOLE =
  '[No whole line in this piece, and part of a line is not shown. Read again from the start of the line, with a larger max-bytes.]';

/** Where a piece was read from, and the most it was to hold. */
function askedOf(params: Readonly<Record<string, unknown>>): { offset: number; max: number } {
  const max = params['max-bytes'] ?? params.max_bytes ?? params.maxBytes;
  return { offset: Number(params.offset ?? 0) || 0, max: Number(max ?? 0) || DEFAULT_MAX };
}

/** `text`, read from `offset` with at most `max` bytes, without the lines that were cut, and a note on what is missing. */
export function wholeLines(
  text: string,
  params: Readonly<Record<string, unknown>>
): { text: string; note?: string } {
  const { offset, max } = askedOf(params);
  const startsInside = offset > 0;
  const wasCut = sizeOf(text) >= max && !text.endsWith('\n');
  const first = startsInside ? text.indexOf('\n') + 1 : 0;
  const last = wasCut ? text.lastIndexOf('\n') + 1 : text.length;
  const nothing = startsInside ? first === 0 || last < first : last === 0 && wasCut;
  if (nothing) return { text: '', note: NOTHING_WHOLE };
  // One byte early, on the line break: a piece that starts there loses nothing.
  const next = offset + sizeOf(text.slice(0, last)) - 1;
  const notes = [
    ...(first > 1 ? ['The line that was cut at the start is left out.'] : []),
    ...(wasCut ? [`The line that was cut at the end is left out: go on at offset ${next}.`] : []),
  ].join(' ');
  return { text: text.slice(first, last), ...(notes === '' ? {} : { note: `[${notes}]` }) };
}

/** What a call read of a file, as an assistant gets it; the output of every other command as it is. */
export function pieceFor(
  pathKey: string,
  params: Readonly<Record<string, unknown>>,
  text: string
): string {
  // Lines counted from either end are whole already, and `--stat` reads no file.
  const wholeAlready =
    params.stat === true || params.head !== undefined || params.tail !== undefined;
  if (pathKey !== 'repo cat' || wholeAlready) return text;
  const piece = wholeLines(text, params);
  return piece.note ? `${piece.text}${piece.note}` : piece.text;
}

/** A finished read with its text cut to whole lines; a failure says why, and that stays as it is. */
export function pieceOf(
  pathKey: string,
  params: Readonly<Record<string, unknown>>,
  outcome: DispatchOutcome
): DispatchOutcome {
  const { result } = outcome;
  if (!result.success || outcome.stdoutBytes !== undefined) return outcome;
  const cut = (text: string) => (text === '' ? text : pieceFor(pathKey, params, text));
  return {
    ...outcome,
    stdout: cut(outcome.stdout),
    result: { ...result, ...(result.stdout === undefined ? {} : { stdout: cut(result.stdout) }) },
  };
}
