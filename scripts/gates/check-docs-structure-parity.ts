/**
 * check:ci-docs-structure-parity: a translated content page must have the same SHAPE as
 * its English original, judged by the instrument the site build itself uses.
 *
 * Two defect classes, both paid for:
 * - 2026-08-14: fabricated figures were removed from docs/en/blackout.md and its 12 locale
 *   copies; English had four bullets rewritten while the locales lost them, so the
 *   translations were structurally SHORTER than the page they translate and every other
 *   i18n gate stayed green. That is the TABLE ROW arm below.
 * - 2026-12-03/04: English edits (d219997980, a084c802ff) added sections the 12 locales did
 *   not have. packages/www/src/plugins/rehype-stable-heading-ids.mjs assigns heading ids
 *   positionally from the English source and THROWS on any difference in the heading level
 *   sequence, so 48 locale pages broke the Astro build and the drill gateway's www dev
 *   server for hours. The plugin only runs inside Astro, so no quick gate saw it. That is
 *   the HEADING arm below.
 *
 * HEADING ARM: the plugin's own check, not a copy of it. Every locale page of both
 * collections the plugin serves (docs, blog) is scanned with the plugin module's scanner
 * (`scanHeadings` after `stripFrontmatter`, the exact functions that derive the English
 * side), the headings are laid into a HAST root, and `rehypeStableHeadingIds()` itself runs
 * on it with the page's real path. A throw is a finding, whatever its cause (a level
 * sequence that differs, or a locale page with no English source): the build fails on
 * either. The report prints the English and locale level sequences side by side.
 *
 * Its one blind spot is named rather than hidden: a heading the markdown renderer produces
 * from a non-ATX form (setext underline, raw `<h2>`, an MDX component) reaches the plugin
 * in the build but not here. The plugin module documents the corpus as ATX-only, and the
 * same scanner derives the English ids the build ships, so a page using such a form is
 * already broken in the build in a way this scan and the plugin agree on for English.
 *
 * TABLE ROW ARM (docs only, as before): cheat sheets and option tables are rows of fact, a
 * locale with fewer rows is a locale missing commands.
 *
 * ANTI-VACUITY, in every run, not only in --selftest:
 * - before the scan, a divergent locale page is planted IN MEMORY at a real locale path
 *   against a real English source (that source's heading sequence with its last heading
 *   dropped, and separately with one level changed) and must fire; the English body
 *   itself at that path must not;
 * - every scanned path must be one the plugin classifies as content, or the plugin would
 *   return early and its green would mean nothing;
 * - each collection has a floor of locale pages scanned.
 * There is no baseline: a diverging page is red until the translation carries the section.
 *
 * Run: npx tsx scripts/gates/check-docs-structure-parity.ts [--selftest]
 *
 * ---- gate ----
 * step: Docs structure parity
 * needs: node
 * lane: quality-i18n
 * selftest: true
 * ---- end gate ----
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCALE_FORM, localesOn } from '@rediacc/locales';
import {
  contentFileInfo,
  englishAnchorsFor,
  scanHeadings,
  stripFrontmatter,
} from '../../packages/www/src/plugins/heading-anchors.mjs';
import { summarizeControls } from '../lib/controls.js';
import { exitWithMainIfEntryPoint } from '../lib/entry-point.js';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const CONTENT = join(ROOT, 'packages/www/src/content');

/** Floors of LOCALE pages scanned per collection (measured 2026-12-04: docs 1,980, blog 120). A count under it means the walk broke. */
export const FLOORS: Record<string, number> = { docs: 1000, blog: 50 };

type Transformer = (tree: unknown, file: { path: string }) => void;
interface PluginModule {
  rehypeStableHeadingIds: () => Transformer;
}

// The plugin is plain .mjs with no declaration file; its one export is typed here.
const plugin = (await import(
  '../../packages/www/src/plugins/rehype-stable-heading-ids.mjs'
)) as unknown as PluginModule;

