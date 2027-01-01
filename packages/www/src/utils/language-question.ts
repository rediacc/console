/**
 * The question "Read this page in <language>?" at the top of a page (components/LanguageSuggestion.astro), as far as it is
 * settled before the first paint. Built once for each page language, and read by one small inline script: a line that came
 * after the paint would push the page down. The rule is `languageToOffer` of @rediacc/shared/locale/visitor-place; its list
 * of countries is too large for every page, so the build works its answers out.
 *
 * Law, read in the official text:
 * - Regulation (EU) 2018/302, Art. 3(2), https://eur-lex.europa.eu/eli/reg/2018/302/oj (2026-12-23): no other version
 *   without an explicit yes. The first version stays within reach by the menu "Location and language".
 * - Directive 2002/58/EC, Art. 5(3), and Opinion 04/2012 of the Article 29 Working Party (WP 194, 2026-12-24), no. 3.6: an
 *   answer may be kept for months only where a line beside the button says so. That is `stored`.
 */
import { languagesOfCountry, languageToOffer } from '@rediacc/shared/locale/visitor-place';
import type { Language } from '../i18n/types';
import {
  ANSWER_FORM,
  CONSENT_COOKIE,
  CONSENT_DAYS,
  isToolFreeAddress,
  PRIVATE_PARAMETER,
} from './consent';
import { LANGUAGE_ANSWER_COOKIE, LANGUAGE_COOKIE_NAME } from './language-cookie';
import { PLACE_STORAGE_KEY } from './place-store';
import { PLACE_TIMING } from './place-timing';

export interface QuestionWords {
  text: string;
  yes: string;
  no: string;
  stored: string;
}

export interface LanguageRules {
  page: string;
  /** Language and script of the reader (`de-Latn`), and the language of the website that serves it. */
  speaks: Record<string, string>;
  /** For each language the places whose first language it is, where the page speaks none of theirs. */
  offers: Record<string, string>;
  /** The languages of such a place that the website does not have: a reader of one is not asked about another. */
  others: Record<string, string>;
  /** Parts of countries that are asked about by themselves; any other part counts as its country. */
  parts: readonly string[];
}

export interface LanguageQuestion extends LanguageRules {
  words: Record<string, QuestionWords>;
  /** The page without its language: `/pricing`. */
  path: string;
  /** With one of these cookies the reader has already decided. */
  decided: readonly string[];
  storedPlace: string;
  timing: string;
  consent: ConsentFacts;
}

/** What tells whether the consent window opens on this page (`decide` and `isToolFreeAddress` of utils/consent.ts). */
interface ConsentFacts {
  cookie: string;
  form: string;
  days: number;
  /** The address asks for no consent on any visit. */
  toolFree: boolean;
  privateParameter: string;
}

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const COUNTRIES = LETTERS.flatMap((a) => LETTERS.map((b) => a + b)).filter(
  (code) => languagesOfCountry(code).length > 0
);
/** The parts of countries with languages of their own in `languagesOfCountry`. */
const PARTS = ['CA-quebec'] as const;

function keyOf(tag: string): string {
  const { language, script } = new Intl.Locale(tag).maximize();
  return `${language}-${script}`;
}

const built = new Map<string, LanguageRules>();

export function languageRules(page: Language, available: readonly Language[]): LanguageRules {
  const name = `${page}:${available.join()}`;
  const known = built.get(name);
  if (known) return known;
  const speaks = Object.fromEntries(available.map((language) => [keyOf(language), language]));
  const offers: Record<string, string> = {};
  const others: Record<string, string> = {};
  for (const place of [...COUNTRIES, ...PARTS]) {
    const offered = languageToOffer({ page, browser: [], place, chosen: null, available });
    if (!offered) continue;
    offers[offered] = offers[offered] ? `${offers[offered]} ${place}` : place;
    const rest = languagesOfCountry(place)
      .map(keyOf)
      .filter((key) => !speaks[key]);
    if (rest.length > 0) others[place] = rest.join(' ');
  }
  const rules = { page, speaks, offers, others, parts: PARTS };
  built.set(name, rules);
  return rules;
}

/** Everything that the inline script reads. */
export function languageQuestion(
  page: Language,
  available: readonly Language[],
  path: string,
  wordsIn: (language: Language) => QuestionWords
): LanguageQuestion {
  return {
    ...languageRules(page, available),
    words: Object.fromEntries(
      available
        .filter((language) => language !== page)
        .map((language) => [language, wordsIn(language)])
    ),
    path: path.replace(/\/$/, ''),
    decided: [LANGUAGE_COOKIE_NAME, LANGUAGE_ANSWER_COOKIE],
    storedPlace: PLACE_STORAGE_KEY,
    timing: PLACE_TIMING,
    consent: {
      cookie: CONSENT_COOKIE,
      form: ANSWER_FORM.source,
      days: CONSENT_DAYS,
      toolFree: isToolFreeAddress(new URL(path, 'https://page.invalid')),
      privateParameter: PRIVATE_PARAMETER.source,
    },
  };
}

