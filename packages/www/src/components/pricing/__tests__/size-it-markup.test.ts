/**
 * "Size it" markup (PLAN-pricing-audience-tabs.md PT11): the block, the table, the cells and the page keep the block
 * accessible, on the table's columns, and the table whole without script (split from size-it.test.ts).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '../../../i18n/translations/en.json';
import { AUDIENCE_COLUMNS } from '../size-it';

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
    expect(block).toMatch(/aria-label=\{t\(`\$\{S\}\.audience\.label`\)\}/);
    expect(block).not.toContain('si-switch-label');
    expect(block).not.toContain('aria-labelledby="si-switch-label"');
    expect(block.match(/role="tab"/g)).toHaveLength(1);
    expect(block).toMatch(/\{ id: 'you', label: t\(`\$\{S\}\.audience\.you`\) \}/);
    expect(block).toMatch(/\{ id: 'teams', label: t\(`\$\{S\}\.audience\.teams`\) \}/);
    expect(block).toMatch(/\{ id: 'all', label: t\(`\$\{S\}\.audience\.all`\) \}/);
    expect(block).toContain('aria-controls="plan-table"');
    expect(table).toContain('<div class="pt" id="plan-table"');
    // All plans is a tab too: the table is its panel.
    expect(table).toContain("document.getElementById(`si-tab-${next ?? 'all'}`)");
    expect(block).not.toContain('data-si-all');
    expect(block).not.toContain('showAll');
    // The address names the button without a jump, and nothing else keeps it.
    expect(block).toContain('history.replaceState');
    expect(block).toContain("window.addEventListener('hashchange'");
    // The switch follows the sliders and announces it; it never moves a slider by itself; All plans stays.
    expect(block).toContain("if (follow && view !== 'all') {");
    expect(block).toContain('if (audience !== view) setView(audience, true);');
    // Only a slider makes it follow, so a button pressed by hand stays; and only a slider makes the size the visitor's.
    expect(block.match(/render\(true\)/g)).toHaveLength(1);
    expect(block.match(/own = true;/g)).toHaveLength(1);
    expect(block).toContain('if (!own && next !==');
    // Opening the page or a link stores nothing: one write, behind a slider that moved (check-page-density.ts proves it
    // in a browser).
    expect(block.match(/localStorage\.setItem\(/g)).toHaveLength(1);
    expect(block.match(/moved = true;/g)).toHaveLength(1);
    expect(block).toContain('if (moved) localStorage.setItem(SIZE_KEY, JSON.stringify(counts));');
    expect(block).toContain('aria-live="polite"');
    // Said once, in a line of its own that the next slider step does not repeat.
    expect(block.match(/switchedLine\.textContent = text\.switched\[next\]/g)).toHaveLength(1);
    expect(block.match(/live\.textContent = /g)).toHaveLength(1);
  });

  it('four labelled sliders over the stops: label, track, value, no typed field and no track labels', () => {
    expect(block).toContain('const fields = SIZE_IT_FIELDS.map((id) => {');
    expect(block).toContain('class="si-range" type="range" min="0" max={field.last}');
    const row = block.slice(
      block.indexOf('<div class="si-row">'),
      block.indexOf('<div class="si-foot">')
    );
    const order = [
      '<label class="si-label" for={`si-${field.id}-range`}>{field.label}</label>',
      'text={field.tip}',
      'class="si-range"',
      '<div class="si-amount" aria-hidden="true">',
    ];
    const places = order.map((part) => row.indexOf(part));
    expect(places.every((at) => at >= 0)).toBe(true);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(row).toContain('aria-valuetext={field.valueText}');
    // The label names the slider and the value text says its value: the visible value is not read a second time.
    expect(row).not.toContain('aria-label={field.label} aria-describedby={field.id');
    expect(block).toContain("setAttribute('aria-valuetext'");
    expect(block).toContain('values[field].textContent = words.shownValue(field, n);');
    expect(block).not.toContain('type="number"');
    // The visible helper says the count is one machine at a time, and links the machines section.
    expect(block).toContain('class="si-helper-link" href="#machines-at-work"');
  });

  it('the value column is as wide as its widest value, so no track moves with one', () => {
    const css = source('../../../styles/pricing-page.css');
    expect(css).toMatch(
      /\.si-panel \{[^}]*grid-template-columns: fit-content\(40%\) minmax\(0, 1fr\) auto;/
    );
    expect(css).toMatch(/\.si-row \{[^}]*grid-template-columns: subgrid;/);
    expect(css).toMatch(/\.si-amount \{[^}]*justify-items: end;/);
    expect(block).toContain('<span class="si-value si-ghost">{field.widest}</span>');
    expect(css).toMatch(/\.si-ghost \{\s*visibility: hidden;/);
  });

  it('a band on each track marks what the same price covers, and the line under the price says it', () => {
    expect(block).toContain('const reach = reachOf(model, counts, field)?.stop ?? index;');
    expect(block).toContain('stretches[field].hidden = reach === index;');
    expect(block).toContain('includedEl.textContent = state.included;');
    const css = source('../../../styles/pricing-page.css');
    // Not by colour alone: an outlined band, taller than the track.
    expect(css).toMatch(
      /\.si-included \{[^}]*height: 10px;[^}]*border: 1\.5px solid var\(--color-brand-primary\);/
    );
    // Never a price per machine: it goes up from Professional to Business.
    expect(JSON.stringify(en.pages.pricing.sizeIt)).not.toMatch(/(per|a) machine/i);
  });

  it("the phone's plan cells drop the sticky header's offset, so no button covers the first row", () => {
    expect(source('../../../styles/pricing-page.css')).toMatch(
      /\.pt-table \.pt-plan \{\s*position: relative;[^}]*top: auto;/
    );
  });

  it('the plan buttons carry the license count the result shows', () => {
    expect(block).toContain('const href = planUpgradeHref(matched, fit.licenses);');
    expect(table).toContain('planUpgradeHref(plan, licenses)');
    // The count and the line under the button are one figure (plan-table-notes.test.ts).
    expect(table).toContain('const licenses = notes.licenses(plan, counts);');
  });

  it('the amount is large between the words of its own template, never found by its currency sign', () => {
    expect(block).toContain('<span class="si-num" data-si-price>{result.amount}</span>');
    expect(source('../size-it-words.ts')).toContain("text.yearly.split('{{yearly}}')");
    expect(block).not.toMatch(/\\\$|[€£]/);
  });

  it('the last stop is short on screen and in words aloud', () => {
    expect(block).toContain('widest: lines.lastValue(id),');
    // "100 GB" never breaks between the figure and its unit.
    expect(block).toContain("template.replace('{{n}} ', '{{n}}\\u00a0')");
  });

  it('the chosen audience is tinted and outlined, not filled like a plan button', () => {
    const css = source('../../../styles/pricing-page.css');
    expect(css).toMatch(
      /\.si-tab\[aria-selected='true'\] \{\s*background: var\(--color-brand-tint\);\s*color: var\(--color-text\);\s*box-shadow: inset 0 0 0 2px/
    );
  });

  it('a view that lacks the plan says so in the place of the helper, with a button that leads there', () => {
    expect(block).toContain(
      '<button type="button" class="si-elsewhere-show" data-si-elsewhere-show>'
    );
    // Announced with the switch; the visible note is not a second live region.
    expect(block).toContain('switchedLine.textContent = showElsewhere();');
    const css = source('../../../styles/pricing-page.css');
    expect(css).toMatch(/\.si-elsewhere \{\s*position: absolute;\s*inset: 0;/);
    expect(css).toMatch(/\.si-foot\[data-elsewhere\][^{]*\{\s*visibility: hidden;/);
  });

  // 2026-12-22 on bench: "Show prices with VAT" stood across the panel's bottom border.
  it('from 64rem the VAT box is placed from the whole panel, and on a phone it never takes a second row', () => {
    const css = source('../../../styles/pricing-page.css');
    const wide = css.slice(css.indexOf('/* The VAT box below is placed from the whole panel'));
    // No positioned box between the VAT box and .si-right.
    expect(wide).toMatch(/^[^}]*\.si-foot \{\s*position: static;\s*\}/);
    expect(wide).toMatch(/\.si-elsewhere \{\s*inset: auto;/);
    expect(wide).toMatch(
      /\.si-vat \{\s*position: absolute;\s*top: calc\(100% \+ var\(--space-4\)\);/
    );
    // The note then stands where the foot starts, so it comes before the helper.
    expect(block.indexOf('class="si-elsewhere"')).toBeLessThan(block.indexOf('class="si-helper"'));
    const row = /\.si-foot-row \{\s*display: flex;[^}]*\}/.exec(css)?.[0] ?? '';
    expect(row).toContain('min-height: 2.75rem;');
    expect(row).not.toContain('flex-wrap');
    expect(css).toMatch(/\.si-foot-row \.si-helper-link \{\s*max-width: calc\(100% - 9\.5rem/);
  });

  it("a typical team's figures say so beside the sliders, out of the flow, and once aloud", () => {
    const css = source('../../../styles/pricing-page.css');
    expect(block).toContain('<p class="si-example">{text.example}</p>');
    expect(css).toMatch(/\.si-example \{\s*position: absolute;[^}]*display: none;/);
    expect(css).toMatch(/\.si\[data-example\] \.si-example \{\s*display: block;/);
    expect(block).toContain("root!.toggleAttribute('data-example', example);");
    expect(block).toContain('example && !exampleSaid ? `${text.example}. ${state.spoken}`');
    // The table then names no size of its own either.
    expect(table).toContain('notes.note(plan, counts, !example)');
  });

  it('the bar shows whenever the price line is off the screen, whatever else of the result is on it, and focus scrolls clear of it', () => {
    expect(block).toContain('if (dock) dock.hidden = priceInView;');
    expect(block).toContain(".observe(q('.si-price'));");
    expect(block).toContain('keepFocusRoom(dock,');
    const css = source('../../../styles/pricing-page.css');
    expect(css).toMatch(/scroll-padding-bottom: calc\(var\(--si-dock-height, 0px\)/);
  });

  it('Enterprise shows its list price and is never bought here: the button opens the quote form, a partner is the second link', () => {
    const buttons = [...block.matchAll(/<a href=("#quote"|\{`[^`]*`\}) class="btn btn-primary"/g)];
    // The block and the phone bar.
    expect(buttons.map((m) => m[1])).toEqual(['"#quote"', '"#quote"']);
    expect(block).toMatch(/partners\/find`\} class="si-free"/);
    expect(block).toMatch(
      /quoted: t\('[\w.]+\.enterprise\.rate', \{\s*price: fmt\.money\(PLAN_PRICING\.ENTERPRISE/
    );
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

  it('"or $0 if you qualify" sits in the price line as a link to the eligibility question, once, in the words of the table', () => {
    const price = block.slice(
      block.indexOf('<p class="si-price">'),
      block.indexOf('data-si-sub hidden=')
    );
    expect(price).toMatch(
      /data-si-or-free hidden=\{!result\.free\}>\{freeBefore\}<a href="#pc-eligibility" \{\.\.\.track\} data-track-dest="eligibility" data-si-free-text>\{result\.free\}<\/a>/
    );
    expect(block.match(/#pc-eligibility/g)).toHaveLength(1);
    expect(block).toContain("orFree.hidden = state.free === '';");
    expect(block).toMatch(/t\(`\$\{S\}\.result\.free`, \{ price: fmt\.money\(0\) \}\)/);
    expect(table).toContain("t('pages.pricing.sizeIt.result.free', { price: zero })");
    const { result, dock } = en.pages.pricing.sizeIt;
    expect(result.free).toBe('{{price}} if you qualify');
    // One "or": the monthly line starts with its price in every state.
    expect(result.orFree).toBe('or {{free}}');
    expect(result.monthly).toMatch(/^\{\{monthly\}\} a month if paid monthly/);
    expect(dock.paidOrFree).toBe('{{yearly}}/yr or {{free}}');
    // Aloud, one sentence with one price.
    expect(result.spokenFree.match(/\{\{(yearly|monthly|price|saved)\}\}/g)).toEqual([
      '{{yearly}}',
    ]);
  });

  it('the result reserves its tallest state, so the table never moves', () => {
    expect(block).toContain('function reserve(): void');
    expect(block).toContain('resultEl.style.minHeight');
    expect(block).toContain(
      "const PROBES: SizeItCounts[] = [...walk('machines'), ...walk('apps')];"
    );
    // The longest states hold that height from the first paint, before the script measures.
    expect(source('../../../styles/pricing-page.css')).toMatch(
      /\.si-state \{\s*grid-area: 1 \/ 1;/
    );
  });

  it('the result shows the price math with "per license", and the intro says per license', () => {
    expect(block).toMatch(/math: t\(`\$\{S\}\.result\.math`\)/);
    const math = (en as unknown as { pages: { pricing: { sizeIt: { result: { math: string } } } } })
      .pages.pricing.sizeIt.result.math;
    expect(math).toContain('{{price}} per license');
    // One paragraph: what Rediacc does, then the "from" price.
    const { hero, plans, sizeIt } = en.pages.pricing;
    expect(hero.start).toBe(
      'Rediacc copies, backs up and moves your apps with their data, on your own servers.'
    );
    // The three free ways, once named here, are the table's: two plans at $0 and the free option in Professional's price.
    expect([plans.free.short, plans.community.short]).toEqual(['No account', 'Free account']);
    expect(AUDIENCE_COLUMNS.you).toEqual(['free', 'community', 'professional']);
    expect(sizeIt.result.free).toBe('{{price}} if you qualify');
    expect(table).toContain('pages.pricing.sizeIt.result.free');
    expect(hero.subtitle).toBe('Start free, paid plans from {{price}} per license a month.');
    expect(hero).not.toHaveProperty('glossary');
    expect(page).toContain('<p>{heroStart} {heroSubtitle}</p>');
    expect(page.match(/<div class="pricing-intro">[\s\S]*?<\/div>/)?.[0].match(/<p/g)).toHaveLength(
      1
    );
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
