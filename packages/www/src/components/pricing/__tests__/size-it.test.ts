/**
 * "Size it" and the audience switch (PLAN-pricing-audience-tabs.md PT1b, PT11; R9b; four sliders by operator decision
 * 2026-12-22): the slider stops, the ticks and the "over N" stop; the columns each audience shows, the switch following
 * the sliders, the defaults, `#you`, `#teams` and `#all`, the ?machines=&people=&size=&apps= deep links and the values
 * an older visit stored. The plan and the licenses each size lands on are size-it-plans.test.ts, the totals
 * size-it-totals.test.ts, the markup size-it-markup.test.ts.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '../../../i18n/translations/en.json';
import { type ColumnId, FOLD_COLUMNS, freeProfessionalFacts, MAIN_COLUMNS } from '../plan-table';
import { FOLD_SECTIONS, factFor } from '../plan-table-facts';
import {
  AUDIENCE_COLUMNS,
  AUDIENCE_FOLD_COLUMNS,
  AUDIENCE_PAIR,
  AUDIENCE_VIEWS,
  audienceFor,
  audienceFromHash,
  ceilingOf,
  elsewhereFor,
  isOpenEnded,
  isOver,
  licencesFor,
  mayBeFree,
  pairFor,
  SIZE_IT_FIELDS,
  SIZE_IT_MAX,
  type SizeItCounts,
  type SizeItField,
  sizeCount,
  sizeItPlan,
  sizeItStart,
  stopFraction,
  stopIndex,
  stopValue,
  storedCounts,
  viewDefaults,
} from '../size-it';
import { SIZE_IT_DEFAULTS, sizeItModel } from '../size-it-model';

const model = sizeItModel();
/** Individuals' defaults with some counts changed. */
const at = (counts: Partial<SizeItCounts>): SizeItCounts => ({
  ...SIZE_IT_DEFAULTS.you,
  ...counts,
});
const source = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

