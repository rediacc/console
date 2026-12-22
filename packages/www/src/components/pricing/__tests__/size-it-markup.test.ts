/**
 * "Size it" markup (PLAN-pricing-audience-tabs.md PT11): the block, the table, the cells and the page keep the block
 * accessible, on the table's columns, and the table whole without script (split from size-it.test.ts).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '../../../i18n/translations/en.json';

const source = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

describe('the markup', () => {
  const block = source('../PricingSizeIt.astro');
  const table = source('../PricingPlanTable.astro');
  const cell = source('../PlanCell.astro');
  const page = source('../../../pages/[lang]/pricing.astro');

  it('the block and the switch are hidden without script and above the table; the #you, #teams and #all anchors stay', () => {
    expect(block).toMatch(/<section class="si" data-size-it[^>]* hidden>/);
    expect(block).toContain(
      '<div class="si-anchor" id="you"><div class="si-anchor" id="teams"><div class="si-anchor" id="all">'
    );
    // The switch lives in the block, so it is hidden with it.
    expect(block).toMatch(/<div class="si-tabs" role="tablist"[^>]* data-si-switch>/);
    expect(block.indexOf('data-si-switch')).toBeLessThan(block.indexOf('</section>'));
    expect(block).toContain('root.hidden = false');
    expect(page.indexOf('<PricingSizeIt')).toBeGreaterThan(0);
    expect(page.indexOf('<PricingSizeIt')).toBeLessThan(page.indexOf('<PricingPlanTable'));
  });

  it('the result sits over the row labels with no box; over the plan columns the sliders panel, then the switch', () => {
    const result = block.indexOf('<div class="si-result">');
    const right = block.indexOf('<div class="si-right">');
    const panel = block.indexOf('<div class="si-panel">');
    const sw = block.indexOf('<div class="si-tabs"');
    expect(result).toBeGreaterThan(0);
    expect(result).toBeLessThan(right);
    expect(right).toBeLessThan(panel);
    expect(panel).toBeLessThan(sw);
    // The helper and the VAT toggle sit in the panel, under the tracks; the panel has no foot.
    expect(block.indexOf('<PricingVatToggle')).toBeGreaterThan(panel);
    expect(block.indexOf('<PricingVatToggle')).toBeLessThan(sw);
    expect(block).not.toContain('si-panel-foot');
  });

  it('the switch is a tablist of three equal tabs controlling the table: Individuals, Teams and companies, All plans', () => {
    expect(block).toContain('role="tablist"');
    // Named by its own label: no visible "Plans for" line.
    expect(block).toContain('aria-label={t(`${S}.audience.label`)}');
    expect(block).not.toContain('si-switch-label');
    expect(block).not.toContain('aria-labelledby="si-switch-label"');
    expect(block.match(/role="tab"/g)).toHaveLength(1);
    expect(block).toContain("{ id: 'you', label: t(`${S}.audience.you`) }");
    expect(block).toContain("{ id: 'teams', label: t(`${S}.audience.teams`) }");
    expect(block).toContain("{ id: 'all', label: t(`${S}.audience.all`) }");
    expect(block).toContain('aria-controls="plan-table"');
    expect(table).toContain('<div class="pt" id="plan-table"');
    // All plans is a tab too: the table is its panel.
    expect(table).toContain("document.getElementById(`si-tab-${next ?? 'all'}`)");
    expect(block).not.toContain('data-si-all');
    expect(block).not.toContain('showAll');
    // The address names the button without a jump, and remembers it.
    expect(block).toContain('history.replaceState');
    expect(block).toContain("window.addEventListener('hashchange'");
    expect(block).toContain('localStorage.setItem(STORAGE_KEY, view)');
    // The switch follows the sliders and announces it; it never moves a slider by itself; All plans stays.
    expect(block).toContain("if (view !== 'all') {");
    expect(block).toContain('const follow = audienceFor(matched, view);');
    expect(block).toContain('if (follow !== view) setView(follow, true);');
    expect(block).toContain('aria-live="polite"');
  });

  it('two labelled sliders over the stops: each label shows its value, no typed field and no track labels', () => {
    expect(block).toContain('class="si-range" type="range" min="0" max={field.stops.length - 1}');
    expect(block).toContain('<label class="si-label" for={`si-${field.id}-range`}>');
    // The value is bold inside the label, the template split around {{value}}.
    expect(block).toContain('<span class="si-value" data-si-value={field.id}>');
    expect(block).toContain("template.split('{{value}}')");
    expect(block).toContain('aria-label={field.label}');
    expect(block).toContain('t(`${S}.machines.labelValue`');
    expect(block).toContain('t(`${S}.people.labelValue`');
    expect(block).toContain('values[field].textContent = labelValue(field, n);');
    // The track fills up to the thumb; the plan boundaries get a tick, hidden from assistive technology.
    expect(block).toContain(
      "ranges[field].style.setProperty('--si-fill', String(stopFraction(model.stops[field], index)));"
    );
    expect(block).toContain('class="si-tick"');
    expect(block).toContain('aria-hidden="true"');
    expect(block).toContain("setAttribute('aria-valuetext'");
    expect(block).not.toContain('type="number"');
    expect(block).not.toContain('si-marks');
    // The machines slider's visible helper links the machines band; its tip stays words only.
    expect(block).toContain('<a href="#machines-at-work"');
    expect(block).toContain('data-tooltip={field.tip}');
  });

  it('Enterprise is never priced: a partner and a quote, no amount', () => {
    expect(block).toContain('/partners/find');
    expect(block).toContain('#quote');
    expect(block).toContain("quoted: t('pages.pricing.table.enterprisePrice')");
  });

  it('without script the table shows all five plans: no audience in the HTML, every column rendered', () => {
    expect(table).not.toMatch(/<div class="pt"[^>]*data-audience/);
    expect(table).toContain('const TABLE_COLUMNS = FOLD_COLUMNS;');
    expect(table).toContain("const DEFAULT_LIT: ColumnId = 'business'");
    expect(table).toContain('data-pt-badge-default');
    // The filter is the script's: the shown audience's columns and group spans.
    expect(table).toContain('root.dataset.audience = next');
    expect(table).toContain('group.colSpan = Math.max(1, span)');
    expect(table).toContain('option.hidden = off');
    // Every fold cell shows its own value.
    expect(cell).not.toContain('data-merge');
  });

  it('the switch sits centred under the block, outside the sliders panel', () => {
    const right = block.slice(
      block.indexOf('<div class="si-right">'),
      block.indexOf('<div class="si-tabs"')
    );
    expect(right.split('<div').length - 1 - (right.split('</div>').length - 1)).toBe(0);
    const css = source('../../../styles/pricing-page.css');
    expect(css).toMatch(/\.si-tabs \{\s*grid-column: 1 \/ -1;\s*justify-self: center;/);
  });

  it('"May be free" keeps its place (visibility) and the result reserves its tallest state, so the table never moves', () => {
    expect(block).toContain('class="si-free si-off"');
    expect(block).toContain("freeLink.classList.toggle('si-off'");
    expect(block).toContain('function reserve(): void');
    expect(block).toContain('resultEl.style.minHeight');
    expect(source('../../../styles/pricing-page.css')).toMatch(/\.si-off \{\s*visibility: hidden;/);
  });

  it('the result shows the price math with "per license", and the intro says per license', () => {
    expect(block).toMatch(/math: t\(`\$\{S\}\.result\.math`\)/);
    const math = (en as unknown as { pages: { pricing: { sizeIt: { result: { math: string } } } } })
      .pages.pricing.sizeIt.result.math;
    expect(math).toContain('{{price}} per license');
    const hero = (
      en as unknown as { pages: { pricing: { hero: { subtitle: string; start: string } } } }
    ).pages.pricing.hero;
    expect(hero.subtitle).toContain('{{price}} per license');
    // The three free options, named once at the top.
    expect(hero.start).toMatch(/no account.*free account.*free Professional/);
  });

  it('every paid column shows both prices; there is no billing toggle', () => {
    expect(table).toContain("t('pages.pricing.ui.price.orYearlySave'");
    expect(table).toContain('data-base-annual={plan.annual} data-template={yearlyTemplate}');
    expect(table).not.toContain('data-annual=');
    expect(page).not.toContain('BillingToggle');
  });

  it('the machines band sits directly under the table, before "If you stop paying"; the Pay yearly card is gone', () => {
    const plans = page.indexOf('<PricingPlanTable');
    const band = page.indexOf('<PricingMachinesBand');
    const stop = page.indexOf('<PricingTrustSection');
    expect(plans).toBeLessThan(band);
    expect(band).toBeLessThan(stop);
    expect(page.slice(plans + 1, band)).not.toMatch(/<Pricing\w+/);
  });
});
