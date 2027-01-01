/** Where a visitor is sent on: each answer of a country with its button, and the application of a reseller. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  RESELLER_FIELDS,
  RESELLER_NOTICE,
  RESELLER_NOTICE_VERSION,
} from '@rediacc/shared/legal/reseller-application';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { resellerFormOn, resellerHref } from '../../config/reseller-switch';
import en from '../../i18n/translations/en.json';
import {
  type AvailabilityRow,
  availabilityByRegion,
  REGION_COUNTRIES,
  type State,
  viewOf,
} from '../../utils/availability';
import { AVAILABILITY } from '../../utils/availability-data';
import { resellersIn } from '../availability/resellers';
import {
  answerOf,
  type Region,
  type Resellers,
  regionTree,
  toHtml,
  type Words,
} from '../availability/view';
import Footer from '../Footer';
import { notSoldAt, notSoldIn } from '../pricing/not-sold';
import { refusalMessage } from '../pricing/quote-request';
import ResellerApplication from '../ResellerApplication';
import { applicantPlace, countryToFill } from '../reseller/applicant-place';
import {
  bodyOf,
  type Draft,
  EMPTY_DRAFT,
  LANGUAGE_OPTIONS,
  problemsOf,
  type ResellerWords,
  sendApplication,
} from '../reseller/application';
import { noticeFor } from '../reseller/DataNotice';
import ResellerForm from '../reseller/ResellerForm';

const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8');

const everyOther = AVAILABILITY.countries.find((row) => row.country === '*')!;
const rowOf = (
  country: string,
  companies: State,
  partners: State = 'not_yet'
): AvailabilityRow => ({
  ...{ ...everyOther, country, companies, privatePeople: 'not_yet', partners },
  reasons: { free: [], companies: ['no_way_to_pay'], privatePeople: ['no_way_to_pay'] },
});
const rows = [
  everyOther,
  rowOf('AF', 'reseller'),
  rowOf('NE', 'not_yet'),
  rowOf('RU', 'closed', 'closed'),
  rowOf('IQ', 'check'),
];

const texts = en.pages.availability;
const regions: Region[] = availabilityByRegion('en', (area) => area, rows).map((region) => ({
  ...region,
  name: region.id,
}));
const words = (reseller?: string): Words => ({
  ...texts,
  lang: 'en',
  hrefs: {
    ...{ free: '/en/get-started', order: '/en/pricing', request: '/en/pricing' },
    ...{ offer: '/en/contact', partner: '/en/partners', reseller },
  },
  ...{ empty: '', here: '', count: '{count}', countAll: '{count}' },
  ...{ mail: 'mail@example.com', mailSubject: '{country}, {line}' },
});
const ON = words('/en/partners?country={country}#partner-application');
const cardsOf = (country: string, resellers: Resellers, say = ON) =>
  answerOf(viewOf(rows, country), country, say, regions, resellers).cards.map(toHtml);

/** A stand-in of the whole file: a group of tests that takes away its own leaves this one in place. */
const OF_THE_FILE = '__OF_THE_FILE__';
beforeAll(() => {
  vi.stubGlobal(OF_THE_FILE, true);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the page on availability', () => {
  it('invites to apply where a country is open for resellers and has none, with the country filled in', () => {
    const [, companies, privatePeople, partners] = cardsOf('AF', []);
    expect(partners).toContain('href="/en/partners?country=AF#partner-application"');
    expect(partners).toContain(texts.invitation.action);
    expect(partners).toContain(texts.invitation.state);
    expect(companies).toContain(texts.notes.resellerNone);
    expect(companies).toContain('mailto:');
    for (const card of [companies, privatePeople])
      expect(card).not.toContain('#partner-application');
  });

  it('names the resellers of the country instead, and links only a real website', () => {
    const [, companies, , partners] = cardsOf('AF', [
      { name: 'Kabul <IT>', website: 'https://kabul.example' },
      { name: 'Herat Hosting', website: 'javascript:alert(1)' },
    ]);
    expect(companies).toContain('Kabul &lt;IT&gt;');
    expect(companies).toContain('href="https://kabul.example/"');
    expect(companies).toContain('Herat Hosting');
    expect(companies).not.toMatch(/javascript:|mailto:/);
    expect(partners).toContain(texts.invitation.taken);
    expect(partners).not.toContain('#partner-application');
  });

  it('promises no purchase in the headline while nobody sells there', () => {
    const headline = (resellers: Resellers) =>
      answerOf(viewOf(rows, 'AF'), 'AF', ON, regions, resellers).headline;
    expect(headline([])).toBe(texts.headlines.free);
    expect(headline([{ name: 'A', website: null }])).toBe(texts.headlines.reseller);
  });

  it('says nothing about resellers before the directory answered, and invites also when it did not', () => {
    const waiting = cardsOf('AF', null).join('');
    expect(waiting).not.toContain('#partner-application');
    expect(waiting).not.toContain(texts.notes.resellerNone);
    const failed = cardsOf('AF', 'failed').join('');
    expect(failed).toContain('#partner-application');
    expect(failed).not.toContain(texts.notes.resellerNone);
  });

  it('shows the free plan and no invitation in a country that says "not yet", whatever the directory says', () => {
    for (const resellers of [null, 'failed', []] as const) {
      const cards = cardsOf('NE', resellers);
      expect(cards[0]).toContain(texts.actions.free);
      expect(cards.join('')).not.toMatch(/partner-application|By application/);
    }
  });

  it('keeps the answers of today without the form', () => {
    const cards = cardsOf('AF', [], words()).join('');
    expect(cards).not.toMatch(/partner-application|By application/);
    expect(cards).toContain(texts.actions.interestPartner);
  });

  it('says the same in the list as in the answer', () => {
    const asia = regions.find((region) => region.id === 'asia')!;
    const list = (say: Words) => regionTree(asia, say, false).map(toHtml).join('');
    expect(list(ON)).toContain(texts.invitation.state);
    expect(list(words())).not.toContain(texts.invitation.state);
  });
});

