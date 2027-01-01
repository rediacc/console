/**
 * The price page for a company in a country where it cannot buy from us: a line says why, and one link to the page on
 * availability stands in the place of each button that would buy or ask for an offer. The server is asked also while every
 * price list is off: a closed country, and one that a person said "not yet" about, refuse an order then too.
 */
import {
  type Availability,
  type AvailabilityRow,
  availabilityHref,
  countryName,
  viewOf,
} from '../../utils/availability';
import { fetchAvailability } from '../../utils/availability-today';
import { placeStore } from '../../utils/place-store';
import { buyerStore } from './buyer';

export type NotSold = 'reseller' | 'not_yet' | 'closed';

interface At {
  country: string | null;
  area: string | null;
}

export function notSoldIn(rows: readonly AvailabilityRow[], { country, area }: At): NotSold | null {
  if (!country) return null;
  const { companies } = viewOf(rows, country, area ?? '').states;
  return companies === 'reseller' || companies === 'not_yet' || companies === 'closed'
    ? companies
    : null;
}

/** What the page says at a place. Private people read it from their own prices. */
export async function notSoldAt(
  at: At,
  buyer: 'business' | 'consumer',
  today: () => Promise<Pick<Availability, 'countries'> | null>
): Promise<NotSold | null> {
  if (!at.country || buyer !== 'business') return null;
  const answer = await today();
  return answer && notSoldIn(answer.countries, at);
}

interface Texts extends Record<NotSold | 'button', string> {
  areas: Record<string, string>;
}

/** Everything that buys or asks for an offer. The style hides them, so what else shows or hides them goes on as before. */
const BUYS =
  'a[href*="upgrade="]:not([data-pc-cta-direct]), a.btn[href="#quote"], [data-pc-cta-offer]';

export function wireNotSold(page: HTMLElement): void {
  const note = page.querySelector<HTMLElement>('[data-not-sold-note]')!;
  const texts = JSON.parse(note.dataset.texts!) as Texts;
  const lang = document.documentElement.lang;
  const place = placeStore();
  const buyer = buyerStore();

  const linkTo = (href: string, className: string) => {
    const link = document.createElement('a');
    link.className = className;
    link.href = href;
    link.textContent = texts.button;
    return link;
  };

  function paint(state: NotSold | null, { country, area }: At): void {
    page.querySelectorAll('.not-sold-link').forEach((link) => link.remove());
    page.toggleAttribute('data-not-sold', state !== null);
    note.hidden = state === null;
    if (!state || !country) return note.replaceChildren();
    const id = area ? `${country}-${area}` : country;
    const name = [countryName(lang, country), area && texts.areas[area]].filter(Boolean).join(', ');
    const href = `${availabilityHref(lang)}?country=${id}`;
    note.replaceChildren(`${name}: ${texts[state]} `, linkTo(href, 'pricing-not-sold-more'));
    page
      .querySelectorAll<HTMLElement>(BUYS)
      .forEach((button) => button.after(linkTo(href, `${button.className} not-sold-link`)));
  }

  let today: ReturnType<typeof fetchAvailability> | undefined;
  let turn = 0;
  let shown = '';
  async function askToday() {
    today ??= fetchAvailability(location.origin);
    const answer = await today;
    // The next choice asks again.
    if (!answer) today = undefined;
    return answer;
  }

  async function show(): Promise<void> {
    const mine = ++turn;
    const { place: at } = place.state();
    const state = await notSoldAt(at, buyer.choice().buyer, askToday);
    if (mine !== turn) return;
    const next = `${state} ${at.id}`;
    if (next === shown || (state === null && !page.hasAttribute('data-not-sold'))) return;
    shown = next;
    paint(state, at);
  }
  buyer.subscribe(() => void show());
  void show();
}
