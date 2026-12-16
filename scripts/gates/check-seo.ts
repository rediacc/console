/**
 * SEO validation script for the www package.
 *
 * Checks Astro source files for common SEO regressions that cannot be caught
 * by ESLint JSON rules (those handle translation content; this handles templates).
 *
 * Run: npx tsx scripts/gates/check-seo.ts
 *
 * ---- gate ----
 * kind: shared-step
 * step: SEO
 * needs: node
 * id: check:ci-seo-core
 * lane: quality-www-build
 * slow: true
 * ---- end gate ----
 */

import fs from 'node:fs';
import path from 'node:path';
import { globSync } from 'glob';
// Shared with the ESLint rule; see eslint-rules/seo-no-trailing-slash-internal-link.js.
import { EXEMPT_PREFIXES as SEO_EXEMPT_PREFIXES } from '../../eslint-rules/seo-no-trailing-slash-internal-link.js';
import { trackedGlob } from '../lib/tracked-glob.js';

/** Source files only: a path git does not track is scratch, and the SEO verdict must not depend on it. The gate runs from the repo root, which is the cwd the relative patterns resolve against. */
const srcGlob = (pattern: string): string[] => trackedGlob(pattern, { root: process.cwd() });

const WWW_SRC = 'packages/www/src';
const WWW_ROOT = 'packages/www';
const WWW_DIST = 'packages/www/dist';
const PAGES_DIR = path.join(WWW_SRC, 'pages');

// Internal-path prefixes that route to a different system or static asset tree where trailing slashes are intentional or controlled elsewhere.
//
// IMPORTED, not copied. Until 2026-09-06 this gate and the ESLint rule below
// each carried their own copy of the list with a "keep in sync" comment on both sides, which is the arrangement that guarantees a silent divergence: the two checks would then disagree about which paths are exempt, and the one a given file happens to be scanned by decides the verdict. The definition lives in the
// rule because an ESLint rule cannot import a `.ts` module; the same direction,
// and the same import shape, as scripts/lib/positional-cli-detector.ts pulling
// eslint-rules/lib/cli-exempt-lists.js.
const TRAILING_SLASH_EXEMPT_PREFIXES: readonly string[] = SEO_EXEMPT_PREFIXES;

function stripFragmentAndQuery(value: string): string {
  let result = value;
  const hashIdx = result.indexOf('#');
  if (hashIdx >= 0) result = result.slice(0, hashIdx);
  const queryIdx = result.indexOf('?');
  if (queryIdx >= 0) result = result.slice(0, queryIdx);
  return result;
}

function isInternalPathWithTrailingSlash(raw: string): boolean {
  if (raw.includes('://')) return false;
  if (raw === '/') return false;
  const path = stripFragmentAndQuery(raw);
  if (path === '/' || path === '') return false;
  // Must start with `/` followed by a lowercase letter or template-literal
  // placeholder marker (we treat `${...}` as opaque).
  if (!/^\/(?:[a-z$])/.test(path)) return false;
  for (const prefix of TRAILING_SLASH_EXEMPT_PREFIXES) {
    if (path.startsWith(prefix)) return false;
  }
  return path.endsWith('/');
}

let errors = 0;
let warnings = 0;

function error(file: string, message: string) {
  console.error(`  ERROR: ${file}: ${message}`);
  errors++;
}

function warn(file: string, message: string) {
  console.warn(`  WARN:  ${file}: ${message}`);
  warnings++;
}