describe('the slider stops (from the constants)', () => {
  const { machines, people, size, apps } = model.stops;

  it('grow faster and faster, on every plan boundary, to "over N" or "N or more"', () => {
    expect(machines).toEqual([1, 2, 3, 4, 5, 10, 15, 20, 25, 50, 100, 195, 196]);
    expect(people).toEqual([1, 2, 3, 5, 10, 25, 50, 100, 250, 500]);
    expect(size).toEqual([1, 5, 10, 25, 50, 100, 250, 500, 501]);
    expect(apps).toEqual([1, 3, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 9750, 9751]);
  });

  it('hold every ceiling of every plan, read from the constants', () => {
    for (const offer of model.offers) {
      for (const field of SIZE_IT_FIELDS) {
        const ceiling = ceilingOf(offer, field);
        if (ceiling !== null)
          expect(model.stops[field], `${offer.plan} ${field}`).toContain(ceiling);
      }
    }
  });

  it('only people have no self-serve limit, so only their last stop reads "or more"', () => {
    expect(SIZE_IT_FIELDS.filter((field) => isOpenEnded(model, field))).toEqual(['people']);
    expect(isOver(people, 500)).toBe(true);
    expect(isOver(people, 499)).toBe(false);
  });

  it('every audience default is a stop, so the thumb rests on the count the label shows', () => {
    for (const counts of [SIZE_IT_DEFAULTS.you, SIZE_IT_DEFAULTS.teams]) {
      for (const field of SIZE_IT_FIELDS)
        expect(model.stops[field], field).toContain(counts[field]);
    }
  });

  it('the model carries figures only', () => {
    expect(Object.keys(model)).toEqual([
      'offers',
      'prices',
      'defaults',
      'stops',
      'freePro',
      'freeProEveryone',
    ]);
  });

  it('a count from the address keeps its value and the thumb rests on the stop at or below it (17 on 15)', () => {
    expect(stopValue(machines, stopIndex(machines, 17))).toBe(15);
    expect(stopValue(people, stopIndex(people, 7))).toBe(5);
    expect(stopValue(size, stopIndex(size, 120))).toBe(100);
    expect(stopIndex(size, 3)).toBe(0);
    expect(stopValue(machines, stopIndex(machines, 30))).toBe(25);
  });

  it('never confuses the largest self-serve size with the stop past it', () => {
    expect(isOver(machines, 195)).toBe(false);
    expect(isOver(machines, 196)).toBe(true);
    expect(isOver(machines, SIZE_IT_MAX)).toBe(true);
    expect(stopIndex(machines, SIZE_IT_MAX)).toBe(machines.length - 1);
    // The highest stop is inside what the address takes.
    for (const field of SIZE_IT_FIELDS)
      expect(model.stops[field].at(-1) ?? 0).toBeLessThanOrEqual(SIZE_IT_MAX);
  });

  it('a stop index out of range clamps to the ends', () => {
    expect(stopValue(machines, -3)).toBe(1);
    expect(stopValue(machines, 99)).toBe(196);
    expect(stopIndex(machines, 0)).toBe(0);
  });

  it('the track fills to the stop: 0 on the first, 1 on the last', () => {
    expect(stopFraction(machines, 0)).toBe(0);
    expect(stopFraction(machines, machines.length - 1)).toBe(1);
    expect(stopFraction(machines, machines.indexOf(195))).toBeCloseTo(11 / 12);
    expect(stopFraction(machines, 99)).toBe(1);
    expect(stopFraction([1], 0)).toBe(0);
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

  /** The audience at each value one slider passes, in that order, with the other sliders as given. */
  const drag = (
    field: SizeItField,
    values: readonly number[],
    others: Partial<SizeItCounts> = {}
  ) => values.map((n) => audienceFor(model, at({ ...others, [field]: n })));

  it('one person on the Free account or Professional is an individual; more people, Business and Enterprise are teams', () => {
    expect(audienceFor(model, at({}))).toBe('you');
    expect(audienceFor(model, at({ machines: 25 }))).toBe('you');
    expect(audienceFor(model, at({ people: 2 }))).toBe('teams');
    expect(audienceFor(model, at({ machines: 50 }))).toBe('teams');
    expect(audienceFor(model, at({ machines: 196 }))).toBe('teams');
  });

  it('a slider up and back down switches there and back', () => {
    expect(drag('machines', [4, 50, 4, 1])).toEqual(['you', 'teams', 'you', 'you']);
    expect(drag('people', [1, 2, 1], { machines: 4 })).toEqual(['you', 'teams', 'you']);
  });

  it('every slider gives the same audience at a stop from either direction, and its table shows the plan', () => {
    for (const field of SIZE_IT_FIELDS) {
      const stops = model.stops[field];
      const down = [...stops].reverse();
      for (const others of [{}, { machines: 4 }, { people: 2 }, { apps: 250 }, { size: 250 }]) {
        expect(drag(field, down, others).reverse(), field).toEqual(drag(field, stops, others));
        for (const n of stops) {
          const counts = at({ ...others, [field]: n });
          expect(AUDIENCE_COLUMNS[audienceFor(model, counts)]).toContain(sizeItPlan(model, counts));
        }
      }
    }
  });

  it('the defaults: Individuals lights Free account beside Professional; teams Professional beside Business; All plans opens as Individuals', () => {
    expect(model.defaults).toEqual({
      you: { machines: 1, people: 1, size: 1, apps: 1 },
      teams: { machines: 3, people: 5, size: 50, apps: 10 },
    });
    expect(viewDefaults(model, 'you')).toEqual(SIZE_IT_DEFAULTS.you);
    expect(viewDefaults(model, 'teams')).toEqual(SIZE_IT_DEFAULTS.teams);
    expect(viewDefaults(model, 'all')).toEqual(SIZE_IT_DEFAULTS.you);
    const you = sizeItPlan(model, model.defaults.you);
    const teams = sizeItPlan(model, model.defaults.teams);
    expect(you).toBe('community');
    expect(teams).toBe('professional');
    // Each default lands inside its own audience, so opening a tab never switches it.
    expect(audienceFor(model, model.defaults.you)).toBe('you');
    expect(audienceFor(model, model.defaults.teams)).toBe('teams');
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
    // A plan the view lacks: the two visible plans nearest to it.
    expect(pairFor('business', AUDIENCE_COLUMNS.you)).toEqual(['community', 'professional']);
    expect(pairFor('community', AUDIENCE_COLUMNS.teams)).toEqual(['professional', 'business']);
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

  it('the free option shows for a Professional size free Professional can hold, never for another plan', () => {
    // 3 machine slots, 3 different machines a month each.
    expect(model.freePro).toEqual({
      machines: 9,
      people: freePro.specialUsers,
      size: 100,
      apps: freePro.repositories,
    });
    expect(model.freeProEveryone).toBe(freePro.users);
    expect(mayBeFree(model, 'professional', model.freePro)).toBe('special');
    for (const field of SIZE_IT_FIELDS) {
      const past = { ...model.freePro, [field]: model.freePro[field] + 1 };
      expect(mayBeFree(model, 'professional', past), field).toBeNull();
    }
    expect(mayBeFree(model, 'business', at({ people: 2 }))).toBeNull();
    // The teams default may be free for education or open source.
    expect(mayBeFree(model, 'professional', SIZE_IT_DEFAULTS.teams)).toBe('special');
  });

  it('the free option shows from 1 machine and 2 people to 10 people, and never for Business', () => {
    const shows = (counts: Partial<SizeItCounts>) =>
      mayBeFree(model, sizeItPlan(model, at(counts)), at(counts)) !== null;
    expect(shows({ people: 2 })).toBe(true);
    // Education and open-source projects have 10 users.
    expect(shows({ people: 10 })).toBe(true);
    expect(shows({ people: 11 })).toBe(false);
    expect([shows({ machines: 9 }), shows({ machines: 10 })]).toEqual([true, false]);
    expect([shows({ size: 100 }), shows({ size: 101 })]).toEqual([true, false]);
    expect([shows({ apps: 25 }), shows({ apps: 26 })]).toEqual([true, false]);
    // The free account is free already.
    expect(shows({})).toBe(false);
    for (const people of model.stops.people)
      for (const apps of model.stops.apps) {
        const counts = at({ people, apps });
        if (sizeItPlan(model, counts) === 'business') expect(shows(counts)).toBe(false);
      }
  });

  it('each plan button asks for the licenses the size needs of that plan, within what the plan sells', () => {
    expect(licencesFor(model, 'professional', SIZE_IT_DEFAULTS.teams)).toBe(1);
    expect(licencesFor(model, 'professional', at({ machines: 12 }))).toBe(3);
    // 300 apps: 3 Professional licenses or 2 Business ones.
    expect(licencesFor(model, 'professional', at({ apps: 300 }))).toBe(3);
    expect(licencesFor(model, 'business', at({ apps: 300 }))).toBe(2);
    // Past the plan's range, or a size the plan cannot hold for another reason.
    expect(licencesFor(model, 'professional', at({ machines: 60 }))).toBe(5);
    expect(licencesFor(model, 'business', at({ machines: 400 }))).toBe(39);
    expect(licencesFor(model, 'professional', at({ machines: 12, people: 30, size: 400 }))).toBe(3);
  });
});

describe('the page address', () => {
  it('a plain visit opens Individuals at its defaults', () => {
    expect(sizeItStart(model, '', '')).toEqual({
      audience: 'you',
      counts: SIZE_IT_DEFAULTS.you,
      addressed: false,
      own: false,
    });
    expect(sizeItStart(model, '#faq-machines', '').audience).toBe('you');
  });

  it('#teams opens the teams size; #you opens Individuals; #all opens All plans at the Individuals size', () => {
    expect(sizeItStart(model, '#teams', '')).toEqual({
      audience: 'teams',
      counts: SIZE_IT_DEFAULTS.teams,
      addressed: true,
      own: false,
    });
    expect(sizeItStart(model, '#you', '')).toEqual({
      audience: 'you',
      counts: SIZE_IT_DEFAULTS.you,
      addressed: true,
      own: false,
    });
    expect(sizeItStart(model, '#all', '')).toEqual({
      audience: 'all',
      counts: SIZE_IT_DEFAULTS.you,
      addressed: true,
      own: false,
    });
    expect(audienceFromHash('#teams')).toBe('teams');
    expect(audienceFromHash('#you')).toBe('you');
    expect(audienceFromHash('#all')).toBe('all');
    expect(audienceFromHash('#plans')).toBeNull();
    expect(audienceFromHash('')).toBeNull();
  });

  it('a remembered size survives a reload and every link to a button: a button never replaces it', () => {
    const kept = { machines: 12, people: 30, size: 200, apps: 40 };
    expect(sizeItStart(model, '', '', 'teams', kept)).toEqual({
      audience: 'teams',
      counts: kept,
      addressed: false,
      own: true,
    });
    expect(sizeItStart(model, '#all', '', 'teams', kept)).toEqual({
      audience: 'all',
      counts: kept,
      addressed: true,
      own: true,
    });
    expect(sizeItStart(model, '', '', 'all', kept).counts).toEqual(kept);
    // Individuals was pressed by hand at a Business size: it stays pressed, with the values.
    expect(sizeItStart(model, '', '', 'you', kept)).toEqual({
      audience: 'you',
      counts: kept,
      addressed: false,
      own: true,
    });
    // The address names Individuals, which cannot show Business: the values stay, and a note says where Business is.
    expect(sizeItStart(model, '#you', '', 'teams', kept)).toEqual({
      audience: 'you',
      counts: kept,
      addressed: true,
      own: true,
    });
    // ?machines= still wins; garbage is ignored.
    expect(sizeItStart(model, '', '?machines=2&people=1', 'all', kept).counts).toEqual(
      at({ machines: 2 })
    );
    expect(sizeItStart(model, '', '', 'you', { machines: 'x' }).counts).toEqual(
      viewDefaults(model, 'you')
    );
    expect(storedCounts(model, null)).toBeNull();
    expect(storedCounts(model, { machines: 3, people: 0 })).toBeNull();
  });

  it('a remembered size with no button remembered opens the audience it belongs to', () => {
    const alone = at({ machines: 5 });
    expect(sizeItStart(model, '', '', null, alone).audience).toBe('you');
    expect(sizeItStart(model, '', '', null, at({ people: 5 })).audience).toBe('teams');
    expect(sizeItStart(model, '#teams', '', 'you', alone)).toEqual({
      audience: 'teams',
      counts: alone,
      addressed: true,
      own: true,
    });
  });

  it('a view that lacks the plan names the audience that has it, and only then', () => {
    expect(elsewhereFor(model, 'you', at({ machines: 50 }))).toBe('teams');
    expect(elsewhereFor(model, 'you', at({ size: 501 }))).toBe('teams');
    expect(elsewhereFor(model, 'teams', at({}))).toBe('you');
    // Professional is in both, and All plans lacks nothing.
    expect(elsewhereFor(model, 'you', at({ people: 5 }))).toBeNull();
    expect(elsewhereFor(model, 'teams', at({ machines: 5 }))).toBeNull();
    expect(elsewhereFor(model, 'all', at({ machines: 50 }))).toBeNull();
  });

  it('values the older two-slider block stored still open, with the new sliders at their defaults', () => {
    expect(sizeItStart(model, '', '', 'teams', { machines: 3, people: 5 })).toEqual({
      audience: 'teams',
      counts: at({ machines: 3, people: 5 }),
      addressed: false,
      own: true,
    });
    // Its last stops, "40 or more" machines and "26 or more" people.
    expect(storedCounts(model, { machines: 40, people: 26 })).toEqual(
      at({ machines: 40, people: 26 })
    );
    expect(storedCounts(model, { machines: 2, people: 2, size: 'x', apps: null })).toEqual(
      at({ machines: 2, people: 2 })
    );
  });

  it('the remembered choice opens a plain visit; a hash wins over it', () => {
    expect(sizeItStart(model, '', '', 'teams').audience).toBe('teams');
    expect(sizeItStart(model, '', '', 'teams').addressed).toBe(false);
    expect(sizeItStart(model, '#you', '', 'teams').audience).toBe('you');
    expect(sizeItStart(model, '', '', 'all').audience).toBe('all');
    expect(sizeItStart(model, '#teams', '', 'all').audience).toBe('teams');
    expect(sizeItStart(model, '', '', 'garbage').audience).toBe('you');
  });

  it('?machines=N&people=M, the older link, wins over the hash, and the audience follows its plan', () => {
    const counts = at({ machines: 12, people: 30 });
    expect(sizeItStart(model, '', '?machines=12&people=30')).toEqual({
      audience: 'teams',
      counts,
      addressed: true,
      own: true,
    });
    expect(sizeItStart(model, '#you', '?machines=12&people=30').audience).toBe('teams');
    expect(sizeItStart(model, '#teams', '?machines=1&people=1')).toEqual({
      audience: 'you',
      counts: SIZE_IT_DEFAULTS.you,
      addressed: true,
      own: true,
    });
    // The size wins over a hash that disagrees, on Professional too.
    expect(sizeItStart(model, '#teams', '?machines=3&people=4').audience).toBe('teams');
    expect(sizeItStart(model, '#you', '?machines=3&people=4').audience).toBe('teams');
    expect(sizeItStart(model, '#teams', '?machines=5&people=1').audience).toBe('you');
    // All plans shows every plan, so the size never moves it.
    expect(sizeItStart(model, '#all', '?machines=12&people=30')).toEqual({
      audience: 'all',
      counts,
      addressed: true,
      own: true,
    });
  });

  it('?size= and ?apps= join them; any one alone is enough, the others at their defaults', () => {
    const counts = (search: string) => sizeItStart(model, '', search).counts;
    expect(counts('?apps=300&size=200&people=60&machines=50')).toEqual({
      machines: 50,
      people: 60,
      size: 200,
      apps: 300,
    });
    expect(counts('?machines=3')).toEqual(at({ machines: 3 }));
    expect(counts('?people=30')).toEqual(at({ people: 30 }));
    expect(counts('?size=250')).toEqual(at({ size: 250 }));
    expect(counts('?apps=7')).toEqual(at({ apps: 7 }));
  });

  it('a bad count is ignored, a huge one clamped, a small app keeps its size', () => {
    const counts = (search: string) => sizeItStart(model, '', search).counts;
    expect(counts('?machines=abc&people=0')).toEqual(SIZE_IT_DEFAULTS.you);
    expect(counts('?machines=-4')).toEqual(SIZE_IT_DEFAULTS.you);
    expect(counts('?machines=2.7&people=1')).toEqual(at({ machines: 2 }));
    expect(counts('?machines=1e9')).toEqual(at({ machines: SIZE_IT_MAX }));
    expect(counts('?size=2')).toEqual(at({ size: 2 }));
  });

  it('sizeCount takes whole positive counts only', () => {
    expect(sizeCount('')).toBeNull();
    expect(sizeCount(null)).toBeNull();
    expect(sizeCount('0')).toBeNull();
    expect(sizeCount(' 7 ')).toBe(7);
    expect(sizeCount(12)).toBe(12);
  });
});

describe('the labels', () => {
  const { sizeIt, table, calculator } = en.pages.pricing;

  it('the slider asks for the machines the visitor runs; the table keeps the plan limit', () => {
    expect(sizeIt.machines.label).toBe('Machines you run');
    expect(table.rows.machines.label).toBe('Machines active at once');
    // The quote form asks no machines or users again.
    expect(calculator.fields).not.toHaveProperty('licenses');
    expect(calculator.fields).not.toHaveProperty('users');
  });

  it('the page glossary calls a running copy of a repository a server, so no slider says "server"', () => {
    for (const field of SIZE_IT_FIELDS) expect(sizeIt[field].label).not.toMatch(/server/i);
    // What the licenses cover is the line under the price; the helper adds only what it does not say.
    expect(sizeIt.licenses.one).toContain('up to {{perLicense}} machines a month, one at a time');
    expect(sizeIt.licenses.many).toContain('{{n}} at once');
    expect(sizeIt.licenses.free).toContain('{{perSlot}}');
    expect(sizeIt.machines.helper).toBe('Several machines at once need a license each.');
  });

  it('the last stop shows ">195" and "500+", and is read out in words', () => {
    expect(sizeIt.overShort).toBe('>{{n}}');
    expect(sizeIt.orMoreShort).toBe('{{n}}+');
    // The app size is read out as "over 500 GB".
    expect(sizeIt.over).toBe('over {{n}}');
    expect(sizeIt.machines.valueMore).toBe('over {{n}} machines');
    expect(sizeIt.people.valueMore).toBe('{{n}} or more people');
  });
});
