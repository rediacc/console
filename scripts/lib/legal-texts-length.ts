/**
 * Translations of legal texts that lack a part of their paragraph. A hash cannot see them: whoever recorded the translation
 * recorded it as it was. On 2026-12-24 a purpose in the privacy policy said "to answer requests" in eight languages and
 * left out the contact form, and "we may share information with:" was missing before the list of receivers.
 *
 * A language needs about the same share of the length of the original in every paragraph, so one that is far below the
 * middle of its own language has probably lost words. A short one that says everything is confirmed with a reason
 * (`npm run legal:translations -- confirm`), and is silent from then on.
 */
export interface LengthPair {
  text: string;
  language: string;
  part: string;
  original: string;
  translation: string;
}

/** Shorter originals vary too much. */
const MIN_LENGTH = 40;
/** Fewer paragraphs give no middle to compare with. */
const MIN_PAIRS = 30;
/** Of the middle of the language. The shortest complete paragraph on 2026-12-24 had 0.51. */
const LIMIT = 0.5;

/** Without tags, placeholders and addresses of links, which are the same in every language. */
const lengthOf = (words: string): number =>
  words.replace(/<[^>]+>|\{\{\w+\}\}|\]\([^)]*\)/g, '').trim().length;

export function shortened(pairs: readonly LengthPair[]): (LengthPair & { share: number })[] {
  const byLanguage = new Map<string, LengthPair[]>();
  for (const pair of pairs) {
    if (lengthOf(pair.original) < MIN_LENGTH) continue;
    byLanguage.set(pair.language, [...(byLanguage.get(pair.language) ?? []), pair]);
  }
  return [...byLanguage.values()].flatMap((own) => {
    if (own.length < MIN_PAIRS) return [];
    const measured = own.map((pair) => ({
      pair,
      ratio: lengthOf(pair.translation) / lengthOf(pair.original),
    }));
    const sorted = measured.map(({ ratio }) => ratio).sort((a, b) => a - b);
    const middle = sorted[Math.floor(sorted.length / 2)] ?? 1;
    return measured.flatMap(({ pair, ratio }) =>
      ratio / middle < LIMIT ? [{ ...pair, share: ratio / middle }] : []
    );
  });
}
