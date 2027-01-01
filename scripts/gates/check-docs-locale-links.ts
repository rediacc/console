#!/usr/bin/env tsx
/**
 * check-docs-locale-links: an internal link in a docs or blog page must point at the same page in the page's own locale.
 *
 * WHAT WAS BROKEN, MEASURED 2026-12-20. 1,495 links in 279 files of the docs sent the reader to another locale's page: the Korean pages carried 726 `](/en/docs/<slug>)` links in 134 files and the Turkish pages 715 in 132, because the translated copies kept the English locale segment of the link target. A Korean reader who followed a link inside the docs landed on the English page, one click after reading a translated one. All 144 distinct targets existed as Korean and Turkish files, so nothing was missing: the segment was only wrong. Every other gate stayed green, since a link into another locale is a perfectly valid link. The translation hashes, the structure parity check, the anchor check (built HTML, in-page fragments only) and the external link check all judge something else.
 *
 * THE RULE. For every markdown link `](/xx/...)`, reference definition `[id]: /xx/...` and `href="/xx/..."` in a docs or blog page of locale L, where xx is a site locale other than L:
 *   - the page exists in L (a docs or blog slug with a file under L, or a page route served to every locale): FINDING, and the report names the same link under L.
 *   - the page is missing in L (a docs or blog slug with no file under L): the documented fallback is the English page, so a link to `/en/...` passes when that English page exists. A link to any other locale does not, since a German page is no fallback for a Korean reader.
 *   - the route cannot be judged (a deeper path, or a page that is not served to every locale): FINDING, because "cannot prove the page is missing in L" is no licence to leave the link on another locale. Model the route here rather than excusing the link.
 * A second arm closes the fallback rule, because a rule that lets a link name a missing page would let the English target rot unseen: a link whose target slug is in no file of the locale it names (`/ko/docs/x` with no ko file, `/en/docs/x` with no en file) is a dead link, whichever side it points at. The static build serves no fallback page, so it is a 404. The measured corpus holds none.
 *
 * WHICH PAGES AN ADDRESS HAS follows the build (packages/www/src/utils/help-pages.ts): a language whose help pages or posts still follow serves the English ones under its own address, and a language with help pages of its own serves the English page under its own address where the page is generated in English on purpose (scripts/lib/english-help.js). Both count as pages of that locale.
 *
 * THE LOCALE SET COMES FROM `@rediacc/locales`, NEVER FROM A DIRECTORY LISTING, and both directions are hard errors: a site locale with texts of its own on a collection and no directory for it, and a directory under either collection that is not a site locale. The repo shipped a 379-key blind spot in the shape a hand-rolled locale list produces, a locale nobody walked being a locale nobody checked.
 *
 * WHAT IT SKIPS ON PURPOSE. Fenced code blocks and inline code spans (an example of a link is not a link). External URLs, including `https://www.rediacc.com/en/docs/...`: the corpus holds none, and a pinned absolute URL is the external link check's subject. A link without any locale prefix (`](/docs/x)`): the English pages carry two, resolved by the edge, and the gate judges prefixes it can compare.
 *
 * ANTI-VACUITY, in every run and not only in `--selftest`: a floor on files and on links scanned, and a control that plants a wrong-locale link in memory into a real page of the tree being scanned (docs, and blog when it holds a plantable link) and refuses to report green when the planted copy is not caught or the unplanted page raises more than it did. A run that reads no links says so and fails.
 *
 * Usage:
 *   npx tsx scripts/gates/check-docs-locale-links.ts [--selftest] [--all] [--root <dir>]
 * `--root` points the scan at a scratch tree holding packages/www/src/content/{docs,blog} and packages/www/src/pages/[lang]; the locale set still comes from the real package. `--all` prints every finding instead of the first 40.
 *
 * WHERE IT RUNS. packages/www/scripts/lib/__tests__/docs-locale-links.test.ts drives the real tree and the selftest in the www unit tests (CI step `npm run test:unit --workspace=@rediacc/www`). It is no registered gate: a trace of its reads folds to packages/www/**, over the whole-tree line, so it cannot meet the gate contract.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {
  DEFAULT_LOCALE,
  localeFor,
  localesOn,
  SITE_LOCALES,
  type SiteLocale,
} from '@rediacc/locales';
import { WK_SITE_ORIGIN } from '../../packages/shared/src/config/well-known.generated.js';
import { helpStaysEnglish } from '../../packages/www/scripts/lib/english-help.js';
import { type ControlCase, controlRecorder } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { printTruncated } from '../lib/findings-report.js';
import { flagValue } from '../lib/gate-shapes.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import { controlsThenFolded } from './lib/run-control.js';

export const COLLECTIONS = ['docs', 'blog'] as const;
export type Collection = (typeof COLLECTIONS)[number];

/** Where the two Markdown collections and the localized page routes live, relative to the repo root. */
export const CONTENT_REL = 'packages/www/src/content';
export const PAGES_REL = 'packages/www/src/pages/[lang]';