/** The answer of `languageToOffer` from the rules of the page. It runs inline, so it names nothing outside itself. */
export function offeredLanguage(
  rules: LanguageRules,
  browser: readonly string[],
  place: string | null
): string | null {
  const keys = browser.map((tag) => {
    try {
      const { language, script } = new Intl.Locale(tag).maximize();
      return `${language}-${script}`;
    } catch {
      return '';
    }
  });
  const spoken = keys.map((key) => rules.speaks[key]).find(Boolean);
  if (spoken) return spoken === rules.page ? null : spoken;
  const id = place ?? '';
  const at = rules.parts.includes(id) ? id : id.slice(0, 2);
  if ((rules.others[at] ?? '').split(' ').some((key) => key && keys.includes(key))) return null;
  const languages = Object.keys(rules.offers);
  return languages.find((language) => rules.offers[language].split(' ').includes(at)) ?? null;
}

/**
 * Shows the line where there is something to ask. It runs inline, right behind the line and before the first paint.
 *
 * One question at a time: while the consent window (components/ConsentBanner.astro, before the line in the page) is about to
 * open, the line waits for the next page. Somebody who opens that window again from the footer has both, and they do not
 * cover each other: it is at most 75% of the height, and the line is shown only while it is at most a quarter.
 */
export function askBeforePaint(
  question: LanguageQuestion,
  offered: (rules: LanguageRules, browser: readonly string[], place: string | null) => string | null
): void {
  const line = document.getElementById('language-line');
  const placeOfReader = (): string | null => {
    try {
      const stored = new URLSearchParams(localStorage.getItem(question.storedPlace) ?? '');
      if (stored.get('place')) return stored.get('place');
    } catch {
      // Storage can be blocked; then nothing was chosen.
    }
    const [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const seen = visit?.serverTiming?.find(({ name }) => name === question.timing);
    return seen?.description ?? null;
  };
  const isAsked = (): boolean => {
    // The CLI reference opens pages in a frame, and a crawler has no language of its own.
    if (window.top !== window) return false;
    if (/(?:^|[^u])bot|crawl|spider/i.test(navigator.userAgent)) return false;
    const cookies = document.cookie.split(';').map((pair) => pair.trim().split('=')[0]);
    return !question.decided.some((name) => cookies.includes(name));
  };
  const { cookie, form, days, toolFree, privateParameter } = question.consent;
  const isPrivateAddress = (): boolean => {
    const known = new RegExp(privateParameter, 'i');
    return known.test(location.search) || known.test(location.hash);
  };
  // A browser that refuses by itself is asked nothing.
  const isRefusing = (): boolean =>
    (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true ||
    navigator.doNotTrack === '1';
  const isAnswered = (version = '', tools = ''): boolean => {
    const pair = document.cookie.split(';').find((part) => part.trim().startsWith(`${cookie}=`));
    const answer = new RegExp(form).exec(pair?.trim().slice(cookie.length + 1) ?? '');
    if (!answer) return false;
    const [, asked, askedTools, year, month, day] = answer;
    const age = Date.now() - Date.parse(`${year}-${month}-${day}T00:00:00Z`);
    const covers = [...tools].every((tool) => askedTools.includes(tool));
    return asked === version && covers && age < days * 86_400_000;
  };
  const consentIsAsked = (): boolean => {
    const { host, version, tools } = document.getElementById('consent')?.dataset ?? {};
    if (!host || host !== location.hostname || toolFree) return false;
    return !isPrivateAddress() && !isRefusing() && !isAnswered(version, tools);
  };
  const write = (element: HTMLElement, language: string, words: QuestionWords) => {
    element.lang = language;
    element.dir = new Intl.Locale(language).maximize().script === 'Arab' ? 'rtl' : 'ltr';
    for (const part of element.querySelectorAll<HTMLElement>('[data-words]'))
      part.textContent = words[part.dataset.words as keyof QuestionWords];
    const yes = element.querySelector('a');
    if (!yes) return;
    yes.hreflang = language;
    yes.href = `/${language}${question.path}${location.search}${location.hash}`;
  };
  const makeRoom = (element: HTMLElement) => {
    if (!element.isConnected) return;
    element.hidden = false;
    const height = element.offsetHeight;
    element.hidden = height * 4 > window.innerHeight;
    document.documentElement.style.setProperty(
      '--language-line-height',
      element.hidden ? '0px' : `${height}px`
    );
  };

  if (!line || !isAsked() || consentIsAsked()) return;
  const language = offered(question, navigator.languages, placeOfReader());
  if (!language) return;
  write(line, language, question.words[language]);
  makeRoom(line);
  window.addEventListener('resize', () => makeRoom(line));
}

/** The inline script. `<` is escaped, so no text can end the script element. */
export const languageScript = (question: LanguageQuestion): string =>
  `(${askBeforePaint})(${JSON.stringify(question).replaceAll('<', String.raw`\u003c`)},${offeredLanguage})`;
