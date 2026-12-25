/**
 * The numbers a sentence states, in any site language: the one reader the pricing numeric-parity test and
 * check-rule-registry share, so a locale's figure is read the same way by both.
 *
 * Arabic-Indic (U+0660..0669), Extended Arabic-Indic (U+06F0..06F9), Thai (U+0E50..0E59) and full-width (U+FF10..FF19) digits read as ASCII
 * digits, and a thousands separator (comma, period, space, no-break space, narrow no-break space) between a digit and
 * three more digits is dropped, so "2,000", "2.000", "2 000" and "٢٬٠٠٠" all read as 2000.
 */

/** Code-unit order: the stable sort both callers compare with. */
export const byCodeUnit = (a: string, b: string): number => {
  if (a < b) return -1;
  return a > b ? 1 : 0;
};

const DIGIT_BLOCKS: readonly [number, number][] = [
  [0x0660, 0x0669],
  [0x06f0, 0x06f9],
  [0x0e50, 0x0e59],
  [0xff10, 0xff19],
];

/** The text with every Arabic-Indic, Thai and full-width digit replaced by its ASCII digit (the Arabic thousands mark U+066C read as a comma). */
export function normalizeDigits(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    const block = DIGIT_BLOCKS.find(([lo, hi]) => code >= lo && code <= hi);
    if (block) out += String(code - block[0]);
    else if (code === 0x066c) out += ',';
    else if (code === 0x066b) out += '.';
    else out += ch;
  }
  return out;
}

/** A thousands separator between a digit and a group of three. */
const THOUSANDS = /(?<=\d)[,.\u0020\u00a0\u202f](?=\d{3}\b)/g;

/** The numbers the text states, as written once separators are dropped ("2000", "99.5"), sorted by code unit. */
export function numbers(text: string): string[] {
  return (
    normalizeDigits(text)
      .replace(THOUSANDS, '')
      .match(/\d+(?:[.,]\d+)?/g) ?? []
  ).sort(byCodeUnit);
}

/** The whole numbers the text states, as values (a decimal reads as its value: "99,5" is 99.5). */
export function numberValues(text: string): number[] {
  return numbers(text).map((n) => Number(n.replace(',', '.')));
}
