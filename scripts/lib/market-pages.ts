/**
 * The rules of check-market-facts.ts for the solution, role and sector pages: every cell has an answer with a sentence
 * to cite, the page's own sentence about the products agrees with those answers, and no page keeps a copy of a fact.
 */
import {
  EN,
  flatten,
  type LooseFact,
  type LooseRow,
  type MarketList,
  STATEMENT,
} from './market-list.js';

/** Vendors' names beside those of tools.ts, and publishers that are open projects a page may speak of. */
const MORE_VENDOR_NAMES = ['AWS', 'Amazon', 'Azure', 'Microsoft', 'Google Cloud', 'Terraform'];
const NOT_VENDORS = new Set(['Kubernetes', 'Ceph', 'Rediacc']);
/** Where a page's own catalog may name a vendor, and why that is no second copy of a fact. */
const PAGES_NAME_VENDORS: readonly { at: RegExp; why: string }[] = [
  { at: /\.meta\.keywords$/, why: 'search keywords state nothing' },
  {
    at: /^(migrationSafety|kubernetesClusterMobility|vendorLockIn)\.problem\.statCallouts\[\d\]\.(text|source)$/,
    why: 'says what the price from the list is for',
  },
  {
    at: /^(instantRecovery|backupVerification|failoverTesting)\.problem\.(statCallouts\[\d\]\.source|description)$/,
    why: "names Veeam as the publisher of a survey, not Veeam's product",
  },
  {
    at: /^dataSovereignty\.comparison\.features\[2\]\.name$/,
    why: 'the question of the row: which applications are backed up',
  },
  {
    at: /^dataSovereignty\.problem\.statCallouts\[0\]\.text$/,
    why: 'what a Microsoft director said under oath, quoted once with its report',
  },
  {
    at: /^(cloudOutageProtection\.techDiff\.rows\[[13]\]|vendorLockIn\.techDiff\.rows\[2\])\.traditional$/,
    why: 'the usual way of working, with a vendor as the example; its price comes from the list',
  },
];
/** Sources a page keeps itself though the vendor has facts in the list: surveys and laws, not product facts. */
const PAGES_CITE_VENDORS = new Set([
  'https://www.veeam.com/blog/bc-dr-trends-2024.html',
  'https://www.veeam.com/company/press-release/cxo-research-58-percent-of-data-backups-are-failing-creating-data-protection-challenges-and-limiting-digital-transformation-initiatives.html',
  'https://www.theregister.com/2025/07/25/microsoft_admits_it_cannot_guarantee/',
]);

export const rowCapability = (row: LooseRow) => (typeof row === 'string' ? row : row.words);
/** What an answer says in a table of ticks. */
const answerOf = (fact: LooseFact | undefined) => fact?.mark ?? fact?.value;
const escaped = (name: string) => name.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Matches any of the names as words; `[0]` of the match is the name found. */
const namesPattern = (names: string[]) =>
  new RegExp(`(?<![A-Za-z])(?:${names.map(escaped).join('|')})(?![a-z])`);

export function checkPageTables(list: MarketList): string[] {
  const out: string[] = [];
  const answers = new Map(list.facts.map((fact) => [`${fact.tool}/${fact.capability}`, fact]));
  const cited = (what: string, tool: string, capability: string) => {
    const fact = answers.get(`${tool}/${capability}`);
    if (!fact) out.push(`${what}: no answer for ${tool} / ${capability}`);
    else if (!fact.cite) out.push(`${what}: ${tool} / ${capability} has no sentence to cite`);
  };
  for (const [tool, capability] of list.vendorRows) cited('page rows', tool, capability);
  for (const [page, { tools, rows, ours, says = [] }] of Object.entries(list.pageTables)) {
    const what = `page ${page}`;
    const own = list.pages.en[page]?.comparison;
    if (own?.features?.length !== rows.length)
      out.push(`${what}: ${rows.length} rows in the list, ${own?.features?.length ?? 0} in ${EN}`);
    if (
      ours.length !== rows.length ||
      ours.some((cell, i) => (cell === 'words') !== (own?.features?.[i]?.rediacc !== undefined))
    )
      out.push(`${what}: "ours" and Rediacc's own cells in ${EN} do not match`);
    for (const row of rows) for (const tool of tools) cited(what, tool, rowCapability(row));
    for (const { capability, value, tools: named } of says)
      for (const tool of named) {
        const now = answerOf(answers.get(`${tool}/${capability}`));
        if (now !== value)
          out.push(
            `${what}: comparison.description says "${value}" of ${tool} / ${capability}, the list says "${now}"; rewrite the sentence in every language`
          );
      }
    for (const tool of tools)
      if (
        namesPattern([list.tools[tool]?.name ?? tool]).test(own?.description ?? '') &&
        !says.some((said) => said.tools.includes(tool))
      )
        out.push(
          `${what}: comparison.description names ${tool}; tie it to its answers in \`says\``
        );
  }
  return out;
}