/** Walk floors, measured 2026-12-20 (docs 2,236 files, blog 143, 11,189 internal links, 25 page routes). A count under them means the walk broke, and an unrun check is not a pass. */
export interface Floors {
  docsFiles: number;
  blogFiles: number;
  links: number;
  routes: number;
}
export const FLOORS: Floors = { docsFiles: 1500, blogFiles: 100, links: 5000, routes: 10 };

export type Rule = 'own-page-exists' | 'fallback-not-default' | 'dead-target' | 'unmodelled-route';

export interface Finding {
  /** Repo-relative path of the page holding the link. */
  file: string;
  line: number;
  /** The link as written, `/xx/path#fragment`. */
  link: string;
  fileLocale: string;
  rule: Rule;
  /** One sentence naming what to write instead. */
  fix: string;
}

export interface Index {
  locales: readonly string[];
  defaultLocale: string;
  /** collection -> locale -> slugs the build serves under /<locale>/<collection>/<slug>. */
  slugs: Record<Collection, Map<string, Set<string>>>;
  /** Single-segment page routes under pages/[lang] that emit a page for every site locale. */
  routes: ReadonlySet<string>;
}

export interface LinkRef {
  line: number;
  locale: string;
  /** The path after the locale, without query or fragment, no trailing slash: `/docs/x`, or '' for the locale home. */
  pathname: string;
  /** The query and fragment, kept so a fix preserves them. */
  suffix: string;
}

/** A structure problem that makes the scan untrustworthy. Thrown by `loadIndex`, reported as a refusal. */
export class StructureError extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join('\n'));
  }
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const listDirs = (dir: string): fs.Dirent[] =>
  fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : [];

/** Every entry the collection loader would load: `**\/*.{md,mdx}` under `dir`. */
export const listEntries = (dir: string): string[] =>
  fs.existsSync(dir)
    ? (fs.readdirSync(dir, { recursive: true, withFileTypes: true }) as fs.Dirent[])
        .filter((d) => d.isFile() && /\.mdx?$/.test(d.name))
        .map((d) => path.join(d.parentPath, d.name))
        .sort((a, b) => a.localeCompare(b))
    : [];

/** A doc id keeps its last path segment as the slug (`getBaseSlug` in packages/www/src/utils/slug.ts). */
const slugOf = (file: string): string => path.basename(file).replace(/\.mdx?$/, '');

/** The languages whose files the site loads for a collection; the others are answered in English. */
const languagesWithOwn = (c: Collection, locales: readonly string[]): string[] => {
  const own: readonly string[] = localesOn(c);
  return locales.filter((l) => own.includes(l));
};

/** The slugs under /<locale>/<collection>/, by the rules of `helpPagesOf` and `blogPostsOf`. */
function servedSlugs(
  c: Collection,
  locale: string,
  own: ReadonlyMap<string, Set<string>>,
  defaultLocale: string
): Set<string> {
  const english = own.get(defaultLocale) ?? new Set<string>();
  if (c === 'blog') return own.get(localeFor(locale as SiteLocale, 'blog')) ?? english;
  const mine = own.get(locale);
  if (!mine) return english;
  return new Set([...mine, ...[...english].filter((slug) => helpStaysEnglish(slug, locale))]);
}

