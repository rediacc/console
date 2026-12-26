/** What stays pinned over the plan table's rows (plan-table-head.ts): everything on a tall screen, the names on a low one. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fitsPinned } from '../plan-table-head';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

describe('the pinned plan header', () => {
  it('keeps prices and buttons where the approved look has room for them', () => {
    // The tallest header of the 13 languages at 1440: 272 px under a site header of 57.
    expect(fitsPinned(57, 272, 900)).toBe(true);
    expect(fitsPinned(57, 238, 700)).toBe(true);
  });

  it('keeps the names alone where rows would be left no room', () => {
    expect(fitsPinned(57, 295, 390)).toBe(false);
    expect(fitsPinned(57, 334, 768)).toBe(false);
  });

  it('counts what stands above the site header: the language question was left out (2026-12-25)', () => {
    for (const file of ['../plan-table-head.ts', '../PricingSizeIt.astro'])
      expect(read(file)).toMatch(/navigation[\s\S]{0,120}getBoundingClientRect\(\)\.bottom/);
  });

  it('changes what is pinned, never a size, so nothing jumps', () => {
    const css = read('../../../styles/pricing-page.css');
    const rules = [...css.matchAll(/\.pt(?::not\()?\[data-head='full'\]\)?[^{]*\{([^}]*)\}/g)];
    expect(rules.length).toBeGreaterThan(3);
    for (const [, body] of rules) {
      expect(body).not.toMatch(
        /(^|\s)(height|padding|margin|font-size|display|border)[\w-]*:(?! 2px)/
      );
    }
  });

  it('is a row of names, then a row of prices and buttons', () => {
    const table = read('../PricingPlanTable.astro');
    const names = table.indexOf('<tr class="pt-names" id="plan-prices">');
    const prices = table.indexOf('<tr class="pt-prices">');
    expect(names).toBeGreaterThan(0);
    expect(prices).toBeGreaterThan(names);
    expect(table.slice(names, prices)).not.toContain('pt-cta');
    expect(table).toContain('keepHead(root);');
    // The links the sliders rewrite are looked for where the buttons are.
    const buttons = table.slice(prices, table.indexOf('</tr>', prices));
    expect(buttons).toContain('planUpgradeHref(');
    expect(table).toContain('`.pt-prices [data-col="${plan}"] a[href*="upgrade="]`');
  });
});