describe('the resellers of a country', () => {
  it('come from the public directory, which holds only those that agreed to be listed', async () => {
    const asked: string[] = [];
    const answer = (body: unknown, ok = true) =>
      ((url: string) => {
        asked.push(url);
        return Promise.resolve({ ok, json: () => Promise.resolve(body) });
      }) as unknown as typeof fetch;
    const partners = [{ id: '1', name: 'A', website: null, tier: 'gold' }];
    expect(await resellersIn('https://x.test', 'AF', answer({ partners }))).toEqual([
      { name: 'A', website: null },
    ]);
    expect(asked[0]).toBe(
      'https://x.test/account/api/v1/partners/directory?country=AF&service=resale'
    );
    expect(await resellersIn('https://x.test', 'AF', answer({}, false))).toBe('failed');
    expect(await resellersIn('https://x.test', 'AF', answer({ error: 'x' }))).toBe('failed');
  });
});

describe('the price page', () => {
  it('knows where a company cannot buy from us', () => {
    expect(notSoldIn(rows, { country: 'AF', area: null })).toBe('reseller');
    expect(notSoldIn(rows, { country: 'NE', area: null })).toBe('not_yet');
    expect(notSoldIn(rows, { country: 'RU', area: null })).toBe('closed');
    expect(notSoldIn(rows, { country: 'US', area: null })).toBeNull();
    // A check or an offer is a way to buy.
    expect(notSoldIn(rows, { country: 'IQ', area: null })).toBeNull();
    expect(notSoldIn(rows, { country: null, area: null })).toBeNull();
  });

  it('asks where a company can buy also while every price list is off, and once', async () => {
    let asked = 0;
    const today = () => {
      asked += 1;
      return Promise.resolve({ countries: AVAILABILITY.countries });
    };
    const at = (country: string | null, area: string | null = null) => ({ country, area });
    expect(await notSoldAt(at('CY', 'north'), 'business', today)).toBe('not_yet');
    expect(await notSoldAt(at('KE'), 'business', today)).toBe('not_yet');
    expect(await notSoldAt(at('RU'), 'business', today)).toBe('closed');
    expect(await notSoldAt(at('CY'), 'business', today)).toBeNull();
    expect(asked).toBe(4);
    expect(await notSoldAt(at('CY', 'north'), 'consumer', today)).toBeNull();
    expect(await notSoldAt(at(null), 'business', today)).toBeNull();
    expect(asked).toBe(4);
    expect(await notSoldAt(at('RU'), 'business', () => Promise.resolve(null))).toBeNull();
    expect(read('components/pricing/not-sold.ts')).not.toContain('open-lists');
  });

  it('has words for every state, and none of them says "buy now"', () => {
    const { notSold } = en.pages.pricing;
    expect(Object.keys(notSold).sort((a, b) => a.localeCompare(b))).toEqual([
      'button',
      'closed',
      'not_yet',
      'reseller',
    ]);
    expect(notSold.button).not.toMatch(/buy|order/i);
  });

  it('says "not yet" for each code of the server that means it', () => {
    const labels = {
      ...{ quoteError: 'general', quoteCountryClosed: 'closed', quoteCountryNotYet: 'not yet' },
      ...{ quoteByReseller: 'reseller', quoteYearlyOnly: 'year' },
      quoteTextChanged: 'text',
    };
    expect(refusalMessage('COUNTRY_NOT_YET', labels)).toBe('not yet');
    expect(refusalMessage('COUNTRY_NO_PAYMENT', labels)).toBe('not yet');
  });
});

