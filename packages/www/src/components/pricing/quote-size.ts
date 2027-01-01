/**
 * The largest application's size as the quote form asks it and says it. The request, the form's own line and the PDF
 * (private/account quote-text.ts sizeText) name one figure: whatever the form sends is what it says.
 */

/**
 * The GB the form sends for the "Size it" slider: an app under the free account's limit asks for room up to it, as the
 * "Under 10 GB" answer does, so the form lands on the block's plan and not on the smaller Free license.
 */
export function askedSizeGb(sliderGb: number, freeAccountGb: number): number {
  return Math.max(sliderGb, freeAccountGb);
}

/**
 * How the asked size is said: "up to N GB", or "over N GB" for the slider's last stop, which stands for everything past
 * the largest self-serve size and is sent as one more than it.
 */
export function askedSizeWords(
  askedGb: number,
  largestSelfServeGb: number
): { phrase: 'exact' | 'over'; gb: number } {
  return askedGb === largestSelfServeGb + 1
    ? { phrase: 'over', gb: largestSelfServeGb }
    : { phrase: 'exact', gb: askedGb };
}
