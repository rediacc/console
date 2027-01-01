#!/usr/bin/env node
// ---- gate ----
// step: Account email templates
// needs: node, submodules
// id: check:ci-i18n-account-email-templates
// lane: quality-i18n
// ---- end gate ----

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { SITE_LOCALES } from '@rediacc/locales';
import { requireSubmodule, submodulePath } from '../lib/submodule-presence.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.join(__dirname, '..', '..');
const TEMPLATE_DIR = submodulePath('private/account/src/email/templates');
const LOCALES_DIR = submodulePath('private/account/src/i18n/locales');
const LANGUAGES = SITE_LOCALES;
const TEMPLATE_FILES = [
  'auth.ts',
  'mail.ts',
  'billing.ts',
  'contact.ts',
  'contract-notice.ts',
  'contract-transfer.ts',
  'invoice-correction.ts',
  'credit-note.ts',
  'org-stop.ts',
  'storage-ended.ts',
  'service-credit.ts',
  'newsletter.ts',
  'offer-request.ts',
  'organization.ts',
  'partner.ts',
  'partner-certification.ts',
  'partner-deals.ts',
  'partner-eval.ts',
  'partner-license.ts',
  'write-off.ts',
  'reseller-application.ts',
  'reseller-order.ts',
  'security.ts',
  // Added 2026-09-07. Both were on disk and NOT in this list, so this gate was checking 11 of the 13 real templates and saying nothing about the other two.
  'delegation-cert-renewal-alert.ts',
  'lead-magnet.ts',
  'legal.ts',
  // Added 2026-11-12 (PLAN-account-notices E1): the one digest shape, plural-aware through tCount.
  'digest.ts',
  // Added 2026-11-12 (PLAN-licence-expiry-notices N1): the delegation cert countdown mail.
  'delegation-expiry.ts',
  // Added 2026-11-26 (PLAN-forensics-alerts-notices FN5): the security incident stage mail.
  'security-incident.ts',
  'forensics.ts',
  // Added 2026-12-01 (PLAN-ai-security-fixes-mobile AD5): the security advisory mail and its digest.
  'advisory.ts',
  // Added 2026-12-01 (PLAN-ai-security-fixes-mobile UW1 follow-up): the stopped-agent mail of an unattended window.
  'unattended.ts',
  // Added 2026-12-02 (PLAN-pricing-free-professional FP3): the free Professional expiry, audit and Community notice mails.
  'eligibility.ts',
  // Added 2026-12-03 (PLAN-identity-sso F12 follow-up): the ownership transfer code, pending, cancel and completion mails.
  'identity-transfer.ts',
  // Added 2026-12-03 (PLAN-email-templates ET3): the organization 2FA enforcement reminder, on disk since its plan and never listed.
  'org-security-2fa-reminder.ts',
  // Added 2026-12-05 (PLAN-org-security-levels D10): the posture drift alert, on disk since its plan and never listed.
  'org-security-drift.ts',
  // Added 2026-12-17 (operator decision 2026-12-17): the monthly value statement of the Free plan and free Professional.
  'statement.ts',
  // Added 2026-12-17 (operator decisions 2026-12-17): the dormant account notice, reminder and final notice.
  // Added 2026-12-24 (data-copy-and-closing.md, Part B): the two mails about a closed account.
  'account-closed.ts',
  // Added 2027-01-01 (migration 0372): the mails about a passkey that was reported as lost.
  'passkey-loss.ts',
  'account-lifecycle.ts',
  'data-copy.ts',
  // Added 2026-12-17 (operator decisions 2026-12-17): the repository transfer mails and the soft landing notices.
  'abuse.ts',
  'machines.ts',
  // Added 2026-12-19 (PLAN-post-quantum PQ16): the customer notice before the post-quantum release, on disk since its plan and never listed.
  'pq-cutover.ts',
  // Added 2026-12-20 (finding #9df48377): the system alert and sales digest mails, which `email.service.ts` used to wrap in a page of its own.
  'admin-alert.ts',
  // Added 2026-12-23 (operator ruling 2026-12-23): the mails about the admin role: given, waiting, cancelled, taken away.
  'org-admin-role.ts',
  // Added 2026-12-22: the mails of the partner program, their texts in the catalogs.
  'partner-program.ts',
  // Added 2026-12-26: the daily digest of an identity provider's changes, and the words of the alert for an urgent advisory that waits.
  'scim-digest.ts',
  'advisory-watch.ts',
];

/** The CLDR plural categories `Intl.PluralRules` can select. */
const PLURAL_CATEGORIES = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