export interface HeadingFinding {
  /** Repo-relative path of the locale page. */
  page: string;
  /** English level sequence, or null when the English source could not be read. */
  en: string | null;
  found: string;
  /** The plugin's own error message. */
  message: string;
}

const seq = (depths: number[]): string => depths.map((d) => `h${d}`).join(' ') || '(none)';

/**
 * Run the build's heading plugin on one locale page. Returns null when the plugin accepts
 * it, the finding when the plugin throws. `raw` is the file's full text, front matter
 * included, so the caller can plant a body without writing to disk.
 */
export function headingVerdict(absPath: string, raw: string): HeadingFinding | null {
  const scanned = scanHeadings(stripFrontmatter(raw));
  const tree = {
    type: 'root',
    children: scanned.map((h) => ({
      type: 'element',
      tagName: `h${h.depth}`,
      properties: {},
      children: [{ type: 'text', value: h.text }],
    })),
  };
  try {
    plugin.rehypeStableHeadingIds()(tree, { path: absPath });
    return null;
  } catch (e) {
    const info = contentFileInfo(absPath);
    let en: string | null = null;
    if (info) {
      try {
        en = seq(englishAnchorsFor(info.collection, info.filename).map((a) => a.depth));
      } catch {
        en = null;
      }
    }
    return {
      page: absPath.startsWith(ROOT) ? absPath.slice(ROOT.length + 1) : absPath,
      en,
      found: seq(scanned.map((h) => h.depth)),
      message: e instanceof Error ? e.message : String(e),
    };
  }
}

export function tableRows(text: string): number {
  return (text.match(/^\|/gm) ?? []).length;
}

interface LocalePage {
  collection: string;
  locale: string;
  filename: string;
  abs: string;
}

/** A folder of a language that is hidden or English for now is a draft, and no page is built from it. */
const OPEN_ON: Record<'docs' | 'blog', readonly string[]> = {
  docs: localesOn('docs'),
  blog: localesOn('blog'),
};

/** Every locale page of a collection, the way the plugin addresses them: `<collection>/<xx>/<file>.md(x)`. */
export function localePages(collection: string): LocalePage[] {
  const dir = join(CONTENT, collection);
  const out: LocalePage[] = [];
  for (const locale of readdirSync(dir).sort()) {
    if (locale === 'en' || !OPEN_ON[collection as 'docs' | 'blog'].includes(locale)) continue;
    for (const filename of readdirSync(join(dir, locale)).sort()) {
      if (!/\.mdx?$/.test(filename)) continue;
      out.push({ collection, locale, filename, abs: join(dir, locale, filename) });
    }
  }
  return out;
}

/**
 * The in-memory plant against the real tree: the first English source with at least two
 * headings, addressed at a real locale path. Returns failure lines, empty when the
 * instrument both fires and stays quiet as it must.
 */
export function realTreeControl(pages: LocalePage[]): string[] {
  const failures: string[] = [];
  const target = pages.find((p) => {
    const enAbs = join(CONTENT, p.collection, 'en', p.filename);
    return (
      existsSync(enAbs) && scanHeadings(stripFrontmatter(readFileSync(enAbs, 'utf8'))).length >= 2
    );
  });
  if (!target)
    return ['no locale page with a 2+ heading English source was found to plant against'];
  const enRaw = readFileSync(join(CONTENT, target.collection, 'en', target.filename), 'utf8');
  const body = stripFrontmatter(enRaw);
  const lines = body.split('\n');
  const heads = scanHeadings(body);
  const last = heads[heads.length - 1];
  const dropped = lines.filter((_, i) => i !== last.line).join('\n');
  const relevelled = lines
    .map((l, i) =>
      i === last.line
        ? l.replace(
            /^( {0,3})#{1,6}/,
            (_, ind: string) => `${ind}${'#'.repeat(last.depth === 6 ? 5 : last.depth + 1)}`
          )
        : l
    )
    .join('\n');
  const where = `${target.collection}/${target.locale}/${target.filename}`;
  if (!headingVerdict(target.abs, dropped)) {
    failures.push(`a plant missing the English page's last heading at ${where} was ACCEPTED`);
  }
  if (!headingVerdict(target.abs, relevelled)) {
    failures.push(`a plant with one heading level changed at ${where} was ACCEPTED`);
  }
  const quiet = headingVerdict(target.abs, enRaw);
  if (quiet) {
    failures.push(
      `the English body itself at ${where} was REJECTED: ${quiet.message.split('\n')[0]}`
    );
  }
  if (
    !headingVerdict(
      join(CONTENT, target.collection, target.locale, '__no_english_source__.md'),
      enRaw
    )
  ) {
    failures.push(
      `a locale page with no English source under ${target.collection}/${target.locale}/ was ACCEPTED`
    );
  }
  return failures;
}

