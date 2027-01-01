/**
 * The location and the currency of the visitor, one answer for the whole website: the menu "Location and language", the page
 * on availability and the price page read it and set it here (rulings D38 and D39). The rule itself is `resolvePlace` of
 * @rediacc/shared/locale/visitor-place.
 *
 * Only a choice by hand is stored, never the guess of the edge (Directive 2002/58/EC, Art. 5(3)). The region picker for
 * the data of an account reads the location as its first proposal and never sets it.
 */
import { WK_PRODUCT_DOMAIN } from '@rediacc/shared/config/well-known.generated';
import {
  choiceFromSearch,
  choiceToSearch,
  chosenAt,
  mergeChoice,
  normalizePlace,
  placeEntry,
  resolveCurrency,
  resolvePlace,
  type VisitorChoice,
  type VisitorCurrency,
  type VisitorPlace,
  withChoice,
} from '@rediacc/shared/locale/visitor-place';
import { countryOfPage, fetchGeoCountry } from './geo-country';

/** Named in the Cookie Policy. The text is the one of `choiceToSearch`. */
export const PLACE_STORAGE_KEY = 'rediacc_place';

/** `openLists` of @rediacc/shared/subscription/price-lists with the switches of the server: the own list first. */
export type OpenLists = (country: string | null) => readonly string[];

export interface PlaceState {
  place: VisitorPlace;
  choice: VisitorChoice;
  currency: VisitorCurrency<string>;
}

/** What changed: the edge answered, somebody chose, or the price lists arrived. */
export type PlaceChange = 'guess' | 'choice' | 'lists';

