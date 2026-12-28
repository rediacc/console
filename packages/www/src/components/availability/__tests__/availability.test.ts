import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SITE_LOCALES } from '@rediacc/locales';
import { EU_COUNTRIES } from '@rediacc/shared/subscription/eu-vat';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../i18n/translations/en.json';
import {
  type AvailabilityRow,
  availabilityByRegion,
  type CountryView,
  closedCountries,
  LINES,
  MAX_REASONS,
  REASONS,
  REGION_COUNTRIES,
  STATES,
  showsStateOnly,
  viewOf,
} from '../../../utils/availability';
import { AVAILABILITY } from '../../../utils/availability-data';
import {
  countryFromSearch,
  fetchAvailability,
  liveViews,
  regionsOf,
  searchWithCountry,
} from '../live';
import {
  actionOf,
  answerOf,
  answersOf,
  countOpen,
  countPartners,
  groupsOf,
  headlineOf,
  mainLine,
  type Region,
  regionTree,
  toHtml,
  type Words,
} from '../view';

// .astro files cannot be imported under this vitest config, so the pages are read as source.
const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), 'utf8');
const byText = (a: string, b: string) => a.localeCompare(b);
const { countries: rows } = AVAILABILITY;
const board = availabilityByRegion('en', (area) => area, rows);
const views = board.flatMap((region) => region.countries);
const view = (id: string) => views.find((v) => v.id === id)!;
const has = (id: string) => (group: CountryView[]) => group.some((v) => v.id === id);
const partsOf = (country: string) => (group: CountryView[]) =>
  group.every((v) => v.country === country && v.area !== '');
const reasonsOf = (v: CountryView) => [...new Set(Object.values(v.why).flat())];

const regions: Region[] = board.map((region) => ({ ...region, name: region.id }));

/** The texts as AvailabilityBoard.astro hands them over, in English. */
const words: Words = (() => {
  const texts = en.pages.availability;
  return {
    ...texts,
    lang: 'en',
    notes: {
      ...texts.notes,
      partnersNotYet: texts.notes.partnersNotYet.replace('{{count}}', '{count}'),
    },
    hrefs: {
      free: '/en/get-started',
      order: '/en/pricing',
      request: '/en/pricing',
      offer: '/en/contact',
      partner: '/en/partners',
    },
    empty: texts.list.title,
    here: texts.choice.label,
    count: '{count} of {total}',
    countAll: 'In {count} of {total} countries',
    mail: 'mail@example.com',
    mailSubject: texts.mailSubject
      .replace('{{country}}', '{country}')
      .replace('{{line}}', '{line}'),
  };
})();
const cards = (id: string) =>
  answerOf(view(id), view(id).name, words, regions).cards.map(toHtml).join('');

// Codes that name no place with people of its own, or that are old or belong to a group.
const NO_COUNTRY =
  'AC AN AQ BU BV CP CQ CS DD DG DY EU EZ FQ FX HM HV JT MI NH NQ NT PC PU PZ QO RH SU TA TF TP UK UM UN VD WK XA XB YD YU ZR ZZ'.split(
    ' '
  );

describe('the countries', () => {
  it('are all there, each once', () => {
    const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
    const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
    const pairs = Array.from(
      { length: 676 },
      (_, i) => letters[Math.trunc(i / 26)] + letters[i % 26]
    );
    const all = pairs.filter((code) => names.of(code) && !NO_COUNTRY.includes(code));
    // South Georgia has no people of its own; it stands in no list of the data either.
    expect(Object.values(REGION_COUNTRIES).flat().sort(byText)).toEqual(
      all.filter((code) => code !== 'GS').sort(byText)
    );
  });

  it('show every row of the data', () => {
    const ids = views.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const row of rows.filter((r) => r.country !== '*')) {
      expect(ids).toContain(row.area ? `${row.country}-${row.area}` : row.country);
    }
  });

  it('say what their row says, and a country without a row what the row for all others says', () => {
    for (const v of views) {
      const own = rows.find((r) => r.country === v.country && r.area === v.area);
      const row = own ?? rows.find((r) => r.country === '*')!;
      expect([v.states.free, v.states.companies, v.states.privatePeople], v.id).toEqual([
        row.free,
        row.companies,
        row.privatePeople,
      ]);
    }
  });

  it('put a part after its country', () => {
    const ids = board.find((r) => r.id === 'northAmerica')!.countries.map((v) => v.id);
    expect(ids[ids.indexOf('CA') + 1]).toMatch(/^CA-/);
  });
});