/** A page's catalog holds its own words, never a listed vendor's answer, source or price. */
export function checkOneCopy(list: MarketList): string[] {
  const out: string[] = [];
  const vendorHosts = new Set(
    Object.values(list.sources)
      .filter((source) => source.kind.startsWith('vendor-'))
      .flatMap((source) => (URL.canParse(source.url) ? [new URL(source.url).host] : []))
  );
  const vendors = namesPattern(
    [
      ...new Set([
        ...Object.values(list.tools).map((tool) => tool.name),
        ...Object.values(list.sources).map((source) => source.publisher),
        ...MORE_VENDOR_NAMES,
      ]),
    ].filter((name) => !NOT_VENDORS.has(name))
  );
  const amounts = new Map(
    Object.entries(list.sentencePrices).map(([id, { amount }]) => [
      id,
      new RegExp(`(?<!\\d)${String(amount).replace('.', '[.,]')}(?!\\d)`),
    ])
  );
  for (const [lang, pages] of Object.entries(list.pages))
    for (const [page, content] of Object.entries(pages)) {
      const at = `${lang} ${page}`;
      for (const [i, feature] of (content.comparison?.features ?? []).entries())
        for (const key of Object.keys(feature).filter((k) => k !== 'name' && k !== 'rediacc'))
          out.push(
            `${at}: comparison.features[${i}].${key} is a page's own copy of vendor answers; they come from page-tables.ts`
          );
      const flat: Record<string, string> = {};
      flatten(content, page, flat);
      for (const [key, text] of Object.entries(flat)) {
        for (const [id, amount] of amounts)
          if (amount.test(text)) out.push(`${lang} ${key}: types a listed price; use {{${id}}}`);
        if (key.startsWith(`${page}.references.`) || key === `${page}.comparison.description`)
          continue;
        if (PAGES_NAME_VENDORS.some((allowed) => allowed.at.test(key))) continue;
        const named = vendors.exec(text)?.[0];
        if (named)
          out.push(
            `${lang} ${key}: names ${named}; a fact about it belongs in the list, anything else in PAGES_NAME_VENDORS with its reason`
          );
      }
      for (const { url, text } of content.references?.items ?? []) {
        if (PAGES_CITE_VENDORS.has(url)) continue;
        const named = vendors.exec(text)?.[0];
        if (URL.canParse(url) && vendorHosts.has(new URL(url).host))
          out.push(`${at}: cites ${url} itself; a vendor's page is cited through statements.ts`);
        else if (named) out.push(`${at}: its own source sentence names ${named}: "${text}"`);
      }
    }
  return out;
}

/** Registers one case: the name, words its finding must hold, and the defect to plant in a copy of the list. */
type Red = (name: string, expected: string, plant: (list: MarketList) => void) => void;

/** One planted defect per rule of this file. */
export function plantPageDefects(red: Red): void {
  const page = (list: MarketList, lang = 'en') => list.pages[lang].immutableBackups;
  const listed = (list: MarketList, tool: string, capability: string) => {
    const found = list.facts.find((f) => f.tool === tool && f.capability === capability);
    if (!found) throw new Error(`control: ${tool} / ${capability} is gone from the list`);
    return found;
  };
  red('a page with its own vendor cells', 'own copy of vendor answers', (l) => {
    const row = page(l).comparison?.features?.[0];
    if (row) row.values = ['check', 'cross'];
  });
  red(
    "a page with its own copy of a vendor's source",
    'cites https://helpcenter.veeam.com',
    (l) => {
      page(l).references?.items.push({ text: 'Its guide.', url: 'https://helpcenter.veeam.com/x' });
    }
  );
  red('a page that names a vendor in a sentence', 'names Rubrik', (l) => {
    page(l).planted = 'Rubrik cannot do this.';
  });
  red('the same in one language only', 'de immutableBackups.planted: names Rubrik', (l) => {
    page(l, 'de').planted = 'Rubrik kann das nicht.';
  });
  red('a page whose own source names a vendor', 'own source sentence names Druva', (l) => {
    page(l).references?.items.push({ text: 'Druva is slow.', url: 'https://example.com/x' });
  });
  red('a page that types a listed price', 'types a listed price', (l) => {
    page(l, 'de').planted = 'Es kostet 0,09 $/GB.';
  });
  red('a page answer without a sentence to cite', 'has no sentence to cite', (l) => {
    listed(l, 'rubrik', 'locked-backups').cite = undefined;
  });
  red('a page table with a gap', 'no answer for rubrik / locked-backups', (l) => {
    l.facts.splice(l.facts.indexOf(listed(l, 'rubrik', 'locked-backups')), 1);
  });
  red('a page with a row the list does not have', 'rows in the list', (l) => {
    page(l).comparison?.features?.pop();
  });
  red("a page without Rediacc's own words", 'do not match', (l) => {
    delete page(l).comparison?.features?.[0].rediacc;
  });
  red('a changed answer its page still states in prose', 'rewrite the sentence', (l) => {
    listed(l, 'rubrik', 'locked-backups').value = 'no';
  });
  red('a description naming a product without a tie', 'tie it to its answers', (l) => {
    l.pageTables.failoverTesting = { ...l.pageTables.failoverTesting, says: [] };
  });
  red('a sentence whose page is not listed', '"elsewhere" is not in sources.ts', (l) => {
    l.statements.druvaScans = 'elsewhere';
  });
  red('a sentence that types the figure of its answer', 'types the figure', (l) => {
    l.copy[`${STATEMENT}druvaInstantRestore`] = 'In under 5 minutes.';
  });
  red('a further sentence that is not listed', 'cites the sentence "elsewhere"', (l) => {
    listed(l, 'druva', 'locked-backups').alsoCite = ['elsewhere'];
  });
  red('a condition without its words', 'a qualified answer needs a textKey', (l) => {
    listed(l, 'druva', 'locked-backups').textKey = undefined;
  });
  red('a sentence nothing cites', 'sentence planted: in the list and in no table', (l) => {
    l.statements.planted = Object.keys(l.sources)[0];
  });
}
