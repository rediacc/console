/**
 * Check 11 of check:ci-terms-version: the legal texts by the country of the company record
 * (packages/www/src/lib/seller-texts.ts).
 *
 * SELLER_TEXTS_REL holds the texts of the country the company record names, whole and dated, and
 * nothing beside them.
 *
 * PRIVATE_SELLER_TEXTS_REL is the source folder for texts of that form: a folder named by a country
 * code, with the short sentences and `check.json` (SellerRules). It is checked only where that
 * repository is checked out, for the same keys, tokens, links and section numbers in every language,
 * and rendered in memory with the invented company of `check.json`. Nothing is written.
 */
import fs from 'node:fs';
import path from 'node:path';

import {
  CATALOG_SELLER_COUNTRY,
  hasEffectiveDate,
  readSellerText,
  SELLER_TEXT_DOCUMENTS,
  type SellerText,
  type SellerTextDocument,
  sellerTextCountry,
} from '../../packages/www/src/lib/seller-texts.ts';
import { titleNumber } from '../../packages/www/src/utils/legal-order.ts';
import { interpolateTree, planPriceTokens } from '../../packages/www/src/utils/legal-tokens.ts';
import {
  countryName,
  documentPageUrl,
  entityTokens,
  renderDocument,
  SELLER_TEXTS_REL,
  tokensIn,
} from '../gen/gen-legal.ts';

/** The source folder of texts with a country of their own. */
export const PRIVATE_SELLER_TEXTS_REL = 'private/account/docs/legal/seller-texts';

/** What puts texts in force, with the folder they are written in. */
export const APPLY_COMMAND = `npx tsx scripts/gen/seller-texts.ts apply --from ${PRIVATE_SELLER_TEXTS_REL} --write`;

/** The company record: texts, null for an absent optional value, and the nested facts. */
export interface SellerRecord {
  readonly [field: string]: string | null | undefined | Readonly<Record<string, string>>;
}

/** `check.json` of a country folder: what only its law decides. */
export interface SellerRules {
  /** A company that does not exist; every text is rendered with it. */
  fixture: SellerRecord;
  /** The facts the record must hold before the texts can be used. */
  facts: string[];
  /** Field (`vatNumber`, `facts.founded`) to the pattern its value must match; absent counts as ''. */
  record: Record<string, string>;
  /** What follows "Section N" when a statute is meant and not one of these documents. */
  statutes: string;
}

/** What is wrong with a company record for these rules. Names fields, never a value. */
export function recordProblems(record: SellerRecord, rules: SellerRules): string[] {
  const facts = (record.facts ?? {}) as Readonly<Record<string, string>>;
  const value = (field: string) =>
    field.startsWith('facts.') ? facts[field.slice('facts.'.length)] : record[field];
  return [
    ...rules.facts.filter((name) => !facts[name]).map((name) => `the fact ${name} is missing`),
    ...Object.entries(rules.record)
      .filter(([field, pattern]) => !new RegExp(pattern).test(String(value(field) ?? '')))
      .map(([field]) => `${field} does not have the form this country asks for`),
  ];
}

/** The country, court and city of the catalog texts' seller, in the scripts of the site languages. `タリン` is Tallinn, but not inside `クラスタリング` (clustering). */
const CATALOG_SELLER =
  /\b(?:eston|estland|estnisch|eesti|tallin|harju)|эстон|таллин|харью|エストニア|タリン(?!グ)|ハルユ|에스토니아|탈린|하르유|爱沙尼亚|塔林|哈留|إستوني|تالين|هاريو/iu;

/** Whether a text names the seller the catalog texts were written for. */
export function namesCatalogSeller(text: string): boolean {
  return CATALOG_SELLER.test(text);
}

