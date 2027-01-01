/**
 * What the page /<lang>/availability shows, as a small tree: the answer for one country and the list of a region. The
 * build writes the trees as HTML (AvailabilityBoard.astro), the browser as nodes (live.ts), so both always say the same.
 */
import {
  type CountryView,
  LINES,
  type Line,
  type NamedView,
  type RegionId,
  STATES,
  type State,
  showsStateOnly,
} from '../../utils/availability';
import { safeUrl } from '../partners/safe-url';
import type { ResellerName } from './resellers';
import { type Branch, h, type Tree } from './tree';

export { type Tree, toHtml } from './tree';

const HEADLINES = [
  'all',
  'both',
  'mixed',
  'companies',
  'companiesRequest',
  'request',
  'check',
  'offer',
  'reseller',
  'free',
  'none',
] as const;
export type Headline = (typeof HEADLINES)[number];

/** What the visitor can do at one line of the answer. */
export type Action =
  'free' | 'order' | 'request' | 'offer' | 'partner' | 'interest' | 'interestPartner';

/** The listed resellers of the chosen country; null until the directory answered. */
export type Resellers = readonly ResellerName[] | 'failed' | null;

/** Every text the trees need, in the language of the page. */
export interface Words {
  lang: string;
  lines: Record<Line, string>;
  /** What each line is, in the cards before a choice. */
  about: Record<Line, string>;
  short: Record<Line, string>;
  states: Record<State, string>;
  headlines: Record<Headline, string>;
  notes: Record<
    | 'free'
    | 'order'
    | 'partner'
    | 'order_request'
    | 'same'
    | 'check'
    | 'offer'
    | 'reseller'
    | 'resellersHere'
    | 'resellerNone'
    | 'partnersNotYet',
    string
  >;
  actions: Record<Action, string>;
  hrefs: Record<Exclude<Action, 'interest' | 'interestPartner'>, string> & {
    /** The application with `{country}`; missing while the build has no form for it (config/reseller-switch.ts). */
    reseller?: string;
  };
  /** The line for partners in a country that is open for resellers. */
  invitation: Record<'state' | 'note' | 'taken' | 'action', string>;
  reasons: Record<string, string>;
  /** Heads the numbers that stand in the cards before a choice. */
  empty: string;
  /** Before the visitor's own country in the list. */
  here: string;
  /** With `{count}` and `{total}`, as `countAll`. */
  count: string;
  countAll: string;
  mail: string;
  /** With `{country}` and `{line}`. */
  mailSubject: string;
}

const icon = (name: string) =>
  h(
    'svg',
    { class: 'av-icon', 'aria-hidden': 'true' },
    h('use', { href: `#av-${name.replaceAll('_', '-')}` })
  );

const isOff = (state: State) => state === 'not_yet' || state === 'closed';
/** Nothing can be bought from us there. */
const isNotSold = (state: State) => isOff(state) || state === 'reseller';

const stateTree = (state: State, words: Words, text = words.states[state]) =>
  h(
    'span',
    { class: isOff(state) ? 'av-state av-state--off' : 'av-state' },
    icon(state),
    h('span', {}, text)
  );

/** A person opened the country for resellers. Where it says "not yet", nobody is invited. */
const takesResellers = ({ companies, partners }: CountryView['states'], { hrefs }: Words) =>
  companies === 'reseller' && partners === 'not_yet' && hrefs.reseller !== undefined;

const lineState = (states: CountryView['states'], line: Line, words: Words) =>
  line === 'partners' && takesResellers(states, words)
    ? stateTree('order_request', words, words.invitation.state)
    : stateTree(states[line], words);

/** One reason for everything is said once and not at each line. */
function reasonForAll({ states, why }: Pick<CountryView, 'states' | 'why'>): string[] {
  return LINES.every((line) => states[line] === 'closed') ? why.free : [];
}

/** Where companies can order by themselves. */
function openHeadline({ free, privatePeople, partners }: CountryView['states']): Headline {
  if (privatePeople === 'order_request') return 'mixed';
  if (privatePeople !== 'open') return 'companies';
  return free === 'open' && partners === 'open' ? 'all' : 'both';
}

export function headlineOf(states: CountryView['states']): Headline {
  const { free, companies, privatePeople } = states;
  if (companies === 'open') return openHeadline(states);
  if (companies === 'order_request') {
    return privatePeople === companies ? 'request' : 'companiesRequest';
  }
  if (companies === 'check' || companies === 'offer' || companies === 'reseller') return companies;
  return isOff(free) ? 'none' : 'free';
}