describe('the switch of the build', () => {
  // Set and put back by hand: vitest can only take away all stand-ins of the file at once.
  const before = Object.getOwnPropertyDescriptor(globalThis, '__APP_VERSION__');
  beforeAll(() => {
    Object.defineProperty(globalThis, '__APP_VERSION__', {
      value: '0.0.0-test',
      configurable: true,
    });
  });
  afterAll(() => {
    Reflect.deleteProperty(globalThis, '__APP_VERSION__');
    if (before) Object.defineProperty(globalThis, '__APP_VERSION__', before);
  });
  const footer = () =>
    renderToStaticMarkup(<Footer lang="en" newsletter={null} placeMenu={null} />);

  it('is off unless the build says otherwise, and then the footer has no link', () => {
    expect(resellerFormOn(undefined)).toBe(false);
    expect(resellerFormOn('true')).toBe(true);
    vi.stubEnv('PUBLIC_RESELLER_FORM_ENABLED', '');
    expect(footer()).not.toContain('partner-application');
    vi.stubEnv('PUBLIC_RESELLER_FORM_ENABLED', 'true');
    expect(footer()).toContain('href="/en/partners#partner-application"');
  });

  it('writes the country into the link', () => {
    expect(resellerHref('de')).toBe('/de/partners#partner-application');
    expect(resellerHref('de', 'AF')).toBe('/de/partners?country=AF#partner-application');
  });

  it('keeps the form of today on the partner page while it is off', () => {
    const page = read('pages/[lang]/partners.astro');
    expect(page).toContain('<PartnerApplicationForm lang={lang} client:load />');
    expect(page).toContain('resellerFormOn()');
  });
});

it('the switch of the build leaves the other stand-ins of the file in place, and none of its own', () => {
  expect(globalThis).toHaveProperty(OF_THE_FILE, true);
  expect(globalThis).not.toHaveProperty('__APP_VERSION__');
});

const said = en.pages.partners.reseller;
const old = en.pages.partners.form.errors;
const formWords: ResellerWords = {
  ...said,
  areas: en.pages.availability.areas,
  form: {
    ...said.form,
    ...{ company: '', website: '', email: '', sending: '', generic: old.generic },
    ...{ captcha: '', captchaUnavailable: '', captchaRetry: '' },
  },
};
const draft: Draft = {
  ...EMPTY_DRAFT,
  ...{ company: ' Kabul IT ', contactName: 'Zahra', email: 'z@kabul.example', country: 'AF' },
  ...{ companyCountry: 'AF', sells: 'Hosting', customers: 'Hotels', languages: ['fa'] },
  payWay: 'transfer',
};
const NO_PROBLEM = {};
const byText = (a: string, b: string) => a.localeCompare(b);