/**
 * A PLURAL GROUP is an object whose keys are all CLDR categories and include `other`, read by
 * `tCount(key, count)` in private/account/src/i18n/index.ts as `<key>.<category>` with a
 * fallback to `<key>.other`. English holds one/other, Russian one/few/many/other, Japanese
 * other alone, so the generic "every English key exists in every locale" rule cannot apply to
 * a group's leaves: each locale instead holds `.other` plus exactly the categories its own
 * plural rules produce, and nothing outside the CLDR set.
 */
function pluralGroups(input: unknown, prefix = ''): string[] {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return [];
  const entries = Object.entries(input as Record<string, unknown>);
  const keys = entries.map(([k]) => k);
  if (
    keys.length > 0 &&
    keys.includes('other') &&
    keys.every((k) => PLURAL_CATEGORIES.has(k)) &&
    entries.every(([, v]) => typeof v === 'string')
  ) {
    return [prefix];
  }
  return entries.flatMap(([key, value]) => pluralGroups(value, prefix ? `${prefix}.${key}` : key));
}

function nodeAt(tree: unknown, dotted: string): unknown {
  let current: unknown = tree;
  for (const part of dotted.split('.')) {
    if (!current || typeof current !== 'object' || Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

/** Findings for one locale's plural groups, against the groups English declares. */
function pluralFindings(lang: string, englishTree: unknown, localeTree: unknown): string[] {
  const required = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
  const out: string[] = [];
  for (const group of pluralGroups(englishTree)) {
    const node = nodeAt(localeTree, group);
    if (!node || typeof node !== 'object' || Array.isArray(node)) {
      out.push(`${lang}/emails.json: missing plural group "${group}"`);
      continue;
    }
    const have = node as Record<string, unknown>;
    for (const category of new Set(['other', ...required])) {
      if (typeof have[category] !== 'string') {
        out.push(`${lang}/emails.json: plural group "${group}" lacks "${category}"`);
      }
    }
    for (const key of Object.keys(have)) {
      if (!PLURAL_CATEGORIES.has(key)) {
        out.push(`${lang}/emails.json: plural group "${group}" holds non-CLDR key "${key}"`);
      }
    }
  }
  return out;
}

/**
 * The plural check must be able to FIRE before its green means anything: a planted locale
 * whose group lacks `.other` (and Russian's `few`) has to produce findings, and a complete one
 * none. Run on every invocation, so a refactor that blinds the check fails the gate itself.
 */
function pluralControlFailures(): string[] {
  const english = { g: { h: { one: '{{count}} x', other: '{{count}} xs' } } };
  const missingOther = pluralFindings('ru', english, {
    g: { h: { one: 'a', few: 'b', many: 'c' } },
  });
  const complete = pluralFindings('ru', english, {
    g: { h: { one: 'a', few: 'b', many: 'c', other: 'd' } },
  });
  const japanese = pluralFindings('ja', english, { g: { h: { other: 'a' } } });
  const out: string[] = [];
  if (!missingOther.some((f) => f.includes('lacks "other"'))) {
    out.push('CONTROL: a plural group without "other" was not reported; the plural check is blind');
  }
  if (complete.length > 0 || japanese.length > 0) {
    out.push(
      `CONTROL: a complete plural group was reported: ${[...complete, ...japanese].join('; ')}`
    );
  }
  return out;
}

/**
 * Files in TEMPLATE_DIR that are NOT templates, named so the drift check below can
 * tell "not a template" from "template nobody listed".
 *
 * `shared.ts` is the region/footer helper the templates import; it exports no
 * template and has no locale keys to check.
 */
const TEMPLATE_DIR_NON_TEMPLATES = new Set([
  'shared.ts',
  // PLAN-email-templates ET1/ET2: the shared page, its typed blocks, the palette and the logo constant. They render no mail of their own; the `emailLayout.*` keys blocks.ts reads are English keys, so the per-locale check below covers them like any other.
  'blocks.ts',
  'layout.ts',
  'logo.ts',
  'theme.ts',
  // The localized plan name the plan-naming templates interpolate (packages/shared planNameId to a literal `planNames.*` key); it renders no mail of its own.
  'plan-name.ts',
  // The button to the payment page of an invoice, a block that other templates use.
  'pay-page.ts',
  // The line that says who gave us the data of a customer of a reseller, a block that its first mails use.
  'data-source.ts',
  // The sentence that names the attached contract documents, a block that other templates use; it renders no mail of its own.
  'attached.ts',
  // Days and money as the reader's language writes them, used by the templates of the mails about money; it renders no mail and holds no text.
  'format.ts',
]);

/**
 * Templates that ARE templates but are knowingly not locale-backed yet.
 *
 * BLOCKER: `delegation-cert-renewal-alert.ts` renders English-only. It calls
 * `renderCommonLayout('en', ...)` with the locale hardcoded and uses no `t()` call
 * at all, so it has no keys for the other twelve locales to be missing. Found
 * 2026-09-07 the first time it was ever checked: it had been absent from
 * TEMPLATE_FILES since it was written, which is precisely what the drift refusal
 * below now prevents.
 *
 * It is NOT excluded to make the gate quiet. It is listed here so the gap is a
 * named entry a reader can act on, rather than a file nothing mentions. The fix
 * belongs in private/account, which is out of scope for the change that found this.
 * Remove this entry the moment the template takes a locale.
 *
 * `admin-alert.ts` is English-only for good: its readers are the team's alerts list and the sales address, never a customer, and its text is the free text of the alert itself, which no locale file could hold.
 *
 * BLOCKER: `advisory-watch.ts` is English-only for the same reason: it writes the subject and body of one system alert to the team's alerts list, which `admin-alert.ts` draws, and no customer reads it.
 */
const NOT_YET_LOCALIZED = new Set([
  'delegation-cert-renewal-alert.ts',
  'admin-alert.ts',
  'advisory-watch.ts',
]);

/**
 * THE LIST ABOVE MUST COVER THE DIRECTORY, and until 2026-09-07 nothing said so.
 *
 * A hand-written inventory of a directory goes stale the moment someone adds a
 * file, and the failure is silent in the worst direction: the gate keeps passing
 * while quietly checking less than it did. Measured on the day this was added, the
 * list held 11 names against 13 real templates, so `delegation-cert-renewal-alert`
 * and `lead-magnet` had never been checked in any locale.
 *
 * This is the same class as `POLICY_FILES` in scripts/lib/policy-paths.ts, which
 * had 15 names against 16 files on disk on the same day. Both were found by
 * sweeping for the class rather than the instance.
 */
/**
 * The floor, added 2026-09-09 because this gate could report success having checked
 * NOTHING.
 *
 * `private/account` is a SUBMODULE. A checkout without it initialised leaves TEMPLATE_DIR
 * absent, and the line below used to `return []` on that -- an empty finding list, which
 * every caller reads as a clean tree. The same silence covered a populated submodule whose
 * templates had moved: an empty `onDisk` produces no `unlisted` and no `absent`, so the
 * gate ticked over a directory it had never read.
 *
 * TEN AND NOT THIRTEEN. Thirteen is today's count and a floor equal to the live number
 * turns every legitimate deletion into a gate failure, which is how a floor gets deleted
 * rather than lowered. Ten is under the current corpus and far above the zero and one that
 * a broken path produces.
 */
const MIN_TEMPLATES = 10;

function refuseIfListDrifted(): string[] {
  if (!fs.existsSync(TEMPLATE_DIR)) {
    return [
      `VACUOUS: ${path.relative(ROOT_DIR, TEMPLATE_DIR)} does not exist, so this gate ` +
        'checked no template at all. private/account is a submodule; initialise it, or ' +
        'repoint TEMPLATE_DIR. An absent corpus is a refusal, never a pass.',
    ];
  }
  const onDisk = fs
    .readdirSync(TEMPLATE_DIR)
    .filter((f) => f.endsWith('.ts') && !TEMPLATE_DIR_NON_TEMPLATES.has(f));
  if (onDisk.length < MIN_TEMPLATES) {
    return [
      `VACUOUS: ${path.relative(ROOT_DIR, TEMPLATE_DIR)} yielded ${onDisk.length} ` +
        `template(s), below the floor of ${MIN_TEMPLATES}. The directory moved or the ` +
        'filter stopped matching; either way every check below would pass on an empty set.',
    ];
  }
  const listed = new Set<string>(TEMPLATE_FILES);
  const unlisted = onDisk.filter((f) => !listed.has(f));
  const absent = TEMPLATE_FILES.filter((f) => !fs.existsSync(path.join(TEMPLATE_DIR, f)));
  const out: string[] = [];
  for (const f of unlisted) {
    out.push(
      `${f} is in ${path.relative(ROOT_DIR, TEMPLATE_DIR)} but not in TEMPLATE_FILES, ` +
        'so this gate never checks it. Add it, or add it to TEMPLATE_DIR_NON_TEMPLATES ' +
        'with a reason if it is a helper rather than a template.'
    );
  }
  for (const f of absent) {
    out.push(`TEMPLATE_FILES names ${f}, which is not on disk. Remove it or restore the file.`);
  }
  return out;
}

/**
 * THE MAIL PAGE SHELL IS ONE FILE'S, AND THE SCAN IS THE WHOLE ACCOUNT SOURCE (finding #9df48377,
 * 2026-12-20). `layout.ts` writes the one `<!DOCTYPE>`, `<html lang dir>`, `<head>` and `<body>`
 * every account mail ships in. A scan of the template folder alone could not see
 * `email.service.ts`, whose private `buildAdminAlertHtml` wrote a second shell for the admin
 * and sales mails (no lang, dir, preheader, dark mode or footer links) and passed every check:
 * none of them reads markup outside `email/templates`. Every `.ts` file under
 * `private/account/src` is read (a symlink is not followed), comment lines excluded
 * (`doorbell.service.ts` names a `<body>` in prose; a line that opens with `//`, `/*` or `*`
 * counts as a comment even inside a template literal), and a shell tag in any of them is a
 * finding. A tag counts in any case (HTML does not care) unless an identifier character
 * precedes its `<`: `Promise<Body>` and `Array<Head>` are generics, a `<Body style=` after a
 * backtick, a quote or a space is markup.
 */
const SOURCE_DIR = submodulePath('private/account/src');
const SHELL_OWNER = 'email/templates/layout.ts';
const SOURCE_SHELL_TAG = /(?<![A-Za-z0-9_$])(?:<!doctype\b|<(?:html|head|body)\b)/gi;
/**
 * The floor: 581 `.ts` files today. A moved directory or a broken filter yields none, and an
 * empty scan reports nothing, which every caller reads as a clean tree.
 */
const MIN_SOURCE_FILES = 100;

/**
 * Files that build a page shell for a BROWSER, not for a mail: the response of a link a
 * customer clicks from a mail, each named with its reason. A file here holds ONE shell: a
 * second doctype, `<html`, `<head` or `<body` (on another line or the same one) is a finding
 * like any other, so a mail shell added beside the page cannot hide in the entry. An entry
 * whose file no longer holds a shell (or is gone) is itself a finding, so the list cannot
 * outlive the pages.
 */
const BROWSER_PAGES: Readonly<Record<string, string>> = {
  'routes/lifecycle-page.ts':
    'the page behind the link of a dormancy notice or a closing mail, an HTML response to a browser',
  'routes/statements.ts':
    'the one-click unsubscribe page of the value statement mail, an HTML response to a browser',
  'services/data-copy/copy-page.ts':
    'index.html inside the ZIP of a data copy (data-copy-and-closing.md, Part A), a file that a person opens in a browser',
  'utils/public-page.ts':
    'the one shell of the small pages behind a link in a mail (choice of a partner, transfer of a contract), an HTML response to a browser',
};

interface SourceFile {
  /** Path under `private/account/src`, with `/` separators. */
  rel: string;
  content: string;
}

/** A line that is only a comment (`//`, `/*`, or the ` *` of a block): prose, never markup. */
function isCommentLine(line: string): boolean {
  return /^\s*(?:\/\/|\/\*|\*)/.test(line);
}

function shellHits(content: string): Array<{ line: number; tag: string }> {
  const hits: Array<{ line: number; tag: string }> = [];
  for (const [index, line] of content.split('\n').entries()) {
    if (isCommentLine(line)) continue;
    for (const match of line.matchAll(SOURCE_SHELL_TAG)) {
      hits.push({ line: index + 1, tag: match[0] });
    }
  }
  return hits;
}

/** Findings for the shell tags in `files`; `browserPages` names the files that may hold one shell. */
function sourceShellFindings(
  files: readonly SourceFile[],
  browserPages: Readonly<Record<string, string>>
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    seen.add(file.rel);
    if (file.rel === SHELL_OWNER) continue;
    const hits = shellHits(file.content);
    if (Object.hasOwn(browserPages, file.rel)) {
      if (hits.length === 0) {
        out.push(
          `src/${file.rel} is in BROWSER_PAGES but builds no page shell any more; remove its entry`
        );
      }
      const lines = new Map<string, number[]>();
      for (const hit of hits) {
        const tag = hit.tag.toLowerCase();
        lines.set(tag, [...(lines.get(tag) ?? []), hit.line]);
      }
      for (const [tag, at] of lines) {
        if (at.length > 1) {
          out.push(
            `src/${file.rel}: ${at.length} "${tag}" tags (line ${at.join(', ')}); a browser page holds one shell, and a mail shell belongs in the layout`
          );
        }
      }
      continue;
    }
    for (const hit of hits) {
      out.push(
        `src/${file.rel}:${hit.line}: builds "${hit.tag}" outside ${SHELL_OWNER}; render a mail through renderCommonLayout (email/templates/shared.ts) or renderLayout`
      );
    }
  }
  for (const rel of Object.keys(browserPages)) {
    if (!seen.has(rel)) {
      out.push(`BROWSER_PAGES names src/${rel}, which is not on disk; remove its entry`);
    }
  }
  return out;
}

function readSourceFiles(dir: string, base = dir): SourceFile[] {
  const out: SourceFile[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...readSourceFiles(full, base));
    } else if (entry.name.endsWith('.ts')) {
      out.push({
        rel: path.relative(base, full).split(path.sep).join('/'),
        content: fs.readFileSync(full, 'utf8'),
      });
    }
  }
  return out;
}