describe('the reasons', () => {
  it('use codes this page has words for', () => {
    const codes = new Set(rows.flatMap((r) => Object.values(r.reasons).flat()));
    for (const code of codes) expect([...REASONS, 'none']).toContain(code);
  });

  it('are at most three, and come from the row', () => {
    for (const v of views) {
      expect(reasonsOf(v).length, v.id).toBeLessThanOrEqual(MAX_REASONS);
      const find = (code: string) => rows.find((r) => r.country === code && r.area === v.area);
      const codes = Object.values((find(v.country) ?? find('*'))!.reasons).flat();
      const shown = reasonsOf(v).map((reason) => reason.replace(/_open$/, ''));
      expect(codes, v.id).toEqual(expect.arrayContaining(shown));
    }
  });

  it('are never there for the places that show their state only, whatever the data says', () => {
    const only = views.filter(showsStateOnly);
    expect(only.map((v) => v.id)).toEqual(expect.arrayContaining(['IR', 'SY', 'CU', 'UA-crimea']));
    for (const v of only) expect(reasonsOf(v), v.id).toEqual([]);
    const row = rows.find((r) => r.country === 'IR')!;
    const wrong: AvailabilityRow = {
      ...row,
      reasons: { free: ['eu_law'], companies: ['eu_law'], privatePeople: ['tax_registration'] },
    };
    expect(reasonsOf(viewOf([wrong], 'IR'))).toEqual([]);
  });

  it('name EU law at three countries only', () => {
    expect(
      views
        .filter((v) => reasonsOf(v).includes('eu_law'))
        .map((v) => v.id)
        .sort(byText)
    ).toEqual(['BY', 'KP', 'RU']);
  });

  it('say "we agree on the price first" only where companies buy by offer', () => {
    const byOffer = rows.find((r) => r.companies === 'offer')!;
    const heldBack = { free: [], companies: ['tax_held_back'], privatePeople: [] };
    for (const companies of STATES) {
      const row = { ...byOffer, companies, reasons: heldBack };
      expect(viewOf([row], row.country).why.companies, companies).toEqual([
        companies === 'offer' ? 'tax_held_back' : 'tax_held_back_open',
      ]);
    }
  });
});

describe('partners', () => {
  it('are open in the 27 member states and nowhere else', () => {
    expect(EU_COUNTRIES).toHaveLength(27);
    const open = views.filter((v) => v.states.partners === 'open').map((v) => v.id);
    expect(open.sort(byText)).toEqual([...EU_COUNTRIES].sort(byText));
  });

  it('are not invited where nothing is sold', () => {
    for (const code of closedCountries(rows)) {
      expect(view(code).states.partners).toBe('closed');
      expect(cards(code)).not.toMatch(/mailto:|\/pricing|\/contact/);
    }
  });
});

