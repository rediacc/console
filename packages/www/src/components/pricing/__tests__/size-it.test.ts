/**
 * "Size it" and the audience switch (PLAN-pricing-audience-tabs.md PT1b, PT11; R9b): the plan each size lands on at
 * every boundary, read from the constants; the slider stops and the value each label shows ("40 or more"); totals
 * equal to the calculator's for the same plan, licenses and term, with VAT off and on; the columns each audience
 * shows, the switch following the sliders, the defaults, #you, #teams and #all and the ?machines=&people= deep
 * links; and the markup that keeps the block accessible, on the table's columns, and the table whole without script.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  getPlanBaseLimits,
  PLAN_FLOATING_LICENCES,
  PLAN_PRICING,
} from '@rediacc/shared/subscription/constants';
import { PLAN_LIMIT_TABLE } from '@rediacc/shared/subscription/plan-limit-table';
import { describe, expect, it } from 'vitest';
import en from '../../../i18n/translations/en.json';
import {
  type ColumnId,
  FOLD_COLUMNS,
  freeProfessionalFacts,
  MAIN_COLUMNS,
  SIZE_IT_DEFAULTS,
  sizeItModel,
} from '../plan-table';
import { FOLD_SECTIONS, factFor } from '../plan-table-facts';
import {
  AUDIENCE_COLUMNS,
  AUDIENCE_FOLD_COLUMNS,
  AUDIENCE_PAIR,
  AUDIENCE_VIEWS,
  audienceFor,
  audienceFromHash,
  boundaryTicks,
  isOrMore,
  licencesFor,
  mayBeFree,
  pairFor,
  SIZE_IT_MAX,
  sizeCount,
  sizeItPlan,
  sizeItStart,
  sizeItTotals,
  stopFraction,
  stopIndex,
  stopValue,
  storedCounts,
  viewDefaults,
} from '../size-it';

const model = sizeItModel();
const plan = (machines: number, people: number) => sizeItPlan(model, { machines, people });
const source = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

describe('the plan a size lands on (boundaries from the constants)', () => {
  const pro = PLAN_FLOATING_LICENCES.PROFESSIONAL.max ?? 0;
  const proUsers = getPlanBaseLimits('PROFESSIONAL', 'paid').maxUsers ?? 0;
  const business = PLAN_FLOATING_LICENCES.BUSINESS.max ?? 0;

  it('reads its ceilings from PLAN_FLOATING_LICENCES and PLAN_CAPS', () => {
    expect(model.ladder).toEqual([
      {
        plan: 'community',
        machines: PLAN_LIMIT_TABLE.COMMUNITY.floatingLicences.max,
        people: getPlanBaseLimits('COMMUNITY', 'paid').maxUsers,
      },
      { plan: 'professional', machines: pro, people: proUsers },
      { plan: 'business', machines: business, people: null },
      { plan: 'enterprise', machines: null, people: null },
    ]);
    expect([pro, proUsers, business, PLAN_FLOATING_LICENCES.ENTERPRISE.min]).toEqual([
      5, 25, 39, 40,
    ]);
  });

  it('1 machine and 1 person: Free account', () => {
    expect(plan(1, 1)).toBe('community');
  });

  it('a second machine or a second person: Professional', () => {
    expect(plan(2, 1)).toBe('professional');
    expect(plan(1, 2)).toBe('professional');
  });

  it('5 machines and 25 people: Professional, its last size', () => {
    expect(plan(pro, proUsers)).toBe('professional');
  });

  it('one past either Professional ceiling: Business (6/6, 6/1, 5/26)', () => {
    expect(plan(6, 6)).toBe('business');
    expect(plan(pro + 1, 1)).toBe('business');
    expect(plan(pro, proUsers + 1)).toBe('business');
  });

  it('39 machines: Business, at any number of people', () => {
    expect(plan(business, 1)).toBe('business');
    expect(plan(business, 5000)).toBe('business');
  });

  it('40 machines or more: Enterprise', () => {
    expect(plan(business + 1, 1)).toBe('enterprise');
    expect(plan(50, 60)).toBe('enterprise');
    expect(plan(SIZE_IT_MAX, SIZE_IT_MAX)).toBe('enterprise');
  });

  it('the differentiators the result names hold: Business enforces SSO and has no user limit, Professional does not', () => {
    expect(factFor('ssoDirectory', 'business').kind).toBe('included');
    expect(factFor('ssoDirectory', 'professional').kind).not.toBe('included');
    expect(getPlanBaseLimits('BUSINESS', 'paid').maxUsers).toBeNull();
  });

  it('3 machines and 5 people (the teams default): Professional', () => {
    expect(plan(3, 5)).toBe('professional');
  });
});

describe('the totals', () => {
  it('the teams default, Professional with 3 licenses: $159 a month, $1,650 a year, saves $258', () => {
    expect(sizeItTotals(model, 'professional', 3)).toEqual({
      licenses: 3,
      monthly: 159,
      yearly: 1650,
      saved: 258,
    });
  });

  it('Business, 12 licenses: $804 a month, $8,400 a year, saves $1,248', () => {
    expect(sizeItTotals(model, 'business', 12)).toEqual({
      licenses: 12,
      monthly: 804,
      yearly: 8400,
      saved: 1248,
    });
  });

  it('a free plan is zero and Enterprise is never priced', () => {
    expect(sizeItTotals(model, 'community', 1)).toEqual({
      licenses: 0,
      monthly: 0,
      yearly: 0,
      saved: 0,
    });
    expect(sizeItTotals(model, 'enterprise', 50)).toBeNull();
    expect(sizeItTotals(model, 'enterprise', 50, 19)).toBeNull();
  });

  it('with VAT every figure is the net one times (1 + rate), as the VAT toggle prices the table', () => {
    for (const [machines, people] of [
      [3, 4],
      [12, 8],
      [39, 39],
    ]) {
      const p = plan(machines, people);
      const net = sizeItTotals(model, p, machines);
      const gross = sizeItTotals(model, p, machines, 19);
      expect(gross?.monthly).toBeCloseTo((net?.monthly ?? 0) * 1.19, 6);
      expect(gross?.yearly).toBeCloseTo((net?.yearly ?? 0) * 1.19, 6);
      expect(gross?.saved).toBeCloseTo((net?.saved ?? 0) * 1.19, 6);
    }
    // One license with VAT is the table's per-license price with VAT (PricingVatToggle: base price times the factor).
    const one = sizeItTotals(model, 'professional', 1, 25.5);
    expect(one?.monthly).toBeCloseTo(
      (PLAN_PRICING.PROFESSIONAL.monthlyPriceCents / 100) * 1.255,
      6
    );
    expect(one?.yearly).toBeCloseTo((PLAN_PRICING.PROFESSIONAL.annualPriceCents / 100) * 1.255, 6);
  });
});

// The calculator prices through the account worker's plan resolver (POST /pricing/estimate). Where the private
// account package is present, its resolver is run for the same inputs; the totals must match it to the cent.
const resolverPath = fileURLToPath(
  new URL('../../../../../../private/account/src/pricing/plan-resolver.ts', import.meta.url)
);
describe.skipIf(!existsSync(resolverPath))(
  'the totals equal the calculator (plan-resolver.ts)',
  () => {
    // Two people: the no-account Free license (which the calculator offers to one person on a few machines) is out.
    const SIZES: [number, number][] = [
      [2, 2],
      [3, 4],
      [3, 5],
      [5, 25],
      [6, 6],
      [12, 8],
      [39, 100],
    ];

    it.each(SIZES)(
      '%i machines, %i people: same plan, monthly and yearly totals and saving',
      async (machines, people) => {
        const { resolvePlan } = await import(
          '../../../../../../private/account/src/pricing/plan-resolver'
        );
        const { toPublicCatalog } = await import(
          '../../../../../../private/account/src/pricing/public-catalog'
        );
        const { CATALOG } = await import(
          '../../../../../../private/account/src/pricing/catalog.default'
        );
        const catalog = toPublicCatalog(CATALOG);
        const resolve = (term: string) =>
          resolvePlan(
            {
              floatingLicences: machines,
              largestMachineCpus: 1,
              users: people,
              repositories: 0,
              eligibility: { kind: 'unspecified' },
              term,
            },
            catalog
          );
        const monthly = resolve('monthly');
        const yearly = resolve('y1');
        const p = plan(machines, people);
        expect(monthly.tier).toBe(p.toUpperCase());
        for (const vat of [0, 19]) {
          const totals = sizeItTotals(model, p, machines, vat);
          const factor = 1 + vat / 100;
          expect(totals?.licenses).toBe(monthly.floatingLicences);
          expect(Math.round((totals?.monthly ?? 0) * 100)).toBe(
            Math.round(monthly.price.pricePerPeriodCents * factor)
          );
          expect(Math.round((totals?.yearly ?? 0) * 100)).toBe(
            Math.round(yearly.price.pricePerPeriodCents * factor)
          );
          expect(Math.round((totals?.saved ?? 0) * 100)).toBe(
            Math.round(
              ((yearly.price.monthlyPerYearCents ?? 0) - yearly.price.pricePerPeriodCents) * factor
            )
          );
        }
      }
    );

    it('40 machines: the calculator lands on Enterprise too, which the bar never prices', async () => {
      const { resolvePlan } = await import(
        '../../../../../../private/account/src/pricing/plan-resolver'
      );
      const { toPublicCatalog } = await import(
        '../../../../../../private/account/src/pricing/public-catalog'
      );
      const { CATALOG } = await import(
        '../../../../../../private/account/src/pricing/catalog.default'
      );
      const r = resolvePlan(
        {
          floatingLicences: 40,
          largestMachineCpus: 1,
          users: 60,
          repositories: 0,
          eligibility: { kind: 'unspecified' },
          term: 'y1',
        },
        toPublicCatalog(CATALOG)
      );
      expect(r.tier).toBe('ENTERPRISE');
      expect(plan(40, 60)).toBe('enterprise');
    });
  }
);

describe('the slider stops (from the constants)', () => {
  const pro = PLAN_FLOATING_LICENCES.PROFESSIONAL.max ?? 0;
  const business = PLAN_FLOATING_LICENCES.BUSINESS.max ?? 0;
  const enterprise = PLAN_LIMIT_TABLE.ENTERPRISE.floatingLicences.min;
  const proUsers = getPlanBaseLimits('PROFESSIONAL', 'paid').maxUsers ?? 0;
  const machines = model.stops.machines;
  const people = model.stops.people;

  it('machines stop at 1 to 10, 12, 15, 20, 25, 30, 35, 39 and 40 (or more), on every plan boundary', () => {
    expect(machines).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 35, 39, 40]);
    for (const boundary of [pro, pro + 1, business, enterprise])
      expect(machines).toContain(boundary);
  });

  it('people stop at 1 to 6, 8, 10, 15, 20, 25 and 26 (or more)', () => {
    expect(people).toEqual([1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 26]);
    expect(people).toContain(proUsers);
    expect(people[people.length - 1]).toBe(proUsers + 1);
  });

  it('the model carries no track labels: each label shows its value instead', () => {
    expect(Object.keys(model)).toEqual([
      'ladder',
      'prices',
      'licenceMax',
      'defaults',
      'stops',
      'freePro',
    ]);
  });

  it('every stop lands on the plan the count names, and each plan boundary is a stop', () => {
    expect(
      sizeItPlan(model, { machines: stopValue(machines, machines.indexOf(pro)), people: 1 })
    ).toBe('professional');
    expect(
      sizeItPlan(model, { machines: stopValue(machines, machines.indexOf(business)), people: 1 })
    ).toBe('business');
    expect(
      sizeItPlan(model, { machines: stopValue(machines, machines.length - 1), people: 1 })
    ).toBe('enterprise');
    expect(
      sizeItPlan(model, { machines: 1, people: stopValue(people, people.indexOf(proUsers)) })
    ).toBe('professional');
    expect(sizeItPlan(model, { machines: 1, people: stopValue(people, people.length - 1) })).toBe(
      'business'
    );
  });

  it('a count from the address keeps its value and the thumb rests on the stop at or below it (17 on 15)', () => {
    expect(stopValue(machines, stopIndex(machines, 17))).toBe(15);
    expect(stopValue(machines, stopIndex(machines, 11))).toBe(10);
    expect(stopValue(people, stopIndex(people, 7))).toBe(6);
    expect(sizeItPlan(model, { machines: 17, people: 1 })).toBe('business');
  });

  it('never confuses 39 and 40: 39 is its own stop (Business), 40 and up rest on 40+ (Enterprise)', () => {
    expect(stopIndex(machines, 39)).toBe(machines.length - 2);
    expect(stopIndex(machines, 40)).toBe(machines.length - 1);
    expect(stopIndex(machines, 41)).toBe(machines.length - 1);
    expect(stopIndex(machines, SIZE_IT_MAX)).toBe(machines.length - 1);
    expect(isOrMore(machines, 39)).toBe(false);
    expect(isOrMore(machines, 40)).toBe(true);
    expect(sizeItPlan(model, { machines: 39, people: 1 })).toBe('business');
    expect(sizeItPlan(model, { machines: 40, people: 1 })).toBe('enterprise');
  });

  it('a stop index out of range clamps to the ends', () => {
    expect(stopValue(machines, -3)).toBe(1);
    expect(stopValue(machines, 99)).toBe(40);
    expect(stopIndex(machines, 0)).toBe(0);
  });
  it('the track fills to the stop: 0 on the first, 1 on the last, 39 short of the end', () => {
    expect(stopFraction(machines, 0)).toBe(0);
    expect(stopFraction(machines, machines.length - 1)).toBe(1);
    expect(stopFraction(machines, machines.indexOf(39))).toBeCloseTo(16 / 17);
    expect(stopFraction(machines, 99)).toBe(1);
    expect(stopFraction([1], 0)).toBe(0);
  });

  it('a tick marks each plan boundary inside the track: 5 and 39 machines, 25 people', () => {
    const ticks = (field: 'machines' | 'people') =>
      boundaryTicks(model, field).map((tick) => tick.value);
    expect(ticks('machines')).toEqual([pro, business]);
    expect(ticks('people')).toEqual([proUsers]);
    for (const tick of boundaryTicks(model, 'machines'))
      expect(tick.at).toBe(stopFraction(machines, machines.indexOf(tick.value)));
  });
});

describe('the audience switch (PT11)', () => {
  it('Individuals shows No account, Free account and Professional; teams Professional, Business and Enterprise', () => {
    expect(AUDIENCE_VIEWS).toEqual(['you', 'teams', 'all']);
    expect(AUDIENCE_COLUMNS.you).toEqual(['free', 'community', 'professional']);
    expect(AUDIENCE_COLUMNS.teams).toEqual(['professional', 'business', 'enterprise']);
    // Every main column is in at least one audience, so the five plans are all reachable.
    expect(new Set([...AUDIENCE_COLUMNS.you, ...AUDIENCE_COLUMNS.teams])).toEqual(
      new Set(MAIN_COLUMNS)
    );
    // The fold adds free Professional for individuals, beside Professional.
    expect(AUDIENCE_FOLD_COLUMNS.you).toEqual([
      'free',
      'community',
      'professionalFree',
      'professional',
    ]);
    expect(AUDIENCE_FOLD_COLUMNS.teams).toEqual(AUDIENCE_COLUMNS.teams);
    for (const set of Object.values(AUDIENCE_FOLD_COLUMNS)) {
      expect(set.every((col) => FOLD_COLUMNS.includes(col as ColumnId))).toBe(true);
      // In the table's order.
      expect([...set]).toEqual(FOLD_COLUMNS.filter((col) => set.includes(col)));
    }
  });

  it('the switch follows the sliders: a plan the shown audience lacks switches it, Professional keeps either', () => {
    expect(audienceFor('community', 'teams')).toBe('you');
    expect(audienceFor('business', 'you')).toBe('teams');
    expect(audienceFor('enterprise', 'you')).toBe('teams');
    expect(audienceFor('professional', 'you')).toBe('you');
    expect(audienceFor('professional', 'teams')).toBe('teams');
    expect(audienceFor('community', 'you')).toBe('you');
  });

  it('the defaults: Individuals 1/1 lights Free account beside Professional; teams 3/5 lights Professional beside Business; All plans opens at 1/1', () => {
    expect(model.defaults).toEqual(SIZE_IT_DEFAULTS);
    expect(model.defaults.you).toEqual({ machines: 1, people: 1 });
    expect(model.defaults.teams).toEqual({ machines: 3, people: 5 });
    expect(viewDefaults(model, 'you')).toEqual({ machines: 1, people: 1 });
    expect(viewDefaults(model, 'teams')).toEqual({ machines: 3, people: 5 });
    expect(viewDefaults(model, 'all')).toEqual({ machines: 1, people: 1 });
    const you = sizeItPlan(model, model.defaults.you);
    const teams = sizeItPlan(model, model.defaults.teams);
    expect(you).toBe('community');
    expect(teams).toBe('professional');
    // Each default lands inside its own audience, so opening a tab never switches it.
    expect(audienceFor(you, 'you')).toBe('you');
    expect(audienceFor(teams, 'teams')).toBe('teams');
    expect(pairFor(you, AUDIENCE_COLUMNS.you)).toEqual(['community', 'professional']);
    expect(pairFor(teams, AUDIENCE_COLUMNS.teams)).toEqual(['professional', 'business']);
    expect(AUDIENCE_PAIR).toEqual({
      you: ['community', 'professional'],
      teams: ['professional', 'business'],
    });
  });

  it('the phone picker pairs a plan with the next visible one, or the one below the last', () => {
    expect(pairFor('professional', AUDIENCE_COLUMNS.you)).toEqual(['professional', 'community']);
    expect(pairFor('enterprise', AUDIENCE_COLUMNS.teams)).toEqual(['enterprise', 'business']);
    expect(pairFor('business', MAIN_COLUMNS)).toEqual(['business', 'enterprise']);
    expect(pairFor('business', AUDIENCE_COLUMNS.you)).toEqual(['free', 'community']);
  });

  it('a fold cell always shows its own value: no merged band hides which plan a value belongs to', () => {
    const cell = source('../PlanCell.astro');
    expect(cell).not.toContain('pt-band');
    expect(cell).not.toContain('data-merge');
    for (const row of Object.values(FOLD_SECTIONS).flat()) {
      for (const col of FOLD_COLUMNS)
        expect(factFor(row, col as ColumnId), `${row}/${col}`).toBeTruthy();
    }
  });
});

describe('the result', () => {
  const freePro = freeProfessionalFacts();

  it('"May be free" shows for a Professional size free Professional can hold, never for another plan', () => {
    expect(model.freePro).toEqual({ machines: freePro.machines, people: freePro.specialUsers });
    expect(mayBeFree(model, 'professional', { machines: freePro.machines, people: 2 })).toBe(true);
    expect(mayBeFree(model, 'professional', { machines: freePro.machines + 1, people: 2 })).toBe(
      false
    );
    expect(
      mayBeFree(model, 'professional', { machines: 1, people: freePro.specialUsers + 1 })
    ).toBe(false);
    expect(mayBeFree(model, 'community', { machines: 1, people: 1 })).toBe(false);
    expect(mayBeFree(model, 'business', { machines: 1, people: 30 })).toBe(false);
    // The teams default (3 machines, 5 people) may be free for education or open source.
    expect(mayBeFree(model, 'professional', model.defaults.teams)).toBe(true);
  });

  it('the plan buttons ask for the machines as licenses, within what the plan sells', () => {
    expect(model.licenceMax).toEqual({
      professional: PLAN_FLOATING_LICENCES.PROFESSIONAL.max,
      business: PLAN_FLOATING_LICENCES.BUSINESS.max,
    });
    expect(licencesFor(model, 'professional', 3)).toBe(3);
    expect(licencesFor(model, 'professional', 17)).toBe(5);
    expect(licencesFor(model, 'business', 17)).toBe(17);
    expect(licencesFor(model, 'business', 400)).toBe(39);
    expect(licencesFor(model, 'business', 0)).toBe(1);
  });
});

describe('the page address', () => {
  it('a plain visit opens Individuals at 1 machine and 1 person', () => {
    expect(sizeItStart(model, '', '')).toEqual({
      audience: 'you',
      counts: { machines: 1, people: 1 },
      addressed: false,
    });
    expect(sizeItStart(model, '#faq-machines', '').audience).toBe('you');
  });

  it('#teams opens teams at 3 and 5 (Professional); #you opens Individuals; #all opens All plans at 1 and 1', () => {
    expect(sizeItStart(model, '#teams', '')).toEqual({
      audience: 'teams',
      counts: { machines: 3, people: 5 },
      addressed: true,
    });
    expect(sizeItStart(model, '#you', '')).toEqual({
      audience: 'you',
      counts: { machines: 1, people: 1 },
      addressed: true,
    });
    expect(sizeItStart(model, '#all', '')).toEqual({
      audience: 'all',
      counts: { machines: 1, people: 1 },
      addressed: true,
    });
    expect(audienceFromHash('#teams')).toBe('teams');
    expect(audienceFromHash('#you')).toBe('you');
    expect(audienceFromHash('#all')).toBe('all');
    expect(audienceFromHash('#plans')).toBeNull();
    expect(audienceFromHash('')).toBeNull();
  });

  it('the remembered slider values survive a reload and a link to #all; a button that cannot show them opens its own', () => {
    const kept = { machines: 12, people: 20 };
    expect(sizeItStart(model, '', '', 'teams', kept)).toEqual({
      audience: 'teams',
      counts: kept,
      addressed: false,
    });
    expect(sizeItStart(model, '#all', '', 'teams', kept)).toEqual({
      audience: 'all',
      counts: kept,
      addressed: true,
    });
    expect(sizeItStart(model, '', '', 'all', kept).counts).toEqual(kept);
    // Only the memory named Individuals: the button that shows Business opens, with the values.
    expect(sizeItStart(model, '', '', 'you', kept)).toEqual({
      audience: 'teams',
      counts: kept,
      addressed: false,
    });
    // The address names Individuals, which cannot show Business: its defaults.
    expect(sizeItStart(model, '#you', '', 'teams', kept)).toEqual({
      audience: 'you',
      counts: viewDefaults(model, 'you'),
      addressed: true,
    });
    // ?machines= still wins; garbage is ignored.
    expect(sizeItStart(model, '', '?machines=2&people=1', 'all', kept).counts).toEqual({
      machines: 2,
      people: 1,
    });
    expect(sizeItStart(model, '', '', 'you', { machines: 'x' }).counts).toEqual(
      viewDefaults(model, 'you')
    );
    expect(storedCounts(null)).toBeNull();
    expect(storedCounts({ machines: 3, people: 0 })).toBeNull();
  });

  it('the remembered choice opens a plain visit; a hash wins over it', () => {
    expect(sizeItStart(model, '', '', 'teams').audience).toBe('teams');
    expect(sizeItStart(model, '', '', 'teams').addressed).toBe(false);
    expect(sizeItStart(model, '#you', '', 'teams').audience).toBe('you');
    expect(sizeItStart(model, '', '', 'all').audience).toBe('all');
    expect(sizeItStart(model, '#teams', '', 'all').audience).toBe('teams');
    expect(sizeItStart(model, '', '', 'garbage').audience).toBe('you');
  });

  it('?machines=N&people=M wins over the hash, and the audience follows its plan', () => {
    expect(sizeItStart(model, '', '?machines=12&people=8')).toEqual({
      audience: 'teams',
      counts: { machines: 12, people: 8 },
      addressed: true,
    });
    expect(sizeItStart(model, '#you', '?machines=12&people=8').audience).toBe('teams');
    expect(sizeItStart(model, '#teams', '?machines=1&people=1')).toEqual({
      audience: 'you',
      counts: { machines: 1, people: 1 },
      addressed: true,
    });
    // Professional is in both: the hash keeps its audience.
    expect(sizeItStart(model, '#teams', '?machines=3&people=4').audience).toBe('teams');
    expect(sizeItStart(model, '#you', '?machines=3&people=4').audience).toBe('you');
    // All plans shows every plan, so the size never moves it.
    expect(sizeItStart(model, '#all', '?machines=12&people=8')).toEqual({
      audience: 'all',
      counts: { machines: 12, people: 8 },
      addressed: true,
    });
    expect(sizeItStart(model, '', '?people=60&machines=50').counts).toEqual({
      machines: 50,
      people: 60,
    });
  });

  it('one count alone takes 1 for the other; a bad count is ignored; a huge one is clamped', () => {
    const counts = (search: string) => sizeItStart(model, '', search).counts;
    expect(counts('?machines=3')).toEqual({ machines: 3, people: 1 });
    expect(counts('?people=30')).toEqual({ machines: 1, people: 30 });
    expect(counts('?machines=abc&people=0')).toEqual(model.defaults.you);
    expect(counts('?machines=-4')).toEqual(model.defaults.you);
    expect(counts('?machines=2.7&people=1')).toEqual({ machines: 2, people: 1 });
    expect(counts('?machines=1e9')).toEqual({ machines: SIZE_IT_MAX, people: 1 });
  });

  it('sizeCount takes whole positive counts only', () => {
    expect(sizeCount('')).toBeNull();
    expect(sizeCount(null)).toBeNull();
    expect(sizeCount('0')).toBeNull();
    expect(sizeCount(' 7 ')).toBe(7);
    expect(sizeCount(12)).toBe(12);
  });
});

describe('one label everywhere: "Machines active at once"', () => {
  const { pricing } = (
    en as unknown as {
      pages: {
        pricing: {
          table: { rows: { machines: { label: string } } };
          calculator: { fields: Record<string, string> };
          sizeIt: {
            machines: { label: string; labelValue: string };
            people: { label: string; labelValue: string };
          };
        };
      };
    }
  ).pages;
  it('the table row and the slider read the same words; the quote form asks no machines or users again', () => {
    const label = pricing.table.rows.machines.label;
    expect(label).toBe('Machines active at once');
    expect(pricing.sizeIt.machines.label).toBe(label);
    expect(pricing.calculator.fields.licenses).toBeUndefined();
    expect(pricing.calculator.fields.users).toBeUndefined();
  });

  it('each slider label shows its value after its name, so the visible label holds the accessible name', () => {
    for (const field of [pricing.sizeIt.machines, pricing.sizeIt.people]) {
      expect(field.labelValue.startsWith(field.label)).toBe(true);
      expect(field.labelValue).toContain('{{value}}');
    }
  });
});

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
