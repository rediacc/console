#!/usr/bin/env tsx
/**
 * check-market-facts: what the site says about other companies' tools is sourced, dated and complete.
 *
 * WHY THIS EXISTS. Comparison tables used to type a vendor's answer and its source separately on each of 28 pages. A
 * statement about a competitor has to be true and provable on the day it is read, so the shared list in
 * packages/www/src/data/market holds each fact once, and this gate holds the list (PLAN-comparison-import.md CM1):
 *
 *   sourced      every fact and price names a page that is in the list; its words exist in the catalog.
 *   dated        every page has an https address (or a path of ours) and the day it was read, a real day not to come.
 *   known        no fact, price or table names a tool or capability the list does not have, and the English copy names
 *                no product that is neither a tool nor allowed in that very text (scripts/lib/market-names.ts).
 *   complete     every tool in a table has one answer per row and at least one price.
 *   telling      no row gives one answer in every column, and every table has a row where Rediacc answers "no".
 *   priced       an amount is a number of zero or more in a currency with a known unit; the page it cites is a price page.
 *   computed     the English copy carries no typed figure: amounts, counts and dates arrive as {{placeholders}}.
 *   used         nothing in the list is unreachable, so no stale statement waits there unread.
 *   cited        every answer on a solution, role or sector page (page-tables.ts) has a sentence with its page behind it.
 *   one copy     in no language does a page's catalog hold an answer, a source or a price of a listed vendor itself, or
 *                name such a vendor outside PAGES_NAME_VENDORS (lib/market-pages.ts); its sentence about the compared products is tied
 *                to the answers it repeats (`says`), so a changed answer turns the sentence red.
 *
 * WHAT "ONE COPY" CANNOT SEE. A claim that names nobody ("hosted platforms bill by the hour"), a vendor the list does
 * not have, a name written in another script, words in pictures, films and sample chats, and the blog and the docs.
 *
 * AGE IS NOT A PR'S PROBLEM. `--age` (the scheduled run, .github/workflows/ops-housekeeping.yml) also fails a price
 * read more than 90 days ago, a fact read more than 180 days ago (90 where its source is marked `agesFast`), and an announced change nobody has read since. A plain
 * run never does. The site stops printing a price at 120 days on its own (data/market/age.ts).
 *
 * It reads no vendor page: whether the page still says it is a person's or an agent's reading, dated by `checkedOn`.
 *
 * Usage: npx tsx scripts/gates/check-market-facts.ts [--selftest] [--age]
 *
 * ---- gate ----
 * step: Vendor facts are sourced and dated
 * needs: node
 * selftest: true
 * lane: quality-content
 * ---- end gate ----
 */
import process from 'node:process';
import {
  ageInDays,
  isRecheckDue,
  REREAD_FACT_DAYS,
  REREAD_FAST_DAYS,
  REREAD_PRICE_DAYS,
} from '../../packages/www/src/data/market/age.js';
import { GREEN, NC, RED } from '../lib/console.js';
import { type ControlCase, requireControls } from '../lib/controls.js';
import { refuseFindings } from '../lib/findings-report.js';
import { EN, type LooseFact, loadList, type MarketList, STATEMENT } from '../lib/market-list.js';
import { NAMED_IN } from '../lib/market-names.js';
import {
  checkOneCopy,
  checkPageTables,
  plantPageDefects,
  rowCapability,
} from '../lib/market-pages.js';

const DATA = 'packages/www/src/data/market';

/** Our own names, units, and the platforms and tools Rediacc runs on, which no text compares; every other name passes in its own text only (NAMED_IN). */
const COMMON_NAMES = new Set(
  'Rediacc Rediacc-hosted Professional Linux Windows VM Docker Compose Git VAT CPU GB GiB TB US EU SSH'.split(
    ' '
  )
);
/** A digit inside the word itself, which no figure can be. */
const NAMES_WITH_DIGITS = /\b(?:S3|EC2)\b/g;
const VALUES = ['yes', 'no', 'not-stated', 'worded'];
/** Each unit and the further figure its sentence needs. */
const UNITS: Record<string, 'count' | 'perMachine' | undefined> = {
  'gb-month': undefined,
  'from-gb-month': undefined,
  month: undefined,
  'month-one-server': undefined,
  'from-month': undefined,
  'from-month-plus-machines': 'perMachine',
  'servers-month': 'count',
  'instances-year': 'count',
  'percent-of-server': undefined,
  free: undefined,
  'free-one-server': undefined,
  'free-workloads': 'count',
};

