/**
 * The first paint of the pricing page (size-it-boot.ts): the inline scripts the page prints open the block and the table
 * on the same view, audience and plan as the module script that runs seconds later, for every kind of opening, so that
 * script changes no layout. The scripts are run here from their printed source, as the browser runs them.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MAIN_COLUMNS } from '../plan-table';
import {
  AUDIENCE_COLUMNS,
  AUDIENCE_VIEWS,
  isExample,
  pairFor,
  SIZE_IT_FIELDS,
  SIZE_KEY,
  type SizeItCounts,
  sizeItPlan,
  sizeItStart,
  VIEW_KEY,
} from '../size-it';
import {
  BOOT_CONFIG,
  bootScript,
  groupBoot,
  type SizeItOpening,
  sizeItBoot,
  tableBoot,
} from '../size-it-boot';
import { longestSizes, SIZE_IT_DEFAULTS, sizeItModel } from '../size-it-model';

const model = sizeItModel();
const source = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

interface Visit {
  hash?: string;
  search?: string;
  view?: string;
  size?: unknown;
}

/** The few parts of an element the scripts touch. */
function element(dataset: Record<string, string> = {}) {
  const attributes = new Set<string>();
  return {
    dataset,
    hidden: true,
    toggleAttribute: (name: string, on: boolean) => {
      if (on) attributes.add(name);
      else attributes.delete(name);
    },
    has: (name: string) => attributes.has(name),
  };
}

/** Runs a printed script on an element, with the page it would find. */
function run(script: string, parent: object, visit: Visit, page: object = {}) {
  const store: Record<string, string | undefined> = {
    [VIEW_KEY]: visit.view,
    [SIZE_KEY]: visit.size === undefined ? undefined : JSON.stringify(visit.size),
  };
  const call = new Function('document', 'location', 'localStorage', script);
  call(
    { currentScript: { parentElement: parent }, ...page },
    { hash: visit.hash ?? '', search: visit.search ?? '' },
    { getItem: (key: string) => store[key] ?? null }
  );
}

function open(visit: Visit) {
  const root = element({ model: JSON.stringify(model) });
  run(bootScript(sizeItBoot, BOOT_CONFIG), root, visit);
  return { root, opening: JSON.parse(root.dataset.boot) as SizeItOpening };
}

const SIZES: SizeItCounts[] = [
  { machines: 1, people: 1, size: 1, apps: 1 },
  { machines: 5, people: 1, size: 50, apps: 20 },
  { machines: 3, people: 5, size: 50, apps: 10 },
  { machines: 50, people: 1, size: 1, apps: 1 },
  { machines: 15, people: 1, size: 1, apps: 250 },
  { machines: 10, people: 1, size: 1, apps: 250 },
  { machines: 196, people: 30, size: 501, apps: 9751 },
];
const query = (counts: Partial<SizeItCounts>) =>
  `?${new URLSearchParams(Object.entries(counts).map(([k, v]) => [k, String(v)]))}`;
const SEARCHES = [
  '',
  '?billing=annual',
  '?machines=abc&people=0',
  '?machines=2.7',
  '?people=30',
  '?size=1e9',
  ...SIZES.map(query),
];
const STORED = [undefined, null, 'x', { machines: 'x' }, { machines: 12, people: 8 }, ...SIZES];
/** Every combination of the kinds of opening, one property at a time. */
const vary = <K extends keyof Visit>(visits: Visit[], key: K, values: readonly Visit[K][]) =>
  visits.flatMap((visit) => values.map((value) => ({ ...visit, [key]: value })));
let VISITS: Visit[] = [{}];
VISITS = vary(VISITS, 'hash', ['', '#you', '#teams', '#all', '#plans']);
VISITS = vary(VISITS, 'search', SEARCHES);
VISITS = vary(VISITS, 'view', [undefined, 'garbage', ...AUDIENCE_VIEWS]);
VISITS = vary(VISITS, 'size', STORED);

/** What the module script will open, from its own functions. */
function expected({ hash = '', search = '', view, size }: Visit) {
  const start = sizeItStart(model, hash, search, view ?? null, size ?? null);
  const plan = sizeItPlan(model, start.counts);
  const columns = start.audience === 'all' ? MAIN_COLUMNS : AUDIENCE_COLUMNS[start.audience];
  return {
    opening: {
      view: start.audience,
      audience: start.audience === 'all' ? null : start.audience,
      plan,
      pair: pairFor(plan, columns),
    },
    example: isExample(model, start.counts, start.own),
    pending:
      start.audience !== 'you' ||
      SIZE_IT_FIELDS.some((field) => start.counts[field] !== SIZE_IT_DEFAULTS.you[field]),
  };
}

