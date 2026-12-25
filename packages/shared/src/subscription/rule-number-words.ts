/**
 * The number words of the licensing rule values, per site language, for check-rule-registry's legal mode: a Terms or
 * Enterprise Software License clause states a figure as "five (5)", and the word must name the digit beside it in
 * every language ("five (5)", "五(5)", "beş (5)" pass; "six (5)" and "five (6)" fail).
 *
 * Limited on purpose to the values the registry carries (2, 3, 4, 5, 7, 13, 24, 30, 40, 72, 100, 200), not a general number speller. Each
 * entry lists every form a clause may use: the inflected forms of Russian, Estonian, Turkish and Arabic (case, gender,
 * the Arabic dual noun "two machines"), and both the native and Sino-Korean numerals. A value with no entry in a
 * language is a registry error the gate reports, never a pass.
 */

import { type KNOWN_LANGUAGES, SUPPORTED_LANGUAGES } from '../i18n/types.js';
/** The languages after the first 13. Their words are sentences to check:ci-texts-in-code, so they stand in a file of data. */
import LATER from './rule-number-words.json' with { type: 'json' };

/** The open languages, whose texts are judged. */
export const RULE_LOCALES = SUPPORTED_LANGUAGES;
export type RuleLocale = (typeof RULE_LOCALES)[number];
/** Every language of the list has its words here, so that opening one changes a stage and nothing in this file. */
type WordLocale = (typeof KNOWN_LANGUAGES)[number];

/** Languages written without spaces between words: a word is found as a run of characters, never as a token. */
export const UNSPACED_LOCALES = [
  'ja',
  'zh',
  'zh-Hant',
  'th',
] as const satisfies readonly WordLocale[];

/**
 * Languages whose number words are also everyday syllables or words ("두" in Korean "모두", "viis" the Estonian past
 * of "to take", "sei" also a form of the Italian verb "to be"), so a bare word cannot be read as a stated figure outside a "word (digit)"
 * pair. The placeholder check reads only digits there; the legal check still reads the word beside the digit.
 */
const BARE_WORD_IS_AMBIGUOUS: Partial<Record<WordLocale, true>> = {
  ja: true,
  zh: true,
  ko: true,
  et: true,
  it: true,
  'zh-Hant': true,
  th: true,
};
export const isWordScanSkipped = (locale: WordLocale): boolean =>
  BARE_WORD_IS_AMBIGUOUS[locale] === true;

export const RULE_NUMBER_WORDS: Readonly<
  Record<WordLocale, Readonly<Record<number, readonly string[]>>>