const isDay = (day: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) &&
  new Date(`${day}T00:00:00Z`).toISOString().startsWith(day);

function checkSources(list: MarketList, now: Date): string[] {
  const out: string[] = [];
  const seen = new Map<string, string>();
  for (const [id, source] of Object.entries(list.sources)) {
    const own = source.kind.startsWith('own-');
    if (own ? !source.url.startsWith('/docs/') : !source.url.startsWith('https://'))
      out.push(
        `source ${id}: "${source.url}" is not ${own ? 'a /docs/ path' : 'an https address'}`
      );
    if (!isDay(source.checkedOn))
      out.push(`source ${id}: no check date (checkedOn is "${source.checkedOn}")`);
    else if (ageInDays(source.checkedOn, now) < 0)
      out.push(`source ${id}: read on ${source.checkedOn}, which is still to come`);
    if (source.recheckOn !== undefined && !isDay(source.recheckOn))
      out.push(`source ${id}: recheckOn "${source.recheckOn}" is not a day`);
    const twin = seen.get(source.url);
    if (twin) out.push(`source ${id}: the same page as ${twin}; keep one record per page`);
    seen.set(source.url, id);
  }
  return out;
}

const cited = (item: { source: string; alsoSources?: readonly string[] }) => [
  item.source,
  ...(item.alsoSources ?? []),
];

function checkCitations(
  list: MarketList,
  what: string,
  item: { source: string; alsoSources?: readonly string[] }
): string[] {
  return cited(item)
    .filter((id) => !(id in list.sources))
    .map((id) => `${what}: no source (${id ? `"${id}" is not in sources.ts` : 'none named'})`);
}

function checkWords(list: MarketList, what: string, key: string | undefined): string[] {
  return key === undefined || key in list.copy ? [] : [`${what}: ${key} is not in ${EN}`];
}

function checkFacts(list: MarketList): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const fact of list.facts) {
    const what = `fact ${fact.tool} / ${fact.capability}`;
    if (fact.tool !== 'rediacc' && !(fact.tool in list.tools)) out.push(`${what}: unknown tool`);
    if (!(fact.capability in list.capabilities || fact.capability in list.pageCapabilities))
      out.push(`${what}: unknown capability`);
    if (!VALUES.includes(fact.value)) out.push(`${what}: unknown answer "${fact.value}"`);
    if (fact.value === 'worded' && !fact.textKey)
      out.push(`${what}: a worded answer needs a textKey`);
    if (seen.has(what)) out.push(`${what}: answered twice`);
    seen.add(what);
    for (const id of sentencesOf(fact))
      if (!(id in list.statements))
        out.push(`${what}: cites the sentence "${id}", which is not in statements.ts`);
    if (fact.qualified && !fact.textKey) out.push(`${what}: a qualified answer needs a textKey`);
    for (const name of Object.keys(fact.cite ? (fact.params ?? {}) : {}))
      if (!list.copy[STATEMENT + fact.cite]?.includes(`{{${name}}}`))
        out.push(`${what}: its sentence ${fact.cite} types the figure ${name}; use {{${name}}}`);
    out.push(
      ...checkCitations(list, what, fact),
      ...checkWords(list, what, fact.textKey),
      ...checkWords(list, what, fact.limitKey)
    );
  }
  for (const [id, key] of Object.entries(list.capabilities))
    out.push(...checkWords(list, `capability ${id}`, key));
  return out;
}