/**
 * What the build serves, read from the tree under `root`. Throws `StructureError` for every locale the set names and the tree lacks, and for every directory the tree holds that the set does not name.
 */
export function loadIndex(
  root: string,
  locales: readonly string[] = SITE_LOCALES,
  defaultLocale: string = DEFAULT_LOCALE
): Index {
  const problems: string[] = [];
  const slugs = {} as Record<Collection, Map<string, Set<string>>>;
  for (const c of COLLECTIONS) {
    slugs[c] = new Map();
    const dir = path.join(root, CONTENT_REL, c);
    if (!fs.existsSync(dir)) {
      problems.push(`${CONTENT_REL}/${c} does not exist`);
      continue;
    }
    for (const entry of listDirs(dir)) {
      if (!entry.isDirectory() || !locales.includes(entry.name)) {
        problems.push(
          `${CONTENT_REL}/${c}/${entry.name} is not a site locale directory (the set is @rediacc/locales: ${locales.join(' ')}); an unmodelled locale is a locale nobody checks`
        );
      }
    }
    const own = new Map<string, Set<string>>();
    for (const locale of languagesWithOwn(c, locales)) {
      const files = listEntries(path.join(dir, locale));
      if (files.length === 0) {
        problems.push(`${CONTENT_REL}/${c}/${locale} holds no .md or .mdx entry`);
      }
      own.set(locale, new Set(files.map(slugOf)));
    }
    for (const locale of locales) {
      slugs[c].set(locale, servedSlugs(c, locale, own, defaultLocale));
    }
  }
  const pagesDir = path.join(root, PAGES_REL);
  const routes = new Set<string>();
  if (!fs.existsSync(pagesDir)) {
    problems.push(`${PAGES_REL} does not exist`);
  } else {
    for (const e of listDirs(pagesDir)) {
      if (!e.isFile() || !e.name.endsWith('.astro') || e.name.startsWith('[')) continue;
      // `getLanguagePaths` emits one page per site locale; a page with another getStaticPaths is not known to.
      const source = fs.readFileSync(path.join(pagesDir, e.name), 'utf8');
      if (source.includes('getLanguagePaths')) routes.add(e.name.replace(/\.astro$/, ''));
    }
  }
  if (problems.length > 0) throw new StructureError(problems);
  return { locales, defaultLocale, slugs, routes };
}

/** Blank out each `code` span so a link written as an example is not read as one. Columns are kept. */
const maskInlineCode = (line: string): string =>
  line.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (m) => ' '.repeat(m.length));

/**
 * Every internal locale-prefixed link of a page: markdown inline links (also `](<...>)` and a trailing title), reference definitions and `href` attributes. Fenced code blocks and inline code are skipped. `locales` is the site set, so `](/ai/x)` is not a locale link.
 */
