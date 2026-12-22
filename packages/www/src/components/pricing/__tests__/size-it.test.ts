/**
 * "Size it" and the audience switch (PLAN-pricing-audience-tabs.md PT1b, PT11; R9b): the plan each size lands on at
 * every boundary, read from the constants; the slider stops and the value each label shows ("40 or more"); totals
 * equal to the calculator's for the same plan, licenses and term, with VAT off and on; the columns each audience
 * shows, the switch following the sliders, the defaults, `#you`, `#teams` and `#all` and the ?machines=&people= deep
 * links; and the markup that keeps the block accessible, on the table's columns, and the table whole without script.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getPlanBaseLimits, PLAN_FLOATING_LICENCES } from '@rediacc/shared/subscription/constants';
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
