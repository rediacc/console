import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLanguageName, SUPPORTED_LANGUAGES } from '../../i18n/language-utils';
import { createTranslator } from '../../i18n/utils';
import PlaceMenu, { WaitingPanel } from '../PlaceMenu';
import LanguageLinks from '../place-menu/LanguageLinks';
import { languageHref, placeName } from '../place-menu/names';
import {
  keyAction,
  languageOptions,
  languagesToOffer,
  matchOptions,
  placeOptions,
  placeToStore,
} from '../place-menu/options';
import { PlaceFields } from '../place-menu/PlacePanel';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const names = (options: readonly { label: string }[]) => options.map(({ label }) => label);

const STATE = {
  place: { id: 'HU', country: 'HU', area: null, source: 'chosen' as const },
  choice: { place: 'HU' },
  currency: {
    currency: 'huf',
    open: ['huf'] as readonly string[],
    source: 'place' as const,
    notOpenHere: null,
  },
};
const fields = (state: typeof STATE) =>
  renderToStaticMarkup(
    <PlaceFields
      lang="en"
      state={state}
      areaName={() => null}
      onPlace={() => {}}
      onCurrency={() => {}}
      onLanguage={() => {}}
    />
  );

describe.each(SUPPORTED_LANGUAGES)('the button in %s', (lang) => {
  it.each(['bar', 'drawer', 'footer'] as const)(
    'of the %s says what it opens and what it shows',
    (variant) => {
      const { t } = createTranslator(lang);
      const html = renderToStaticMarkup(<PlaceMenu lang={lang} variant={variant} />);
      const button = /<button[^>]*>(.*?)<\/button>/.exec(html);
      expect(button?.[0]).toContain('aria-expanded="false"');
      expect(button?.[1]).toContain(t('placeMenu.title'));
      expect(button?.[1]).toContain(getLanguageName(lang));
      expect(html).not.toMatch(/\p{Regional_Indicator}/u);
    }
  );
});

describe('the fields', () => {
  it('are two, each with a label, while one list or none is open', () => {
    for (const open of [[], ['huf']]) {
      const html = fields({ ...STATE, currency: { ...STATE.currency, open } });
      expect(html.match(/role="combobox"/g)).toHaveLength(2);
      for (const [, id] of html.matchAll(/<input[^>]* id="([^"]+)"/g))
        expect(html).toContain(`<label for="${id}"`);
    }
  });

  it('are three as soon as the location can pay in more than one currency', () => {
    const html = fields({ ...STATE, currency: { ...STATE.currency, open: ['huf', 'eur'] } });
    expect(html.match(/role="combobox"/g)).toHaveLength(3);
    expect(html).toContain('Currency');
    expect(html).toContain('Hungarian Forint');
  });

  it('say that a location was guessed, and only then', () => {
    const guessed = createTranslator('en').t('pages.availability.choice.guessed');
    expect(fields(STATE)).not.toContain(guessed);
    const place = { ...STATE.place, source: 'guess' as const };
    expect(fields({ ...STATE, place } as never)).toContain(guessed);
  });

  it('say that the choice is kept on the device', () => {
    expect(fields(STATE)).toContain(createTranslator('en').t('placeMenu.stored'));
  });
});

describe('while the panel is on its way', () => {
  afterEach(() => vi.unstubAllGlobals());
  const waiting = (failed: boolean) =>
    renderToStaticMarkup(<WaitingPanel id="menu-panel" lang="de" failed={failed} />);

  it('says so in the place that the button names', () => {
    const html = waiting(false);
    expect(html).toContain('id="menu-panel"');
    expect(html).toContain('aria-busy="true"');
    expect(/role="status">([^<]+)</.exec(html)?.[1]).toBe(
      createTranslator('de').t('placeMenu.loading')
    );
    expect(html).not.toContain('<a ');
  });

  it('says that it failed, with the page in every language as plain links', () => {
    vi.stubGlobal('window', { location: { pathname: '/de/pricing', search: '?a=1', hash: '' } });
    const html = waiting(true);
    expect(html).toContain('aria-busy="false"');
    expect(html).toContain(createTranslator('de').t('placeMenu.failed'));
    for (const lang of SUPPORTED_LANGUAGES) expect(html).toContain(`href="/${lang}/pricing?a=1"`);
  });
});

describe('without script', () => {
  it('the footer links to the same page in every language, and the header to that list', () => {
    const footer = renderToStaticMarkup(<LanguageLinks label="Sprache" path="/pricing" />);
    const list = /<noscript>(.*)<\/noscript>/.exec(footer)?.[1] ?? '';
    for (const lang of SUPPORTED_LANGUAGES) expect(list).toContain(`href="/${lang}/pricing"`);
    const id = /id="([^"]+)"/.exec(list)?.[1];
    const bar = renderToStaticMarkup(<PlaceMenu lang="de" variant="bar" />);
    expect(/<noscript>(.*)<\/noscript>/.exec(bar)?.[1]).toContain(`href="#${id}"`);
  });

  it('the footer gets the path of its page', () => {
    expect(read('layouts/BaseLayout.astro')).toMatch(/<Footer[^>]*path=\{pathWithoutLang\}/s);
    expect(read('components/Footer.tsx')).toMatch(/<LanguageLinks[^>]*path=\{path\}/);
  });
});

