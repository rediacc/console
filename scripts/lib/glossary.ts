/** The word lists of docs/i18n/glossary: one for each language that was written after the first 13, from English. */
import fs from 'node:fs';
import path from 'node:path';

export const GLOSSARY_DIR = 'docs/i18n/glossary';

/** The text of a law that asks for the words, and the day somebody read it. */
interface Source {
  law: string;
  link: string;
  day: string;
  place: string;
}

export interface Term {
  /** The English word; a note on its sense stands in brackets, and a comma separates words with one translation. */
  en: string;
  term: string;
  note?: string;
  source?: Source;
  /** Words that a translation must not take for this one; a reason stands in brackets. */
  avoid?: string[];
  /** Longer expressions in which such a word is the right one (`mașină virtuală`). */
  right?: string[];
  /** English words of which one stands in a text that has this sense; without it, every text with the word has it. */
  when?: string[];
  /** English words around it that make it another word (`virtual machine`). */
  notIn?: string[];
  uncertain?: boolean;
}

export interface Glossary {
  language: string;
  terms: Record<string, Term[]>;
  keepEnglish: string[];
  /** Whole texts that read the same in both languages and are right (`Bonus`, `{{rate}}/s`), each looked at. */
  sameInEnglish?: string[];
}

export const ORDER_BUTTON = 'order with obligation to pay (button)';

export function readGlossary(root: string, language: string): Glossary | null {
  const file = path.join(root, GLOSSARY_DIR, `${language}.json`);
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf-8')) as Glossary) : null;
}

export const termsOf = (glossary: Glossary): Term[] => Object.values(glossary.terms).flat();

const lower = (text: string) => text.toLocaleLowerCase('en');
const plain = (text: string) => text.replace(/\([^)]*\)/g, ' ').trim();
export const wordsOf = (term: Term): string[] =>
  plain(term.en)
    .split(',')
    .map((word) => lower(word.trim()))
    .filter(Boolean);
/** The short forms of the texts. */
const SHORT: Readonly<Record<string, string>> = { repository: 'repo' };
export const avoidedBy = (term: Term): string[] => (term.avoid ?? []).map(plain).filter(Boolean);

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATTERNS = new Map<string, RegExp>();

const unspaced = (word: string) => /[\p{Script=Thai}\p{Script=Han}]/u.test(word);
/** An abbreviation is written in capitals: the Hungarian "mi" is no "MI". */
const flagsOf = (word: string) =>
  word.length > 1 && word === word.toLocaleUpperCase('en') ? 'u' : 'iu';
/** Any of the words, as a word of its own. */
const anyOf = (words: readonly string[], flags: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{M}\\p{N}])(?:${words.map(escaped).join('|')})(?![\\p{L}\\p{M}\\p{N}])`,
    flags
  );

/** Whether `word` stands in `text` as a word of its own; in a script without spaces, whether it stands there at all. */
export function standsIn(text: string, word: string): boolean {
  if (unspaced(word)) return text.includes(word);
  let pattern = PATTERNS.get(word);
  if (!pattern) {
    pattern = anyOf([word], flagsOf(word));
    PATTERNS.set(word, pattern);
  }
  return pattern.test(text);
}

const AVOIDED = new WeakMap<Glossary, { inside: string[]; patterns: RegExp[] }>();

/** Whether `standsIn` finds any avoided word of the list in `text`, with a few searches in place of one for each word: a list has hundreds of words, and a language thousands of texts. */
export function holdsAvoided(glossary: Glossary, text: string): boolean {
  let avoided = AVOIDED.get(glossary);
  if (!avoided) {
    const words = [...new Set(termsOf(glossary).flatMap(avoidedBy))];
    const groups = ['u', 'iu'].map((flags) => ({
      flags,
      group: words.filter((word) => !unspaced(word) && flagsOf(word) === flags),
    }));
    avoided = {
      inside: words.filter(unspaced),
      patterns: groups.filter((g) => g.group.length > 0).map((g) => anyOf(g.group, g.flags)),
    };
    AVOIDED.set(glossary, avoided);
  }
  return (
    avoided.patterns.some((pattern) => pattern.test(text)) ||
    avoided.inside.some((word) => text.includes(word))
  );
}

/** Whether an English text speaks of the term: the word, its plural or its short form, in the sense of the entry. */
export function namesConcept(english: string, term: Term): boolean {
  let text = english;
  for (const other of term.notIn ?? []) {
    text = text.replace(new RegExp(escaped(other), 'giu'), ' ');
  }
  const forms = wordsOf(term)
    .flatMap((word) => [word, SHORT[word] ?? word])
    .flatMap((word) => [word, `${word}s`, word.replace(/y$/, 'ies')]);
  return (
    forms.some((word) => standsIn(text, word)) &&
    (!term.when ||
      term.when.some((word) => standsIn(english, word) || standsIn(english, `${word}s`)))
  );
}

/** The translation without the expressions in which an avoided word is the right one. */
export const withoutRight = (text: string, term: Term): string =>
  (term.right ?? []).reduce((rest, phrase) => rest.replaceAll(phrase, ' '), text);

/** Names that stay English (`Windows Server`), placeholders, code, paths and options: no words of the translation. */
export const withoutNames = (text: string): string =>
  text
    .replace(/<code>.*?<\/code>|`[^`]*`/gs, ' ')
    .replace(/(?<!\S)--[a-z][\w-]*|(?<!\S)\(?\S*\/\S*_\S*/g, ' ')
    .replace(/\{\{?[^}]*\}?\}/g, ' ')
    .replace(/\b[A-Z][A-Za-z0-9]*(?:[ -][A-Z0-9][A-Za-z0-9]*)+/g, ' ')
    .replace(/\b[a-z]+-\d+\b/g, ' ');

/**
 * Whether an English text is also right in the language, because the list translates each of its words with the same word
 * (Danish "Download"). Placeholders, numbers and signs say nothing.
 */
export function sameWordsInBoth(glossary: Glossary, english: string): boolean {
  const same = new Set(
    termsOf(glossary)
      .filter((term) => wordsOf(term).includes(lower(term.term)))
      .map((term) => lower(term.term))
  );
  for (const word of glossary.keepEnglish) same.add(lower(word));
  if (glossary.sameInEnglish?.includes(english)) return true;
  let rest = lower(english).replace(/\{\{?[^}]*\}?\}/g, ' ');
  if (!/\p{L}/u.test(rest)) return false;
  // The longest first, so that a term of two words is not left half.
  for (const word of [...same].sort((a, b) => b.length - a.length)) {
    if (standsIn(rest, word)) {
      rest = rest.replace(
        new RegExp(`(?<![\\p{L}\\p{N}])${escaped(word)}(?![\\p{L}\\p{N}])`, 'giu'),
        ' '
      );
    }
  }
  return !/\p{L}/u.test(rest);
}