/**
 * Plants for the whole-source scan, run on every invocation. The live layout, read under
 * another name, is a plant too: it must be reported, so a matcher that stopped seeing the real
 * shell fails here instead of passing every file.
 */
function sourceShellControlFailures(files: readonly SourceFile[]): string[] {
  const out: string[] = [];
  const run = (rel: string, content: string, pages: Record<string, string> = {}) =>
    sourceShellFindings([{ rel, content }], pages).filter((f) => f.startsWith('src/'));
  const aPage = 'a browser page';
  if (run('services/x.ts', 'const p = `<!DOCTYPE html>\n<html>`;').length < 2) {
    out.push('CONTROL: a service building its own doctype and <html was not reported');
  }
  if (!run('services/x.ts', 'const p = `<BODY style="margin: 0">`;')[0]?.includes('x.ts:1:')) {
    out.push('CONTROL: an upper-case <BODY in a service was not reported with its line');
  }
  if (run('services/x.ts', '/**\n * `<timestamp>.<body>`\n */\n// <html lang>\n').length > 0) {
    out.push('CONTROL: a shell tag named in a comment was reported');
  }
  if (run('services/x.ts', 'const m = renderCommonLayout(l, t, `<header></header>`);').length > 0) {
    out.push('CONTROL: a mail rendered through the layout was reported');
  }
  if (run('services/x.ts', 'type A = Promise<Body>;\nconst b: Array<Head> = [];\n').length > 0) {
    out.push('CONTROL: the generics Promise<Body> and Array<Head> were reported as markup');
  }
  if (run('services/x.ts', 'const p = `<Html lang="en"><Body style="margin: 0">`;').length < 2) {
    out.push('CONTROL: a mixed-case <Html and <Body shell in a service was not reported');
  }
  if (run(SHELL_OWNER, 'const p = `<html><body>`;').length > 0) {
    out.push(`CONTROL: ${SHELL_OWNER} itself was reported; the layout is where the shell lives`);
  }
  const page = 'return `<html><body>`;';
  if (run('routes/p.ts', page, { 'routes/p.ts': aPage }).length > 0) {
    out.push('CONTROL: a named browser page was reported');
  }
  const nextLine = run('routes/p.ts', `${page}\nconst mail = \`<html lang="en">\`;`, {
    'routes/p.ts': aPage,
  });
  if (!nextLine.some((f) => f.includes('2 "<html" tags (line 1, 2)'))) {
    out.push('CONTROL: a second shell on another line of a named browser page was not reported');
  }
  const sameLine = run('routes/p.ts', `${page} const mail = \`<html lang="en">\`;`, {
    'routes/p.ts': aPage,
  });
  if (!sameLine.some((f) => f.includes('2 "<html" tags (line 1, 1)'))) {
    out.push('CONTROL: a second shell on the line of a named browser page was not reported');
  }
  const stale = sourceShellFindings([{ rel: 'routes/p.ts', content: 'return 1;' }], {
    'routes/p.ts': aPage,
  });
  if (!stale.some((f) => f.includes('remove its entry'))) {
    out.push('CONTROL: a BROWSER_PAGES entry without a shell was not reported as stale');
  }
  if (
    !sourceShellFindings([], { 'routes/gone.ts': aPage }).some((f) => f.includes('not on disk'))
  ) {
    out.push('CONTROL: a BROWSER_PAGES entry whose file is gone was not reported');
  }
  const layout = files.find((f) => f.rel === SHELL_OWNER);
  if (!layout) {
    out.push(`${SHELL_OWNER} is not under src, so no file owns the page shell this check guards`);
  } else if (run('services/renamed-layout.ts', layout.content).length === 0) {
    out.push(
      `CONTROL: the live ${SHELL_OWNER}, read as another file, was not reported; the matcher no longer sees the shell it guards`
    );
  }
  return out;
}