describe('the search', () => {
  const german = placeOptions('de');

  it('finds a country by its name in the language of the reader, with or without accents', () => {
    expect(names(matchOptions(german, 'öst'))[0]).toBe('Österreich');
    expect(names(matchOptions(german, 'oster'))[0]).toBe('Österreich');
    expect(names(matchOptions(placeOptions('tr'), 'ispanya'))[0]).toBe('İspanya');
    expect(names(matchOptions(placeOptions('ar'), 'ألمانيا'))[0]).toBe('ألمانيا');
  });

  it('finds it by its own name, its English one and the usual short forms too', () => {
    expect(names(matchOptions(german, 'Eesti'))[0]).toBe('Estland');
    expect(names(matchOptions(german, 'germany'))[0]).toBe('Deutschland');
    expect(names(matchOptions(german, 'us'))[0]).toBe('Vereinigte Staaten');
    expect(names(matchOptions(german, 'uk'))[0]).toBe('Vereinigtes Königreich');
  });

  it('finds it by the names people use, and in every language of its people', () => {
    for (const name of ['suisse', 'svizzera'])
      expect(names(matchOptions(german, name))[0]).toBe('Schweiz');
    expect(names(matchOptions(german, 'holland'))[0]).toBe('Niederlande');
    expect(names(matchOptions(german, 'england'))[0]).toBe('Vereinigtes Königreich');
  });

  it('puts the names that begin with the word first, and finds nothing for nonsense', () => {
    const found = names(matchOptions(placeOptions('en'), 'ger'));
    expect(found[0]).toBe('Germany');
    expect(found).toContain('Algeria');
    expect(matchOptions(german, 'qqq')).toEqual([]);
    expect(matchOptions(german, '  ')).toBe(german);
  });

  it('finds a language by its own name and by its name in the language of the reader', () => {
    const options = languageOptions('de');
    expect(options).toHaveLength(SUPPORTED_LANGUAGES.length);
    expect(names(matchOptions(options, 'japan'))).toEqual(['日本語']);
    expect(names(matchOptions(options, 'türk'))).toEqual(['Türkçe']);
  });

  it('lists every country once', () => {
    const ids = german.map(({ value }) => value);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(230);
    expect(ids).toContain('DE');
  });
});

describe('a location and the languages', () => {
  it('puts the languages of the place first, then the one of the page, and loses none', () => {
    const order = languageOptions('en', 'BE').map(({ value }) => value);
    expect(order.slice(0, 4)).toEqual(['nl', 'fr', 'de', 'en']);
    expect(order).toHaveLength(SUPPORTED_LANGUAGES.length);
    expect(new Set(order)).toEqual(new Set(SUPPORTED_LANGUAGES));
    expect(languageOptions('en', null).map(({ value }) => value)).toEqual([...SUPPORTED_LANGUAGES]);
  });

  it('offers a language of the place only where the page speaks none of them', () => {
    expect(languagesToOffer('PL', 'en')).toEqual(['pl']);
    expect(languagesToOffer('PL', 'pl')).toEqual([]);
    expect(languagesToOffer('BE', 'fr')).toEqual([]);
    expect(languagesToOffer(null, 'en')).toEqual([]);
  });

  it('shows the language first, and an offer changes nothing by itself', () => {
    const onLanguage = vi.fn();
    const html = renderToStaticMarkup(
      <PlaceFields
        lang="en"
        state={STATE}
        areaName={() => null}
        onPlace={() => {}}
        onCurrency={() => {}}
        onLanguage={onLanguage}
      />
    );
    expect([...html.matchAll(/data-field="(\w+)"/g)].map(([, name]) => name).slice(0, 2)).toEqual([
      'language',
      'location',
    ]);
    expect(html).toContain('Continue in Magyar');
    expect(onLanguage).not.toHaveBeenCalled();
  });
});

describe('the choice in the list', () => {
  it('finds the north of Cyprus as a place of its own, and Cyprus as before', () => {
    const { to } = createTranslator('en');
    const areas = to('pages.availability.areas') as Record<string, string>;
    const options = placeOptions('en', (area) => areas[area] ?? null);
    for (const name of ['northern cyprus', 'kktc', 'Girne', 'CY-north']) {
      expect(matchOptions(options, name)[0]?.value, name).toBe('CY-north');
    }
    expect(matchOptions(options, 'cyprus').map(({ value }) => value)).toEqual(['CY', 'CY-north']);
    expect(placeToStore('CY', { id: 'CY-north', country: 'CY' })).toBe('CY');
    expect(placeToStore('CY-north', { id: 'CY', country: 'CY' })).toBe('CY-north');
  });

  it('keeps the part of the country that is chosen again, and drops it for another one', () => {
    const quebec = { id: 'CA-quebec', country: 'CA' };
    expect(placeToStore('CA', quebec)).toBe('CA-quebec');
    expect(placeToStore('FR', quebec)).toBe('FR');
    expect(placeToStore('FR', { id: null, country: null })).toBe('FR');
  });

  it('counts also when it is the one that was guessed', () => {
    // No list compares the choice with what it shows: the store decides (place-store.test.ts).
    expect(read('components/place-menu/PlaceField.tsx')).not.toMatch(/option\.value !== value/);
  });
});