describe('the application', () => {
  it('is fetched when somebody opens it, and not with the page', () => {
    const opener = read('components/ResellerApplication.tsx');
    expect(opener).toContain("import('./reseller/ResellerForm')");
    expect(opener).not.toMatch(/^import (?!type)[^;]*(ResellerForm|turnstile)/m);
    const html = renderToStaticMarkup(
      <ResellerApplication lang="en" words={formWords} mail="mail@example.com" />
    );
    expect(html).toContain(said.open);
    expect(html).not.toMatch(/<form|<input/);
  });

  it('shows the text about the data in the version that it sends', () => {
    const html = (lang: 'en' | 'de') =>
      renderToStaticMarkup(
        <ResellerForm lang={lang} words={formWords} mail="mail@example.com" country="AF" />
      );
    // Every part of the text whose version is sent stands in the form: a part left out would make the version untrue.
    const parts = Object.values(RESELLER_NOTICE.de);
    expect(parts).toHaveLength(12);
    const shown = html('de');
    for (const part of parts) expect(shown).toContain(renderToStaticMarkup(part));
    expect(RESELLER_NOTICE_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}/);
    expect(html('de')).not.toContain('lang="en" dir="ltr"');
    // A language without a text of its own shows the English one, and says so to a screen reader.
    expect(noticeFor('tlh')).toEqual({
      notice: RESELLER_NOTICE.en,
      attrs: { lang: 'en', dir: 'ltr' },
    });
    expect(bodyOf(draft, { lang: 'ar' }).privacyVersion).toBe(RESELLER_NOTICE_VERSION);
    // The right to object stands apart and unfolded (GDPR, Article 21(4)).
    const folded = /<details[\s\S]*<\/details>/.exec(html('de'))![0];
    expect(folded).not.toContain(RESELLER_NOTICE.de.objectTitle);
  });

  it('starts with the country of the link, for the sale and for the company', () => {
    const html = renderToStaticMarkup(
      <ResellerForm lang="en" words={formWords} mail="mail@example.com" country="AF" />
    );
    expect(html.match(/<option value="AF" selected="">/g)).toHaveLength(2);
  });

  it('has the north of Cyprus as a country of its own, which says "not yet"', () => {
    const html = renderToStaticMarkup(
      <ResellerForm lang="en" words={formWords} mail="mail@example.com" country="CY-north" />
    );
    expect(html.match(/<option value="CY-north" selected="">Cyprus: [^<]*[Nn]orth/g)).toHaveLength(
      2
    );
    expect(html).not.toContain('<option value="CY" selected');
    expect(applicantPlace(AVAILABILITY.countries, 'CY-north')).toBe('not_yet');
    expect(applicantPlace(AVAILABILITY.countries, 'CY')).toBe('open');
    expect(bodyOf({ ...draft, country: 'CY-north' }, { lang: 'en' }).country).toBe('CY-north');
  });

  it('takes the country from the link or the location, with a part that is a place of its own', () => {
    expect(countryToFill('?country=cy-North', null)).toBe('CY-north');
    expect(countryToFill('?country=CA-quebec', null)).toBe('CA');
    expect(countryToFill('', { id: 'CY-north', country: 'CY' })).toBe('CY-north');
    expect(countryToFill('', { id: 'CA-quebec', country: 'CA' })).toBe('CA');
    expect(countryToFill('', null)).toBeUndefined();
  });

  it('without JavaScript shows a way to write to us and no button that does nothing', () => {
    const page = read('pages/[lang]/partners.astro');
    const [noScript] = /<noscript>[\s\S]*?<\/noscript>/.exec(page)!;
    expect(noScript).toContain('.reseller-opener');
    expect(noScript).toContain('mailto:');
  });

  it('says which field needs something', () => {
    expect(problemsOf(draft, rows)).toEqual(NO_PROBLEM);
    const all = problemsOf(EMPTY_DRAFT, rows);
    expect(Object.keys(all).sort(byText)).toEqual(
      ['company', 'companyCountry', 'contactName', 'country', 'customers', 'email'].concat([
        ...['languages', 'payWay', 'sells'],
      ])
    );
    expect(new Set(Object.values(all))).toEqual(new Set(['required']));
    expect(problemsOf({ ...draft, email: 'zahra' }, rows)).toEqual({ email: 'email' });
    expect(problemsOf({ ...draft, website: 'kabul' }, rows)).toEqual({ website: 'website' });
    expect(problemsOf({ ...draft, website: 'kabul.example' }, rows)).toEqual(NO_PROBLEM);
    expect(problemsOf({ ...draft, company: 'https://x.example' }, rows)).toEqual({
      company: 'name',
    });
  });

  it('refuses a closed country at once, also as the seat of the company, and never on a guess', () => {
    expect(applicantPlace(rows, 'RU')).toBe('closed');
    expect(applicantPlace(rows, 'IQ')).toBe('closed');
    expect(applicantPlace(rows, 'NE')).toBe('not_yet');
    expect(applicantPlace(rows, 'AF')).toBe('open');
    expect(applicantPlace(null, 'RU')).toBe('open');
    expect(problemsOf({ ...draft, companyCountry: 'RU' }, rows)).toEqual({
      companyCountry: 'closed',
    });
    // A country that says "not yet" waits for a person.
    expect(problemsOf({ ...draft, country: 'NE' }, rows)).toEqual(NO_PROBLEM);
    expect(said.form.notYet).toContain('cannot promise');
  });

  it('sends what the server reads, and nothing that was left empty', () => {
    expect(
      bodyOf({ ...draft, website: 'kabul.example' }, { lang: 'en', token: 't', honeypot: '' })
    ).toEqual({
      ...{ company: 'Kabul IT', contactName: 'Zahra', email: 'z@kabul.example' },
      ...{ country: 'AF', companyCountry: 'AF', website: 'https://kabul.example' },
      ...{ sells: 'Hosting', customers: 'Hotels', languages: ['fa'], payWay: 'transfer' },
      ...{ lang: 'en', privacyVersion: RESELLER_NOTICE_VERSION, turnstileToken: 't' },
    });
  });

  it('answers each refusal in its own words, never with the text of the server', async () => {
    const send = (status: number, body: unknown = {}) =>
      sendApplication(draft, { lang: 'en' }, (async () => ({
        ok: status < 300,
        status,
        json: async () => body,
      })) as unknown as typeof fetch);
    expect(await send(200)).toBeNull();
    expect(await send(409, { code: 'RESELLER_COUNTRY_CLOSED' })).toBe('closed');
    expect(await send(404)).toBe('off');
    expect(await send(429)).toBe('tooMany');
    expect(await send(400, { error: 'Validation error', details: [] })).toBe('check');
    expect(await send(403)).toBe('captcha');
    expect(await send(500, { error: 'secret' })).toBe('generic');
    const offline = (() => Promise.reject(new TypeError('offline'))) as unknown as typeof fetch;
    expect(await sendApplication(draft, { lang: 'en' }, offline)).toBe('generic');
  });

  it('knows only languages and countries that the server takes', () => {
    const account = (file: string) => read(`../../../private/account/src/${file}`);
    const source = account('pricing/country-codes.ts') + account('types/reseller-application.ts');
    for (const code of Object.values(REGION_COUNTRIES).flat()) expect(source).toContain(code);
    expect(LANGUAGE_OPTIONS.length).toBeGreaterThan(100);
    for (const tag of LANGUAGE_OPTIONS) expect(tag).toMatch(/^[a-z]{2,5}(-[A-Z][a-z]{3})?$/);
    expect(RESELLER_FIELDS.languages).toBe(10);
  });

  it('reads from right to left as well: no left or right in its style', () => {
    expect(read('styles/reseller-form.css')).not.toMatch(/\b(left|right)\b\s*:|-(left|right):/);
  });
});
