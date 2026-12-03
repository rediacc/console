#!/usr/bin/env tsx
/**
 * check:ci-page-title-labels -- the title of a settings tab's page equals the menu label that opens it.
 *
 * WHY. Operator ruling ASKED:2026-12-03T10:12Z (R24): "Notifications" is the menu label and the page title, and every
 * page title equals the label of the menu entry that opens it ("Account", "Usage"). The Notifications tab was
 * labelled "Notifications" in the menu and titled "Communications" on its page, which read as two different places.
 *
 * WHAT IT READS, under private/account/web/src:
 *   - lib/nav-config.ts: every `tab('<slug>', '<ns>:<key>', ...)` call, the top-level tabs and the Usage sub-tabs;
 *   - components/settings/SettingsTabContent.tsx: the `PAGES` map, slug -> the component each tab shows;
 *   - that component's file: the first `<PageHeader title={t('<key>')}` (the namespace is the first
 *     `useTranslation('<ns>')` above the header, whose `t` binding the title call uses);
 *   - i18n/locales/en/<ns>.json: both strings are resolved in English and compared.
 *
 * A tab whose page file or title key cannot be found is a finding (the gate must not pass over what it cannot read).
 * Zero parsed tabs is CANNOT RUN (exit 77): an empty parse would make every comparison vacuous.
 *
 * Usage:
 *   npx tsx scripts/gates/check-page-title-labels.ts [--selftest]
 *   PAGE_TITLE_LABELS_ROOT=<dir>  read web/src from another private/account web root (the control seam)
 *
 * ---- gate ----
 * step: Settings page titles equal their menu labels
 * needs: node, submodules
 * lane: quality-code
 * selftest: true
 * why: the Notifications menu entry opened a page titled Communications; the operator ruled that every page title
 *      equals the menu label that opens it (2026-12-03)
 * ---- end gate ----
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

export interface TabRef {
  slug: string;
  /** `<ns>:<key>`, the label as nav-config.ts writes it. */
  labelKey: string;
}

export interface Inputs {
  tabs: TabRef[];
  /** slug -> the page component's source, or null when the file could not be found. */
  pages: Record<string, string | null>;
  /** namespace -> the parsed English catalog. */
  catalogs: Record<string, unknown>;
}

export interface Verdict {
  tabs: number;
  findings: string[];
}

/** `tab('<slug>', '<ns>:<key>', ...)` calls, every top-level tab and sub-tab. */
export function parseTabs(navSrc: string): TabRef[] {
  // The Usage tab's first sub-tab shares its slug (Overview); the top-level tab, declared later, is the menu entry.
  const bySlug = new Map<string, TabRef>();
  for (const m of navSrc.matchAll(/\btab\(\s*'([a-z-]+)',\s*'([^']+)'/g)) {
    bySlug.set(m[1] ?? '', { slug: m[1] ?? '', labelKey: m[2] ?? '' });
  }
  return [...bySlug.values()];
}

function lookup(catalog: unknown, key: string): string | null {
  if (typeof catalog !== 'object' || catalog === null) return null;
  const flat = (catalog as Record<string, unknown>)[key];
  if (typeof flat === 'string') return flat;
  let node: unknown = catalog;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return null;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : null;
}