describe('the name of a location', () => {
  it('is the one of the country, with its part where one was chosen', () => {
    const area = (id: string) => ({ quebec: 'Québec' })[id] ?? null;
    expect(placeName('DE', 'de', area)).toBe('Deutschland');
    expect(placeName('CA-quebec', 'fr', area)).toBe('Canada: Québec');
    expect(placeName('CA-nowhere', 'fr', area)).toBe('Canada');
    expect(placeName(null, 'fr', area)).toBeNull();
  });
});

describe('the keyboard', () => {
  it('opens the list, moves in it without falling off, chooses and closes', () => {
    expect(keyAction('ArrowDown', { open: false, active: 3, count: 9 })).toEqual({ do: 'open' });
    expect(keyAction('Enter', { open: false, active: 3, count: 9 })).toEqual({ do: 'open' });
    expect(keyAction('ArrowDown', { open: true, active: 8, count: 9 })).toEqual({
      do: 'move',
      to: 0,
    });
    expect(keyAction('ArrowUp', { open: true, active: 0, count: 9 })).toEqual({
      do: 'move',
      to: 8,
    });
    expect(keyAction('PageDown', { open: true, active: 3, count: 9 })).toEqual({
      do: 'move',
      to: 8,
    });
    expect(keyAction('PageUp', { open: true, active: 3, count: 9 })).toEqual({ do: 'move', to: 0 });
    expect(keyAction('Enter', { open: true, active: 2, count: 9 })).toEqual({ do: 'choose' });
    expect(keyAction('Escape', { open: true, active: 2, count: 9 })).toEqual({ do: 'close' });
    expect(keyAction('Tab', { open: true, active: 2, count: 9 })).toEqual({ do: 'leave' });
  });

  it('leaves the other keys to the field and to the panel', () => {
    expect(keyAction('a', { open: true, active: 2, count: 9 })).toBeNull();
    expect(keyAction('Escape', { open: false, active: 2, count: 9 })).toBeNull();
    expect(keyAction('Tab', { open: false, active: 2, count: 9 })).toBeNull();
    expect(keyAction('ArrowDown', { open: true, active: -1, count: 0 })).toBeNull();
  });
});

describe('another language', () => {
  it('is the same page, with its query and place', () => {
    const at = (pathname: string, search = '', hash = '') =>
      languageHref('de', { pathname, search, hash });
    expect(at('/en/pricing/', '?ref=ANNA42&buyer=consumer', '#plans')).toBe(
      '/de/pricing?ref=ANNA42&buyer=consumer#plans'
    );
    expect(at('/en')).toBe('/de');
    expect(at('/')).toBe('/de');
  });
});

describe('one location for every page', () => {
  it('the header and the footer hold this menu and no menu for the language alone', () => {
    for (const path of ['components/nav/SiteNav.astro', 'layouts/BaseLayout.astro']) {
      expect(read(path)).toContain('<PlaceMenu');
      expect(read(path)).not.toContain('LanguageMenu');
    }
  });

  it('the pages that ask for a country read and set it', () => {
    for (const path of ['components/availability/live.ts', 'components/pricing/buyer.ts'])
      expect(read(path)).toMatch(/\.choosePlace\(/);
  });

  it('the region of the data reads it and never sets it', () => {
    for (const path of ['components/RegionPickerModal.tsx', 'components/region-picker/geo.ts'])
      expect(read(path)).not.toMatch(/choosePlace|chooseCurrency/);
  });
});

describe('what every page loads for the menu', () => {
  it('is the button: the lists, the search and the panel come when somebody reaches for it', () => {
    const menu = read('components/PlaceMenu.tsx');
    expect(menu).toContain("import('./place-menu/PlacePanel')");
    const fixed = [...menu.matchAll(/^import (?!type)[^;]*from '([^']+)'/gm)].map((m) => m[1]);
    expect(fixed).toContain('./place-menu/names');
    for (const name of ['PlacePanel', 'PlaceField', 'options', 'availability', 'open-lists'])
      expect(fixed.filter((path) => path.endsWith(`/${name}`))).toEqual([]);
    expect(read('components/place-menu/names.ts')).not.toMatch(/from '.*(?:options|availability)'/);
  });

  it('asks for the panel before the press, with a pointer and with a keyboard', () => {
    const menu = read('components/PlaceMenu.tsx');
    expect(menu).toContain('onPointerEnter={reachForPanel}');
    expect(menu).toContain('onFocus={reachForPanel}');
  });
});