const PAGE_OF: Readonly<Record<SellerTextDocument, string>> = {
  termsOfService: 'terms-of-service',
  privacyPolicy: 'privacy-policy',
  acceptableUsePolicy: 'acceptable-use-policy',
  dataProcessingAgreement: 'data-processing-agreement',
  serviceLevelAgreement: 'service-level-agreement',
  enterpriseLicense: 'enterprise-license',
  refundPolicy: 'refund-policy',
  cookiePolicy: 'cookie-policy',
  telemetryPolicy: 'telemetry-policy',
  legalInformation: 'legal-information',
};

/** English names of the documents a "Section N of ..." can point at. */
const TITLE_OF: readonly [RegExp, SellerTextDocument][] = [
  [/^\s*of the (?:<[^>]*>)?Terms\b/, 'termsOfService'],
  [/^\s*of the (?:<[^>]*>)?Data Processing Agreement\b/, 'dataProcessingAgreement'],
  [/^\s*of the (?:<[^>]*>)?Privacy Policy\b/, 'privacyPolicy'],
  [/^\s*of the (?:<[^>]*>)?Telemetry Policy\b/, 'telemetryPolicy'],
  [/^\s*of the (?:<[^>]*>)?Service Level Agreement\b/, 'serviceLevelAgreement'],
];
const REFERENCE =
  /\bSections?\s+(\d+(?:\.\d+)?[a-z]?(?:\(\w+\))*(?:(?:\s*,\s*|\s+and\s+|\s+or\s+|\s+to\s+)(?:\(\w+\)|\d+(?:\.\d+)?[a-z]?(?:\(\w+\))*))*)/g;

export interface StringEntry {
  file: string;
  key?: string;
  /** file: the apply command writes it; hand: a person changes the source; code: no page shows it. */
  apply: 'file' | 'hand' | 'code';
  englishOnly?: boolean;
}
/** One sentence in one language: the live text it replaces, and the new one. */
export interface StringPair {
  today: string | null;
  new: string;
}

/** Every string of a tree with its dotted path. */
export function flatten(value: unknown, at = ''): Map<string, string> {
  const out = new Map<string, string>();
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      for (const [p, s] of flatten(v, at ? `${at}.${k}` : k)) out.set(p, s);
    }
  } else out.set(at, String(value));
  return out;
}

function sorted(items: Iterable<string>): string {
  return [...new Set(items)].sort((a, b) => a.localeCompare(b)).join(', ');
}

/** Link targets with the language prefix of a site path removed, so `/de/contact` equals `/en/contact`. */
function hrefs(text: string, lang: string): string[] {
  return [...text.matchAll(/href="([^"]*)"/g)].map((m) =>
    m[1].replace(new RegExp(`^(https://www\\.rediacc\\.com)?/${lang}/`), '$1/<lang>/')
  );
}

type Sections = Record<
  string,
  {
    id?: string;
    title?: string;
    content?: string[];
    subsections?: Record<string, { title?: string; content?: string[] }>;
  }
>;

/** Section number -> its paragraphs, subsections under their own number ("7.3"). */
function sectionIndex(text: SellerText): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const section of Object.values((text.sections ?? {}) as Sections)) {
    const n = titleNumber(section.title)?.join('.');
    const own = section.content ?? [];
    const subs = Object.values(section.subsections ?? {});
    if (n) out.set(n, [...own, ...subs.flatMap((s) => s.content ?? [])]);
    for (const sub of subs) {
      const sn = titleNumber(sub.title)?.join('.');
      if (sn) out.set(sn, sub.content ?? []);
    }
  }
  return out;
}

export interface Reference {
  target: SellerTextDocument;
  /** `19` or `7.3`. */
  section: string;
  /** `2` of `19(2)`, when the paragraph is named. */
  paragraph?: string;
  /** The document an earlier reference of the same paragraph named: a bare number may still mean it. */
  earlier?: SellerTextDocument;
}

