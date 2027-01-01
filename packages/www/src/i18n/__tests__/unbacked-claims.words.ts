/**
 * The words by which `unbacked-claims.test.ts` finds five promises in the languages of the site, as stems of a regular
 * expression. A clause has to hold two of them, and a word such as "can" or "not" takes the finding back. Few sure
 * stems on purpose: a promise in other words is missed, and an honest sentence is left alone. Every language has bad
 * and harmless sentences beside it in `unbacked-claims.controls.json`.
 */
import TABLE from './unbacked-claims.words.json' with { type: 'json' };

export type Claim = 'seconds' | 'saved' | 'everyBackup' | 'hotline' | 'response';

interface Words {
  /** "back online", "seconds", and a verb of a server that only sends something. */
  seconds: { online: string; unit: string; not?: string };
  /** "every change", "saved" and what makes it a log line or a setting; "no change" and "lost". */
  saved: { every: string; saved: string; not: string; none: string; lost: string };
  /** "every backup", "tested", and "can" or "by hand". */
  everyBackup: { every: string; tested: string; not: string };
  hotline: string;
  /** "guaranteed", "answer", and "not". */
  response: { guaranteed: string; answer: string; not: string };
}

/** Turkish puts a comma behind the subject, so there the whole sentence is one clause. */
const COMMA_BINDS = new Set(['tr']);

export const WORDS: Readonly<Record<string, Words>> = TABLE;

const SENTENCE = /[.!?;:\n|。！？；：]+/;
const CLAUSE = /[.!?;:\n|。！？；：،，]+|, | - /;

const has = (clause: string, stem: string) => new RegExp(stem, 'iu').test(clause);
const both = (clause: string, one: string, other: string, not?: string) =>
  has(clause, one) && has(clause, other) && !(not && has(clause, not));
// Some languages write the number and the unit as one word, and their stem holds the digit itself.
const time = (unit: string) => (unit.startsWith('[') ? unit : `\\d+ ?(?:${unit})`);

const MAKES: Readonly<Record<Claim, (words: Words, clause: string) => boolean>> = {
  seconds: ({ seconds: w }, clause) => both(clause, w.online, time(w.unit), w.not),
  saved: ({ saved: w }, clause) =>
    both(clause, w.every, w.saved, w.not) || both(clause, w.none, w.lost),
  everyBackup: ({ everyBackup: w }, clause) => both(clause, w.every, w.tested, w.not),
  hotline: ({ hotline }, clause) => has(clause, hotline),
  response: ({ response: w }, clause) => both(clause, w.guaranteed, w.answer, w.not),
};

/** The promises that a text of a language makes. */
export function promisesIn(lang: string, text: string): Claim[] {
  const words = WORDS[lang];
  if (!words) throw new Error(`${lang} has no words for the promises the product does not back`);
  const clauses = text.split(COMMA_BINDS.has(lang) ? SENTENCE : CLAUSE);
  return (Object.keys(MAKES) as Claim[]).filter((claim) =>
    clauses.some((clause) => MAKES[claim](words, clause))
  );
}