function checkPrices(list: MarketList): string[] {
  const out: string[] = [];
  for (const [id, price] of Object.entries(list.prices)) {
    const what = `price ${id}`;
    if (!(price.tool in list.tools)) out.push(`${what}: unknown tool ${price.tool}`);
    if (!Number.isFinite(price.amount) || price.amount < 0)
      out.push(`${what}: amount ${price.amount}`);
    if (!['USD', 'EUR', 'percent'].includes(price.currency))
      out.push(`${what}: no known currency ("${price.currency}")`);
    if (!Object.hasOwn(UNITS, price.unit)) out.push(`${what}: no known unit ("${price.unit}")`);
    const needs = UNITS[price.unit];
    if (needs && !price[needs]) out.push(`${what}: ${price.unit} needs a ${needs}`);
    if ((price.currency === 'percent') !== (price.unit === 'percent-of-server'))
      out.push(`${what}: a percentage and percent-of-server go together`);
    out.push(
      ...checkCitations(list, what, price),
      ...checkWords(list, what, price.itemKey),
      ...checkWords(list, what, price.noteKey)
    );
    const source = list.sources[price.source];
    if (source && source.kind !== 'vendor-price')
      out.push(`${what}: ${price.source} is not a price page`);
  }
  return out;
}

function checkComparisons(list: MarketList): string[] {
  const out: string[] = [];
  const answers = new Map(list.facts.map((fact) => [`${fact.tool}/${fact.capability}`, fact]));
  for (const [id, { tools, rows }] of Object.entries(list.comparisons)) {
    for (const tool of tools) {
      if (!(tool in list.tools)) out.push(`table ${id}: unknown tool ${tool}`);
      if (!Object.values(list.prices).some((price) => price.tool === tool))
        out.push(`table ${id}: no price for ${tool}`);
    }
    for (const row of rows) {
      const cells = ['rediacc', ...tools].map((tool) => answers.get(`${tool}/${row}`));
      cells.forEach((cell, i) => {
        if (!cell) out.push(`table ${id}: no answer for ${['rediacc', ...tools][i]} / ${row}`);
      });
      if (new Set(cells.map((cell) => `${cell?.value} ${cell?.textKey ?? ''}`)).size === 1)
        out.push(
          `table ${id}: row ${row} gives one answer in every column, so it compares nothing`
        );
    }
    if (!rows.some((row) => answers.get(`rediacc/${row}`)?.value === 'no'))
      out.push(`table ${id}: no row says what Rediacc does not do`);
  }
  return out;
}

const sentencesOf = (fact: LooseFact) => [
  ...(fact.cite === undefined ? [] : [fact.cite]),
  ...(fact.alsoCite ?? []),
];

function checkStatements(list: MarketList): string[] {
  return Object.entries(list.statements).flatMap(([id, source]) => [
    ...checkCitations(list, `sentence ${id}`, { source }),
    ...checkWords(list, `sentence ${id}`, STATEMENT + id),
  ]);
}