> = {
  en: {
    2: ['two'],
    3: ['three'],
    4: ['four'],
    5: ['five'],
    7: ['seven'],
    13: ['thirteen'],
    24: ['twenty-four', 'twenty four'],
    30: ['thirty'],
    40: ['forty'],
    72: ['seventy-two', 'seventy two'],
    100: ['one hundred', 'a hundred'],
    200: ['two hundred'],
  },
  ar: {
    2: [
      'اثنان',
      'اثنين',
      'اثنتان',
      'اثنتين',
      'جهازان',
      'جهازين',
      'يومان',
      'يومين',
      'ساعتان',
      'ساعتين',
    ],
    3: ['ثلاث', 'ثلاثة'],
    4: ['أربع', 'أربعة'],
    5: ['خمس', 'خمسة'],
    7: ['سبع', 'سبعة'],
    13: ['ثلاثة عشر', 'ثلاث عشرة'],
    24: ['أربع وعشرون', 'أربعة وعشرون', 'أربع وعشرين', 'أربعة وعشرين'],
    30: ['ثلاثون', 'ثلاثين'],
    40: ['أربعون', 'أربعين'],
    72: ['اثنان وسبعون', 'اثنتان وسبعون', 'اثنين وسبعين', 'اثنتين وسبعين'],
    100: ['مئة', 'مائة'],
    200: ['مائتان', 'مائتين', 'مائتي', 'مئتان', 'مئتين', 'مئتي'],
  },
  de: {
    2: ['zwei'],
    3: ['drei'],
    4: ['vier'],
    5: ['fünf'],
    7: ['sieben'],
    13: ['dreizehn'],
    24: ['vierundzwanzig'],
    30: ['dreißig'],
    40: ['vierzig'],
    72: ['zweiundsiebzig'],
    100: ['einhundert', 'hundert'],
    200: ['zweihundert'],
  },
  es: {
    2: ['dos'],
    3: ['tres'],
    4: ['cuatro'],
    5: ['cinco'],
    7: ['siete'],
    13: ['trece'],
    24: ['veinticuatro'],
    30: ['treinta'],
    40: ['cuarenta'],
    72: ['setenta y dos'],
    100: ['cien'],
    200: ['doscientas', 'doscientos'],
  },
  et: {
    2: ['kaks', 'kahe', 'kahte'],
    3: ['kolm', 'kolme', 'kolmel'],
    4: ['neli', 'nelja', 'neljas'],
    5: ['viis', 'viie', 'viit'],
    7: ['seitse', 'seitsme', 'seitset'],
    13: ['kolmteist', 'kolmeteist', 'kolmeteistkümne'],
    24: ['kakskümmend neli', 'kahekümne nelja'],
    30: ['kolmkümmend', 'kolmekümne', 'kolmekümnest'],
    40: ['nelikümmend', 'neljakümne'],
    72: ['seitsekümmend kaks', 'seitsmekümne kahe'],
    100: ['sada', 'saja', 'ükssada'],
    200: ['kakssada', 'kahesaja'],
  },
  fr: {
    2: ['deux'],
    3: ['trois'],
    4: ['quatre'],
    5: ['cinq'],
    7: ['sept'],
    13: ['treize'],
    24: ['vingt-quatre'],
    30: ['trente'],
    40: ['quarante'],
    72: ['soixante-douze'],
    100: ['cent'],
    200: ['deux cents'],
  },
  it: {
    2: ['due'],
    3: ['tre'],
    4: ['quattro'],
    5: ['cinque'],
    7: ['sette'],
    13: ['tredici'],
    24: ['ventiquattro'],
    30: ['trenta'],
    40: ['quaranta'],
    72: ['settantadue'],
    100: ['cento'],
    200: ['duecento'],
  },
  ja: {
    2: ['二'],
    3: ['三'],
    4: ['四'],
    5: ['五'],
    7: ['七'],
    13: ['十三'],
    24: ['二十四'],
    30: ['三十'],
    40: ['四十'],
    72: ['七十二'],
    100: ['百'],
    200: ['二百'],
  },
  ko: {
    2: ['두', '둘', '이'],
    3: ['세', '셋', '삼'],
    4: ['넷', '네', '사'],
    5: ['다섯', '오'],
    7: ['일곱', '칠'],
    13: ['열셋', '십삼'],
    24: ['스물넷', '이십사', '스물네'],
    30: ['서른', '삼십'],
    40: ['마흔', '사십'],
    72: ['일흔둘', '칠십이'],
    100: ['백'],
    200: ['이백'],
  },
  pt: {
    2: ['dois', 'duas'],
    3: ['três'],
    4: ['quatro'],
    5: ['cinco'],
    7: ['sete'],
    13: ['treze'],
    24: ['vinte e quatro'],
    30: ['trinta'],
    40: ['quarenta'],
    72: ['setenta e dois', 'setenta e duas'],
    100: ['cem'],
    200: ['duzentas', 'duzentos'],
  },
  ru: {
    2: ['два', 'две', 'двух', 'двум', 'двумя'],
    3: ['три', 'трёх', 'трех', 'трём', 'трем', 'тремя'],
    4: ['четыре', 'четырёх', 'четырех', 'четырём', 'четырем', 'четырьмя'],
    5: ['пять', 'пяти', 'пятью'],
    7: ['семь', 'семи', 'семью'],
    13: ['тринадцать', 'тринадцати'],
    24: ['двадцать четыре', 'двадцати четырёх', 'двадцати четырех'],
    30: ['тридцать', 'тридцати', 'тридцатью'],
    40: ['сорок', 'сорока'],
    72: ['семьдесят два', 'семьдесят две', 'семидесяти двух'],
    100: ['сто', 'ста'],
    200: ['двести', 'двухсот'],
  },
  tr: {
    2: ['iki'],
    3: ['üç'],
    4: ['dört', 'dördü'],
    5: ['beş'],
    7: ['yedi'],
    13: ['on üç'],
    24: ['yirmi dört'],
    30: ['otuz'],
    40: ['kırk'],
    72: ['yetmiş iki'],
    100: ['yüz'],
    200: ['iki yüz'],
  },
  zh: {
    2: ['二', '两'],
    3: ['三'],
    4: ['四'],
    5: ['五'],
    7: ['七'],
    13: ['十三'],
    24: ['二十四'],
    30: ['三十'],
    40: ['四十'],
    72: ['七十二'],
    100: ['一百'],
    200: ['二百', '两百'],
  },
  ...LATER,
};

/** The Arabic prefixes a number word may carry: the article and the conjunctions and prepositions written onto it. */
const AR_PREFIX = '(?:و|ب|ل|ف)?(?:ال)?';

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A pattern that finds one of `words` as a whole word in `locale`: between non-letters in a spaced language (with the
 * Arabic prefixes), as a plain run in Japanese, Chinese and Thai. `anchorEnd` requires it to end the text (the word before a
 * "(5)").
 */
export function numberWordPattern(
  locale: WordLocale,
  words: readonly string[],
  anchorEnd = false
): RegExp {
  const alt = words.map(escape).join('|');
  const end = anchorEnd ? '$' : '';
  if ((UNSPACED_LOCALES as readonly WordLocale[]).includes(locale))
    return new RegExp(`(?:${alt})${end}`, 'u');
  const prefix = locale === 'ar' ? AR_PREFIX : '';
  return new RegExp(`(?<![\\p{L}\\p{M}])${prefix}(?:${alt})(?![\\p{L}\\p{M}])${end}`, 'iu');
}