// ---------------------------------------------------------------- selftest

function selftest(): number {
  const pages = localePages('docs');
  const cases: [string, boolean][] = [];
  const target = pages.find((p) => existsSync(join(CONTENT, 'docs/en', p.filename)));
  if (!target) {
    console.error('✗ selftest: no docs locale page with an English source exists');
    return 1;
  }
  const enRaw = readFileSync(join(CONTENT, 'docs/en', target.filename), 'utf8');
  const body = stripFrontmatter(enRaw);
  const fenced = `${body}\n\n\`\`\`bash\n# a shell comment, not a heading\n\`\`\`\n`;
  const translated = body.replace(
    /^( {0,3}#{1,6}[ \t]+)(.*)$/gm,
    (_, h: string, t: string) => `${h}${t.toUpperCase()} (xx)`
  );

  cases.push([
    'the English body under a locale path passes',
    headingVerdict(target.abs, enRaw) === null,
  ]);
  cases.push([
    'a translated heading TEXT with the same levels passes',
    headingVerdict(target.abs, translated) === null,
  ]);
  cases.push([
    'a `#` line inside a code fence is not a heading',
    headingVerdict(target.abs, fenced) === null,
  ]);
  cases.push([
    'an added heading fires',
    headingVerdict(target.abs, `${body}\n\n## Extra\n`) !== null,
  ]);
  cases.push([
    'a locale page with no English source fires',
    headingVerdict(join(CONTENT, 'docs', target.locale, '__selftest_orphan__.md'), enRaw) !== null,
  ]);
  cases.push([
    'every scanned docs path is one the plugin classifies',
    pages.every((p) => contentFileInfo(p.abs) !== null),
  ]);
  cases.push([
    'a path outside the content tree is not classified',
    contentFileInfo('/tmp/docs/de/x.md') === null,
  ]);
  const finding = headingVerdict(target.abs, `${body}\n\n## Extra\n`);
  cases.push([
    'a finding carries both level sequences',
    !!finding &&
      finding.en !== null &&
      finding.found.endsWith('h2') &&
      finding.found !== finding.en,
  ]);
  const control = realTreeControl(pages);
  cases.push([
    `the real-tree control fires both ways (${control.join('; ') || 'ok'})`,
    control.length === 0,
  ]);
  cases.push([
    'table rows count pipe-led lines only',
    tableRows('| a |\n|---|\n| b |\ntext | x\n') === 3,
  ]);

  return summarizeControls(cases.map(([name, ok]) => ({ name, ok })));
}

// ---------------------------------------------------------------- main

function main(argv: string[]): number {
  if (argv.includes('--selftest')) return selftest();

  const byCollection = new Map<string, LocalePage[]>();
  for (const c of Object.keys(FLOORS)) byCollection.set(c, localePages(c));
  const all = [...byCollection.values()].flat();

  // Control first, against the real tree: a blind instrument is a failure, never a pass.
  const control = realTreeControl(all);
  if (control.length > 0) {
    console.error(
      `✗ docs structure parity: the heading control did not behave, so the scan cannot be trusted:\n` +
        control.map((c) => `    ${c}`).join('\n')
    );
    return 1;
  }
  for (const [c, pages] of byCollection) {
    if (pages.length < FLOORS[c]) {
      console.error(
        `✗ docs structure parity: only ${pages.length} ${c} locale page(s) found (floor ${FLOORS[c]}).\n` +
          '  The walk broke, and an unrun check is not a pass.'
      );
      return 1;
    }
  }
  const unclassified = all.filter((p) => contentFileInfo(p.abs) === null);
  if (unclassified.length > 0) {
    console.error(
      `✗ docs structure parity: ${unclassified.length} page(s) the heading plugin does not classify as content, ` +
        `so it would skip them:\n${unclassified
          .slice(0, 10)
          .map((p) => `    ${p.abs}`)
          .join('\n')}`
    );
    return 1;
  }

  const headingFindings: HeadingFinding[] = [];
  for (const p of all) {
    const f = headingVerdict(p.abs, readFileSync(p.abs, 'utf8'));
    if (f) headingFindings.push(f);
  }

  const tableFindings: string[] = [];
  let tablePairs = 0;
  for (const p of byCollection.get('docs') ?? []) {
    const enAbs = join(CONTENT, 'docs/en', p.filename);
    if (!existsSync(enAbs)) continue; // the heading arm already reports the orphan
    tablePairs++;
    const a = tableRows(readFileSync(enAbs, 'utf8'));
    const b = tableRows(readFileSync(p.abs, 'utf8'));
    if (a !== b)
      tableFindings.push(`    docs/${p.locale}/${p.filename}: ${b} table rows vs English ${a}`);
  }

  const shape =
    [...byCollection].map(([c, pages]) => `${pages.length} ${c}`).join(', ') +
    ` locale page(s), ${tablePairs} docs table pair(s); control fired both ways`;

  if (headingFindings.length === 0 && tableFindings.length === 0) {
    console.log(`✓ docs structure parity (${shape})`);
    return 0;
  }

  if (headingFindings.length > 0) {
    const byDoc = new Map<string, HeadingFinding[]>();
    for (const f of headingFindings) {
      const doc = f.page.replace(
        new RegExp(`^packages/www/src/content/(docs|blog)/${LOCALE_FORM}/`),
        '$1/en/'
      );
      byDoc.set(doc, [...(byDoc.get(doc) ?? []), f]);
    }
    console.error(
      `✗ docs structure parity: ${headingFindings.length} locale page(s) the build's heading plugin ` +
        `(packages/www/src/plugins/rehype-stable-heading-ids.mjs) rejects, across ${byDoc.size} English source(s):`
    );
    for (const [doc, list] of [...byDoc].sort((x, y) => x[0].localeCompare(y[0]))) {
      const enSeq = list[0].en;
      console.error(`\n  ${doc}`);
      if (enSeq !== null) console.error(`    en: ${enSeq}`);
      for (const f of list) {
        const loc = new RegExp(`/(${LOCALE_FORM})/[^/]+$`).exec(f.page)?.[1] ?? '??';
        console.error(
          f.en === null
            ? `    ${f.page}: ${f.message.split('\n')[0]}`
            : `    ${loc}: ${f.found}   (${f.page})`
        );
      }
    }
    console.error(
      '\n  Each page above FAILS the Astro build and dev server: heading ids are assigned by position\n' +
        '  from the English source. Give the translation the same sections, at the same levels, as\n' +
        '  the English page (usually a section added to English that the locale does not have yet).\n' +
        '  Do not exempt a page here: the build would still refuse it.'
    );
  }
  if (tableFindings.length > 0) {
    console.error(
      `\n✗ docs structure parity: ${tableFindings.length} docs locale page(s) with a different table row count:\n` +
        tableFindings.join('\n') +
        '\n  A locale with fewer rows is a locale missing content; translate the missing rows.'
    );
  }
  console.error(
    `\n  (${shape}; ${headingFindings.length} heading, ${tableFindings.length} table finding(s))`
  );
  return 1;
}

exitWithMainIfEntryPoint(import.meta.filename, main);
