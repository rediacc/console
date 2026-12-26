/**
 * The page /<lang>/availability in the browser: the choice of a country and the answer of today. The list of all countries
 * is complete without any of it, and stays as it was built when the account server does not answer.
 */
import { dateTag } from '@rediacc/shared/i18n/types';
import {
  type Availability,
  type CountryView,
  type RegionId,
  viewOf,
} from '../../utils/availability';
import { countryFromSearch, fetchAvailability } from '../../utils/availability-today';
import { isOwnSearch, placeStore, writeOwnSearch } from '../../utils/place-store';
import { type ResellerName, resellersIn } from './resellers';
import { answerOf, placeTree, type Region, regionTree, type Tree, type Words } from './view';

export { countryFromSearch, fetchAvailability };

export function searchWithCountry(search: string, id: string): string {
  const params = new URLSearchParams(search);
  if (id) params.set('country', id);
  else params.delete('country');
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** The view of every place on the page, or null when one of them has a state this page has no word for. */
export function liveViews(
  data: Availability,
  places: readonly { country: string; area: string }[]
): CountryView[] | null {
  try {
    return places.map(({ country, area }) => viewOf(data.countries, country, area));
  } catch {
    return null;
  }
}

const SVG = 'http://www.w3.org/2000/svg';

/** The browser's side of `toHtml`: the same tree as nodes. */
function toNode(tree: Tree): Node {
  if (typeof tree === 'string') return document.createTextNode(tree);
  const drawn = tree.tag === 'svg' || tree.tag === 'use';
  const node = drawn ? document.createElementNS(SVG, tree.tag) : document.createElement(tree.tag);
  for (const [name, value] of Object.entries(tree.attrs)) {
    // A style attribute set as text would need 'unsafe-inline'.
    if (name === 'style') (node as HTMLElement).style.cssText = value;
    else node.setAttribute(name, value);
  }
  node.append(...tree.children.map(toNode));
  return node;
}

/** The same place in the new nodes, for somebody who stands there with the keyboard. */
function placeOf(focused: Element): string {
  const { country } = (focused as HTMLElement).dataset;
  if (country) return `[data-country="${country}"]`;
  const line = focused.closest<HTMLElement>('[data-line]')?.dataset.line;
  return line ? `[data-line="${line}"] a` : 'summary';
}

function replaceInside(parent: HTMLElement, trees: readonly Tree[]): void {
  const focused = document.activeElement;
  const place = focused && parent.contains(focused) ? placeOf(focused) : null;
  parent.replaceChildren(...trees.map(toNode));
  if (place) parent.querySelector<HTMLElement>(place)?.focus({ preventScroll: true });
}

/** The regions as the page was built: the names and their order from the choice, the answers from the list. */
function builtRegions(root: HTMLElement): Region[] {
  const answers = new Map<string, Pick<CountryView, 'states' | 'why'>>();
  for (const group of root.querySelectorAll<HTMLElement>('[data-view]')) {
    const answer = JSON.parse(group.dataset.view!);
    for (const link of group.querySelectorAll<HTMLElement>('[data-country]')) {
      answers.set(link.dataset.country!, answer);
    }
  }
  return [...root.querySelectorAll<HTMLOptGroupElement>('optgroup')].map((group) => ({
    id: group.dataset.options as RegionId,
    name: group.label,
    countries: [...group.querySelectorAll('option')].map(({ value, text }) => {
      const [country, ...area] = value.split('-');
      return { id: value, name: text, country, area: area.join('-'), ...answers.get(value)! };
    }),
  }));
}

/** The regions with the answers of another day, or null when they cannot be shown. */
export function regionsOf(data: Availability, regions: readonly Region[]): Region[] | null {
  const all = regions.map((region) => ({
    region,
    views: liveViews(data, region.countries),
  }));
  if (all.some(({ views }) => !views)) return null;
  return all.map(({ region, views }) => ({
    ...region,
    countries: region.countries.map(({ name }, index) => ({ ...views![index], name })),
  }));
}

const sameAnswers = (a: Region, b: Region) =>
  a.countries.every(
    ({ states, why }, index) =>
      JSON.stringify([states, why]) ===
      JSON.stringify([b.countries[index].states, b.countries[index].why])
  );

export function initAvailability(root: HTMLElement): void {
  const words = JSON.parse(root.dataset.words!) as Words;
  const find = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const select = find<HTMLSelectElement>('choice');
  const guessed = find('guessed');
  let shown = '';
  let regions = builtRegions(root);
  /** What the directory said, by country. */
  const directory = new Map<string, readonly ResellerName[] | 'failed' | null>();

  /** Null until the directory answered; it is asked once for each country that buys through a reseller. */
  function resellersOf(view: CountryView | null) {
    if (view?.states.companies !== 'reseller') return null;
    const { country } = view;
    if (!directory.has(country)) {
      directory.set(country, null);
      void resellersIn(location.origin, country).then((found) => {
        directory.set(country, found);
        showAnswer();
      });
    }
    return directory.get(country)!;
  }

  const known = (id: string | null) =>
    regions.flatMap((region) => region.countries).find((view) => view.id === id);

  /** The chosen country, and the region it stands in, are easy to find in the list. */
  function markChosen(): void {
    for (const link of root.querySelectorAll<HTMLElement>('[data-country]')) {
      if (link.dataset.country === select.value) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
    for (const region of root.querySelectorAll<HTMLElement>('[data-region]')) {
      const chosen = region.querySelector<HTMLElement>('[aria-current]');
      region
        .querySelector('[data-here]')!
        .replaceChildren(
          ...(chosen
            ? [
                toNode({ tag: 'span', attrs: { class: 'sr-only' }, children: [`${words.here}: `] }),
                chosen.textContent,
              ]
            : [])
        );
    }
  }

  function showAnswer(): void {
    const view = known(select.value) ?? null;
    const name = view?.name ?? '';
    const answer = answerOf(view, name, words, regions, resellersOf(view));
    markChosen();
    // Writing the same answer again would read it out twice and take the focus from its buttons.
    const next = JSON.stringify([name, answer]);
    if (next === shown) return;
    shown = next;
    const say = (part: string, text: string) => {
      const node = find(part);
      if (node.textContent !== text) node.textContent = text;
    };
    say('name', view ? `${name}: ` : '');
    say('headline', answer.headline);
    find('headline').parentElement!.classList.toggle('sr-only', !view);
    say('reason', answer.reason);
    find('reason').hidden = answer.reason === '';
    replaceInside(find('cards'), answer.cards);
  }

  const store = placeStore();

  /** The location of the visitor in the field; a part without a row here shows as its country. */
  function showPlace(): void {
    const { id, country, source } = store.state().place;
    select.value = (known(id) ?? known(country))?.id ?? '';
    guessed.hidden = source !== 'guess' || !select.value;
    showAnswer();
  }

  /** The country chosen here is the location for the whole website, as in the menu of the header. */
  const choose = (id: string) => store.choosePlace(id || null);

  store.subscribe((reason) => {
    if (reason !== 'choice') return;
    root.removeAttribute('data-waiting');
    const { id, source } = store.state().place;
    writeOwnSearch(searchWithCountry(location.search, source === 'chosen' ? id! : ''));
    showPlace();
    if (source === 'none') void store.ready().then(showPlace);
  });

  select.addEventListener('change', () => choose(select.value));

  root.addEventListener('click', (event) => {
    const link = (event.target as Element).closest<HTMLElement>('[data-country]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    choose(link.dataset.country!);
    select.focus({ preventScroll: true });
    scrollTo({ top: 0 });
  });

  for (const place of root.querySelectorAll<HTMLElement>('[data-country]')) {
    const link = toNode(placeTree(place.dataset.country!, true)) as HTMLElement;
    link.append(...place.childNodes);
    place.replaceWith(link);
  }

  // The cards come with the first answer, so that nobody sees them change.
  const reveal = () => root.removeAttribute('data-waiting');
  // A link that somebody passed on shows its country and changes no choice.
  const passedOn = isOwnSearch() ? undefined : known(countryFromSearch(location.search))?.id;
  if (passedOn) {
    select.value = passedOn;
    showAnswer();
    reveal();
  } else {
    showPlace();
    if (select.value) reveal();
    else {
      void store.ready().then(() => {
        showPlace();
        reveal();
      });
    }
  }

  void fetchAvailability(location.origin).then((data) => {
    const today = data && regionsOf(data, regions);
    // An older answer than the one the page was built with is no news.
    if (!today || data.updatedOn < root.dataset.updatedOn!) return;
    const date = new Intl.DateTimeFormat(dateTag(document.documentElement.lang), {
      dateStyle: 'long',
      timeZone: 'UTC',
    }).format(new Date(`${data.updatedOn}T00:00:00Z`));
    today.forEach((region, index) => {
      if (sameAnswers(region, regions[index])) return;
      replaceInside(
        root.querySelector<HTMLElement>(`[data-region="${region.id}"]`)!,
        regionTree(region, words, true)
      );
    });
    regions = today;
    const day = find('day');
    day.textContent = day.dataset.day!.replace('{date}', date);
    showAnswer();
  });
}