/** The whole-source shell scan: the floor, the controls, then every file. */
function sourceShellCheck(): string[] {
  if (!fs.existsSync(SOURCE_DIR)) {
    return [
      `VACUOUS: ${path.relative(ROOT_DIR, SOURCE_DIR)} does not exist, so no page shell was looked for. private/account is a submodule; initialise it, or repoint SOURCE_DIR.`,
    ];
  }
  const files = readSourceFiles(SOURCE_DIR);
  if (files.length < MIN_SOURCE_FILES) {
    return [
      `VACUOUS: ${path.relative(ROOT_DIR, SOURCE_DIR)} yielded ${files.length} file(s), below the floor of ${MIN_SOURCE_FILES}; the directory moved or the filter stopped matching.`,
    ];
  }
  return [...sourceShellControlFailures(files), ...sourceShellFindings(files, BROWSER_PAGES)];
}

function flattenKeys(input: unknown, prefix = ''): string[] {
  if (typeof input === 'string') {
    return [prefix];
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return [];
  }
  return Object.entries(input).flatMap(([key, value]) =>
    flattenKeys(value, prefix ? `${prefix}.${key}` : key)
  );
}

function readJson(filePath: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
}

function findUsedTranslationKeys(content: string): Set<string> {
  const keys = new Set<string>();
  // THE WORD BOUNDARY IS LOAD-BEARING. Without it `t\(` matches the tail of ANY identifier ending in t, so `renderCommonLayout('en', ...)` in delegation-cert-renewal-alert.ts was read as the translation call `t('en')` and reported as `references missing email locale key "en"`. Found 2026-09-07, when that file was added to TEMPLATE_FILES after never having been checked: a false
  // finding that had been waiting for its first reader.
  for (const match of content.matchAll(/(?<![A-Za-z0-9_$])t\(\s*`([^`]+)`/g)) {
    keys.add(match[1]);
  }
  for (const match of content.matchAll(/(?<![A-Za-z0-9_$])t\(\s*'([^']+)'/g)) {
    keys.add(match[1]);
  }
  return keys;
}

/**
 * Does this file render an email?
 *
 * THE LITERAL-KEY TEST IS NOT SUFFICIENT, found 2026-09-07 the moment two templates
 * that had never been checked were added to TEMPLATE_FILES.
 * `delegation-cert-renewal-alert.ts` exports two renderers returning `RenderedEmail`
 * and contains ZERO literal `subject:`/`html:`/`text:` keys, because it composes its
 * envelope through `renderCommonLayout` in `shared.ts`. The old test called that a
 * missing contract, which was the checker being wrong about a correct file rather
 * than the file being wrong.
 *
 * So either shape counts: the literal envelope, or a declared `RenderedEmail` return.
 * Both are the contract; only one of them is written inline.
 */
function hasRenderedEmailContract(content: string): boolean {
  const normalized = content.replace(/\s+/g, ' ');
  const literalEnvelope =
    normalized.includes('subject:') && normalized.includes('html:') && normalized.includes('text:');
  const delegatedEnvelope = /:\s*RenderedEmail\b/.test(normalized);
  return literalEnvelope || delegatedEnvelope;
}

/**
 * Findings for one locale: every English key outside a plural group exists, and each plural
 * group holds the categories the locale's rules select. The plural call lives here, not in
 * main(), so the control below fails if it is dropped.
 */
function localeFindings(lang: string, englishTree: unknown, localeTree: unknown): string[] {
  const englishPluralGroups = new Set(pluralGroups(englishTree));
  const inPluralGroup = (key: string) => englishPluralGroups.has(key.replace(/\.[^.]+$/, ''));
  const localeKeys = new Set(flattenKeys(localeTree));
  const out: string[] = [];
  for (const key of flattenKeys(englishTree)) {
    if (inPluralGroup(key)) continue;
    if (!localeKeys.has(key)) out.push(`${lang}/emails.json: missing key "${key}"`);
  }
  out.push(...pluralFindings(lang, englishTree, localeTree));
  return out;
}

/**
 * Findings for the key names one template names outside t(): the plural fields (tCount's
 * first argument, and `subjectKey` / `headingKey` in ANY template file, reserved for plural
 * groups) and the plain fields (`fixedSubjectKey`, `titleKey`, `leadKey`, `consequenceKey`,
 * `manageNoteKey`, `key`).
 */
function templateKeyFindings(
  fileName: string,
  content: string,
  englishKeys: ReadonlySet<string>,
  englishPluralGroups: ReadonlySet<string>
): string[] {
  const errors: string[] = [];
  // A dotted value only: `key: 'passwordReset' | ...` in auth.ts is a type, not a lookup.
  for (const match of content.matchAll(
    /(?:(?<![A-Za-z0-9_$])tCount\(\s*|\b(?:subject|heading)Key:\s*)'([^'.]+\.[^']+)'/g
  )) {
    if (!englishPluralGroups.has(match[1])) {
      errors.push(`${fileName}: "${match[1]}" is used as a plural group but en has none`);
    }
  }
  for (const match of content.matchAll(
    /\b(?:fixedSubject|title|lead|consequence|manageNote)Key:\s*'([^'.]+\.[^']+)'|\bkey:\s*'([^'.]+\.[^']+)'/g
  )) {
    const key = match[1] ?? match[2];
    if (!englishKeys.has(key)) {
      errors.push(`${fileName}: references missing email locale key "${key}"`);
    }
  }

  return errors;
}

/** Plants for the key-name checks and the plural wiring; each must be reported or stay silent. */
function keyControlFailures(): string[] {
  const out: string[] = [];
  const keys = new Set(['a.title', 'a.lead']);
  const groups = new Set(['n.items']);
  const run = (src: string) => templateKeyFindings('t.ts', src, keys, groups);
  if (!run("const x = { fixedSubjectKey: 'a.missing' };").some((f) => f.includes('a.missing'))) {
    out.push('CONTROL: a fixedSubjectKey naming no English key was not reported');
  }
  if (!run("const x = { titleKey: 'a.nope' };").some((f) => f.includes('a.nope'))) {
    out.push('CONTROL: a titleKey naming no English key was not reported');
  }
  if (!run("const x = { subjectKey: 'a.title' };").some((f) => f.includes('plural group'))) {
    out.push('CONTROL: a subjectKey naming a non-plural key was not reported');
  }
  if (!run("tCount('a.title', 2)").some((f) => f.includes('plural group'))) {
    out.push('CONTROL: a tCount of a non-plural key was not reported');
  }
  const clean = run(
    "const x = { fixedSubjectKey: 'a.title', subjectKey: 'n.items', key: 'a.lead' };"
  );
  if (clean.length > 0) out.push(`CONTROL: valid key names were reported: ${clean.join('; ')}`);
  const english = { a: { title: 'T' }, n: { items: { one: '1', other: 'n' } } };
  if (
    !localeFindings('de', english, { a: { title: 'T' }, n: { items: { other: 'n' } } }).some((f) =>
      f.includes('lacks "one"')
    )
  ) {
    out.push('CONTROL: localeFindings no longer applies the plural check');
  }
  if (
    !localeFindings('de', english, { n: { items: { one: '1', other: 'n' } } }).some((f) =>
      f.includes('missing key "a.title"')
    )
  ) {
    out.push('CONTROL: localeFindings no longer reports a missing key');
  }
  return out;
}

/**
 * THE PAGE SHELL IS THE LAYOUT'S ALONE (PLAN-email-templates D7). `layout.ts` writes the one
 * `<!DOCTYPE>`, `<html lang dir>`, `<head>` (title, color-scheme, the dark and narrow-screen
 * styles) and `<body>` every account email ships in. A template that builds its own shell
 * sends a page without the lang, dir, preheader and footer links, and every check above still
 * passes, because none of them reads markup. Every `.ts` file in the template directory is
 * scanned, helpers and the not-yet-localized template included; only the layout is exempt.
 */
const LAYOUT_FILE = 'layout.ts';
const PAGE_SHELL_TAG = /<!doctype\b|<(?:html|head|body)\b/gi;

function pageShellFindings(fileName: string, content: string): string[] {
  if (fileName === LAYOUT_FILE) return [];
  const out: string[] = [];
  for (const [index, line] of content.split('\n').entries()) {
    for (const match of line.matchAll(PAGE_SHELL_TAG)) {
      out.push(
        `${fileName}:${index + 1}: builds "${match[0]}" outside ${LAYOUT_FILE}; render the page through renderCommonLayout (shared.ts) or renderLayout`
      );
    }
  }
  return out;
}

/**
 * Plants for the page-shell check, run on every invocation like the controls above. The live
 * layout is a plant too: read as if it were any other file, it must be reported, so a matcher
 * that stopped seeing the real markup fails here instead of passing every template.
 */
function pageShellControlFailures(layoutContent: string): string[] {
  const out: string[] = [];
  const run = (src: string, fileName = 't.ts') => pageShellFindings(fileName, src);
  if (run('const page = `<html lang="en"><p>x</p></html>`;').length === 0) {
    out.push('CONTROL: a template building a raw <html was not reported');
  }
  if (run('const page = `<BODY style="margin: 0">` + inner;').length === 0) {
    out.push('CONTROL: a template building a raw <body (upper case) was not reported');
  }
  if (run('const page = `<!DOCTYPE html>`;').length === 0) {
    out.push('CONTROL: a template building its own doctype was not reported');
  }
  const clean = run(
    'const html = renderCommonLayout(locale, title, `<header><p>x</p></header>`); // html: body'
  );
  if (clean.length > 0) {
    out.push(`CONTROL: a template using the layout was reported: ${clean.join('; ')}`);
  }
  if (run('const page = `<html><body></body></html>`;', LAYOUT_FILE).length > 0) {
    out.push(`CONTROL: ${LAYOUT_FILE} itself was reported; the layout is where the shell lives`);
  }
  if (!run(layoutContent).some((f) => f.includes('"<html"'))) {
    out.push(
      `CONTROL: the live ${LAYOUT_FILE}, read as another file, was not reported for its <html; the matcher no longer sees the shell it guards`
    );
  }
  return out;
}

function main(): void {
  console.log('Account Email Template Validation');
  console.log('============================================================\n');

  if (!requireSubmodule('account email template validation', [TEMPLATE_DIR, LOCALES_DIR])) {
    console.log('');
    return;
  }

  const errors: string[] = [];

  // FIRST, before any per-template work: a stale inventory makes every check below
  // pass while covering less than it claims, which is the failure mode that hid two
  // unchecked templates until 2026-09-07.
  errors.push(...refuseIfListDrifted());

  errors.push(...pluralControlFailures());
  errors.push(...keyControlFailures());
  errors.push(...sourceShellCheck());

  const englishTree = readJson(path.join(LOCALES_DIR, 'en', 'emails.json'));
  const englishKeys = new Set(flattenKeys(englishTree));
  const englishPluralGroups = new Set(pluralGroups(englishTree));

  for (const lang of LANGUAGES) {
    const localeTree = readJson(path.join(LOCALES_DIR, lang, 'emails.json'));
    errors.push(...localeFindings(lang, englishTree, localeTree));
  }

  const layoutPath = path.join(TEMPLATE_DIR, LAYOUT_FILE);
  if (fs.existsSync(layoutPath)) {
    errors.push(...pageShellControlFailures(fs.readFileSync(layoutPath, 'utf8')));
  } else {
    errors.push(
      `${LAYOUT_FILE} is not in ${path.relative(ROOT_DIR, TEMPLATE_DIR)}, so no file owns the page shell the check below guards. Restore it, or repoint LAYOUT_FILE.`
    );
  }
  for (const fileName of fs
    .readdirSync(TEMPLATE_DIR)
    .filter((f) => f.endsWith('.ts'))
    .sort()) {
    const content = fs.readFileSync(path.join(TEMPLATE_DIR, fileName), 'utf8');
    errors.push(...pageShellFindings(fileName, content));
  }

  for (const fileName of TEMPLATE_FILES) {
    if (NOT_YET_LOCALIZED.has(fileName)) continue;
    const filePath = path.join(TEMPLATE_DIR, fileName);
    const content = fs.readFileSync(filePath, 'utf8');
    const usedKeys = findUsedTranslationKeys(content);

    if (!hasRenderedEmailContract(content)) {
      errors.push(`${fileName}: expected template renderer with subject/html/text output`);
    }

    if (usedKeys.size === 0) {
      errors.push(
        `${fileName}: no translation keys found; template files must render locale-backed content`
      );
    }

    if (/subject:\s*['"`]/.test(content)) {
      errors.push(`${fileName}: subject must come from locale keys, not a hardcoded literal`);
    }

    if (/text:\s*['"`]/.test(content)) {
      errors.push(
        `${fileName}: text body must come from locale-backed rendering, not a hardcoded literal`
      );
    }

    for (const key of usedKeys) {
      const concreteKey = key.includes('${') ? null : key;
      if (concreteKey && !englishKeys.has(concreteKey)) {
        errors.push(`${fileName}: references missing email locale key "${concreteKey}"`);
      }
    }

    errors.push(...templateKeyFindings(fileName, content, englishKeys, englishPluralGroups));
  }

  if (errors.length > 0) {
    console.log('\u001B[31mErrors:\u001B[0m');
    for (const error of errors) {
      console.log(`  \u001B[31m✗\u001B[0m ${error}`);
    }
    console.log('\n\u001B[31m✗ Account email template validation FAILED\u001B[0m');
    process.exit(1);
  }

  console.log('\u001B[32m✓\u001B[0m Account email templates and locales are valid\n');
}

main();