/** Every "Section N" of an English paragraph, statutes left out. */
export function referencesIn(text: string, own: SellerTextDocument, statutes: RegExp): Reference[] {
  const out: Reference[] = [];
  let earlier: SellerTextDocument | undefined;
  for (const m of text.matchAll(REFERENCE)) {
    const after = text.slice(m.index + m[0].length);
    if (statutes.test(after)) continue;
    const named = TITLE_OF.find(([re]) => re.test(after))?.[1];
    const target = named ?? (earlier && /^\s*there\b/.test(after) ? earlier : own);
    for (const part of m[1].split(/\s*,\s*|\s+and\s+|\s+or\s+|\s+to\s+/)) {
      const p = /^(\d+(?:\.\d+)?)[a-z]?(?:\((\d+)[a-z]?\))?/.exec(part);
      if (p)
        out.push({
          target,
          section: p[1],
          ...(p[2] ? { paragraph: p[2] } : {}),
          ...(earlier && !named ? { earlier } : {}),
        });
    }
    earlier = named ?? earlier;
  }
  return out;
}

/** Whether `doc` has the section, and the numbered paragraph when one is named. */
function exists(
  texts: ReadonlyMap<string, SellerText>,
  doc: SellerTextDocument,
  { section, paragraph }: Reference
): boolean {
  const target = texts.get(`${doc}.en`);
  const paragraphs = target && sectionIndex(target).get(section);
  if (!paragraphs) return false;
  return !paragraph || paragraphs.some((p) => new RegExp(`^\\(${paragraph}[a-z]?\\)`).test(p));
}

interface CheckOptions {
  /** The languages with legal texts of their own. */
  locales: readonly string[];
  /** Every open language. Once the company record asks for texts of its country, each of them needs its strings. */
  open?: readonly string[];
  /** The company record in force. */
  entity: SellerRecord;
  siteOrigin: string;
  /** The source folder, or undefined where the private repository is absent. */
  privateDir?: string;
}

function readTree(file: string, findings: string[], rel: string): SellerText | undefined {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as SellerText;
  } catch (err) {
    findings.push(`11: ${rel} does not parse: ${(err as Error).message}`);
    return undefined;
  }
}

function catalogValue(root: string, entry: StringEntry, lang: string): string | undefined {
  const file = path.join(root, entry.file.replace('{lang}', lang));
  if (!fs.existsSync(file)) return undefined;
  const text = fs.readFileSync(file, 'utf8');
  if (!entry.key || !file.endsWith('.json')) return text;
  return flatten(JSON.parse(text)).get(entry.key);
}

function checkStrings(
  root: string,
  dir: string,
  opts: CheckOptions,
  active: boolean,
  findings: string[]
): void {
  const country = path.basename(dir);
  const relOf = (lang: string) => `${country}/strings.${lang}.json`;
  const index = readTree(path.join(dir, 'strings.index.json'), findings, relOf('index'));
  const en = readTree(path.join(dir, 'strings.en.json'), findings, relOf('en')) as
    | Record<string, StringPair>
    | undefined;
  if (!index || !en) return;
  const entries = Object.entries(index).filter(([id]) => !id.startsWith('$')) as [
    string,
    StringEntry,
  ][];
  for (const lang of active ? (opts.open ?? opts.locales) : opts.locales) {
    const file = path.join(dir, `strings.${lang}.json`);
    if (!fs.existsSync(file)) {
      findings.push(`11: ${relOf(lang)} is missing`);
      continue;
    }
    const pairs = readTree(file, findings, relOf(lang)) as Record<string, StringPair> | undefined;
    if (!pairs) continue;
    const want = entries.filter(([, e]) => lang === 'en' || !e.englishOnly).map(([id]) => id);
    if (sorted(want) !== sorted(Object.keys(pairs))) {
      const missing = want.filter((id) => !(id in pairs));
      const extra = Object.keys(pairs).filter((id) => !want.includes(id));
      findings.push(
        `11: ${relOf(lang)} misses {${missing.join(', ')}} and has {${extra.join(', ')}} that strings.index.json does not name`
      );
      continue;
    }
    for (const [id, entry] of entries) {
      const pair = pairs[id];
      if (!pair) continue;
      const where = `${relOf(lang)} ${id}`;
      if (typeof pair.new !== 'string' || pair.new.trim() === '') {
        findings.push(`11: ${where} is empty`);
        continue;
      }
      if (namesCatalogSeller(pair.new))
        findings.push(`11: ${where} names the country of the catalog texts`);
      if (sorted(tokensIn(pair.new)) !== sorted(tokensIn(en[id].new))) {
        findings.push(`11: ${where} carries other {{tokens}} than English`);
      }
      if (sorted(hrefs(pair.new, lang)) !== sorted(hrefs(en[id].new, 'en'))) {
        findings.push(`11: ${where} links to other targets than English`);
      }
      if (entry.apply !== 'file') continue;
      const live = catalogValue(root, entry, lang);
      if (active) {
        const done = entry.key
          ? live === pair.new
          : live !== undefined && !live.includes(pair.today ?? '');
        if (!done) {
          findings.push(
            `11: the seller is in ${country} but ${entry.file.replace('{lang}', lang)} still has the old text of ${id}; run ${APPLY_COMMAND}`
          );
        }
      } else if (lang === 'en') {
        const same = entry.key ? live === pair.today : live?.includes(pair.today ?? '');
        if (!same) {
          findings.push(
            `11: ${where}: the live text changed since the new one was written; bring \`today\` and \`new\` in line with ${entry.file.replace('{lang}', lang)}`
          );
        }
      }
    }
  }
}

