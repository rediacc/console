import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { WK_SITE_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import { languagesOfCountry, languageToOffer } from '@rediacc/shared/locale/visitor-place';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { languageQuestionOn } from '../../config/location-switches';
import { SUPPORTED_LANGUAGES } from '../../i18n/language-utils';
import en from '../../i18n/translations/en.json';
import type { Language } from '../../i18n/types';
import { createTranslator } from '../../i18n/utils';
import { CONSENT_COOKIE, CONSENT_DAYS, consentCookie, decide } from '../consent';
import { keepLanguageAnswer } from '../language-cookie';
import {
  languageQuestion,
  languageRules,
  languageScript,
  offeredLanguage,
  type QuestionWords,
} from '../language-question';

const ALL = SUPPORTED_LANGUAGES;
const wordsIn = (language: Language): QuestionWords => {
  const { t } = createTranslator(language);
  return {
    text: t('languageQuestion.text'),
    yes: t('languageQuestion.yes'),
    no: t('languageQuestion.no'),
    stored: t('languageQuestion.stored'),
  };
};
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const CHROME = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/150.0.0.0 Safari/537.36';

/** The page and the query of a visitor whose test names none. */
const PAGE = '/pricing';
const SEARCH = '?utm_source=x';
const HOST = new URL(WK_SITE_ORIGIN).hostname;

interface Visit {
  page?: Language;
  browser?: string[];
  /** The country of the `Server-Timing` header. */
  edge?: string;
  chosen?: string;
  cookie?: string;
  agent?: string;
  framed?: boolean;
  blocked?: boolean;
  /** The page has a consent window; the host of the visit is the one that asks. */
  consent?: { host?: string; signal?: boolean; path?: string; search?: string };
  height?: number;
  screen?: number;
  available?: readonly Language[];
}

/** Runs the inline script as the page holds it, on a page that has nothing but the line. */
function visit(facts: Visit) {
  const { page = 'en', browser = ['en-US'], height = 60, screen = 800 } = facts;
  const parts = ['text', 'yes', 'no', 'stored'].map((words) => ({
    dataset: { words },
    textContent: '',
  }));
  const line = {
    hidden: true as boolean,
    isConnected: true,
    lang: '',
    dir: '',
    offsetHeight: height,
    querySelectorAll: () => parts,
    querySelector: () => parts[1],
  };
  const style = new Map<string, string>();
  const window: Record<string, unknown> = { innerHeight: screen, addEventListener: () => {} };
  window.top = facts.framed ? {} : window;
  const question = languageQuestion(
    page,
    facts.available ?? ALL,
    facts.consent?.path ?? PAGE,
    wordsIn
  );
  runInNewContext(languageScript(question), {
    window,
    Intl,
    URLSearchParams,
    location: {
      hostname: facts.consent?.host ?? HOST,
      search: facts.consent?.search ?? SEARCH,
      hash: '#faq',
    },
    navigator: {
      languages: browser,
      userAgent: facts.agent ?? CHROME,
      globalPrivacyControl: facts.consent?.signal,
    },
    performance: {
      getEntriesByType: () => [
        { serverTiming: facts.edge ? [{ name: 'place', description: facts.edge }] : [] },
      ],
    },
    localStorage: {
      getItem: () => {
        if (facts.blocked) throw new Error('SecurityError');
        return facts.chosen ? `place=${facts.chosen}&placeAt=1798070400` : null;
      },
    },
    document: {
      cookie: facts.cookie ?? '',
      getElementById: (id: string) => {
        if (id === 'language-line') return line;
        return facts.consent ? { dataset: { host: HOST, version: '3', tools: 'ab' } } : null;
      },
      documentElement: { style: { setProperty: (k: string, v: string) => style.set(k, v) } },
    },
  });
  const [text, yes, no, stored] = parts;
  return line.hidden
    ? null
    : {
        lang: line.lang,
        dir: line.dir,
        text,
        yes,
        no,
        stored,
        room: style.get('--language-line-height'),
      };
}
const asked = (facts: Visit) => visit(facts)?.lang ?? null;

describe('the language that is offered', () => {
  const READERS = [
    [],
    ...[
      'en-US',
      'de-AT',
      'pt-BR',
      'zh-CN',
      'zh-TW',
      'zh-Hant-HK',
      'ar-EG',
      'el',
      'nl-BE',
      'ga-IE',
    ].map((l) => [l]),
    ['uk', 'ru'],
    ['nl', 'en'],
    ['sr-Latn', 'de'],
    ['not a tag', 'de'],
    ['tzm'],
    ['rm'],
  ];
  const areas = Object.keys(en.pages.availability.areas);
  const codes = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].flatMap((a, _, all) => all.map((b) => a + b));
  const places = [
    null,
    ...codes.filter((code) => languagesOfCountry(code).length > 0),
    ...areas.flatMap((area) =>
      ['CA', 'ES', 'UA', 'FR', 'US'].map((country) => `${country}-${area}`)
    ),
  ];

  /** A code that is no country says nothing about any reader: one reader without a language meets them all. */
  const noCountry = codes.filter((code) => languagesOfCountry(code).length === 0);

  const visits = [
    ...READERS.flatMap((browser) => places.map((place) => ({ browser, place }))),
    ...noCountry.map((place) => ({ browser: [] as string[], place })),
  ];

  it('is asked for every country and for every code that is none', () => {
    expect(places.length).toBeGreaterThan(200);
    expect(noCountry.length).toBeGreaterThan(200);
  });

  it.each(ALL)('is the one of the shared rule for every place, on a page in %s', (page) => {
    for (const available of [ALL, ['en', 'de', 'ar'] as const]) {
      const rules = languageRules(page, available);
      const different = visits.filter(
        ({ browser, place }) =>
          offeredLanguage(rules, browser, place) !==
          languageToOffer({ page, browser, place, chosen: null, available })
      );
      expect(different).toEqual([]);
    }
  });
});