export function actionOf(line: Line, state: State): Action | null {
  if (state === 'closed') return null;
  if (state === 'reseller') return 'interest';
  if (state === 'not_yet') return line === 'partners' ? 'interestPartner' : 'interest';
  if (line === 'free') return 'free';
  if (line === 'partners') return 'partner';
  if (state === 'offer') return 'offer';
  return state === 'open' || state === 'work_only' ? 'order' : 'request';
}

/** The one green button: buying, where that is possible, and else the free plan. */
export const mainLine = (states: CountryView['states']): Line | undefined =>
  (['companies', 'privatePeople', 'free'] as const).find((line) => !isNotSold(states[line]));

/** Private people take the same steps as companies, and for no other reason. */
const sameAsCompanies = ({ states, why }: CountryView, line: Line) =>
  line === 'privatePeople' &&
  states.companies === states.privatePeople &&
  why.privatePeople.every((reason) => why.companies.includes(reason));

const INVITATIONS = {
  free: 'free',
  companies: 'order',
  privatePeople: 'order',
  partners: 'partner',
} as const;

/** Next to a place that shows its state only, even this sentence reads like a reason. */
const partnerNotes = (view: CountryView, { notes }: Words, partnerCount: number): string[] =>
  showsStateOnly(view) ? [] : [notes.partnersNotYet.replace('{count}', String(partnerCount))];

function notesOf(view: CountryView, line: Line, words: Words, partnerCount: number): string[] {
  const state = view.states[line];
  const { notes, reasons } = words;
  if (line === 'partners' && state === 'not_yet') return partnerNotes(view, words, partnerCount);
  const why = reasonForAll(view).length > 0 ? [] : view.why[line];
  // The state itself says that it goes by offer.
  const texts = why.filter((reason) => reason !== 'offer_only').map((reason) => reasons[reason]);
  if (state === 'order_request' || state === 'check' || state === 'offer') {
    return sameAsCompanies(view, line) ? [notes.same] : [notes[state], ...texts];
  }
  return state === 'open' && texts.length === 0 ? [notes[INVITATIONS[line]]] : texts;
}

const hasReseller = (resellers: Resellers) => Array.isArray(resellers) && resellers.length > 0;

/** For a country that is open for resellers: who sells there, or the question who wants to. */
function resellerTrees(line: Line, words: Words, resellers: Resellers): (Branch | string)[] {
  if (line === 'partners') return [words.invitation[hasReseller(resellers) ? 'taken' : 'note']];
  if (resellers === null || resellers === 'failed') return [words.notes.reseller];
  if (resellers.length === 0) return [words.notes.resellerNone];
  const names = resellers.map(({ name, website }) => {
    const href = safeUrl(website);
    const shown = h('bdi', {}, name);
    return h('li', {}, href ? h('a', { href, rel: 'noopener' }, shown) : shown);
  });
  return [words.notes.resellersHere, h('ul', { class: 'av-resellers', role: 'list' }, ...names)];
}

/** One way on for each line: a reseller with a website is its own, and only the line for partners asks for a new one. */
function resellerAction(line: Line, view: CountryView, words: Words, resellers: Resellers) {
  if (line === 'companies') {
    const linked = Array.isArray(resellers) && resellers.some(({ website }) => safeUrl(website));
    return linked ? 'none' : 'write';
  }
  if (line !== 'partners' || !takesResellers(view.states, words) || hasReseller(resellers)) {
    return 'write';
  }
  return resellers === null ? 'none' : 'apply';
}

function actionTree(
  view: CountryView,
  line: Line,
  name: string,
  words: Words,
  resellers: Resellers
): Branch | null {
  const action = actionOf(line, view.states[line]);
  if (!action) return null;
  const label = [
    words.actions[action],
    h('span', { class: 'sr-only' }, `: ${words.lines[line]}`),
  ] as const;
  if (view.states.companies === 'reseller') {
    const next = resellerAction(line, view, words, resellers);
    if (next === 'none') return null;
    if (next === 'apply') {
      const href = words.hrefs.reseller!.replace('{country}', view.country);
      return h('a', { class: 'btn btn--secondary', href }, words.invitation.action);
    }
  }
  if (action === 'interest' || action === 'interestPartner') {
    const subject = words.mailSubject
      .replace('{country}', name)
      .replace('{line}', words.lines[line]);
    const href = `mailto:${words.mail}?subject=${encodeURIComponent(subject)}`;
    return h('a', { class: 'av-write', href }, ...label);
  }
  const look = mainLine(view.states) === line ? 'btn--primary' : 'btn--secondary';
  return h('a', { class: `btn ${look}`, href: words.hrefs[action] }, ...label);
}