/** A sentence of the text that no live text shares: the needle for the public files. */
function needles(text: SellerText): string[] {
  return [...flatten(text.sections).values()]
    .filter((s) => s.length > 120 && !s.includes('{{') && !s.includes('"') && !s.includes('<'))
    .slice(0, 40);
}

/** The text in force today, as one string. */
function liveDocument(root: string, doc: string, lang: string): string {
  const file = path.join(root, 'packages/www/src/i18n/translations', `${lang}.json`);
  if (!fs.existsSync(file)) return '';
  const pages = (JSON.parse(fs.readFileSync(file, 'utf8')) as { pages?: Record<string, unknown> })
    .pages;
  return [...flatten(pages?.[doc] ?? {}).values()].join('\n');
}

/** The archived versions before the newest one, as one string: check 2 holds their words, and each was checked as the newest. */
function formerDocument(root: string, doc: SellerTextDocument, lang: string): string {
  const name = `${PAGE_OF[doc]}-\\d{4}-\\d{2}-\\d{2}${lang === 'en' ? '' : `\\.${lang}`}\\.txt`;
  return filesIn(path.join(root, 'packages/www/public/legal/archive'), new RegExp(`^${name}$`))
    .sort((a, b) => a.localeCompare(b))
    .slice(0, -1)
    .map((file) => fs.readFileSync(file, 'utf8'))
    .join('\n');
}

/** A set of texts as one folder holds it: `<document>.<lang>` to its tree. */
type Texts = Map<string, SellerText>;

function readTexts(dir: string, locales: readonly string[], findings: string[]): Texts {
  const texts: Texts = new Map();
  for (const lang of locales) {
    for (const doc of SELLER_TEXT_DOCUMENTS) {
      const name = `${doc}.${lang}`;
      const file = path.join(dir, `${name}.json`);
      const rel = `${path.basename(dir)}/${name}.json`;
      if (!fs.existsSync(file)) {
        findings.push(`11: ${rel} is missing`);
        continue;
      }
      const text = readTree(file, findings, rel);
      if (text) texts.set(name, text);
    }
  }
  return texts;
}