// ────────────────────────────────────────────────────────────────────────────── 1. Astro.redirect() must specify 301 status ──────────────────────────────────────────────────────────────────────────────
function checkRedirects() {
  console.log('Checking Astro.redirect() calls for 301 status...');
  const files = srcGlob(`${WWW_SRC}/**/*.astro`);

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf-8');
    const lines = content.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.includes('Astro.redirect(')) {
        // Check if it specifies 301
        if (!line.includes('301')) {
          error(
            file,
            `line ${i + 1}: Astro.redirect() without explicit 301 status. Use Astro.redirect(url, 301)`
          );
        }
        // Check that the first-arg path doesn't end with `/` (conflicts with trailingSlash: 'never' — produces an extra redirect hop).
        const argMatch = line.match(/Astro\.redirect\(\s*(['"`])([^'"`]*)\1/);
        if (argMatch) {
          const target = argMatch[2];
          if (isInternalPathWithTrailingSlash(target)) {
            error(
              file,
              `line ${i + 1}: Astro.redirect() target "${target}" ends with "/". Drop the trailing slash to match trailingSlash: 'never'.`
            );
          }
        }
      }
    }
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// 2. No <meta http-equiv="refresh"> tags
// ──────────────────────────────────────────────────────────────────────────────
function checkMetaRefresh() {
  console.log('Checking for meta refresh tags...');
  const files = [
    ...srcGlob(`${WWW_SRC}/**/*.astro`),
    ...srcGlob(`${WWW_SRC}/**/*.tsx`),
    ...srcGlob(`${WWW_SRC}/**/*.jsx`),
  ];

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf-8');
    if (/meta\s+http-equiv\s*=\s*["']refresh["']/i.test(content)) {
      error(file, 'Contains <meta http-equiv="refresh">. Use server-side 301 redirects instead.');
    }
  }
}

// ────────────────────────────────────────────────────────────────────────────── 3. trailingSlash must be configured in astro.config.mjs ──────────────────────────────────────────────────────────────────────────────
function checkTrailingSlash() {
  console.log('Checking trailingSlash config...');
  const configPath = path.join(WWW_ROOT, 'astro.config.mjs');
  const content = fs.readFileSync(configPath, 'utf-8');

  if (!content.includes('trailingSlash')) {
    error(
      configPath,
      'Missing trailingSlash config. Add trailingSlash: "never" or "always" to prevent Cloudflare 307 redirects.'
    );
  }
}

// ────────────────────────────────────────────────────────────────────────────── 4. Hreflang codes in BaseLayout must match sitemap i18n codes ──────────────────────────────────────────────────────────────────────────────
function checkHreflangConsistency() {
  console.log('Checking hreflang consistency with sitemap...');

  const configPath = path.join(WWW_ROOT, 'astro.config.mjs');
  const configContent = fs.readFileSync(configPath, 'utf-8');

  // Extract locale codes from sitemap i18n config
  const localeMatch = configContent.match(/locales:\s*\{([^}]+)\}/s);
  if (!localeMatch) {
    warn(configPath, 'Could not parse sitemap i18n locales config.');
    return;
  }

  // Parse locale mappings (e.g., "de: 'de-DE'")
  const sitemapLocales = new Map<string, string>();
  const localeRegex = /(\w+):\s*['"]([^'"]+)['"]/g;
  let match;
  while ((match = localeRegex.exec(localeMatch[1])) !== null) {
    sitemapLocales.set(match[1], match[2]);
  }

  // Check BaseLayout hreflang implementation
  const layoutPath = path.join(WWW_SRC, 'layouts', 'BaseLayout.astro');
  const layoutContent = fs.readFileSync(layoutPath, 'utf-8');

  // Check that hreflang uses the mapped locale codes, not bare language codes
  // The hreflang should use getHreflang(lang) or equivalent, not just {lang}
  if (layoutContent.includes('hreflang={lang}') && sitemapLocales.size > 0) {
    // Check if any sitemap locale differs from its key (e.g., de -> de-DE)
    for (const [key, locale] of sitemapLocales) {
      if (key !== locale) {
        error(
          layoutPath,
          `Hreflang uses bare language code "{lang}" but sitemap maps "${key}" to "${locale}". ` +
            'HTML hreflang and sitemap hreflang must match. Use full BCP 47 codes.'
        );
        break; // One error is enough
      }
    }
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// 5. Page files should include an H1 (directly or via known hero components)
// ──────────────────────────────────────────────────────────────────────────────

// Components that render the page's <h1> themselves, directly or via SPHero. `SPHomeHero` is the homepage's own hero, split out of the shared `SPHero` so the homepage could drop `min-height: 100dvh`; `SPWhyNow` is a section that became its own route and whose title is that route's subject. `LegalDocument` renders the h1 for every legal page.
const H1_COMPONENTS = [
  'SPHero',
  'SPHomeHero',
  'SPHomePage',
  'SolutionPage',
  'SolutionTemplate',
  'PersonaPage',
  'SectorPage',
  'IndustriesIndex',
  'ContentLayout',
  'DocsLayout',
  'ResourceBriefPage',
  'SPWhyNow',
  'LegalDocument',
];

/** Source with HTML comments, block comments and whole-line `//` comments removed, so a commented-out <h1> or component does not count. */
function stripComments(source: string): string {
  return source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '');
}

/** The allowlist vouches for a component by name, so each entry must itself still render an <h1>, directly or through another entry that does; without this, removing LegalDocument's <h1> would leave every legal page green. `sources` maps each entry to its file's text, or undefined when no such file exists. Delegation is a fixpoint grown from the entries with a direct <h1>, so two entries that only reference each other never vouch for one another, and `<DocsLayout` never matches `<DocsLayoutWrapper`. */
export function h1AllowlistProblems(
  components: readonly string[],
  sources: ReadonlyMap<string, string | undefined>
): string[] {
  const problems: string[] = [];
  const stripped = new Map<string, string>();
  for (const comp of components) {
    const source = sources.get(comp);
    if (source === undefined) {
      problems.push(
        `${comp} is listed in h1Components but no ${comp}.astro exists under ${WWW_SRC} (renamed, moved or deleted).`
      );
    } else {
      stripped.set(comp, stripComments(source));
    }
  }
  const rendering = new Set<string>();
  for (const [comp, source] of stripped) {
    if (/<h1[\s>]/i.test(source)) rendering.add(comp);
  }
  for (let grew = true; grew; ) {
    grew = false;
    for (const [comp, source] of stripped) {
      if (rendering.has(comp)) continue;
      if ([...rendering].some((other) => new RegExp(`<${other}(?![\\w.-])`).test(source))) {
        rendering.add(comp);
        grew = true;
      }
    }
  }
  for (const comp of stripped.keys()) {
    if (!rendering.has(comp)) {
      problems.push(
        `${comp} is listed in h1Components but renders no <h1> (directly or via another listed component).`
      );
    }
  }
  return problems;
}

/** Controls for h1AllowlistProblems: each plant must be refused for its own reason, naming its component, and the clean control must stay silent. */
function h1AllowlistSelftest(): string[] {
  const failures: string[] = [];
  const srcs = (o: Record<string, string | undefined>) => new Map(Object.entries(o));
  /** `want` is one [component, reason fragment] per expected problem, in any order. */
  const expectProblems = (name: string, got: string[], want: [string, string][]) => {
    if (got.length !== want.length) {
      failures.push(
        `${name}: wanted ${want.length} problem(s), got ${got.length}: ${got.join(' | ')}`
      );
      return;
    }
    for (const [comp, reason] of want) {
      if (!got.some((p) => p.startsWith(`${comp} `) && p.includes(reason))) {
        failures.push(`${name}: no problem naming ${comp} with "${reason}" in: ${got.join(' | ')}`);
      }
    }
  };
  expectProblems(
    'control: direct h1 and clean delegation',
    h1AllowlistProblems(['A', 'B'], srcs({ A: '<h1>x</h1>', B: '<A />' })),
    []
  );
  expectProblems('plant: missing file', h1AllowlistProblems(['A'], srcs({ A: undefined })), [
    ['A', 'exists under'],
  ]);
  expectProblems(
    'plant: commented-out h1',
    h1AllowlistProblems(
      ['A', 'B', 'C'],
      srcs({ A: '<!-- <h1>x</h1> -->', B: '/* <h1> */', C: '// <h1>' })
    ),
    [
      ['A', 'renders no <h1>'],
      ['B', 'renders no <h1>'],
      ['C', 'renders no <h1>'],
    ]
  );
  expectProblems(
    'plant: mutual delegation with no h1',
    h1AllowlistProblems(['A', 'B'], srcs({ A: '<B />', B: '<A />' })),
    [
      ['A', 'renders no <h1>'],
      ['B', 'renders no <h1>'],
    ]
  );
  expectProblems(
    'plant: prefix of another component name',
    h1AllowlistProblems(['A', 'B'], srcs({ A: '<h1>x</h1>', B: '<AWrapper />' })),
    [['B', 'renders no <h1>']]
  );
  return failures;
}

function checkH1Presence() {
  console.log('Checking H1 presence in pages...');

  const h1Components = H1_COMPONENTS;

  for (const failure of h1AllowlistSelftest()) error('check-seo.ts', `selftest: ${failure}`);
  const sources = new Map<string, string | undefined>();
  const files = new Map<string, string>();
  for (const comp of h1Components) {
    const [file] = srcGlob(`${WWW_SRC}/**/${comp}.astro`);
    sources.set(comp, file ? fs.readFileSync(file, 'utf-8') : undefined);
    if (file) files.set(comp, file);
  }
  for (const problem of h1AllowlistProblems(h1Components, sources)) {
    error(files.get(problem.split(' ')[0]) ?? WWW_SRC, problem);
  }

  const pageFiles = srcGlob(`${PAGES_DIR}/\\[lang\\]/**/*.astro`);

  for (const file of pageFiles) {
    const content = fs.readFileSync(file, 'utf-8');

    // Skip redirect-only pages (only contain Astro.redirect)
    if (content.includes('Astro.redirect(') && !content.includes('<BaseLayout')) continue;

    // Check for direct <h1> or known hero component imports
    const hasDirectH1 = /<h1[\s>]/i.test(content);
    const hasHeroComponent = h1Components.some((comp) => content.includes(comp));

    if (!hasDirectH1 && !hasHeroComponent) {
      error(file, 'Page has no <h1> tag and does not use a known hero component that renders one.');
    }
  }
}

// ────────────────────────────────────────────────────────────────────────────── 6. Internal navigation links must not end with `/` in source files ──────────────────────────────────────────────────────────────────────────────
// ESLint covers .ts/.tsx/.js/.jsx via custom/seo-no-trailing-slash-internal-link
// but cannot lint .astro files. This function fills the gap with a regex pass.
function checkTrailingSlashLinks() {
  console.log('Checking source files for trailing-slash internal links...');

  const files = [
    ...srcGlob(`${WWW_SRC}/**/*.astro`),
    // .ts/.tsx are also covered by ESLint, but redoing them here as a safety
    // net adds <100ms and catches any patterns ESLint's AST may miss
    // (e.g. dynamically constructed strings inside .astro frontmatter).
    ...srcGlob(`${WWW_SRC}/**/*.{ts,tsx,js,jsx}`),
  ];

  // Match either:
  //   href={`/foo/`}, href="/foo/", href='/foo/'  (and src/to/url/action variants)
  //   { href: `/foo/` }, { url: '/foo/' }  (object property form)
  // Captures: attribute/property name, the quote/backtick, the path content
  const pattern = /(?:\b(?:href|src|to|url|action)\s*[:=]\s*\{?\s*)(['"`])([^'"`]*)\1/g;

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf-8');
    const lines = content.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(line)) !== null) {
        const value = match[2];
        if (isInternalPathWithTrailingSlash(value)) {
          error(
            file,
            `line ${i + 1}: internal link "${value}" ends with "/". Drop the trailing slash to match trailingSlash: 'never'.`
          );
        }
      }
    }
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// 7. Built HTML must not contain trailing-slash internal links
// ──────────────────────────────────────────────────────────────────────────────
// Empirical-ground-truth check. Catches links the source-level scanners miss:
// markdown-expanded links, JSX spread props, computed object keys, etc.
// Runs only when packages/www/dist exists (i.e. after `astro build`).
function checkBuiltHtmlInternalLinks() {
  if (!fs.existsSync(WWW_DIST)) {
    console.log(
      `Skipping built-HTML link check (${WWW_DIST} not found — run 'astro build' first).`
    );
    return;
  }

  console.log('Checking built HTML for trailing-slash internal links...');

  const htmlFiles = globSync(`${WWW_DIST}/**/*.html`);
  // Check both `href` (anchors, links) and `action` (forms) so the
  // trailingSlash: 'never' policy is enforced uniformly across navigation
  // and form-target attributes.
  const linkPattern = /\b(?:href|action)\s*=\s*(['"])([^'"]*)\1/gi;

  let totalOffenders = 0;
  const fileOffenders = new Map<string, number>();

  for (const file of htmlFiles) {
    const content = fs.readFileSync(file, 'utf-8');
    linkPattern.lastIndex = 0;
    let match;
    let count = 0;
    while ((match = linkPattern.exec(content)) !== null) {
      const value = match[2];
      if (isInternalPathWithTrailingSlash(value)) {
        count++;
      }
    }
    if (count > 0) {
      fileOffenders.set(file, count);
      totalOffenders += count;
    }
  }

  if (totalOffenders > 0) {
    for (const [file, count] of fileOffenders) {
      const rel = path.relative(WWW_DIST, file);
      error(file, `${count} trailing-slash internal link(s) in built HTML (dist/${rel}).`);
    }
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Run all checks
// ──────────────────────────────────────────────────────────────────────────────
console.log('Running SEO validation checks...\n');

checkRedirects();
checkMetaRefresh();
checkTrailingSlash();
checkHreflangConsistency();
checkH1Presence();
checkTrailingSlashLinks();
checkBuiltHtmlInternalLinks();

console.log(`\nSEO check complete: ${errors} error(s), ${warnings} warning(s)`);

if (errors > 0) {
  process.exit(1);
}