/** "5 of 27" and its bar. */
function shareTrees({ count, total }: { count: number; total: number }, text: string): Branch[] {
  return [
    h(
      'span',
      { class: 'av-number-text' },
      text.replace('{count}', String(count)).replace('{total}', String(total))
    ),
    h(
      'span',
      { class: 'av-bar', 'aria-hidden': 'true' },
      h('span', { style: `inline-size:${Math.round((count / total) * 100)}%` })
    ),
  ];
}

const headTrees = (line: Line, words: Words) => [
  h('span', { class: 'av-mark' }, icon(line === 'privatePeople' ? 'private' : line)),
  h('h3', {}, words.lines[line]),
];

function cardTree(
  view: CountryView,
  line: Line,
  name: string,
  words: Words,
  count: number,
  resellers: Resellers
): Branch {
  const state = view.states[line];
  const isAsked =
    state === 'reseller' || (line === 'partners' && takesResellers(view.states, words));
  const notes: (Branch | string)[] = isAsked
    ? [...resellerTrees(line, words, resellers), ...view.why[line].map((why) => words.reasons[why])]
    : notesOf(view, line, words, count);
  // On a phone the reasons stay; a line that only invites leaves room for the next card.
  const extra = state === 'open' && view.why[line].length === 0 ? ' av-notes--extra' : '';
  return h(
    'li',
    { class: isOff(state) && !isAsked ? 'av-card av-card--off' : 'av-card', 'data-line': line },
    ...headTrees(line, words),
    lineState(view.states, line, words),
    notes.length > 0
      ? h(
          'div',
          { class: `av-notes${extra}` },
          ...notes.map((note) => (typeof note === 'string' ? h('p', {}, note) : note))
        )
      : null,
    actionTree(view, line, name, words, resellers)
  );
}

export interface Answer {
  headline: string;
  reason: string;
  cards: Branch[];
}

/** The answer for the chosen country, or in how many countries each line is possible while nothing is chosen. */
export function answerOf(
  view: CountryView | null,
  name: string,
  words: Words,
  regions: readonly Region[],
  resellers: Resellers = null
): Answer {
  if (!view) {
    const all = regions.flatMap((region) => region.countries);
    const cards = LINES.map((line) =>
      h(
        'li',
        { class: 'av-card av-card--blank' },
        ...headTrees(line, words),
        h('div', { class: 'av-notes av-notes--extra' }, h('p', {}, words.about[line])),
        h('div', { class: 'av-share' }, ...shareTrees(countOpen(all, line), words.countAll))
      )
    );
    return { headline: words.empty, reason: '', cards };
  }
  const partnerCount = countPartners(regions);
  /** Open for resellers, and none is there: the free plan is all that somebody gets today. */
  const isNobodySelling =
    view.states.companies === 'reseller' && Array.isArray(resellers) && resellers.length === 0;
  return {
    headline: words.headlines[isNobodySelling ? 'free' : headlineOf(view.states)],
    reason: reasonForAll(view)
      .map((reason) => words.reasons[reason])
      .join(' '),
    cards: LINES.map((line) => cardTree(view, line, name, words, partnerCount, resellers)),
  };
}

/** Whole countries only: a province is not one more country. */
export function countOpen(countries: readonly CountryView[], line: Line) {
  const whole = countries.filter((view) => view.area === '');
  return {
    count: whole.filter((view) => !isNotSold(view.states[line])).length,
    total: whole.length,
  };
}

/** Only partners in the EU are counted, because the sentence with this number speaks of the EU. */
export const countPartners = (regions: readonly Region[]): number =>
  countOpen(regions.find((region) => region.id === 'eu')?.countries ?? [], 'partners').count;

/** Countries with the same answer stand together. The most open answer comes first. A group of parts follows its country. */
export function groupsOf(countries: readonly NamedView[]): NamedView[][] {
  const groups = new Map<string, NamedView[]>();
  for (const view of countries) {
    const key = JSON.stringify([view.states, view.why]);
    groups.set(key, [...(groups.get(key) ?? []), view]);
  }
  const distance = ([view]: NamedView[]) =>
    LINES.reduce((sum, line) => sum + STATES.indexOf(view.states[line]), 0);
  const all = [...groups.values()].sort((a, b) => distance(a) - distance(b) || b.length - a.length);
  const ofParts = (group: NamedView[]) => group.every((view) => view.area !== '');
  const parts = all.filter(ofParts);
  return all
    .filter((group) => !ofParts(group))
    .flatMap((group) => [
      group,
      ...parts.filter(([part]) =>
        group.some((view) => view.area === '' && view.country === part.country)
      ),
    ]);
}