describe('the block before the first paint', () => {
  it('opens as the script will, for every hash, address and memory', () => {
    expect(VISITS.length).toBeGreaterThan(3000);
    const wrong = VISITS.filter((visit) => {
      const { root, opening } = open(visit);
      const now = { opening, example: root.has('data-example'), pending: root.has('data-pending') };
      return JSON.stringify([root.hidden, now]) !== JSON.stringify([false, expected(visit)]);
    });
    expect(wrong.slice(0, 3)).toEqual([]);
  });

  it('marks the typical team under Teams and companies, never a size of the visitor or Individuals', () => {
    const marked = (visit: Visit) => open(visit).root.has('data-example');
    expect(marked({ hash: '#teams' })).toBe(true);
    expect(marked({ view: 'teams' })).toBe(true);
    expect(marked({})).toBe(false);
    expect(marked({ hash: '#all' })).toBe(false);
    expect(marked({ hash: '#teams', search: '?machines=3&people=5&size=50&apps=10' })).toBe(false);
    expect(marked({ hash: '#teams', size: { ...model.defaults.teams } })).toBe(false);
    // Under All plans, reached from an untouched Teams and companies, they stay an example; a moved slider ends it.
    expect(isExample(model, model.defaults.teams, false)).toBe(true);
    expect(isExample(model, model.defaults.teams, true)).toBe(false);
  });

  it('a first visit shows the state the page is written in at once', () => {
    const { root, opening } = open({});
    expect(root.has('data-pending')).toBe(false);
    expect(opening).toEqual({
      view: 'you',
      audience: 'you',
      plan: 'community',
      pair: ['community', 'professional'],
    });
  });
});

describe('the table as it is parsed', () => {
  const table = (visit: Visit) => {
    const block = open(visit).root;
    const parent = element();
    run(bootScript(tableBoot), parent, visit, { querySelector: () => block });
    return parent.dataset;
  };

  it('takes the audience and the two plans a phone compares; All plans filters nothing', () => {
    expect(table({})).toMatchObject({ audience: 'you', a: 'community', b: 'professional' });
    expect(table({ hash: '#teams' })).toMatchObject({
      audience: 'teams',
      a: 'professional',
      b: 'business',
    });
    expect(table({ hash: '#all' })).not.toHaveProperty('audience');
  });

  it('a group header spans the plans its audience shows, or is hidden', () => {
    const group = (you: number, teams: number) => ({
      hidden: false,
      colSpan: 9,
      getAttribute: (name: string) => String(name === 'data-span-you' ? you : teams),
    });
    const spans = (audience?: string) => {
      const groups = [group(2, 0), group(1, 3)];
      const row = {
        closest: () => ({ dataset: { audience } }),
        querySelectorAll: () => groups,
      };
      run(bootScript(groupBoot), row, {});
      return groups.map(({ hidden, colSpan }) => [hidden, colSpan]);
    };
    expect(spans('you')).toEqual([
      [false, 2],
      [false, 1],
    ]);
    expect(spans('teams')).toEqual([
      [true, 1],
      [false, 3],
    ]);
    expect(spans()).toEqual([
      [false, 9],
      [false, 9],
    ]);
  });
});

describe('the page', () => {
  const block = source('../PricingSizeIt.astro');
  const planTable = source('../PricingPlanTable.astro');

  it('runs each script where its element starts, before what it decides is parsed', () => {
    expect(block).toMatch(
      /<section class="si"[^>]* hidden>\s*<script is:inline set:html=\{bootScript\(sizeItBoot, BOOT_CONFIG\)\} \/>/
    );
    expect(planTable).toMatch(
      /data-lit-default>\s*(<!--[^>]*-->\s*)?<script is:inline set:html=\{bootScript\(tableBoot\)\} \/>/
    );
    expect(planTable).toMatch(
      /\{groupPaid\}<\/th>\s*<script is:inline set:html=\{bootScript\(groupBoot\)\} \/>\s*<\/tr>/
    );
  });

  it('carries the opening state and the longest ones, so the script changes no height', () => {
    expect(block).toContain('const result = lines.result(opening);');
    expect(block).toContain('{longest.map((state) => (');
    expect(block).toContain('delete root.dataset.pending;');
    const plans = longestSizes(model).map((counts) => sizeItPlan(model, counts));
    expect(new Set(plans)).toEqual(new Set(['community', 'professional', 'business']));
  });

  it('writes nothing into the page that would end an inline script early', () => {
    for (const script of [bootScript(sizeItBoot, BOOT_CONFIG), bootScript(tableBoot)]) {
      expect(script).not.toContain('</');
    }
  });
});