/** The texts of one country folder, against English and with the invented company of its rules. */
function checkTexts(
  root: string,
  dir: string,
  texts: Texts,
  rules: SellerRules,
  opts: CheckOptions,
  findings: string[]
): void {
  const country = path.basename(dir);
  const statutes = new RegExp(rules.statutes);
  const fixture = rules.fixture as Record<string, string>;
  for (const [name, text] of texts) {
    const [doc, lang] = name.split('.') as [SellerTextDocument, string];
    const rel = `${country}/${name}.json`;
    const en = texts.get(`${doc}.en`);
    if (!en) continue;
    const strings = flatten(text);
    const enStrings = flatten(en);
    const missing = [...enStrings.keys()].filter((k) => !strings.has(k));
    const extra = [...strings.keys()].filter((k) => !enStrings.has(k));
    if (missing.length + extra.length > 0) {
      findings.push(
        `11: ${rel} has other keys than English: missing {${missing.slice(0, 5).join(', ')}}, extra {${extra.slice(0, 5).join(', ')}}`
      );
      continue;
    }
    for (const [key, value] of strings) {
      const english = enStrings.get(key) as string;
      if (value.trim() === '') findings.push(`11: ${rel} ${key} is empty`);
      if (namesCatalogSeller(value))
        findings.push(`11: ${rel} ${key} names the country of the catalog texts`);
      if (value.includes('\u2014')) findings.push(`11: ${rel} ${key} has an em dash`);
      if (sorted(tokensIn(value)) !== sorted(tokensIn(english)))
        findings.push(`11: ${rel} ${key} carries other {{tokens}} than English`);
      if (sorted(hrefs(value, lang)) !== sorted(hrefs(english, 'en')))
        findings.push(`11: ${rel} ${key} links to other targets than English`);
      if (/^sections\.\w+\.id$/.test(key) && value !== english)
        findings.push(`11: ${rel} ${key} is '${value}', the English anchor is '${english}'`);
      if (/^sections\..*\.?title$/.test(key)) {
        const n = titleNumber(english)?.join('.');
        if (n && !new RegExp(`(?:^|\\D)${n.replace('.', '\\.')}(?:\\D|$)`).test(value))
          findings.push(`11: ${rel} ${key} does not carry the number ${n}`);
      }
      for (const ref of referencesIn(english, doc, statutes)) {
        if (lang === 'en') {
          if (
            !exists(texts, ref.target, ref) &&
            !(ref.earlier && exists(texts, ref.earlier, ref))
          ) {
            findings.push(
              `11: ${rel} ${key} points at section ${ref.section}${ref.paragraph ? `(${ref.paragraph})` : ''} of ${ref.target}, which does not exist`
            );
          }
        } else if (
          !new RegExp(`(?:^|[^\\d.])${ref.section.replace('.', '\\.')}(?!\\d)`).test(value)
        ) {
          findings.push(`11: ${rel} ${key} does not name section ${ref.section} as English does`);
        }
      }
    }
    // Every token has a value, in the page render and (English) in the archive render.
    const tokens = {
      ...entityTokens(fixture, lang),
      ...planPriceTokens(),
      companyName: fixture.legalName,
      country: countryName(country, lang),
    };
    try {
      const page = [...flatten(interpolateTree(text, tokens, true)).values()].join('\n');
      if (page.includes('{{')) findings.push(`11: ${rel} keeps a {{token}} after the render`);
      if (lang === 'en' && doc !== 'legalInformation') {
        renderDocument(
          { pages: { [doc]: text } },
          doc,
          fixture,
          documentPageUrl(opts.siteOrigin, PAGE_OF[doc]),
          planPriceTokens()
        );
      }
    } catch (err) {
      findings.push(`11: ${rel} does not render: ${(err as Error).message}`);
    }
  }
  // Relative links: the page exists, and an anchor is a section of that document.
  const pages = new Map(Object.entries(PAGE_OF).map(([doc, page]) => [page, doc]));
  for (const [name, text] of texts) {
    if (!name.endsWith('.en')) continue;
    for (const [key, value] of flatten(text)) {
      for (const href of [...value.matchAll(/href="([^"]*)"/g)].map((m) => m[1])) {
        if (/^(?:https?:|mailto:|\{\{)/.test(href)) continue;
        const [page, anchor] = href.replace(/^\/en\//, '').split('#');
        const pageFile = path.join(root, 'packages/www/src/pages/[lang]', `${page}.astro`);
        if (page && !fs.existsSync(pageFile))
          findings.push(`11: ${country}/${name}.json ${key} links to ${href}, which is no page`);
        const target = texts.get(`${page ? pages.get(page) : name.split('.')[0]}.en`);
        const ids = Object.values((target?.sections ?? {}) as Sections).map((s) => s.id);
        if (anchor && !ids.includes(anchor))
          findings.push(
            `11: ${country}/${name}.json ${key} links to #${anchor}, which is no section`
          );
      }
    }
  }
  const arbitration = (texts.get('termsOfService.en')?.sections as Sections | undefined)
    ?.usArbitration;
  if (
    texts.has('termsOfService.en') &&
    (arbitration?.id !== 'us-arbitration' || !arbitration.title?.startsWith('26. '))
  ) {
    findings.push(
      `11: ${country}/termsOfService.en.json: section 26 with the anchor us-arbitration is what the US notice names`
    );
  }
}

/** No sentence of a source text that the website does not use stands in a file it serves or bundles. */
function checkUnserved(root: string, dir: string, texts: Texts, findings: string[]): void {
  const served = [
    ...filesIn(path.join(root, 'packages/www/public'), /^search-index.*\.json$/),
    ...filesIn(path.join(root, 'packages/www/src/i18n/client'), /\.json$/),
    ...filesIn(
      path.join(root, 'packages/www/src/i18n/translations'),
      /^[a-z]{2}(?:-[A-Z][a-z]{3})?\.json$/
    ),
    ...filesIn(path.join(root, 'packages/www/public/legal/archive'), /\.txt$/),
  ].map((file) => ({ file, body: fs.readFileSync(file, 'utf8') }));
  for (const [name, text] of texts) {
    const [doc, lang] = name.split('.') as [SellerTextDocument, string];
    // A sentence that both texts share proves nothing: only one that the live document and its older versions lack is a needle.
    const shared = [liveDocument(root, doc, lang), formerDocument(root, doc, lang)];
    const own = needles(text).filter((s) => shared.every((body) => !body.includes(s)));
    for (const { file, body } of served) {
      if (own.some((s) => body.includes(s)))
        findings.push(
          `11: ${path.relative(root, file)} carries text of ${path.basename(dir)}/${name}.json`
        );
    }
  }
}

/** The country folders of a directory, [] when there is none. */
export function countriesIn(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
}

/** The public half: the folder of the country in force, and nothing beside it. */
function publicFindings(root: string, opts: CheckOptions): string[] {
  const findings: string[] = [];
  const active = sellerTextCountry(String(opts.entity.countryCode));
  const dir = path.join(root, SELLER_TEXTS_REL);
  for (const entry of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    if (entry !== active)
      findings.push(
        `11: ${SELLER_TEXTS_REL}/${entry} is not the folder of the country the company record names; only texts in force belong in this repository`
      );
  }
  if (!active) return findings;
  const own = path.join(dir, active);
  const texts = readTexts(own, opts.locales, findings);
  for (const [name, text] of texts) {
    const en = texts.get(`${name.split('.')[0]}.en`);
    if (en && sorted(flatten(text).keys()) !== sorted(flatten(en).keys()))
      findings.push(`11: ${active}/${name}.json has other keys than English`);
    if (!hasEffectiveDate(text)) findings.push(`11: ${active}/${name}.json has no effective date`);
  }
  for (const name of fs.existsSync(own) ? fs.readdirSync(own) : []) {
    if (!texts.has(name.replace(/\.json$/, '')))
      findings.push(`11: ${active}/${name} is no document and language of the website`);
  }
  return findings;
}

/**
 * The languages a source folder has texts in: English and the ones that the list of the legal texts beside the folder names
 * for them. Undefined where no list stands, as in a copy for a control.
 */
export function preparedLanguages(privateDir: string, country: string): string[] | undefined {
  const file = path.join(privateDir, '..', 'legal-texts.json');
  if (!fs.existsSync(file)) return undefined;
  const { texts } = JSON.parse(fs.readFileSync(file, 'utf8')) as {
    texts: { file: string; languages: string[] }[];
  };
  const own = texts.filter((text) => text.file.includes(`/seller-texts/${country}/`));
  return own.length > 0 ? ['en', ...new Set(own.flatMap((text) => text.languages))] : undefined;
}

/**
 * One folder of the source folder. Until the company record asks for its country, a language that the list does not name
 * may wait; from that day on each language of the website is due.
 */
function privateCountryFindings(root: string, dir: string, all: CheckOptions): string[] {
  const findings: string[] = [];
  const country = path.basename(dir);
  const active = sellerTextCountry(String(all.entity.countryCode)) === country;
  const prepared = active ? undefined : preparedLanguages(path.dirname(dir), country);
  const opts: CheckOptions = prepared ? { ...all, locales: prepared } : all;
  const rules = readTree(path.join(dir, 'check.json'), findings, `${country}/check.json`) as
    | SellerRules
    | undefined;
  if (!rules) return findings;
  if (country === CATALOG_SELLER_COUNTRY || rules.fixture.countryCode !== country)
    findings.push(`11: ${country}/check.json: the invented company is not in ${country}`);
  for (const problem of recordProblems(rules.fixture, rules))
    findings.push(`11: ${country}/check.json: the invented company: ${problem}`);
  const known = new Set(['check.json', 'strings.index.json']);
  for (const lang of opts.locales) {
    known.add(`strings.${lang}.json`);
    for (const doc of SELLER_TEXT_DOCUMENTS) known.add(`${doc}.${lang}.json`);
  }
  for (const name of fs.readdirSync(dir)) {
    if (!known.has(name)) findings.push(`11: ${country}/${name} is no known document and language`);
  }
  const texts = readTexts(dir, opts.locales, findings);
  checkTexts(root, dir, texts, rules, opts, findings);
  if (active) {
    for (const problem of recordProblems(opts.entity, rules))
      findings.push(`11: the company record: ${problem}`);
    for (const [name, text] of texts) {
      const file = path.join(root, SELLER_TEXTS_REL, country, `${name}.json`);
      if (fs.existsSync(file) && sellerTextSource(readSellerText(file)) !== sellerTextSource(text))
        findings.push(
          `11: ${SELLER_TEXTS_REL}/${country}/${name}.json differs from its source; run ${APPLY_COMMAND}`
        );
    }
  } else {
    checkUnserved(root, dir, texts, findings);
  }
  checkStrings(root, dir, opts, active, findings);
  return findings;
}

/** A text as the apply command writes it into this repository. */
export function sellerTextSource(text: SellerText): string {
  return `${JSON.stringify(text, null, 2)}\n`;
}

export interface SellerTextVerdict {
  /** About files of this repository. */
  findings: string[];
  /** About the source folder: they quote file names and keys, so a public log must not print them. */
  privateFindings: string[];
  notes: string[];
}

/** Findings and notes of check 11. */
export function sellerTextFindings(root: string, opts: CheckOptions): SellerTextVerdict {
  const verdict: SellerTextVerdict = {
    findings: publicFindings(root, opts),
    privateFindings: [],
    notes: [],
  };
  if (!opts.privateDir) {
    verdict.notes.push('check 11: the source folder is NOT CHECKED (private/account is absent)');
    return verdict;
  }
  const countries = countriesIn(opts.privateDir);
  // The repository is here, so a moved or emptied source folder must not read as "all is right".
  if (countries.length === 0)
    verdict.findings.push(`11: VACUOUS: the source folder is empty, so nothing was checked`);
  for (const country of countries) {
    verdict.privateFindings.push(
      ...privateCountryFindings(root, path.join(opts.privateDir, country), opts)
    );
  }
  return verdict;
}

function filesIn(dir: string, name: RegExp): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => name.test(f))
    .map((f) => path.join(dir, f));
}