/**
 * The groups under one line of answers each, so that the same four words stand once. Parts keep their own line behind
 * their country when their answer differs from it.
 */
export function answersOf(countries: readonly NamedView[]): NamedView[][][] {
  const answers = new Map<string, NamedView[][]>();
  const statesOf = (view: NamedView) => LINES.map((line) => view.states[line]).join();
  for (const group of groupsOf(countries)) {
    const [first] = group;
    const parent =
      first.area && countries.find((v) => v.area === '' && v.country === first.country);
    const own = parent && statesOf(parent) !== statesOf(first) ? first.country : '';
    const key = own + statesOf(first);
    answers.set(key, [...(answers.get(key) ?? []), group]);
  }
  return [...answers.values()];
}

/** The reasons, said once for all the lines they belong to. */
function reasonList(view: CountryView, words: Words): Branch | null {
  const forAll = reasonForAll(view);
  const names = new Intl.ListFormat(words.lang);
  const texts = new Map<string, string[]>();
  for (const reason of new Set(LINES.flatMap((line) => view.why[line]))) {
    const lines = LINES.filter((line) => view.why[line].includes(reason));
    const label = forAll.includes(reason)
      ? ''
      : `${names.format(lines.map((line) => words.short[line]))}:`;
    texts.set(label, [...(texts.get(label) ?? []), words.reasons[reason]]);
  }
  if (texts.size === 0) return null;
  return h(
    'ul',
    { class: 'av-reasons', role: 'list' },
    ...[...texts].map(([label, reasons]) =>
      h('li', {}, label ? h('b', {}, label) : null, ` ${reasons.join(' ')}`)
    )
  );
}

/** A country in the list. Without JavaScript a link would only load the page again, so the build writes plain text. */
export const placeTree = (id: string, linked: boolean, ...name: Tree[]): Branch =>
  linked
    ? h('a', { href: `?country=${id}`, 'data-country': id }, ...name)
    : h('span', { 'data-country': id }, ...name);

/** Names in one line. The country of its parts is seen once and read with each of them. */
function nameList(views: NamedView[], linked: boolean): Branch {
  const [{ area, name }] = views;
  const country = area ? name.slice(0, name.indexOf(': ') + 2) : '';
  const texts = (view: NamedView): Tree[] =>
    country
      ? [h('span', { class: 'sr-only' }, country), view.name.slice(country.length)]
      : [view.name];
  return h(
    'ul',
    { class: 'av-names', role: 'list' },
    country ? h('li', { 'aria-hidden': 'true' }, country.trim()) : null,
    ...views.map((view) => h('li', {}, placeTree(view.id, linked, ...texts(view))))
  );
}

/** Countries with the same answer and the same reasons. */
function namesTree(group: NamedView[], words: Words, linked: boolean): Branch {
  const [{ states, why }] = group;
  const lists = new Map<string, NamedView[]>();
  for (const view of group) {
    const of = view.area && view.country;
    lists.set(of, [...(lists.get(of) ?? []), view]);
  }
  return h(
    'div',
    { class: 'av-who', 'data-view': JSON.stringify({ states, why }) },
    ...[...lists.values()].map((views) => nameList(views, linked)),
    reasonList(group[0], words)
  );
}

function answerTree(groups: NamedView[][], words: Words, linked: boolean): Branch {
  return h(
    'div',
    { class: 'av-group' },
    h('div', {}, ...groups.map((group) => namesTree(group, words, linked))),
    h(
      'dl',
      { class: 'av-columns' },
      ...LINES.map((line) =>
        h(
          'div',
          {},
          h('dt', {}, words.short[line]),
          h('dd', {}, lineState(groups[0][0].states, line, words))
        )
      )
    )
  );
}

export interface Region {
  id: RegionId;
  name: string;
  countries: NamedView[];
}

/** The inside of one folded region: its numbers, then its groups. */
export function regionTree({ name, countries }: Region, words: Words, linked: boolean): Branch[] {
  const numbers = LINES.map((line) =>
    h(
      'span',
      { class: 'av-number' },
      h('span', { class: 'av-number-line' }, words.short[line]),
      ...shareTrees(countOpen(countries, line), words.count)
    )
  );
  return [
    h(
      'summary',
      {},
      icon('down'),
      h('h3', {}, name),
      h('span', { class: 'av-here', 'data-here': '' }),
      h('span', { class: 'av-columns' }, ...numbers)
    ),
    h(
      'div',
      { class: 'av-groups' },
      ...answersOf(countries).map((groups) => answerTree(groups, words, linked))
    ),
  ];
}
