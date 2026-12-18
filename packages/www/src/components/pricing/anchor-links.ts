/**
 * The page-address and same-page-link logic shared by the billing toggle and the FAQ list, kept
 * apart from the Astro scripts so a test can drive it without a browser.
 */

export type BillingPeriod = 'monthly' | 'annual';

/** The element id a link hash points at; a malformed percent-escape yields the raw text, never a throw. */
export function anchorId(hash: string): string {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** The period a `?billing=` query chooses, or null when absent or unknown. */
export function billingFromSearch(search: string): BillingPeriod | null {
  const value = new URLSearchParams(search).get('billing');
  return value === 'annual' || value === 'monthly' ? value : null;
}

interface LinkLike {
  dataset: { billingPeriod?: string };
  hash: string;
}
interface EventLike {
  target: { closest(selector: string): LinkLike | null } | null;
}
interface DocumentLike<Root> {
  addEventListener(type: 'click', listener: (event: EventLike) => void): void;
  getElementById(id: string): Root | null;
}

/**
 * Chooses the billing period from the page address on load, and from any same-page link carrying
 * `data-billing-period` on click (inside the section the link's hash points at).
 */
export function wireBillingLinks<Root>(
  doc: DocumentLike<Root>,
  search: string,
  choose: (root: Root | DocumentLike<Root>, period: BillingPeriod) => void
): void {
  const fromAddress = billingFromSearch(search);
  if (fromAddress) choose(doc, fromAddress);
  doc.addEventListener('click', (event) => {
    const link = event.target?.closest('a[data-billing-period]') ?? null;
    const period = link?.dataset.billingPeriod;
    const hash = link?.hash;
    if ((period !== 'annual' && period !== 'monthly') || !hash) return;
    const target = doc.getElementById(anchorId(hash));
    if (target) choose(target, period);
  });
}