describe('the line', () => {
  it('asks in the offered language and opens the same page in it', () => {
    const line = visit({ browser: ['de-DE', 'en'] });
    expect(line).toMatchObject({ lang: 'de', dir: 'ltr', room: '60px' });
    expect(line?.text.textContent).toBe('Diese Seite auf Deutsch lesen?');
    expect(line?.yes).toMatchObject({
      textContent: 'Ja',
      href: '/de/pricing?utm_source=x#faq',
      hreflang: 'de',
    });
    expect(line?.no.textContent).toBe('Nein');
    expect(visit({ browser: ['ar'] })?.dir).toBe('rtl');
    expect(visit({ page: 'ar', browser: ['en'] })?.dir).toBe('ltr');
  });

  it('asks nothing when the page has the language of the reader', () => {
    expect(asked({ browser: ['en-GB', 'de'], edge: 'DE' })).toBeNull();
    expect(asked({ page: 'de', browser: ['de-CH'], edge: 'TR' })).toBeNull();
  });

  it('asks by the place only when the browser names no language of the website, and by the choice before the guess', () => {
    expect(asked({ browser: ['is'], edge: 'DE' })).toBe('de');
    expect(asked({ browser: ['is'], edge: 'DE', chosen: 'JP' })).toBe('ja');
    expect(asked({ browser: ['is'] })).toBeNull();
    expect(asked({ browser: ['is'], edge: 'DE', blocked: true })).toBe('de');
    expect(asked({ page: 'de', browser: ['is'], chosen: 'CA-quebec' })).toBe('fr');
  });

  it('asks nothing after an answer or a choice of the language', () => {
    for (const cookie of ['rediacc_lang_answer=no', 'theme=1; rediacc_lang=en'])
      expect(asked({ browser: ['de'], cookie })).toBeNull();
    expect(asked({ browser: ['de'], cookie: 'rediacc_consent=1; x_rediacc_lang=en' })).toBe('de');
  });

  it('offers only a language in which the page exists', () => {
    expect(asked({ browser: ['de'], available: ['en', 'fr'] })).toBeNull();
  });

  it('shows robots and framed pages nothing', () => {
    for (const agent of [
      'Mozilla/5.0 (compatible; Googlebot/2.1)',
      'Mozilla/5.0 (compatible; bingbot/2.0)',
      'Baiduspider/2.0',
    ])
      expect(asked({ browser: ['de'], agent })).toBeNull();
    expect(asked({ browser: ['de'], agent: `${CHROME} CUBOT NOTE 30` })).toBe('de');
    expect(asked({ browser: ['de'], framed: true })).toBeNull();
    // Without the script, and for a crawler that reads the file, the line is empty and hidden.
    const markup = read('components/LanguageSuggestion.astro');
    expect(markup).toMatch(/data-nosnippet\s+hidden\s*>/);
  });

  describe('while the consent window is about to open', () => {
    const now = new Date();
    const past = (days: number) => new Date(now.getTime() - days * 86_400_000);
    const said = (more: object = {}) =>
      consentCookie({
        ...{ version: 3, tools: 'ab', lang: 'en', statistics: false, advertising: false },
        ...{ signal: false, now },
        ...more,
      });
    const waits = (value: string, signal = false) => {
      const cookie = `theme=1; ${CONSENT_COOKIE}=${value}`;
      const { ask } = decide({ value, version: 3, tools: 'ab', signal, now });
      expect(asked({ browser: ['de'], cookie, consent: { signal } })).toBe(ask ? null : 'de');
      return ask;
    };

    it.each([
      ['no answer', ''],
      ['no real answer', 'x'],
      ['an answer to an older text', said({ version: 2 })],
      ['an answer to fewer tools', said({ tools: 'a' })],
      ['an answer that ran out', said({ now: past(CONSENT_DAYS + 1) })],
    ])('waits for the next page with %s', (_name, value) => {
      expect(waits(value)).toBe(true);
      expect(waits(value, true)).toBe(false);
    });

    it.each([
      ['an answer', said()],
      ['an answer to more tools', said({ tools: 'abc' })],
      ['an answer that still counts', said({ now: past(CONSENT_DAYS - 1) })],
    ])('is shown after %s', (_name, value) => {
      expect(waits(value)).toBe(false);
    });

    it('is shown where that window does not open by itself', () => {
      expect(asked({ browser: ['de'], consent: {} })).toBeNull();
      const elsewhere = [
        { host: 'x.example' },
        { path: '/privacy-policy' },
        { search: '?token=x' },
      ];
      for (const consent of elsewhere) expect(asked({ browser: ['de'], consent })).toBe('de');
    });
  });

  it('is on every page unless the build turns it off, and Back leads to the first version', () => {
    expect(['false', '0', 'off'].map(languageQuestionOn)).toEqual([false, false, false]);
    expect([undefined, '', 'true', '1'].map(languageQuestionOn)).toEqual(Array(4).fill(true));
    const layout = read('layouts/BaseLayout.astro');
    expect(layout).toMatch(/\{languageQuestionOn\(\) && [^{}]*\(\s*<LanguageSuggestion/);
    const script = layout.slice(
      layout.indexOf('getLanguageCookie();'),
      layout.indexOf('replace(newUrl)')
    );
    expect(script).toMatch(/type === 'back_forward'\) return;/);
  });

  it('never covers the consent window when somebody opens it again: together they are at most the height of the screen', () => {
    const consent = /max-height: (\d+)dvh/.exec(read('components/ConsentBanner.astro'));
    expect(Number(consent?.[1])).toBe(75);
    expect(visit({ browser: ['de'], height: 90, screen: 360 })?.room).toBe('90px');
    expect(asked({ browser: ['de'], height: 91, screen: 360 })).toBeNull();
    // The consent window stays first in the tab order.
    const layout = read('layouts/BaseLayout.astro');
    expect(layout.indexOf('<ConsentBanner')).toBeLessThan(layout.indexOf('<LanguageSuggestion'));
    expect(layout.indexOf('<LanguageSuggestion')).toBeLessThan(layout.indexOf('<SiteNav'));
  });

  it('asks in each language for that language, never for English', () => {
    const wrong = ALL.filter((language) => language !== 'en').filter((language) => {
      const english = new Intl.DisplayNames(language, { type: 'language' }).of('en') ?? '';
      const stem = english.toLowerCase().slice(0, 4);
      return !stem || wordsIn(language).text.toLowerCase().includes(stem);
    });
    expect(wrong).toEqual([]);
  });

  it('says beside the answers that the answer is kept, and how long', () => {
    for (const language of ALL) {
      const words = Object.values(wordsIn(language));
      expect(new Set(words).size).toBe(4);
      for (const word of words) expect(word).not.toContain('languageQuestion');
      expect(wordsIn(language).stored).toContain('12');
    }
  });
});

describe('the answer No', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ends after 12 months at most and holds nothing but the answer', () => {
    const written: string[] = [];
    vi.stubGlobal('window', { location: { protocol: 'https:' } });
    vi.stubGlobal('document', {
      set cookie(value: string) {
        written.push(value);
      },
    });
    keepLanguageAnswer();
    expect(written).toEqual([
      'rediacc_lang_answer=no; path=/; max-age=31536000; samesite=Lax; secure',
    ]);
  });
});