/** Capitalised words that do not open a sentence: names. */
function namesIn(text: string): string[] {
  const names: string[] = [];
  for (const sentence of text.replace(/\{\{\w+\}\}/g, 'x').split(/(?<=[.:?!])\s+/)) {
    const words = sentence.split(/[\s,;()/]+/).filter(Boolean);
    for (const word of words.slice(1)) {
      const bare = word.replace(/[.:?!]+$/, '').replace(/['’]s?$/, '');
      if (/^[A-Z]/.test(bare)) names.push(bare);
    }
  }
  return names;
}

function checkCopy(list: MarketList): string[] {
  const out: string[] = [];
  const known = new Set([
    ...COMMON_NAMES,
    ...Object.values(list.tools).flatMap((tool) => tool.name.split(' ')),
    ...Object.values(list.sources).flatMap((source) => source.publisher.split(' ')),
  ]);
  for (const [key, phrases] of Object.entries(NAMED_IN))
    for (const phrase of phrases)
      if (!list.copy[key]?.includes(phrase))
        out.push(`copy ${key}: "${phrase}" is no longer said there; remove it from NAMED_IN`);
  for (const [key, whole] of Object.entries(list.copy)) {
    if (key.startsWith(STATEMENT)) continue;
    const text = (NAMED_IN[key] ?? []).reduce(
      (rest, phrase) => rest.replaceAll(phrase, 'x'),
      whole
    );
    for (const name of namesIn(text))
      if (!known.has(name))
        out.push(
          `copy ${key}: "${name}" is neither a tool in tools.ts nor named for this text in NAMED_IN`
        );
    const figure = /\d+/.exec(text.replace(NAMES_WITH_DIGITS, ''));
    if (figure)
      out.push(`copy ${key}: "${figure[0]}" is typed; pass it as a {{placeholder}} from the list`);
  }
  return out;
}

function checkUsed(list: MarketList): string[] {
  const pairs = new Set([
    ...Object.values(list.comparisons).flatMap(({ tools, rows }) =>
      rows.flatMap((row) => ['rediacc', ...tools].map((tool) => `${tool}/${row}`))
    ),
    ...Object.values(list.pageTables).flatMap(({ tools, rows }) =>
      rows.flatMap((row) => tools.map((tool) => `${tool}/${rowCapability(row)}`))
    ),
    ...list.vendorRows.map(([tool, capability]) => `${tool}/${capability}`),
  ]);
  const prices = Object.values(list.sentencePrices);
  const usedTools = new Set([
    ...[...pairs].map((pair) => pair.split('/')[0]),
    ...prices.map((price) => price.tool),
  ]);
  const usedRows = new Set([...pairs].map((pair) => pair.split('/')[1]));
  const usedStatements = new Set([
    ...list.facts.flatMap(sentencesOf),
    ...prices.map((price) => price.cite),
    ...Object.values(list.pageTables).flatMap((table) => table.cites ?? []),
  ]);
  const usedSources = new Set([
    ...[...list.facts, ...Object.values(list.prices)].flatMap(cited),
    ...Object.values(list.statements),
  ]);
  const unused = (what: string, all: object, used: ReadonlySet<string | undefined>) =>
    Object.keys(all)
      .filter((id) => !used.has(id))
      .map((id) => `${what} ${id}`);
  return [
    ...unused('tool', list.tools, usedTools),
    ...unused('capability', { ...list.capabilities, ...list.pageCapabilities }, usedRows),
    ...unused('source', list.sources, usedSources),
    ...unused('sentence', list.statements, usedStatements),
    ...list.facts
      .filter((fact) => !pairs.has(`${fact.tool}/${fact.capability}`))
      .map((fact) => `fact ${fact.tool} / ${fact.capability}`),
  ].map((what) => `${what}: in the list and in no table; remove it or use it`);
}

function check(list: MarketList, now: Date): string[] {
  return [
    ...checkSources(list, now),
    ...checkFacts(list),
    ...checkPrices(list),
    ...checkStatements(list),
    ...checkComparisons(list),
    ...checkPageTables(list),
    ...checkOneCopy(list),
    ...checkCopy(list),
    ...checkUsed(list),
  ];
}

/** What the scheduled run adds: readings to repeat. */
function checkAge(list: MarketList, now: Date): string[] {
  const priced = new Set([
    ...Object.values(list.prices).flatMap(cited),
    ...Object.values(list.sentencePrices).map((price) => list.statements[price.cite]),
  ]);
  return Object.entries(list.sources).flatMap(([id, source]) => {
    const usual = source.agesFast ? REREAD_FAST_DAYS : REREAD_FACT_DAYS;
    const limit = priced.has(id) ? REREAD_PRICE_DAYS : usual;
    const age = ageInDays(source.checkedOn, now);
    if (age > limit) return [`source ${id}: read ${age} days ago (limit ${limit}): ${source.url}`];
    if (isRecheckDue(source, now))
      return [
        `source ${id}: a change was announced for ${source.recheckOn}; read it again: ${source.url}`,
      ];
    return [];
  });
}

/** One planted defect per rule: each must be found, by the words named, in an otherwise clean list. */
function controls(list: MarketList, now: Date): ControlCase[] {
  const cases: ControlCase[] = [];
  // Every page in English and one in German: enough for each rule, and quick to copy per case.
  const { en, de } = list.pages;
  const real = { ...list, pages: { en, de: { immutableBackups: de.immutableBackups } } };
  const red = (
    name: string,
    expected: string,
    plant: (list: MarketList) => void,
    run: (list: MarketList) => string[] = (list) => check(list, now)
  ) => {
    const list = structuredClone(real);
    plant(list);
    const found = run(list);
    cases.push({
      name: `red: ${name}`,
      ok: found.some((finding) => finding.includes(expected)),
      detail: `expected a finding with "${expected}", got ${JSON.stringify(found.slice(0, 5))}`,
    });
  };
  const fact = (list: MarketList) => list.facts[1];
  const price = (list: MarketList) => Object.values(list.prices)[0];
  const source = (list: MarketList) => Object.values(list.sources)[0];
  const table = (list: MarketList) => Object.values(list.comparisons)[0];
  const copy = (list: MarketList, text: string) => {
    list.copy['market.values.planted'] = text;
  };

  red('a fact without a source', 'no source (none named)', (l) => {
    fact(l).source = '';
  });
  red('a fact citing a page that is not listed', '"elsewhere" is not in sources.ts', (l) => {
    fact(l).alsoSources = ['elsewhere'];
  });
  red('a fact about an unknown tool', 'unknown tool', (l) => {
    fact(l).tool = 'acme-cloud';
  });
  red('a fact for an unknown capability', 'unknown capability', (l) => {
    fact(l).capability = 'flies';
  });
  red('an unknown answer', 'unknown answer', (l) => {
    fact(l).value = 'maybe';
  });
  red('a worded answer without words', 'needs a textKey', (l) => {
    fact(l).value = 'worded';
    fact(l).textKey = undefined;
  });
  red('words missing from the catalog', 'is not in', (l) => {
    fact(l).textKey = 'market.values.absent';
  });
  red('a limit missing from the catalog', 'market.values.absentLimit is not in', (l) => {
    fact(l).limitKey = 'market.values.absentLimit';
  });
  red('one question answered twice', 'answered twice', (l) => {
    l.facts.push({ ...fact(l) });
  });
  red('a page without a check date', 'no check date', (l) => {
    source(l).checkedOn = '';
  });
  red('a check date that is no day', 'no check date', (l) => {
    source(l).checkedOn = '2026-02-31';
  });
  red('a check date to come', 'still to come', (l) => {
    source(l).checkedOn = '2999-01-01';
  });
  red('an address without https', 'not an https address', (l) => {
    source(l).url = 'http://example.com';
  });
  red('one page listed twice', 'the same page as', (l) => {
    l.sources.twin = { ...source(l) };
  });
  red('a price without a currency', 'no known currency', (l) => {
    price(l).currency = '';
  });
  red('a price without a unit', 'no known unit', (l) => {
    price(l).unit = '';
  });
  red('a negative price', 'amount -1', (l) => {
    price(l).amount = -1;
  });
  red('a price for a number of servers without the number', 'needs a count', (l) => {
    price(l).unit = 'servers-month';
  });
  red('a price per machine without that price', 'needs a perMachine', (l) => {
    price(l).unit = 'from-month-plus-machines';
  });
  red('a price that cites no price page', 'is not a price page', (l) => {
    l.sources[price(l).source].kind = 'vendor-doc';
  });
  red('a table with an unknown tool', 'unknown tool acme', (l) => {
    table(l).tools = [...table(l).tools, 'acme'];
  });
  red('a table with a tool without a price', 'no price for', (l) => {
    const [tool] = table(l).tools;
    for (const [id, p] of Object.entries(l.prices)) if (p.tool === tool) delete l.prices[id];
  });
  red('a table with a gap', 'no answer for', (l) => {
    l.facts.splice(1, 1);
  });
  red('a row with one answer in every column', 'compares nothing', (l) => {
    const [row] = table(l).rows;
    for (const f of l.facts)
      if (f.capability === row) Object.assign(f, { value: 'yes', textKey: undefined });
  });
  red('a table that never says no', 'no row says what Rediacc does not do', (l) => {
    for (const f of l.facts) if (f.tool === 'rediacc' && f.value === 'no') f.value = 'yes';
  });
  red('a product the list does not know', '"Acronis" is neither', (l) =>
    copy(l, 'Cheaper than Acronis for one server.')
  );
  red('a typed price', '"53" is typed', (l) => copy(l, 'From $53 a month.'));
  red('a plan name in a text that has no such plan', '"Foundation" is neither', (l) =>
    copy(l, 'Included from the Foundation edition up.')
  );
  red('a platform in a text it was not read for', '"Podman" is neither', (l) =>
    copy(l, 'It also runs on Podman.')
  );
  red('a version in a text it was not read for', '"24" is typed', (l) =>
    copy(l, 'It needs ubuntu 24.04.')
  );
  red('a figure beside an allowed one', '"14" is typed', (l) => {
    l.copy['market.values.veeamClouds'] += ' Since 14.1 as well.';
  });
  red('an allowed name that has left its text', 'is no longer said there', (l) => {
    l.copy['market.values.isolatedLab'] = 'Machines, recovered in minutes.';
  });
  red('a source nothing cites', 'in no table', (l) => {
    l.sources.orphan = { ...source(l), url: 'https://example.com/orphan' };
  });
  plantPageDefects(red);
  const later = (days: number) => new Date(now.getTime() + days * 86_400_000);
  red(
    'ageing: an old price',
    `limit ${REREAD_PRICE_DAYS}`,
    () => {},
    (l) => checkAge(l, later(REREAD_PRICE_DAYS + 30))
  );
  red(
    'ageing: an old fact',
    `limit ${REREAD_FACT_DAYS}`,
    () => {},
    (l) => checkAge(l, later(REREAD_FACT_DAYS + 30))
  );
  red(
    'ageing: a fact that ages fast',
    `druva-data-lock: read ${REREAD_FAST_DAYS + 1} days ago (limit ${REREAD_FAST_DAYS})`,
    () => {},
    (l) =>
      checkAge(
        l,
        new Date(
          Date.parse(`${l.sources['druva-data-lock'].checkedOn}T12:00:00Z`) +
            (REREAD_FAST_DAYS + 1) * 86_400_000
        )
      )
  );
  red(
    'ageing: an announced change nobody has read',
    'a change was announced',
    (l) => {
      source(l).recheckOn = later(1).toISOString().slice(0, 10);
    },
    (l) => checkAge(l, later(2))
  );

  const green = (name: string, found: string[]) =>
    cases.push({ name: `green: ${name}`, ok: found.length === 0, detail: JSON.stringify(found) });
  const known = structuredClone(real);
  copy(known, 'Veeam covers Windows. Linux works too, on S3 storage for {{count}} machines.');
  const twice = structuredClone(real);
  twice.copy['market.values.isolatedLab'] += ' It needs the Foundation edition.';
  green('an allowed phrase said twice in its text', checkCopy(twice));
  green(
    'known names, sentence openings and placeholders pass',
    check(known, now).filter((finding) => finding.includes('planted'))
  );
  green(
    'an old list is no finding of a plain run',
    check(real, later(1000)).filter((finding) => /days ago|announced/.test(finding))
  );
  return cases;
}

function main(argv: string[]): number {
  const list = loadList();
  const now = new Date();
  requireControls('market facts: one planted defect per rule', () => controls(list, now));
  if (argv.includes('--selftest')) return 0;

  const counts = {
    facts: list.facts.length,
    prices: Object.keys(list.prices).length,
    sources: Object.keys(list.sources).length,
    tables: Object.keys(list.comparisons).length,
    texts: Object.keys(list.copy).length,
    'page tables': Object.keys(list.pageTables).length,
    'page catalogs': Object.keys(list.pages).length,
  };
  if (Object.values(counts).some((count) => count === 0)) {
    console.error(
      `${RED}✗${NC} VACUOUS: ${JSON.stringify(counts)}; the gate is not seeing the list`
    );
    return 1;
  }
  const age = argv.includes('--age');
  const findings = [...check(list, now), ...(age ? checkAge(list, now) : [])];
  const summary = Object.entries(counts)
    .map(([what, count]) => `${count} ${what}`)
    .join(', ');
  if (findings.length === 0) {
    console.log(
      `${GREEN}✓${NC} vendor facts are sourced, dated and complete${age ? ', and fresh' : ''} (${summary})`
    );
    return 0;
  }
  return refuseFindings({
    header: `${RED}✗${NC} ${findings.length} finding(s) in the vendor facts (${summary}):`,
    items: findings,
    limit: 40,
    remedy: `Fix the list in ${DATA} (README.md there says how a page is read again). Never guess an answer or move a date without reading the page.`,
  });
}

process.exit(main(process.argv.slice(2)));
