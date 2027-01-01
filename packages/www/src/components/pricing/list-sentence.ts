/** A sentence with prices, and what buyer-prices.ts needs to say it in another price list or to a buyer who pays by the year. */
export interface ListSentence {
  text: string;
  usd?: {
    /** `{0}` and `{1}` stand for the amounts. */
    template: string;
    /** The same without a price for a month, over the same amounts. */
    templateYearly?: string;
    /** In US dollars without VAT. */
    amounts: number[];
    /** One factor for each amount. */
    times?: number[];
    /** The sentence about the currency of an order in the place of `{orders}`: today's, and the one once more lists are open. */
    orders?: { usual: string; more: string };
  };
}

/** The attributes of the element that holds the sentence. */
export const sentenceData = (usd: ListSentence['usd']) =>
  usd && {
    'data-usd-template': usd.template,
    'data-usd-template-yearly': usd.templateYearly,
    'data-usd-amounts': usd.amounts.join(','),
    'data-usd-times': usd.times?.join(','),
    'data-usd-orders': usd.orders?.usual,
    'data-usd-orders-more': usd.orders?.more,
  };

/** One part of a text replaced. A translation whose part and text have drifted apart stops the build. */
export function withPart(text: string, usual: string, other: string): string {
  if (!text.includes(usual)) throw new Error(`"${usual}" is not a part of "${text}"`);
  return text.replace(usual, () => other);
}