/** The first page-header title of a page file: its translation key and namespace, or null when unreadable. */
export function pageTitle(src: string): { ns: string; key: string } | null {
  const header = /<PageHeader\b[^>]*?\btitle=\{([^}]*(?:\([^)]*\)[^}]*)*)\}/s.exec(src);
  if (!header) return null;
  const expr = header[1] ?? '';
  const call = /\b(\w+)\(\s*['"]([\w.:-]+)['"]/.exec(expr);
  if (!call) return null;
  const fn = call[1] ?? 't';
  let key = call[2] ?? '';
  let ns = '';
  if (key.includes(':')) {
    [ns, key] = key.split(':') as [string, string];
  } else {
    // The namespace is the one of the nearest `useTranslation` above the header that binds `fn`.
    const before = src.slice(0, header.index);
    const hook = new RegExp(
      `\\{[^}]*?(?:\\bt\\s*:\\s*${fn}\\b|\\b${fn}\\b(?!\\s*:))[^}]*\\}\\s*=\\s*useTranslation\\(\\s*['"](\\w+)['"]`,
      'g'
    );
    ns = [...before.matchAll(hook)].at(-1)?.[1] ?? '';
  }
  return ns ? { ns, key } : null;
}

export function findTitleMismatches(inp: Inputs): Verdict {
  const findings: string[] = [];
  const text = (ref: string): string | null => {
    const [ns, key] = ref.split(':') as [string, string];
    return lookup(inp.catalogs[ns], key);
  };
  for (const tab of inp.tabs) {
    const label = text(tab.labelKey);
    if (label === null) {
      findings.push(`${tab.slug}: label key ${tab.labelKey} is not in the English catalog`);
      continue;
    }
    if (!Object.hasOwn(inp.pages, tab.slug)) {
      findings.push(`${tab.slug}: no page in SettingsTabContent PAGES`);
      continue;
    }
    const src = inp.pages[tab.slug];
    if (src === null || src === undefined) {
      findings.push(`${tab.slug}: the page file could not be read`);
      continue;
    }
    const title = pageTitle(src);
    if (title === null) {
      findings.push(`${tab.slug}: no readable <PageHeader title={t('key')}> in its page file`);
      continue;
    }
    const resolved = text(`${title.ns}:${title.key}`);
    if (resolved === null) {
      findings.push(
        `${tab.slug}: title key ${title.ns}:${title.key} is not in the English catalog`
      );
    } else if (resolved !== label) {
      findings.push(
        `${tab.slug}: the page title "${resolved}" (${title.ns}:${title.key}) differs from the menu label "${label}" (${tab.labelKey})`
      );
    }
  }
  return { tabs: inp.tabs.length, findings };
}

/** The process status for a verdict: 77 cannot run, 1 findings, 0 clean. */
export function verdictRc(v: Verdict): number {
  if (v.tabs === 0) return 77;
  return v.findings.length > 0 ? 1 : 0;
}

/** slug -> the file the PAGES entry renders, found through the import of its first component. */
export function pageFiles(contentSrc: string, webSrc: string): Record<string, string | null> {
  const imports = new Map<string, string>();
  for (const m of contentSrc.matchAll(/import\s+(?:\{([^}]*)\}|(\w+))\s+from\s+'([^']+)'/g)) {
    for (const name of [...(m[1] ?? '').split(','), m[2] ?? '']
      .map((n) => n.trim())
      .filter(Boolean)) {
      imports.set(name.split(/\s+as\s+/).pop() ?? name, m[3] ?? '');
    }
  }
  const start = contentSrc.indexOf('const PAGES');
  const end = contentSrc.indexOf('\n};', start);
  const body = start < 0 ? '' : contentSrc.slice(start, end < 0 ? undefined : end);
  const out: Record<string, string | null> = {};
  for (const e of body.matchAll(
    /^\s{2}'?([a-z-]+)'?:\s*\(\)\s*=>([\s\S]*?)(?=^\s{2}'?[a-z-]+'?:|$(?![\s\S]))/gm
  )) {
    const comp = /<([A-Z]\w*)/.exec(e[2] ?? '')?.[1] ?? '';
    const spec = imports.get(comp);
    let file: string | null = null;
    if (spec) {
      const base = path.resolve(webSrc, 'components/settings', spec);
      for (const ext of ['.tsx', '.ts'])
        if (fs.existsSync(base + ext)) {
          file = base + ext;
          break;
        }
    }
    out[e[1] ?? ''] = file ? fs.readFileSync(file, 'utf8') : null;
  }
  return out;
}

function readInputs(webSrc: string): Inputs {
  const navSrc = fs.readFileSync(path.join(webSrc, 'lib/nav-config.ts'), 'utf8');
  const contentSrc = fs.readFileSync(
    path.join(webSrc, 'components/settings/SettingsTabContent.tsx'),
    'utf8'
  );
  const catalogs: Record<string, unknown> = {};
  const dir = path.join(webSrc, 'i18n/locales/en');
  for (const f of fs.readdirSync(dir))
    if (f.endsWith('.json'))
      catalogs[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  return { tabs: parseTabs(navSrc), pages: pageFiles(contentSrc, webSrc), catalogs };
}

function main(): number {
  const root =
    process.env.PAGE_TITLE_LABELS_ROOT ??
    path.resolve(import.meta.dirname, '../../private/account/web');
  const v = findTitleMismatches(readInputs(path.join(root, 'src')));
  if (verdictRc(v) === 77) {
    console.error(
      'check:ci-page-title-labels CANNOT RUN: no settings tab parsed from lib/nav-config.ts'
    );
    return 77;
  }
  for (const f of v.findings) console.error(`FAIL ${f}`);
  if (v.findings.length > 0) {
    console.error(
      `check:ci-page-title-labels: ${v.findings.length} finding(s) over ${v.tabs} tab(s)`
    );
    return 1;
  }
  console.log(
    `check:ci-page-title-labels: ${v.tabs} tab(s), every page title equals its menu label`
  );
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  // The planted controls live beside the other gate controls and run on import (after this module has loaded).
  const selftest = process.argv.includes('--selftest');
  const controls = selftest
    ? import('../__tests__/check-page-title-labels.control.test.ts')
    : Promise.resolve();
  void controls.then(() => process.exit(selftest ? 0 : main()));
}