export interface PlaceStore {
  /** The same object until something changes. */
  state(): PlaceState;
  /** The location once it is known; asks the edge once, and not at all after a choice. */
  ready(): Promise<VisitorPlace>;
  /** Null takes the choice back, so the guess counts again. */
  choosePlace(place: string | null): void;
  chooseCurrency(currency: string | null): void;
  /** The currency for another place than the one of the visitor (a shared link names one). */
  currencyFor(country: string | null): VisitorCurrency<string>;
  /** Without it no currency is asked for. */
  setOpenLists(openLists: OpenLists): void;
  /** Reads what another tab stored. */
  reread(): void;
  subscribe(listener: (reason?: PlaceChange) => void): () => void;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const stateOf = (choice: VisitorChoice, guess: string | null, openLists: OpenLists): PlaceState => {
  const place = resolvePlace({ chosen: choice, guess });
  return { place, choice, currency: resolveCurrency(placeEntry(place), choice, openLists) };
};

const NO_LISTS: OpenLists = () => [];

/** What the server renders, and the browser until it has looked. */
export const UNKNOWN_PLACE: PlaceState = stateOf({}, null, NO_LISTS);

export function createPlaceStore(options: {
  /** A function, because a browser that blocks storage throws when it is only named. */
  storage: () => Store;
  geo: () => Promise<string | null>;
  /** The country that came with the page; the edge is not asked then. */
  seen?: string | null;
  /** The choice that a link of the portal brought; it counts where it is newer than the stored one. */
  arrived?: VisitorChoice;
}): PlaceStore {
  const { storage, geo, seen = null, arrived = {} } = options;
  const listeners = new Set<(reason?: PlaceChange) => void>();
  let openLists = NO_LISTS;
  let guess = seen;
  let asked: Promise<string | null> | null = seen ? Promise.resolve(seen) : null;

  const read = (): VisitorChoice => {
    try {
      return choiceFromSearch(storage().getItem(PLACE_STORAGE_KEY) ?? '');
    } catch {
      return {};
    }
  };
  const write = (choice: VisitorChoice) => {
    try {
      const text = choiceToSearch(choice);
      if (text) storage().setItem(PLACE_STORAGE_KEY, text);
      else storage().removeItem(PLACE_STORAGE_KEY);
    } catch {
      /* The choice counts for this page only. */
    }
  };

  let state = stateOf(read(), guess, openLists);
  const update = (choice: VisitorChoice, reason: PlaceChange) => {
    state = stateOf(choice, guess, openLists);
    for (const listener of [...listeners]) listener(reason);
  };
  const choose = (choice: VisitorChoice) => {
    write(choice);
    update(choice, 'choice');
  };
  const merged = mergeChoice(state.choice, arrived);
  if (choiceToSearch(merged) !== choiceToSearch(state.choice)) choose(merged);

  return {
    state: () => state,
    async ready() {
      if (state.place.source === 'chosen') return state.place;
      asked ??= geo();
      const answer = await asked;
      if (answer !== guess) {
        guess = answer;
        update(state.choice, 'guess');
      }
      return state.place;
    },
    choosePlace(place) {
      const id = normalizePlace(place);
      if (place && !id) return;
      const { currency, currencyAt } = state.choice;
      choose({ currency, currencyAt, ...(id && chosenAt({ place: id })) });
    },
    chooseCurrency(currency) {
      const { place, placeAt } = state.choice;
      choose({ place, placeAt, ...(currency && chosenAt({ currency })) });
    },
    currencyFor: (country) => resolveCurrency(country, state.choice, openLists),
    setOpenLists(next) {
      openLists = next;
      update(state.choice, 'lists');
    },
    reread() {
      const stored = read();
      if (choiceToSearch(stored) !== choiceToSearch(state.choice)) update(stored, 'choice');
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/**
 * Whether the page was opened from the portal or from this website. Another site must not store a choice on a device: the
 * visitor asked for nothing there.
 */
export function isOwnReferrer(referrer: string, hostname: string): boolean {
  try {
    const from = new URL(referrer).hostname;
    return from === hostname || from.endsWith(`.${WK_PRODUCT_DOMAIN}`);
  } catch {
    return false;
  }
}

/** The choice in the address of the page. It leaves the address, so that nobody passes it on with the link. */
function takeArrived(): VisitorChoice {
  const { pathname, search, hash, hostname } = window.location;
  const arrived = choiceFromSearch(search);
  if (!choiceToSearch(arrived)) return {};
  history.replaceState(history.state, '', withChoice(`${pathname}${search}${hash}`, null));
  return isOwnReferrer(document.referrer, hostname) ? arrived : {};
}

/** What a page changes on the choice that its links to the portal take along (components/pricing/buyer.ts). */
let onLinks = (choice: VisitorChoice): VisitorChoice => choice;
export const setChoiceOnLinks = (change: typeof onLinks): void => {
  onLinks = change;
};
export const choiceOnLinks = (): VisitorChoice => onLinks(placeStore().state().choice);

let pageStore: PlaceStore | null = null;

/** The one store of the page. In the browser only. */
export function placeStore(): PlaceStore {
  if (!pageStore) {
    const store = createPlaceStore({
      storage: () => window.localStorage,
      geo: fetchGeoCountry,
      seen: countryOfPage(),
      arrived: takeArrived(),
    });
    window.addEventListener('storage', () => store.reread());
    // A page that comes back from the cache of the browser missed what the next page stored.
    window.addEventListener('pageshow', (event) => event.persisted && store.reread());
    pageStore = store;
  }
  return pageStore;
}

/**
 * Puts the choice on a link to the portal when it is used. Not on load, as `carryVisitOnLinks` (partner-ref.ts), which has
 * to be registered first: it turns only a portal link without a query into the sign-in page.
 */
export function carryChoiceOnLinks(doc: Document, choice: () => VisitorChoice): () => void {
  const onUse = (event: Event) => {
    const link = (event.target as Element | null)?.closest?.('a[href^="/account"]');
    const href = link?.getAttribute('href');
    if (!link || !href) return;
    const next = withChoice(href, choice());
    if (next !== href) link.setAttribute('href', next);
  };
  doc.addEventListener('pointerdown', onUse, true);
  doc.addEventListener('click', onUse, true);
  return () => {
    doc.removeEventListener('pointerdown', onUse, true);
    doc.removeEventListener('click', onUse, true);
  };
}

/**
 * The query string that a page wrote for its own choice (`?country=`). It is marked, so that on the way back the choice of
 * now counts and not the older one in the address; one that somebody passed on is not marked and is shown.
 */
export function writeOwnSearch(search: string): void {
  const { pathname, hash } = window.location;
  history.replaceState({ ...history.state, ownPlace: true }, '', `${pathname}${search}${hash}`);
}

export const isOwnSearch = (): boolean =>
  (history.state as { ownPlace?: boolean } | null)?.ownPlace === true;