describe('the next steps', () => {
  it('offer an order only where one is open, and the free plan only where it is', () => {
    for (const v of views) {
      for (const line of ['companies', 'privatePeople'] as const) {
        expect(actionOf(line, v.states[line]) === 'order', v.id).toBe(v.states[line] === 'open');
      }
      expect(actionOf('free', v.states.free) === 'free', v.id).toBe(v.states.free !== 'closed');
    }
  });

  it('have one green button at most: buying before the free plan, and never working with us', () => {
    for (const v of views) {
      const main = mainLine(v.states);
      const buttons = cards(v.id).match(/btn--primary/g) ?? [];
      expect(buttons, v.id).toHaveLength(main ? 1 : 0);
      if (v.states.companies === 'open') expect(main, v.id).toBe('companies');
    }
    expect(mainLine(view('IR').states)).toBe('free');
  });

  it('sell nothing where a reseller does: the green button is the free plan, and the reason is said', () => {
    const afghanistan = rows.find((r) => r.country === '*')!;
    const row: AvailabilityRow = {
      ...{ ...afghanistan, country: 'AF', companies: 'reseller', privatePeople: 'not_yet' },
      reasons: { free: [], companies: ['no_way_to_pay'], privatePeople: ['no_way_to_pay'] },
    };
    const one = viewOf([row], 'AF');
    expect(headlineOf(one.states)).toBe('reseller');
    expect(mainLine(one.states)).toBe('free');
    const [, companies, privatePeople] = answerOf(one, 'Afghanistan', words, regions).cards.map(
      toHtml
    );
    expect(companies).toContain(words.states.reseller);
    expect(companies).toContain(words.reasons.no_way_to_pay);
    expect(companies).not.toMatch(/btn|pricing/);
    expect(privatePeople).toContain(words.states.not_yet);
    expect(privatePeople).not.toContain(words.states.reseller);
    expect(countOpen([one], 'companies').count).toBe(0);
  });

  it('name the country and the line in the mail', () => {
    expect(decodeURIComponent(cards('TR'))).toContain(
      'subject=Interest in Rediacc: Türkiye, Work with us as a partner'
    );
  });
});

