/**
 * Text that rdc did not write itself, made ready for a terminal: a machine, an app on it or a file name can carry sequences that
 * move the cursor, clear the screen, set the title, fill the clipboard or turn the direction of a line.
 *
 * Two strengths. `plainWords` is for a sentence of rdc that holds such text: only the line break is left. `programLines` is for lines
 * a program wrote and rdc passes on as progress: its colours stay too, since docker compose and an app use them on purpose.
 * The output of `repo logs`, `repo exec`, `repo cat` and `term` belongs to whoever asked for it and goes through neither.
 */

import type { RenetEvent } from '../executor/types.js';

const ESC = '\u001b';
const RESET = `${ESC}[0m`;

/** What ends a string sequence: BEL, or the string terminator in its short and its long form. */
const STRING_END = `(?:\u0007|\u009c|${ESC}\\\\)`;
/**
 * OSC, DCS, SOS, PM and APC. Their payload ends with the line at the latest, so that an open one hides nothing behind it, and where
 * the next one begins, so that a long row of beginnings is read once and not once for each.
 */
const STRING_START = `(?:${ESC}[\\]PX^_]|[\u0090\u0098\u009d-\u009f])[^\\n\\r\u0007\u0090\u0098\u009c-\u009f${ESC}]*`;
/** Parameters and the letter of a control sequence. */
const CONTROL_START = `(?:${ESC}\\[|\u009b)`;
const SEQUENCES = [
  `${STRING_START}${STRING_END}`,
  `${CONTROL_START}([0-?]*[ -/]*[@-~])`,
  `${ESC}[ -/]*[0-~]`,
] as const;
/** Control characters without tab, line feed and carriage return, and the marks that turn or break a line without a sign of it. */
const UNSEEN =
  '\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069';

const IN_PROGRAM = new RegExp([...SEQUENCES, `[${UNSEEN}]`].join('|'), 'gu');
const IN_SENTENCE = new RegExp([...SEQUENCES, `[\\r${UNSEEN}]`].join('|'), 'gu');

/** Words for a sentence or a document of rdc. Only the line breaks are left; a tab becomes a space. */
export const plainWords = (text: string): string =>
  text.replace(IN_SENTENCE, '').replaceAll('\t', ' ');

/** A colour that names its value: 38, 48 or 58 with a number of the palette or with three parts. */
const COLOUR_VALUE = /\b[345]8(?:[;:]5[;:]\d*|;2(?:;\d*){3}|:2(?::\d*){3,4})/g;
/** The code that makes text invisible. */
const CONCEALED = /(?:^|[;:])0*8(?:$|[;:])/;

/** The colours of a program stay, unless they hide the text. Everything else that a sequence can do goes. */
function colourOrNothing(_sequence: string, control: string | undefined): string {
  const codes = control === undefined ? undefined : /^([\d;:]*)m$/.exec(control)?.[1];
  if (codes === undefined || CONCEALED.test(codes.replace(COLOUR_VALUE, ''))) return '';
  return `${ESC}[${codes}m`;
}

/** Only colours are left as sequences here, so the last one tells whether the line ends in one. */
function closeColour(line: string): string {
  const last = line.lastIndexOf(ESC);
  return last === -1 || line.startsWith(RESET, last) ? line : `${line}${RESET}`;
}

/** The beginning of a sequence, or a carriage return, at the end of a chunk: what it is shows in the next one. */
const UNFINISHED = new RegExp(
  `(?:(?<!\\r)\\r+|${STRING_START}${ESC}?|${CONTROL_START}[0-?]*[ -/]*|${ESC}[ -/]*)$`,
  'u'
);
/** A longer beginning is no sequence that anybody sends. */
const UNFINISHED_MAX = 4096;

/**
 * Cleans what a program writes, chunk by chunk. A carriage return inside a line becomes a line break, so nothing that was written
 * over is hidden, and every line and every chunk that has a colour ends with a reset.
 */
export function programText(): (chunk: string | Uint8Array) => string {
  const decoder = new TextDecoder();
  let held = '';
  let isLineOpen = false;
  return (chunk) => {
    const text =
      held + (typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true }));
    const from = text.search(UNFINISHED);
    const isHeld = from !== -1 && text.length - from <= UNFINISHED_MAX;
    held = isHeld ? text.slice(from) : '';
    const shown = (isHeld ? text.slice(0, from) : text)
      .replace(IN_PROGRAM, colourOrNothing)
      .replaceAll(/\r+(\n?)/g, (_run, end: string, at: number, all: string) => {
        const isInside = at === 0 ? isLineOpen : all[at - 1] !== '\n';
        return isInside ? '\n' : end;
      });
    if (shown !== '') isLineOpen = !shown.endsWith('\n');
    return shown.split('\n').map(closeColour).join('\n');
  };
}

/** Whole lines of a program. */
export const programLines = (text: string): string => programText()(text);

/** The words of an event of renet. `output` is left alone: whether it is progress or the answer itself, the caller knows. */
export function plainEvent(event: RenetEvent): RenetEvent {
  const plain = { ...event } as RenetEvent & { reason?: string };
  if (plain.name) plain.name = plainWords(plain.name);
  if (plain.detail) plain.detail = plainWords(plain.detail);
  if (plain.reason) plain.reason = plainWords(plain.reason);
  if (plain.msg && plain.type !== 'output') plain.msg = programLines(plain.msg);
  return plain;
}