export function extractLinks(text: string, locales: readonly string[] = SITE_LOCALES): LinkRef[] {
  const alt = locales.map(escapeRe).join('|');
  const patterns = [
    // [text](/xx/path "title"), ![alt](/xx/path), [text](</xx/path>)
    new RegExp(`\\]\\(\\s*<?/(${alt})(?=[/#?)\\s>])([^)\\s>]*)`, 'g'),
    // [id]: /xx/path
    new RegExp(`^\\s{0,3}\\[[^\\]]+\\]:\\s*<?/(${alt})(?=[/#?\\s>]|$)(\\S*)`, 'g'),
    // href="/xx/path" in MDX and inline HTML
    new RegExp(`\\bhref\\s*=\\s*\\{?\\s*["'\`]/(${alt})(?=[/#?"'\`])([^"'\`\\s]*)`, 'g'),
  ];
  const out: LinkRef[] = [];
  let fence: string | null = null;
  text.split('\n').forEach((raw, i) => {
    const opener = /^\s{0,3}(`{3,}|~{3,})/.exec(raw);
    if (fence !== null) {
      if (opener && opener[1][0] === fence[0] && opener[1].length >= fence.length) fence = null;
      return;
    }
    if (opener) {
      fence = opener[1];
      return;
    }
    const line = maskInlineCode(raw);
    for (const re of patterns) {
      re.lastIndex = 0;
      for (let m = re.exec(line); m !== null; m = re.exec(line)) {
        const rest = m[2];
        const cut = rest.search(/[#?]/);
        const pathname = (cut < 0 ? rest : rest.slice(0, cut)).replace(/\/+$/, '');
        out.push({
          line: i + 1,
          locale: m[1],
          pathname,
          suffix: cut < 0 ? '' : rest.slice(cut),
        });
      }
    }
  });
  return out;
}

type Target =
  | { kind: 'home' }
  | { kind: 'index'; collection: Collection }
  | { kind: 'content'; collection: Collection; slug: string }
  | { kind: 'route'; name: string }
  | { kind: 'unmodelled' };

function classify(index: Index, pathname: string): Target {
  const seg = pathname.split('/').filter(Boolean);
  if (seg.length === 0) return { kind: 'home' };
  const collection = COLLECTIONS.find((c) => c === seg[0]);
  if (collection) {
    if (seg.length === 1) return { kind: 'index', collection };
    if (seg.length === 2) return { kind: 'content', collection, slug: seg[1] };
    return { kind: 'unmodelled' };
  }
  if (seg.length === 1 && index.routes.has(seg[0])) return { kind: 'route', name: seg[0] };
  return { kind: 'unmodelled' };
}

/** True or false when the target page is known to exist or not in `locale`; undefined when the route is not modelled. */
function existsIn(index: Index, t: Target, locale: string): boolean | undefined {
  switch (t.kind) {
    case 'home':
    case 'index':
    case 'route':
      return true;
    case 'content':
      return index.slugs[t.collection].get(locale)?.has(t.slug) ?? false;
    default:
      return undefined;
  }
}

const render = (l: LinkRef, locale: string): string => `/${locale}${l.pathname}${l.suffix}`;

/** The verdict on one link of a page of `fileLocale`: a finding, or null when the link is right or is the documented English fallback. */
export function judge(index: Index, fileLocale: string, l: LinkRef): Omit<Finding, 'file'> | null {
  const t = classify(index, l.pathname);
  const base = { line: l.line, link: render(l, l.locale), fileLocale };
  const dead = (): Omit<Finding, 'file'> => {
    const english =
      t.kind === 'content' &&
      l.locale !== index.defaultLocale &&
      existsIn(index, t, index.defaultLocale) === true;
    return {
      ...base,
      rule: 'dead-target',
      fix: english
        ? `${l.locale} has no page for this slug and the static build serves no fallback, so the link is a 404; the documented fallback is ${render(l, index.defaultLocale)}`
        : `the slug has no file in ${l.locale}${l.locale === index.defaultLocale ? '' : ` or in ${index.defaultLocale}`}, so the link is a 404`,
    };
  };
  if (l.locale === fileLocale) {
    return existsIn(index, t, fileLocale) === false ? dead() : null;
  }
  const own = existsIn(index, t, fileLocale);
  if (own === true) {
    return {
      ...base,
      rule: 'own-page-exists',
      fix: `write ${render(l, fileLocale)}: the page exists in ${fileLocale}`,
    };
  }
  if (own === undefined) {
    return {
      ...base,
      rule: 'unmodelled-route',
      fix: `write ${render(l, fileLocale)} if that page exists, or model the route in check-docs-locale-links.ts; a link to another locale needs a proof that ${fileLocale} lacks the page`,
    };
  }
  // The page is missing in the file's own locale: only the English page is the documented fallback.
  if (l.locale !== index.defaultLocale) {
    return {
      ...base,
      rule: 'fallback-not-default',
      fix: `${fileLocale} has no such page, and ${l.locale} is no fallback; the documented fallback is ${render(l, index.defaultLocale)}`,
    };
  }
  return existsIn(index, t, index.defaultLocale) === true ? null : dead();
}

/** The findings of one page's text. Pure: the control and the selftest drive it with planted text. */
export function scanText(
  index: Index,
  fileLocale: string,
  text: string,
  file = '(memory)'
): Finding[] {
  const out: Finding[] = [];
  for (const l of extractLinks(text, index.locales)) {
    const f = judge(index, fileLocale, l);
    if (f) out.push({ file, ...f });
  }
  return out;
}

export interface Scan {
  findings: Finding[];
  files: Record<Collection, number>;
  links: number;
  /** The pages, kept for the control that plants into a real one. */
  pages: { file: string; collection: Collection; locale: string; text: string }[];
}

export function scanTree(root: string, index: Index): Scan {
  const scan: Scan = { findings: [], files: { docs: 0, blog: 0 }, links: 0, pages: [] };
  for (const collection of COLLECTIONS) {
    for (const locale of languagesWithOwn(collection, index.locales)) {
      for (const abs of listEntries(path.join(root, CONTENT_REL, collection, locale))) {
        const text = fs.readFileSync(abs, 'utf8');
        const file = path.relative(root, abs).split(path.sep).join('/');
        scan.files[collection]++;
        scan.links += extractLinks(text, index.locales).length;
        scan.findings.push(...scanText(index, locale, text, file));
        scan.pages.push({ file, collection, locale, text });
      }
    }
  }
  return scan;
}

/**
 * The plant against the tree under scan: the first real page holding an own-locale link to an existing page, with that link's locale segment swapped in memory for another site locale. The planted copy must raise exactly one more finding than the page raises unplanted. Returns failure lines (empty when the instrument fires), and refuses when no page can be planted into.
 */
export function plantControl(index: Index, scan: Scan, collection: Collection): string[] {
  const own = (p: Scan['pages'][number]) =>
    extractLinks(p.text, index.locales).find(
      (l) =>
        l.locale === p.locale && existsIn(index, classify(index, l.pathname), p.locale) === true
    );
  const page = scan.pages.find((p) => p.collection === collection && own(p));
  if (!page)
    return [`no ${collection} page holds an own-locale link to plant a wrong-locale link into`];
  const link = own(page) as LinkRef;
  const wrong = index.locales.find((x) => x !== page.locale) as string;
  const lines = page.text.split('\n');
  const target = lines[link.line - 1];
  const marker = `/${page.locale}${link.pathname}`;
  if (!target.includes(marker)) {
    return [
      `${page.file}:${link.line}: the link ${marker} is not found in its own line, the plant cannot be placed`,
    ];
  }
  lines[link.line - 1] = target.replace(marker, `/${wrong}${link.pathname}`);
  const before = scanText(index, page.locale, page.text, page.file).length;
  const after = scanText(index, page.locale, lines.join('\n'), page.file).length;
  return after === before + 1
    ? []
    : [
        `a wrong-locale link (${marker} -> /${wrong}${link.pathname}) planted in ${page.file}:${link.line} raised ${after - before} finding(s), not 1`,
      ];
}

export interface RunOptions {
  root: string;
  floors?: Floors;
  all?: boolean;
  write?: (line: string) => void;
}

/** The whole gate over a tree; returns the exit code. */
export function runGate(opts: RunOptions): number {
  const write = opts.write ?? ((l: string) => console.error(l));
  const out = opts.write ?? ((l: string) => console.log(l));
  const floors = opts.floors ?? FLOORS;
  let index: Index;
  try {
    index = loadIndex(opts.root);
  } catch (e) {
    if (!(e instanceof StructureError)) throw e;
    write('✗ docs locale links: the tree cannot be judged:');
    for (const p of e.problems) write(`    ${p}`);
    return 1;
  }
  const scan = scanTree(opts.root, index);

  const short: string[] = [];
  if (scan.files.docs < floors.docsFiles)
    short.push(`${scan.files.docs} docs files (floor ${floors.docsFiles})`);
  if (scan.files.blog < floors.blogFiles)
    short.push(`${scan.files.blog} blog files (floor ${floors.blogFiles})`);
  if (scan.links < floors.links) short.push(`${scan.links} internal links (floor ${floors.links})`);
  if (index.routes.size < floors.routes)
    short.push(`${index.routes.size} page routes (floor ${floors.routes})`);
  if (short.length > 0) {
    write(
      `✗ docs locale links: the walk broke, and an unrun check is not a pass: ${short.join('; ')}`
    );
    return 1;
  }

  const control = [
    ...plantControl(index, scan, 'docs'),
    ...(scan.pages.some((p) => p.collection === 'blog') ? plantControl(index, scan, 'blog') : []),
  ];
  if (control.length > 0) {
    write(
      '✗ docs locale links: the planted-defect control did not fire, so the scan cannot be trusted:'
    );
    for (const c of control) write(`    ${c}`);
    return 1;
  }

  const shape = `${scan.files.docs} docs + ${scan.files.blog} blog files in ${index.locales.length} locales, ${scan.links} internal links, ${index.routes.size} page routes; control fired`;
  if (scan.findings.length === 0) {
    out(`✓ docs locale links (${shape})`);
    return 0;
  }
  const byRule = new Map<Rule, number>();
  for (const f of scan.findings) byRule.set(f.rule, (byRule.get(f.rule) ?? 0) + 1);
  const files = new Set(scan.findings.map((f) => f.file)).size;
  write(
    `✗ docs locale links: ${scan.findings.length} link(s) in ${files} file(s) point at a page that is not in the page's own locale (${[...byRule].map(([r, n]) => `${r} ${n}`).join(', ')}):`
  );
  printTruncated(scan.findings, {
    limit: opts.all ? Infinity : 40,
    write,
    format: (f) => `${f.file}:${f.line}  ](${f.link})  [${f.rule}]  ${f.fix}`,
    more: (n) => `... and ${n} more (--all prints every one)`,
  });
  write(
    "  A link in a translated page names the same page in the same language: change the two-letter segment, nothing else. The one exception is a page that does not exist in the file's locale, where the English page is the documented fallback."
  );
  write(`  (${shape})`);
  return 1;
}

// ---------------------------------------------------------------- selftest

/** A synthetic site: every locale holds docs `a` and `b` and blog `p`; the default locale alone holds docs `only-en`; `pricing` is a route. */
export function syntheticIndex(): Index {
  const slugs = (xs: string[]): Map<string, Set<string>> =>
    new Map(SITE_LOCALES.map((l) => [l, new Set(l === DEFAULT_LOCALE ? [...xs, 'only-en'] : xs)]));
  return {
    locales: SITE_LOCALES,
    defaultLocale: DEFAULT_LOCALE,
    slugs: { docs: slugs(['a', 'b']), blog: slugs(['p']) },
    routes: new Set(['pricing', 'install']),
  };
}

const verdicts = (locale: string, text: string): Rule[] =>
  scanText(syntheticIndex(), locale, text).map((f) => f.rule);

export function controls(): ControlCase[] {
  const { cases, check } = controlRecorder();
  const idx = syntheticIndex();

  check('an own-locale docs link passes', verdicts('ko', '[x](/ko/docs/a)').length === 0);
  check(
    'a link to the English page fires when the file locale has that page',
    verdicts('ko', '[x](/en/docs/a)').join() === 'own-page-exists'
  );
  check(
    'the finding names the same link under the file locale, fragment and query kept',
    scanText(idx, 'tr', '[x](/en/docs/a#sec?x=1)')[0]?.fix.includes('/tr/docs/a#sec?x=1') === true
  );
  check(
    'a link to a third locale fires, not only English',
    verdicts('ko', '[x](/de/docs/a)').join() === 'own-page-exists'
  );
  check(
    'an English page linking to another locale fires',
    verdicts('en', '[x](/de/docs/a)').join() === 'own-page-exists'
  );
  check(
    'the documented English fallback passes when the file locale lacks the page',
    verdicts('ko', '[x](/en/docs/only-en)').length === 0
  );
  check(
    'a non-English link does not pass as a fallback',
    verdicts('ko', '[x](/de/docs/only-en)').join() === 'fallback-not-default'
  );
  check(
    'an own-locale link to a page the locale lacks is a dead link',
    verdicts('ko', '[x](/ko/docs/only-en)').join() === 'dead-target'
  );
  check(
    'an English fallback to a page English lacks is a dead link',
    verdicts('ko', '[x](/en/docs/nowhere)').join() === 'dead-target'
  );
  check(
    'a blog link follows the same rule',
    verdicts('ko', '[x](/en/blog/p)').join() === 'own-page-exists' &&
      verdicts('ko', '[x](/ko/blog/p)').length === 0
  );
  check(
    'a localized page route fires',
    verdicts('ko', '[x](/en/pricing)').join() === 'own-page-exists'
  );
  check(
    'a route that cannot be judged fires, never skips',
    verdicts('ko', '[x](/en/partners/acme)').join() === 'unmodelled-route'
  );
  check(
    'the locale home and the docs index fire',
    verdicts('ko', '[x](/en) [y](/en/docs/)').join() === 'own-page-exists,own-page-exists'
  );
  check(
    'a reference definition fires',
    verdicts('ko', '[id]: /en/docs/a "title"').join() === 'own-page-exists'
  );
  check(
    'an href attribute fires',
    verdicts('ko', '<a href="/en/docs/a">x</a>').join() === 'own-page-exists'
  );
  check(
    'an angle-bracket target and a title fire',
    verdicts('ko', '[x](</en/docs/a> "t")').join() === 'own-page-exists'
  );
  check(
    'a link inside a fenced block is not a link',
    verdicts('ko', '```md\n[x](/en/docs/a)\n```\n').length === 0 &&
      verdicts('ko', '~~~\n[x](/en/docs/a)\n~~~\n').length === 0
  );
  check(
    'a link after a fenced block is read again',
    verdicts('ko', '```\nx\n```\n[x](/en/docs/a)').length === 1
  );
  check(
    'a link inside an inline code span is not a link',
    verdicts('ko', 'write `](/en/docs/a)` here').length === 0
  );
  check(
    'an external URL is not judged',
    verdicts('ko', `[x](${WK_SITE_ORIGIN}/en/docs/a)`).length === 0
  );
  check(
    'a path that only starts like a locale is not a locale link',
    verdicts('ko', '[x](/english/docs/a) [y](/ai/docs/a)').length === 0
  );
  check(
    'an anchor-only and a relative link are not judged',
    verdicts('ko', '[x](#a) [y](../en/docs/a)').length === 0
  );
  check(
    'the finding carries the line of the link',
    scanText(idx, 'ko', 'a\n\n[x](/en/docs/a)')[0]?.line === 3
  );
  for (const l of SITE_LOCALES) {
    const wrong = SITE_LOCALES.find((x) => x !== l) as string;
    check(
      `locale ${l} is judged: a link to ${wrong} fires`,
      verdicts(l, `[x](/${wrong}/docs/a)`).join() === 'own-page-exists',
      `${l} was skipped`
    );
  }
  return cases;
}

function main(argv: string[]): void {
  const load = () => import('./__tests__/check-docs-locale-links.test.ts');
  const selftest = controlsThenFolded('docs locale links controls', controls, load);
  if (!selftest) {
    const root = flagValue(argv, '--root') ?? REPO_ROOT;
    process.exitCode = runGate({ root, all: argv.includes('--all') });
  }
}

if (isEntryPoint(import.meta.filename)) main(process.argv.slice(2));