describe('the answer', () => {
  it('is one sentence that fits the states', () => {
    const said = Object.fromEntries(
      ['DE', 'CH', 'GB', 'KR', 'CG', 'UA-donetsk', 'ZA', 'IR', 'RU'].map((id) => [
        id,
        headlineOf(view(id).states),
      ])
    );
    expect(said).toEqual({
      DE: 'all',
      CH: 'both',
      GB: 'companies',
      KR: 'mixed',
      CG: 'request',
      'UA-donetsk': 'check',
      ZA: 'offer',
      IR: 'free',
      RU: 'none',
    });
  });

  it('invents no state before a choice and says in how many countries each line is possible', () => {
    const { headline, cards: blank } = answerOf(null, '', words, regions);
    expect(headline).toBe('All countries');
    const html = blank.map(toHtml).join('');
    expect(html).not.toMatch(/av-state|href="[^#]/);
    const total = views.filter((v) => v.area === '').length;
    expect(html).toContain(`In 27 of ${total} countries`);
    expect(html.match(new RegExp(`In \\d+ of ${total} countries`, 'g'))).toHaveLength(4);
  });

  const PAIRS = STATES.flatMap((companies) =>
    STATES.map((privatePeople) => ({ companies, privatePeople }))
  );
  it.each(PAIRS)('says no more than the cards for $companies/$privatePeople', (pair) => {
    const key = headlineOf({ ...view('GB').states, ...pair });
    expect(words.headlines[key]).toBeTruthy();
    // What each sentence claims about companies and about private people.
    const claims: Record<string, [string, string?]> = {
      all: ['open', 'open'],
      both: ['open', 'open'],
      mixed: ['open', 'order_request'],
      companies: ['open'],
      request: ['order_request', 'order_request'],
      companiesRequest: ['order_request'],
      check: ['check'],
      offer: ['offer'],
      reseller: ['reseller'],
    };
    const [companies, privatePeople] = claims[key] ?? [];
    expect(companies ?? pair.companies).toBe(pair.companies);
    expect(privatePeople ?? pair.privatePeople).toBe(pair.privatePeople);
    // Where companies can order, the sentence says so.
    const silent = ['work_only', 'not_yet', 'closed'].includes(pair.companies);
    expect(companies === undefined).toBe(silent);
  });

  it('puts no sentence beside the state of the occupied areas that could be read as a reason', () => {
    const occupied = views.filter((v) => v.country === 'UA' && v.area !== '');
    expect(occupied.length).toBeGreaterThan(0);
    for (const v of occupied) expect(cards(v.id), v.id).not.toContain('Partners can join');
    expect(cards('UA')).toContain('Partners can join');
  });

  it('says why partners cannot join yet, and nothing where the line is closed', () => {
    expect(cards('TR')).toContain('Partners can join in 27 EU countries today.');
    expect(cards('IR')).not.toContain('Partners can join');
  });

  it('shows every "not available" as the same card without a reason', () => {
    const closed = (id: string) => cards(id).split('<li').slice(2).join('<li');
    for (const v of views.filter((one) => one.states.companies === 'closed')) {
      const same = v.states.free === 'closed' ? 'KP' : 'IR';
      expect(closed(v.id), v.id).toBe(closed(same));
    }
    expect(closed('IR')).toBe(closed('RU'));
    expect(closed('IR')).not.toMatch(/av-notes|title=/);
  });

  it('says a reason for everything once, under the sentence', () => {
    expect(answerOf(view('RU'), 'Russia', words, regions).reason).toBe(words.reasons.eu_law);
    expect(cards('RU')).not.toContain(words.reasons.eu_law);
  });
});

describe('the list', () => {
  it('holds every country once, with its states in words and its reasons', () => {
    for (const region of regions) {
      const html = regionTree(region, words, true).map(toHtml).join('');
      const ids = [...html.matchAll(/data-country="([^"]+)"/g)].map((match) => match[1]);
      expect(ids.sort(byText)).toEqual(region.countries.map((v) => v.id).sort(byText));
      for (const v of region.countries) {
        for (const reason of reasonsOf(v)) expect(html, v.id).toContain(words.reasons[reason]);
        expect(html).toContain(words.states[v.states.companies]);
      }
    }
  });

  it('says four answers once for all countries that have them, and one label once', () => {
    const isWhole = (v: CountryView) => v.area === '';
    for (const region of regions) {
      const answers = answersOf(region.countries);
      expect(answers.flat(2)).toHaveLength(region.countries.length);
      const own = answers.filter(([group]) => group.some(isWhole));
      const keys = own.map(([[v]]) => JSON.stringify(v.states));
      expect(new Set(keys).size, region.id).toBe(keys.length);
      for (const item of regionTree(region, words, true).map(toHtml).join('').split('av-reasons')) {
        const labels = item.split('</ul>')[0].match(/<b>[^<]*<\/b>/g) ?? [];
        expect(new Set(labels).size, region.id).toBe(labels.length);
      }
    }
  });

  it('writes the country of its parts once for the eye and with every part for a screen reader', () => {
    const html = regionTree(regions[2], words, true).map(toHtml).join('');
    expect(html).toContain('<li aria-hidden="true">Canada:</li>');
    expect(html).toContain('<span class="sr-only">Canada: </span>quebec</a>');
  });

  it('is plain text in the build, because a link would only load the page again', () => {
    const html = regionTree(regions[2], words, false).map(toHtml).join('');
    expect(html).not.toContain('<a ');
    expect(html).toContain('data-country="US"');
  });

  it('puts the parts of a country behind it, and the most open answer first', () => {
    for (const id of ['europe', 'northAmerica'] as const) {
      const groups = groupsOf(regions.find((region) => region.id === id)!.countries);
      const parent = id === 'europe' ? 'UA' : 'CA';
      const at = groups.findIndex(has(parent));
      const parts = groups.filter(partsOf(parent)).map((group) => groups.indexOf(group));
      expect(parts.length).toBeGreaterThan(0);
      expect(parts).toEqual(parts.map((_, index) => at + 1 + index));
    }
    expect(
      groupsOf(regions[1].countries)
        .at(-1)!
        .map((v) => v.id)
    ).toEqual(['BY', 'RU']);
  });

  it('counts countries and not their parts', () => {
    const america = regions.find((region) => region.id === 'northAmerica')!.countries;
    expect(countOpen(america, 'companies')).toEqual({ count: 5, total: 5 });
    expect(countPartners(regions)).toBe(27);
  });

  it('writes no name as markup', () => {
    expect(toHtml({ tag: 'a', attrs: { href: '"<' }, children: ['<b>&'] })).toBe(
      '<a href="&quot;&lt;">&lt;b&gt;&amp;</a>'
    );
  });
});

describe('the words', () => {
  type Texts = { [key: string]: string | Texts };
  const catalog = (lang: string) =>
    JSON.parse(read(`i18n/translations/${lang}.json`)).pages.availability as Texts;
  const flat = (node: Texts, path = ''): [string, string][] =>
    Object.entries(node).flatMap(([key, value]) =>
      typeof value === 'string' ? [[path + key, value]] : flat(value, `${path}${key}.`)
    ) as [string, string][];
  const english = flat(catalog('en'));

  it.each(SITE_LOCALES)('are complete in %s, with every state, reason, action and part', (lang) => {
    const texts = catalog(lang);
    expect(
      flat(texts)
        .map(([key]) => key)
        .sort(byText)
    ).toEqual(english.map(([key]) => key).sort(byText));
    for (const [key, text] of flat(texts)) {
      expect(text.trim(), key).not.toBe('');
      expect(text, key).not.toMatch(/[\u2013\u2014]/);
    }
    expect(Object.keys(texts.states).sort(byText)).toEqual([...STATES].sort(byText));
    for (const v of views) {
      for (const reason of reasonsOf(v)) expect(texts.reasons, v.id).toHaveProperty(reason);
      if (v.area) expect(texts.areas).toHaveProperty(v.area);
    }
    const variants = [...REASONS, 'tax_held_back_open'];
    expect(Object.keys(texts.reasons).sort(byText)).toEqual(variants.sort(byText));
  });

  it('promise no date and name no money, plan or size of the company', () => {
    for (const [key, text] of english) {
      expect(text, key).not.toMatch(
        /\b(soon|next (month|year)|coming|budget|afford|small|plan to|sanction|embargo|boycott)\b/i
      );
    }
  });
});

describe('the page', () => {
  const page = read('pages/[lang]/availability.astro');
  const html = read('components/availability/AvailabilityBoard.astro');
  const css = read('components/availability/availability.css');

  it('is built in every language', () => {
    expect(page).toContain('export const getStaticPaths = getLanguagePaths;');
  });

  it('has its list in the HTML, and shows the choice only with JavaScript', () => {
    expect(html).toContain('set:html={regionTree(region, words, false)');
    expect(css).toMatch(/\.av-live \{\n {2}display: none;/);
    expect(css).toMatch(/\.js-anim \.av-live \{\n {2}display: flex;/);
  });

  it('has one field, with a label, and reads out the short answer only', () => {
    expect(html.match(/<(select|input)/g)).toHaveLength(1);
    expect(html).toContain('<label for="av-country">');
    const live = html.slice(html.indexOf('aria-live="polite"'), html.indexOf('data-cards'));
    expect(live).toContain('data-headline');
    expect(html.match(/aria-live/g)).toHaveLength(1);
  });

  it('keeps the words the Terms point to', () => {
    expect(html).toContain('.asOf`');
    expect(html).toContain('.information`');
  });

  it('has a drawing for every state and line it names', () => {
    const icons = read('components/availability/AvailabilityIcons.astro');
    for (const name of [...STATES, 'free', 'companies', 'private', 'partners', 'down']) {
      expect(icons).toMatch(new RegExp(`^ {2}'?${name.replaceAll('_', '-')}'?:`, 'm'));
    }
  });

  it('stores nothing and brings no data file into the browser', () => {
    const live = read('components/availability/live.ts');
    expect(live).not.toMatch(/Storage|cookie/);
    expect(
      live + read('components/availability/view.ts') + read('utils/availability.ts')
    ).not.toMatch(/from '.*(\.json|availability-data)'/);
  });

  // Its first button only writes to us, as a setup expert, which no country limits; the program begins with the roles.
  it('names the open countries before the first way into the program on the careers page', () => {
    const source = read('pages/[lang]/work-with-us.astro');
    const line = source.indexOf('<PartnerCountries');
    expect(line).toBeGreaterThan(-1);
    expect(source.indexOf('href={careersHref(lang, role.id)}')).toBeGreaterThan(line);
    const before = source.slice(source.indexOf('<h1>'), line);
    expect(before).toMatch(/contact\?interest=partnership/);
    expect(before).not.toMatch(/careersHref|partnerJoinUrl/);
  });

  it.each([
    'pages/[lang]/partners.astro',
    'pages/[lang]/work-with-us/start-a-business/index.astro',
    'pages/[lang]/work-with-us/start-a-business/[country].astro',
    'components/careers/RoleListing.astro',
  ])('names the open countries before the first button of %s', (path) => {
    const source = read(path);
    const body = source.slice(source.indexOf('<h1>'));
    const line = body.indexOf('<PartnerCountries');
    expect(line).toBeGreaterThan(-1);
    expect(body.slice(0, line)).not.toMatch(/btn/);
  });
});

describe('in the browser', () => {
  it('reads and writes the country in the address and keeps the rest', () => {
    expect(countryFromSearch('?country=gb')).toBe('GB');
    expect(countryFromSearch('?country=ca-Quebec')).toBe('CA-quebec');
    expect(countryFromSearch('?country=%3Cb%3E')).toBeNull();
    expect(countryFromSearch('')).toBeNull();
    expect(searchWithCountry('?ref=A&country=DE', 'GB')).toBe('?ref=A&country=GB');
    expect(searchWithCountry('?country=DE', '')).toBe('');
  });

  const answer = (body: unknown, status = 200) =>
    vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

  it('takes the answer of today from the account server', async () => {
    const changed = {
      ...AVAILABILITY,
      updatedOn: '2027-01-05',
      countries: rows.map((r) =>
        r.country === 'GB'
          ? { ...r, privatePeople: 'open', reasons: { free: [], companies: [], privatePeople: [] } }
          : r
      ),
    };
    const fetchImpl = answer(changed);
    const data = await fetchAvailability('https://www.example.com', fetchImpl);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://www.example.com/account/api/v1/availability');
    expect(data?.updatedOn).toBe('2027-01-05');
    const [gb] = liveViews(data!, [{ country: 'GB', area: '' }])!;
    expect(gb.states.privatePeople).toBe('open');
    expect(reasonsOf(gb)).toEqual([]);

    // The groups, the numbers and the answer change together.
    const today = regionsOf(data!, regions)!;
    const [before, after] = [regions[1].countries, today[1].countries];
    const open = (list: Region['countries']) => countOpen(list, 'privatePeople').count;
    expect(open(after)).toBe(open(before) + 1);
    const groupOf = (list: Region['countries']) => groupsOf(list).find(has('GB'))!;
    expect(groupOf(before).map((v) => v.id)).toContain('IM');
    expect(groupOf(after).map((v) => v.id)).not.toContain('IM');
    expect(after.find((v) => v.id === 'GB')!.name).toBe('United Kingdom');
  });

  it('keeps the built page when the answer fails, has another shape or a state without a word', async () => {
    const origin = 'https://www.example.com';
    expect(await fetchAvailability(origin, answer({}, 503))).toBeNull();
    expect(await fetchAvailability(origin, answer({ ...AVAILABILITY, version: 2 }))).toBeNull();
    expect(await fetchAvailability(origin, answer({ version: 1, countries: [] }))).toBeNull();
    expect(
      await fetchAvailability(origin, () => Promise.reject(new TypeError('offline')))
    ).toBeNull();
    for (const updatedOn of ['2027-99-99', '5 January 2027']) {
      expect(await fetchAvailability(origin, answer({ ...AVAILABILITY, updatedOn }))).toBeNull();
    }
    const odd = { ...AVAILABILITY, countries: [{ ...rows[0], companies: 'maybe' }] };
    expect(liveViews(odd, [{ country: rows[0].country, area: rows[0].area }])).toBeNull();
    expect(regionsOf(odd, regions)).toBeNull();
  });

  it('shows a part without its own row as its country', () => {
    const [part] = liveViews({ ...AVAILABILITY, countries: rows.filter((r) => r.area === '') }, [
      { country: 'CA', area: 'quebec' },
    ])!;
    expect(part.states).toEqual(view('CA').states);
    expect(LINES.every((line) => part.states[line])).toBe(true);
  });
});
