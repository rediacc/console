import { stripVTControlCharacters } from 'node:util';
import { scrubSecrets } from '@rediacc/shared';

/** As many lines of one failure as the job log carries; the report files have the whole text. */
export const FAILURE_LINES = 15;
/** Of a longer text so many are its first ones. A text with the output of a command in it has the reason at its end. */
const FIRST_LINES = 5;

const CLUSTER_TOKEN = /\bK10[0-9a-f]+::\S+/gi;
const URL_QUERY = /(\b[a-z][a-z0-9+.-]*:\/\/[^\s'"<>?]+)\?[^\s'"<>]+/gi;
// Long enough for a key, and of small letters, capitals and digits together, which an id, a hash or a path is not.
const KEY_SHAPE =
  /(?<![\w+/=-])(?=[\w+/=-]*[a-z])(?=[\w+/=-]*[A-Z])(?=[\w+/=-]*\d)[\w+/=-]{40,}(?![\w+/=-])/g;

/** The lines that say what a failure is, without anything secret. The whole text is masked before it is cut, so a key over several lines is known as one. */
export function failureLines(text: string): string[] {
  const lines = scrubSecrets(stripVTControlCharacters(text))
    .replace(CLUSTER_TOKEN, '<token>')
    .replace(URL_QUERY, '$1?<query>')
    .replace(KEY_SHAPE, '<token>')
    .split('\n')
    .filter((line) => line.trim() !== '');
  if (lines.length <= FAILURE_LINES) return lines;
  const last = lines.slice(FIRST_LINES + 1 - FAILURE_LINES);
  return [
    ...lines.slice(0, FIRST_LINES),
    `… ${lines.length - FIRST_LINES - last.length} more`,
    ...last,
  ];
}
