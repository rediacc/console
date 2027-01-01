import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { askedSizeGb, askedSizeWords } from '../quote-size';
import { sizeItModel } from '../size-it-model';

const FREE_ACCOUNT_GB = 10;
const LARGEST_GB = 500;
const said = (sliderGb: number) =>
  askedSizeWords(askedSizeGb(sliderGb, FREE_ACCOUNT_GB), LARGEST_GB);

describe("the form's largest application", () => {
  // 2026-12-22 on bench: the form said "up to 1 GB" while its request sent 10 GB.
  it('says the figure it sends, at every slider stop and for a size from the address', () => {
    for (const gb of [...sizeItModel().stops.size, 7, 900, 1025]) {
      const sent = askedSizeGb(gb, FREE_ACCOUNT_GB);
      const words = said(gb);
      expect(words.phrase === 'over' ? words.gb + 1 : words.gb, `${gb} GB`).toBe(sent);
      expect(sent).toBeGreaterThanOrEqual(gb);
    }
    expect(said(1)).toEqual({ phrase: 'exact', gb: 10 });
    expect(said(501)).toEqual({ phrase: 'over', gb: 500 });
    expect(said(900)).toEqual({ phrase: 'exact', gb: 900 });
  });

  it('the form words the size from the figure of its request', () => {
    const form = readFileSync(new URL('../PricingCalculator.astro', import.meta.url), 'utf8');
    expect(form).toContain('return askedSizeGb(blockSize, labels.sizes.under10);');
    expect(form).toContain('askedSizeWords(sizeGb() ?? 0, labels.sizes.upto1t)');
    expect(form).toContain('clause(labels.sizePhrase[asked.phrase], asked.gb)');
  });
});
