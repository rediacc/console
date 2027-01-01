#!/usr/bin/env tsx
/**
 * check-rule-registry: every licensing and pricing rule the website, the Terms, the Enterprise Software License and
 * the docs state carries the one value of packages/shared/src/subscription/rule-registry.ts, in every language. rdc is
 * English only, so its statements are held to the value in English.
 *
 * The registry names each rule's value (imported from constants.ts, or from license-rule-values.ts for the values
 * renet and the account server own) and every place that states it. Blocking checks:
 *
 *   A  value       each registered statement, in every locale, satisfies its mode. placeholder: the key keeps
 *                  `{{name}}` and states no digit (and, in a spaced language, no number word) equal to the value.
 *                  legal: the clause carries the digit and, where the language spells numbers, the matching word right
 *                  before it ("five (5)", "五(5)", "beş (5)" pass; "six (5)", "five (6)" fail). literal: the numbers of
 *                  the docs section or catalog key, counted among the expected values, are exactly the expected ones.
 *   B  surfaces    each rule has a www, a terms and a docs statement, or says why not (notStatedOn).
 *   C  registered  every English catalog key (site, CLI, portal, email) and docs line that matches a rule's topic is
 *                  registered for that rule, or listed in RULE_EXEMPT with a reason; the exemption count is pinned
 *                  below, so it cannot grow silently, and an exemption that no longer matches is stale.
 *   D  retired     English matches no retired claim, and no locale of a rule's registered keys (on every surface)
 *                  carries a number the rule retired.
 *   L  ledger      each registered key's English equals what its translation hash ledger recorded
 *                  (packages/www .translation-hashes.json; the account-web and account-emails manifests), and on
 *                  the site every locale's naturalization record (.naturalized-hashes.json) is the current English
 *                  hash, so a locale cannot keep an old claim after the English is corrected. The ledgers are read,
 *                  with the hash function that writes them (scripts/lib/crc32.ts), never rewritten here.
 *   S  app         the CLI (packages/cli cli.json), portal (private/account/web) and email (private/account emails.json)
 *                  catalogs: their registered keys go through A, C, D and, where they are translated, L like the site's. A checkout without
 *                  private/account FAILS for the portal and email surfaces (fail closed); it never skips them.
 *   V  sources     license-rule-values.generated.json equals the renet and account sources it was generated from
 *                  (checked where the submodules are present; a checkout without them prints SKIPPED for that part),
 *                  and constants.ts MACHINE_ID_GRACE_PERIOD_DAYS equals renet's MachineIDGracePeriod.
 *   E  controls    planted mutations (a wrong digit in ja, a wrong word in de, a dropped placeholder in ar, an
 *                  unregistered key, a retired phrase, ...) each must produce a finding, in --selftest and before
 *                  every gate run; a control that stays quiet fails the gate.
 *
 * check-pricing-consistency keeps plan tables and prices; the rule prose it used to judge (the annual saving and the
 * one-machine phrasings) is registered here.
 *
 * Fix a failure: correct the statement (or, for a placeholder key, the catalog through a fragment and retranslation),
 * or register a new statement in rule-registry.ts. Never type a value into the registry.
 *
 * Usage:
 *   npx tsx scripts/gates/check-rule-registry.ts                 (controls, then the gate; npm run check:ci-rule-registry)
 *   npx tsx scripts/gates/check-rule-registry.ts --selftest      (helper cases and controls only)
 *   npx tsx scripts/gates/check-rule-registry.ts --write-values  (regenerate license-rule-values.generated.json)
 *
 * ---- gate ----
 * step: Licensing rules agree in every language
 * needs: node, submodules
 * lane: quality-content
 * why: a licensing figure stated on the site, in the Terms or in the docs drifted from the constant, or a
 *      translation carried another number; every statement is registered and held to the one value
 * ---- end gate ----
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { localesOn } from '@rediacc/locales';
import { MACHINE_ID_GRACE_PERIOD_DAYS } from '@rediacc/shared/subscription/constants';
import { normalizeDigits, numberValues } from '@rediacc/shared/subscription/prose-numbers';
import {
  isWordScanSkipped,
  numberWordPattern,
  RULE_LOCALES,
  RULE_NUMBER_WORDS,
  type RuleLocale,
} from '@rediacc/shared/subscription/rule-number-words';
import {
  type AppStatement,
  type AppSurface,
  type DocsStatement,
  LICENSING_RULES,
  type LicensingRule,
  RULE_EXEMPT,
  type RuleStatement,
} from '@rediacc/shared/subscription/rule-registry';
import { LEGAL_BRANCHES } from '../../packages/www/src/i18n/legal-branches.js';
import { legalLocales } from '../gen/gen-legal.js';
import { GREEN, NC, RED, YELLOW } from '../lib/console.js';
import { type ControlCase, controlRecorder, requireControls } from '../lib/controls.js';
import { flattenAndHash } from '../lib/crc32.js';
import { OPERATOR_FILES } from '../lib/english-for-now.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { reportFindings } from '../lib/findings-report.js';
import { REPO_ROOT } from '../lib/repo-root.js';

const TRANSLATIONS = 'packages/www/src/i18n/translations';
const DOCS = 'packages/www/src/content/docs';
const VALUES_JSON = 'packages/shared/src/subscription/license-rule-values.generated.json';
const RENET_TYPES = 'private/renet/pkg/license/types.go';
const HASH_LEDGER = '.translation-hashes.json';
const NATURALIZED_LEDGER = `${TRANSLATIONS}/.naturalized-hashes.json`;

/**
 * The CLI, portal and email catalogs. `file`: one JSON per locale; no `file`: one JSON per namespace, whose keys the
 * registry writes `<namespace>:<key>` and the hash ledger `<namespace>.<key>`. The ledger is `<dir>/.translation-hashes.json`
 * (scripts/gen/generate-translation-hashes.ts --surface account-web | account-emails). A surface without `ledgerSurface`
 * is written in English only: it has no locale to read and no ledger.
 */
export const APP_SOURCES: Record<
  AppSurface,
  { dir: string; file?: string; ledgerSurface?: string; submodule?: string }
> = {
  cli: { dir: 'packages/cli/src/i18n/locales', file: 'cli.json' },
  portal: {
    dir: 'private/account/web/src/i18n/locales',
    ledgerSurface: 'account-web',
    submodule: 'private/account',
  },
  email: {
    dir: 'private/account/src/i18n/locales',
    file: 'emails.json',
    ledgerSurface: 'account-emails',
    submodule: 'private/account',
  },
};
const APP_SURFACES = Object.keys(APP_SOURCES) as AppSurface[];

/** The languages an app surface is written in: those of the website, or English alone. */
export function appLocales(surface: AppSurface, key = ''): readonly RuleLocale[] {
  if (APP_SOURCES[surface].ledgerSurface === undefined) return ['en'];
  // The files of the operator stay English in some languages (scripts/lib/english-for-now.ts).
  const isOperator = (OPERATOR_FILES as readonly string[]).includes(key.split(':')[0]);
  return surface === 'portal' && isOperator ? localesOn('operator') : RULE_LOCALES;
}
const ACCOUNT_SUBSCRIPTION = 'private/account/src/services/subscription.service.ts';

/**
 * The RULE_EXEMPT entries the registry carries. Raising it is a deliberate edit in the same change that adds an
 * exemption; a drained exemption lowers it.
 */
const EXEMPT_COUNT = 6;

/** Anti-vacuity floors: the catalogs, the English docs pages, and the registered statements. */
const MIN_ENGLISH_DOCS = 100;
const MIN_STATEMENTS = 30;
const MIN_APP_STATEMENTS = 12;

type Catalog = Record<string, unknown>;
/** English is always there; the other languages are, on a translated surface. */
type AppCatalogs = { en: Catalog } & Partial<Record<RuleLocale, Catalog>>;

/** Every input the checks read, loaded once so a control can mutate a copy. */
export interface Sources {
  catalogs: Record<RuleLocale, Catalog>;
  /** English docs by file name (every page), then each locale's copy of the registered pages. */
  docs: Record<RuleLocale, Record<string, string>>;
  /** renet types.go and the account subscription service, when the submodules are present. */
  renet?: string;
  account?: string;
  /** license-rule-values.generated.json, parsed. */
  values: GeneratedValues;
  /**
   * The CLI, portal and email catalogs by locale (a portal locale is `{ <namespace>: catalog }`), or undefined with the
   * reason in `appMissing` when the surface is not checked out: a missing surface is a finding, never a skip.
   */
  app: Record<AppSurface, AppCatalogs | undefined>;
  appMissing: Partial<Record<AppSurface, string>>;
  ledgers: {
    /** packages/www .translation-hashes.json `hashes`: the English CRC32 per flat key. */
    www: Record<string, string>;
    /** packages/www .naturalized-hashes.json `languages`: per locale, the English CRC32 each key was translated against. */
    naturalized: Record<string, Record<string, string>>;
    /** Each app surface's .translation-hashes.json `hashes`, when the surface is present. */
    app: Partial<Record<AppSurface, Record<string, string>>>;
  };
}

export interface Registry {
  rules: readonly LicensingRule[];
  exempt: readonly { rule: string; where: string; reason: string }[];
  exemptCount: number;
}

interface GeneratedValues {
  renet: { source: string; machineIdGraceHours: number; freeMachineIdGraceHours: number };
  account: {
    source: string;
    softLandingDays: number;
    originalRefreshDays: number;
    copyRenewalDays: number;
    copyLicenseDays: number;
  };
}

type Findings = string[];

// ------------------------------------------------------------------ helpers

/** The string at a dotted key; a `#id` segment picks the array item whose `id` is that value. */
export function resolveKey(root: unknown, key: string): string | undefined {
  let node: unknown = root;
  for (const seg of key.split('.')) {
    if (node === undefined || node === null) return undefined;
    if (seg.startsWith('#')) {
      if (!Array.isArray(node)) return undefined;
      node = node.find((item) => (item as { id?: string } | null)?.id === seg.slice(1));
    } else if (Array.isArray(node)) node = node[Number(seg)];
    else node = (node as Record<string, unknown>)[seg];
  }
  return typeof node === 'string' ? node : undefined;
}

/** The concrete dotted path of a key in one catalog (`#id` segments replaced by the item's index). */
export function concreteKey(root: unknown, key: string): string | undefined {
  let node: unknown = root;
  const out: string[] = [];
  for (const seg of key.split('.')) {
    if (node === undefined || node === null) return undefined;
    if (seg.startsWith('#')) {
      if (!Array.isArray(node)) return undefined;
      const i = node.findIndex((item) => (item as { id?: string } | null)?.id === seg.slice(1));
      if (i < 0) return undefined;
      out.push(String(i));
      node = node[i];
    } else {
      out.push(seg);
      node = Array.isArray(node) ? node[Number(seg)] : (node as Record<string, unknown>)[seg];
    }
  }
  return out.join('.');
}

/** Every string of a catalog with its dotted path. */
export function flatten(node: unknown, prefix = ''): { key: string; text: string }[] {
  if (typeof node === 'string') return [{ key: prefix, text: node }];
  if (Array.isArray(node))
    return node.flatMap((v, i) => flatten(v, prefix ? `${prefix}.${i}` : `${i}`));
  if (node && typeof node === 'object') {
    return Object.entries(node).flatMap(([k, v]) => flatten(v, prefix ? `${prefix}.${k}` : k));
  }
  return [];
}

const stripPlaceholders = (text: string): string => text.replace(/\{\{[^}]*\}\}/g, ' ');

/** The dotted path of an app statement's key in its surface's catalog (a portal `ns:key` becomes `ns.key`). */
export function appPath(st: Pick<AppStatement, 'surface' | 'key'>): string {
  return st.surface === 'portal' ? st.key.replace(':', '.') : st.key;
}

/** Whether text states `value` as a figure (a digit, or a number word in a spaced language): a prose statement's test. */
export function proseProblem(locale: RuleLocale, text: string, value: number): string | undefined {
  const bare = stripPlaceholders(normalizeDigits(text));
  if (numberValues(bare).includes(value))
    return `states ${value} as a digit; the key states the rule in words`;
  if (!isWordScanSkipped(locale)) {
    const words = RULE_NUMBER_WORDS[locale][value];
    if (!words)
      return `registry error: no ${locale} number word for ${value} in rule-number-words.ts`;
    const hit = numberWordPattern(locale, words).exec(bare);
    if (hit) return `states ${value} as the word "${hit[0]}"; the key states the rule in words`;
  }
  return undefined;
}

/**
 * Count-sorted multiset of the figures `text` states that are among `expect`'s values: digits, and in a spaced
 * language whose number words are unambiguous, the words too ("الأيام الثلاثين" is 30, as "30 يومًا" is).
 */
export function countedAmong(
  text: string,
  expect: readonly number[],
  locale: RuleLocale = 'en'
): number[] {
  const allowed = new Set(expect);
  const out = numberValues(text).filter((n) => allowed.has(n));
  if (!isWordScanSkipped(locale)) {
    for (const value of allowed) {
      const words = RULE_NUMBER_WORDS[locale][value];
      if (!words) continue;
      const re = new RegExp(numberWordPattern(locale, words).source, 'giu');
      for (const _ of text.matchAll(re)) out.push(value);
    }
  }
  return out.sort((a, b) => a - b);
}

/** The prose of a docs page: no frontmatter, headings, generated regions (and a locale's plan-limit table, whole, since some of its rows carry {{limit:...}} and the rest literal plan figures), comments, code, link targets or ISO dates. */
export function docsProse(content: string): string {
  return content
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replace(/<!-- >>> gen-docs[\s\S]*?<!-- <<< gen-docs -->/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\n]*`/g, '')
    .replace(/\]\([^)\n]*\)/g, ']')
    .replace(/^#{1,6}\s.*$/gm, '')
    .replace(/(?:^\|.*(?:\n|$))+/gm, (table) => (table.includes('{{limit:') ? '' : table))
    .replace(/^\|.*\{\{limit:.*$/gm, '')
    .replace(/\{\{limit:[^}]*\}\}/g, '')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, '');
}

/** The headings of a page in order (outside code fences), with the line each starts on. */
export function headings(content: string): { line: number; text: string }[] {
  const out: { line: number; text: string }[] = [];
  let fence = false;
  let front = content.startsWith('---\n');
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (front) {
      if (i > 0 && l === '---') front = false;
      continue;
    }
    if (/^\s*```/.test(l)) fence = !fence;
    else if (!fence) {
      const m = /^#{1,6}\s+(.*?)\s*$/.exec(l);
      if (m) out.push({ line: i, text: m[1] });
    }
  }
  return out;
}

/** The lines of the section opened by heading number `index` (to the next heading of any level). */
export function sectionAt(content: string, index: number): string | undefined {
  const hs = headings(content);
  if (index < 0 || index >= hs.length) return undefined;
  const lines = content.split('\n');
  const end = index + 1 < hs.length ? hs[index + 1].line : lines.length;
  return lines.slice(hs[index].line, end).join('\n');
}

/**
 * Whether a legal clause states `value` the way the language does: the digit in a parenthesis, the matching number
 * word right before it (unless `digitsOnly`), and no word of this value beside another digit. Returns the problem, or
 * undefined when the clause is right.
 */
export function legalProblem(
  locale: RuleLocale,
  rawText: string,
  value: number,
  digitsOnly: boolean
): string | undefined {
  const text = normalizeDigits(rawText);
  if (!numberValues(stripPlaceholders(text)).includes(value)) return `states no ${value}`;
  if (digitsOnly) return undefined;
  const words = RULE_NUMBER_WORDS[locale][value];
  if (!words)
    return `registry error: no ${locale} number word for ${value} in rule-number-words.ts`;
  const paren = [...text.matchAll(new RegExp(`[(（]\\s*${value}\\s*[)）]`, 'g'))];
  if (paren.length === 0)
    return `states ${value} without the word-and-digit form ("${words[0]} (${value})")`;
  const ending = numberWordPattern(locale, words, true);
  for (const m of paren) {
    const before = text.slice(0, m.index).trimEnd();
    if (!ending.test(before)) {
      return `"${before.slice(-14)}${m[0]}": the word before (${value}) is not ${words.join('/')}`;
    }
  }
  const word = numberWordPattern(locale, words).source;
  for (const m of text.matchAll(new RegExp(`(?:${word})\\s*[(（]\\s*(\\d+)\\s*[)）]`, 'giu'))) {
    if (Number(m[m.length - 1]) !== value)
      return `"${m[0]}": the word for ${value} stands beside another digit`;
  }
  return undefined;
}

/** Whether a placeholder key states the value itself (a digit, or a number word in a spaced language). */
export function placeholderProblem(
  locale: RuleLocale,
  text: string,
  name: string,
  value: number,
  incidental = 0
): string | undefined {
  if (!text.includes(`{{${name}}}`)) return `lost {{${name}}}`;
  const bare = stripPlaceholders(text);
  const digits = numberValues(bare).filter((n) => n === value).length;
  if (digits > incidental) {
    return `states ${value} as a digit beside {{${name}}} (${digits} times, ${incidental} registered as incidental)`;
  }
  if (incidental === 0 && !isWordScanSkipped(locale)) {
    const words = RULE_NUMBER_WORDS[locale][value];
    if (!words)
      return `registry error: no ${locale} number word for ${value} in rule-number-words.ts`;
    const hit = numberWordPattern(locale, words).exec(bare);
    if (hit) return `states ${value} as the word "${hit[0]}" beside {{${name}}}`;
  }
  return undefined;
}

const sameNumbers = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((n, i) => n === b[i]);

// ------------------------------------------------------------------ values from their sources

/** Hours of a Go `const <name> = N * time.Hour` or `N * 24 * time.Hour`. */
export function goHours(src: string, name: string): number | undefined {
  const m = new RegExp(`\\bconst ${name} = (\\d+)(?: \\* (\\d+))? \\* time\\.Hour\\b`).exec(src);
  return m ? Number(m[1]) * (m[2] ? Number(m[2]) : 1) : undefined;
}

/** The account server's renewal windows: computeRepoLicenseWindows's refresh days, and the end of a copy's license. */
export function accountWindows(
  src: string
): { originalRefreshDays: number; copyRenewalDays: number; copyLicenseDays: number } | undefined {
  const refresh = /nowMs \+ \(kind === 'grand' \? (\d+) : (\d+)\) \* day/.exec(src);
  const forkHard = /const forkHardExpiryMs = Math\.min\([^;]*?nowMs \+ (\d+) \* day\);/.exec(src);
  // A copy that may renew only when it has ended has a gap without a license at every renewal.
  if (!refresh || !forkHard || Number(refresh[2]) >= Number(forkHard[1])) return undefined;
  return {
    originalRefreshDays: Number(refresh[1]),
    copyRenewalDays: Number(refresh[2]),
    copyLicenseDays: Number(forkHard[1]),
  };
}

function checkValueSources(src: Sources, notes: string[]): Findings {
  const out: Findings = [];
  const v = src.values;
  if (src.renet === undefined) {
    notes.push(`SKIPPED renet parity: ${RENET_TYPES} is not checked out (submodule absent)`);
  } else {
    const grace = goHours(src.renet, 'MachineIDGracePeriod');
    const free = goHours(src.renet, 'FreeMachineIDGracePeriod');
    if (grace !== v.renet.machineIdGraceHours || free !== v.renet.freeMachineIdGraceHours) {
      out.push(
        `V ${VALUES_JSON}: renet MachineIDGracePeriod ${grace}h / FreeMachineIDGracePeriod ${free}h, the JSON says ${v.renet.machineIdGraceHours}h / ${v.renet.freeMachineIdGraceHours}h; run --write-values`
      );
    }
  }
  if (src.account === undefined) {
    notes.push(
      `SKIPPED account parity: ${ACCOUNT_SUBSCRIPTION} is not checked out (submodule absent)`
    );
  } else {
    const w = accountWindows(src.account);
    if (!w) {
      out.push(
        `V ${ACCOUNT_SUBSCRIPTION}: computeRepoLicenseWindows no longer has the shape the generator reads (nowMs + (kind === 'grand' ? N : M) * day; forkHardExpiryMs ending nowMs + E * day, M < E); update accountWindows()`
      );
    } else if (
      w.originalRefreshDays !== v.account.originalRefreshDays ||
      w.copyRenewalDays !== v.account.copyRenewalDays ||
      w.copyLicenseDays !== v.account.copyLicenseDays
    ) {
      out.push(
        `V ${VALUES_JSON}: the account server says ${JSON.stringify(w)}, the JSON ${JSON.stringify(v.account)}; run --write-values`
      );
    }
  }
  if (v.renet.machineIdGraceHours !== MACHINE_ID_GRACE_PERIOD_DAYS * 24) {
    out.push(
      `V constants.ts MACHINE_ID_GRACE_PERIOD_DAYS = ${MACHINE_ID_GRACE_PERIOD_DAYS} but renet's MachineIDGracePeriod is ${v.renet.machineIdGraceHours / 24} days; the two must agree`
    );
  }
  return out;
}

// ------------------------------------------------------------------ the checks

type SiteStatement = Exclude<RuleStatement, DocsStatement | AppStatement>;

const isApp = (s: RuleStatement): s is AppStatement =>
  (APP_SURFACES as string[]).includes(s.surface);

/** The site catalog statements (www, terms, esl). */
const catalogStatements = (rule: LicensingRule) =>
  rule.statements.filter((s): s is SiteStatement => s.surface !== 'docs' && !isApp(s));

/** The CLI, portal and email statements. */
const appStatements = (rule: LicensingRule) => rule.statements.filter(isApp);

/** S: every app surface is checked out; a missing one fails (the gate never skips a surface it registers). */
function checkAppPresent(src: Sources): Findings {
  return APP_SURFACES.flatMap((surface) =>
    src.app[surface] === undefined
      ? [`S ${surface}: ${src.appMissing[surface] ?? 'not loaded'}`]
      : []
  );
}

/** The languages whose own Terms state the rules; every other reader gets the English text. */
const LEGAL_LOCALES = legalLocales(REPO_ROOT);
const isLegalKey = (key: string): boolean =>
  LEGAL_BRANCHES.some((branch) => key.startsWith(`${branch}.`));

/** A for the CLI, portal and email statements. */
function checkAppValues(src: Sources, reg: Registry): Findings {
  const out: Findings = [];
  for (const rule of reg.rules) {
    for (const st of appStatements(rule)) {
      const catalogs = src.app[st.surface];
      if (!catalogs) continue;
      for (const locale of appLocales(st.surface, st.key)) {
        const where = `A ${rule.id} ${st.surface} ${locale} ${st.key}`;
        const text = resolveKey(catalogs[locale] ?? {}, appPath(st));
        if (text === undefined) {
          out.push(`${where}: missing`);
          continue;
        }
        const problem =
          st.mode === 'placeholder'
            ? placeholderProblem(locale, text, st.name, rule.value)
            : proseProblem(locale, text, rule.value);
        if (problem) out.push(`${where}: ${problem}`);
      }
    }
  }
  return out;
}

/** A: every statement in every locale satisfies its mode. */
function checkValues(src: Sources, reg: Registry): Findings {
  const out: Findings = [];
  for (const rule of reg.rules) {
    for (const st of rule.statements) {
      if (st.surface === 'docs') {
        out.push(...checkDocsStatement(src, rule, st));
        continue;
      }
      if (isApp(st)) continue;
      const mode = st.mode;
      const expect: readonly number[] | undefined = st.mode === 'literal' ? st.expect : undefined;
      for (const locale of isLegalKey(st.key) ? LEGAL_LOCALES : RULE_LOCALES) {
        const text = resolveKey(src.catalogs[locale], st.key);
        const where = `A ${rule.id} ${locale}.json ${st.key}`;
        if (text === undefined) {
          out.push(`${where}: missing`);
          continue;
        }
        let problem: string | undefined;
        if (mode === 'placeholder' && st.mode === 'placeholder') {
          problem = placeholderProblem(
            locale,
            text,
            st.name,
            rule.value,
            (st.incidental ?? []).filter((x) => x.value === rule.value).length
          );
        } else if (mode === 'legal' && st.mode === 'legal') {
          problem = legalProblem(locale, text, rule.value, Boolean(st.digitsOnly?.[locale]));
        } else if (expect) {
          const got = countedAmong(stripPlaceholders(text), expect, locale);
          const want = [...expect].sort((a, b) => a - b);
          if (!sameNumbers(got, want)) problem = `states [${got}] where [${want}] are expected`;
        }
        if (problem) out.push(`${where}: ${problem}`);
      }
    }
  }
  return out;
}

function checkDocsStatement(src: Sources, rule: LicensingRule, st: DocsStatement): Findings {
  const out: Findings = [];
  const en = src.docs.en[st.file];
  if (en === undefined) return [`A ${rule.id} docs/en/${st.file}: page missing`];
  const enHeadings = headings(en);
  const index = enHeadings.findIndex((h) => h.text === st.anchor);
  if (index < 0) return [`A ${rule.id} docs/en/${st.file}: no heading "${st.anchor}"`];
  const want = [...st.expect].sort((a, b) => a - b);
  for (const locale of localesOn('docs')) {
    const page = src.docs[locale][st.file];
    const where = `A ${rule.id} docs/${locale}/${st.file} #${index} (${st.anchor})`;
    if (page === undefined) {
      out.push(`${where}: page missing`);
      continue;
    }
    if (headings(page).length !== enHeadings.length) {
      out.push(
        `${where}: ${headings(page).length} headings where English has ${enHeadings.length}, so the section cannot be found by position`
      );
      continue;
    }
    const got = countedAmong(docsProse(sectionAt(page, index) ?? ''), st.expect, locale);
    if (!sameNumbers(got, want)) out.push(`${where}: states [${got}] where [${want}] are expected`);
  }
  return out;
}

/** B: each rule is stated on www, terms and docs, or says why not. */
function checkSurfaces(reg: Registry): Findings {
  const out: Findings = [];
  for (const rule of reg.rules) {
    for (const surface of ['www', 'terms', 'docs'] as const) {
      const stated = rule.statements.some((s) => s.surface === surface);
      const excused = rule.notStatedOn?.some(
        (n) => n.surface === surface && n.reason.trim().length > 0
      );
      if (!stated && !excused)
        out.push(`B ${rule.id}: no ${surface} statement and no notStatedOn reason`);
      if (stated && excused)
        out.push(
          `B ${rule.id}: a ${surface} statement and a notStatedOn ${surface} entry contradict`
        );
    }
  }
  return out;
}

const topicMatches = (rule: LicensingRule, text: string): boolean =>
  rule.topic.en.test(text) || rule.topic.placeholders.some((p) => text.includes(`{{${p}}}`));

/** The English docs line ranges each rule registers, by file. */
function registeredDocLines(src: Sources, rule: LicensingRule): Map<string, [number, number][]> {
  const out = new Map<string, [number, number][]>();
  for (const st of rule.statements) {
    if (st.surface !== 'docs') continue;
    const page = src.docs.en[st.file];
    if (!page) continue;
    const hs = headings(page);
    const i = hs.findIndex((h) => h.text === st.anchor);
    if (i < 0) continue;
    const end = i + 1 < hs.length ? hs[i + 1].line : page.split('\n').length;
    out.set(st.file, [...(out.get(st.file) ?? []), [hs[i].line, end]]);
  }
  return out;
}

/** C: every English statement of a rule's topic is registered or exempt, and the exemptions are counted. */
function checkRegistered(src: Sources, reg: Registry): Findings {
  const out: Findings = [];
  const usedExempt = new Set<string>();
  const exemptFor = (rule: string, where: string) =>
    reg.exempt.find(
      (e) => e.rule === rule && (e.where === where || where.startsWith(`${e.where}`))
    );
  const enKeys = flatten(src.catalogs.en);
  for (const rule of reg.rules) {
    const registered = new Set(
      catalogStatements(rule)
        .map((s) => concreteKey(src.catalogs.en, s.key))
        .filter((k): k is string => k !== undefined)
    );
    for (const { key, text } of enKeys) {
      if (!topicMatches(rule, text) || registered.has(key)) continue;
      const ex = exemptFor(rule.id, key);
      if (ex) {
        usedExempt.add(`${ex.rule}|${ex.where}`);
        continue;
      }
      out.push(
        `C ${rule.id} en.json ${key}: states the rule but is not registered ("${text.slice(0, 90)}")`
      );
    }
    const ranges = registeredDocLines(src, rule);
    for (const [file, content] of Object.entries(src.docs.en)) {
      const lines = content.split('\n');
      let fence = false;
      for (let i = 0; i < lines.length; i++) {
        if (/^\s*```/.test(lines[i])) fence = !fence;
        if (fence || !rule.topic.en.test(lines[i])) continue;
        if ((ranges.get(file) ?? []).some(([a, b]) => i >= a && i < b)) continue;
        const where = `docs/en/${file}: ${lines[i].trim().slice(0, 60)}`;
        const ex = exemptFor(rule.id, `docs/en/${file}`);
        if (ex) {
          usedExempt.add(`${ex.rule}|${ex.where}`);
          continue;
        }
        out.push(
          `C ${rule.id} ${where}: states the rule outside a registered section (line ${i + 1})`
        );
      }
    }
  }
  for (const surface of APP_SURFACES) {
    const en = src.app[surface]?.en;
    if (!en) continue;
    const keys = flatten(en);
    for (const rule of reg.rules) {
      const registered = new Set(
        appStatements(rule)
          .filter((s) => s.surface === surface)
          .map(appPath)
      );
      for (const { key, text } of keys) {
        const states =
          rule.topic.en.test(text) || rule.topic.app.some((p) => text.includes(`{{${p}}}`));
        if (!states || registered.has(key)) continue;
        const ex = exemptFor(rule.id, `${surface}:${key}`);
        if (ex) {
          usedExempt.add(`${ex.rule}|${ex.where}`);
          continue;
        }
        out.push(
          `C ${rule.id} ${surface} en ${key}: states the rule but is not registered ("${text.slice(0, 90)}")`
        );
      }
    }
  }
  for (const e of reg.exempt) {
    if (!e.reason.trim()) out.push(`C exemption ${e.rule} ${e.where}: no reason`);
    if (!usedExempt.has(`${e.rule}|${e.where}`)) {
      out.push(
        `C exemption ${e.rule} ${e.where}: stale, it matches nothing; remove it and lower EXEMPT_COUNT`
      );
    }
  }
  if (reg.exempt.length !== reg.exemptCount) {
    out.push(
      `C RULE_EXEMPT has ${reg.exempt.length} entries, EXEMPT_COUNT is ${reg.exemptCount}: an exemption is added or drained deliberately, with the count in the same change`
    );
  }
  return out;
}

/** D: English matches no retired claim; no locale of a rule's keys carries a retired number. */
function checkRetired(src: Sources, reg: Registry): Findings {
  const out: Findings = [];
  const enKeys = flatten(src.catalogs.en);
  for (const rule of reg.rules) {
    for (const r of rule.retired ?? []) {
      for (const { key, text } of enKeys) {
        const m = r.en.exec(text);
        if (m) out.push(`D ${rule.id} en.json ${key}: retired claim "${m[0]}" (since ${r.since})`);
      }
      for (const [file, content] of Object.entries(src.docs.en)) {
        const lines = content.split('\n');
        lines.forEach((line, i) => {
          const m = r.en.exec(line);
          if (m)
            out.push(
              `D ${rule.id} docs/en/${file}:${i + 1}: retired claim "${m[0]}" (since ${r.since})`
            );
        });
      }
      for (const surface of APP_SURFACES) {
        const en = src.app[surface]?.en;
        if (!en) continue;
        for (const { key, text } of flatten(en)) {
          const m = r.en.exec(text);
          if (m) {
            out.push(
              `D ${rule.id} ${surface} en ${key}: retired claim "${m[0]}" (since ${r.since})`
            );
          }
        }
      }
      if (r.number === undefined) continue;
      for (const st of appStatements(rule)) {
        const catalogs = src.app[st.surface];
        if (!catalogs) continue;
        for (const locale of appLocales(st.surface, st.key)) {
          const text = resolveKey(catalogs[locale] ?? {}, appPath(st)) ?? '';
          if (numberValues(stripPlaceholders(text)).includes(r.number)) {
            out.push(
              `D ${rule.id} ${st.surface} ${locale} ${st.key}: carries the retired figure ${r.number} (since ${r.since})`
            );
          }
        }
      }
      for (const st of catalogStatements(rule)) {
        for (const locale of RULE_LOCALES) {
          const text = resolveKey(src.catalogs[locale], st.key) ?? '';
          if (numberValues(stripPlaceholders(text)).includes(r.number)) {
            out.push(
              `D ${rule.id} ${locale}.json ${st.key}: carries the retired figure ${r.number} (since ${r.since})`
            );
          }
        }
      }
    }
  }
  return out;
}

/** Registry integrity: unique ids, a word for every value a check reads, keys that exist in English. */
function checkRegistryShape(src: Sources, reg: Registry): Findings {
  const out: Findings = [];
  const ids = reg.rules.map((r) => r.id);
  for (const id of new Set(ids)) {
    if (ids.filter((x) => x === id).length > 1) out.push(`R duplicate rule id ${id}`);
  }
  for (const rule of reg.rules) {
    if (!Number.isFinite(rule.value) || rule.value <= 0)
      out.push(`R ${rule.id}: value ${rule.value} is not a positive number`);
    if (rule.override && !rule.override.by.trim())
      out.push(`R ${rule.id}: an override must say who sets the other figure`);
    for (const locale of RULE_LOCALES) {
      if (!RULE_NUMBER_WORDS[locale][rule.value]) {
        out.push(`R ${rule.id}: rule-number-words.ts has no ${locale} word for ${rule.value}`);
      }
    }
    for (const st of catalogStatements(rule)) {
      if (concreteKey(src.catalogs.en, st.key) === undefined)
        out.push(`R ${rule.id}: en.json has no ${st.key}`);
    }
    for (const st of appStatements(rule)) {
      if (!st.renderedBy.trim()) out.push(`R ${rule.id} ${st.surface} ${st.key}: no renderedBy`);
      if (st.surface === 'portal' && !st.key.includes(':'))
        out.push(`R ${rule.id} portal ${st.key}: a portal key is <namespace>:<key>`);
      const en = src.app[st.surface]?.en;
      if (en && resolveKey(en, appPath(st)) === undefined)
        out.push(`R ${rule.id}: the ${st.surface} English catalog has no ${st.key}`);
    }
  }
  return out;
}

/**
 * L: a registered key's English is what its hash ledger recorded, and on the site every locale's naturalization
 * record is that hash. The hashes come from scripts/lib/crc32.ts flattenAndHash, the function that writes the ledgers.
 */
function checkLedgers(src: Sources, reg: Registry): Findings {
  const out: Findings = [];
  const wwwNow = flattenAndHash(src.catalogs.en);
  const fix = (surface: string) =>
    `retranslate the other locales, then npx tsx scripts/gen/generate-translation-hashes.ts --surface ${surface}`;
  const seen = new Set<string>();
  for (const rule of reg.rules) {
    for (const st of catalogStatements(rule)) {
      const key = concreteKey(src.catalogs.en, st.key);
      if (key === undefined || seen.has(`${rule.id}|${key}`)) continue;
      seen.add(`${rule.id}|${key}`);
      const recorded = src.ledgers.www[key];
      if (recorded !== wwwNow[key]) {
        out.push(
          `L ${rule.id} www en ${st.key}: the English hash is ${wwwNow[key]}, ${TRANSLATIONS}/${HASH_LEDGER} records ${recorded ?? 'none'}; the English changed after the locales were translated: ${fix('www')}`
        );
        continue;
      }
      for (const locale of isLegalKey(key) ? LEGAL_LOCALES : RULE_LOCALES) {
        if (locale === 'en') continue;
        const got = src.ledgers.naturalized[locale]?.[key];
        if (got !== recorded) {
          out.push(
            `L ${rule.id} www ${locale} ${st.key}: ${NATURALIZED_LEDGER} records ${got ?? 'no translation'} where the English is ${recorded}, so the ${locale} text may keep the old claim; retranslate it and restamp the key`
          );
        }
      }
    }
  }
  for (const surface of APP_SURFACES) {
    const catalogs = src.app[surface];
    if (!catalogs) continue;
    const { dir, file, ledgerSurface } = APP_SOURCES[surface];
    if (ledgerSurface === undefined) continue;
    const ledger = src.ledgers.app[surface];
    if (!ledger) {
      out.push(`L ${surface}: ${dir}/${HASH_LEDGER} is missing or unreadable`);
      continue;
    }
    const now = file
      ? flattenAndHash(catalogs.en)
      : Object.assign(
          {},
          ...Object.entries(catalogs.en).map(([ns, c]) => flattenAndHash(c as Catalog, ns))
        );
    for (const rule of reg.rules) {
      for (const st of appStatements(rule).filter((x) => x.surface === surface)) {
        const key = appPath(st);
        if (seen.has(`${rule.id}|${surface}|${key}`)) continue;
        seen.add(`${rule.id}|${surface}|${key}`);
        if (ledger[key] !== now[key]) {
          out.push(
            `L ${rule.id} ${surface} en ${st.key}: the English hash is ${now[key] ?? 'none'}, ${dir}/${HASH_LEDGER} records ${ledger[key] ?? 'none'}; the English changed after the locales were translated: ${fix(ledgerSurface)}`
          );
        }
      }
    }
  }
  return out;
}

export function runChecks(src: Sources, reg: Registry, notes: string[] = []): Findings {
  return [
    ...new Set([
      ...checkRegistryShape(src, reg),
      ...checkAppPresent(src),
      ...checkValueSources(src, notes),
      ...checkValues(src, reg),
      ...checkAppValues(src, reg),
      ...checkSurfaces(reg),
      ...checkRegistered(src, reg),
      ...checkRetired(src, reg),
      ...checkLedgers(src, reg),
    ]),
  ];
}

// ------------------------------------------------------------------ loading

function readIfPresent(rel: string): string | undefined {
  const file = path.join(REPO_ROOT, rel);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
}

export function loadSources(): Sources {
  const catalogs = {} as Record<RuleLocale, Catalog>;
  for (const locale of RULE_LOCALES) {
    catalogs[locale] = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, TRANSLATIONS, `${locale}.json`), 'utf8')
    ) as Catalog;
  }
  const registeredFiles = new Set(
    LICENSING_RULES.flatMap((r) => r.statements).flatMap((s) =>
      s.surface === 'docs' ? [s.file] : []
    )
  );
  const docs = {} as Record<RuleLocale, Record<string, string>>;
  for (const locale of RULE_LOCALES) {
    docs[locale] = {};
    const dir = path.join(REPO_ROOT, DOCS, locale);
    const files =
      locale === 'en'
        ? fs.readdirSync(dir).filter((f) => /\.mdx?$/.test(f))
        : [...registeredFiles].filter((f) => fs.existsSync(path.join(dir, f)));
    for (const f of files) docs[locale][f] = fs.readFileSync(path.join(dir, f), 'utf8');
  }
  if (Object.keys(docs.en).length < MIN_ENGLISH_DOCS) {
    throw new Error(
      `VACUOUS: ${Object.keys(docs.en).length} English docs pages read, floor ${MIN_ENGLISH_DOCS}; the read lost its corpus`
    );
  }
  const app = {} as Sources['app'];
  const appMissing: Sources['appMissing'] = {};
  const appLedgers: Sources['ledgers']['app'] = {};
  for (const surface of APP_SURFACES) {
    const loaded = loadAppSurface(surface);
    if (typeof loaded === 'string') {
      app[surface] = undefined;
      appMissing[surface] = loaded;
      continue;
    }
    app[surface] = loaded;
    const ledger = readIfPresent(`${APP_SOURCES[surface].dir}/${HASH_LEDGER}`);
    if (ledger)
      appLedgers[surface] = (JSON.parse(ledger) as { hashes: Record<string, string> }).hashes;
  }
  const readJson = <T>(rel: string): T =>
    JSON.parse(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8')) as T;
  // A submodule that is not checked out leaves an empty directory: its file is absent, not unreadable.
  return {
    catalogs,
    docs,
    renet: readIfPresent(RENET_TYPES),
    account: readIfPresent(ACCOUNT_SUBSCRIPTION),
    values: readJson<GeneratedValues>(VALUES_JSON),
    app,
    appMissing,
    ledgers: {
      www: readJson<{ hashes: Record<string, string> }>(`${TRANSLATIONS}/${HASH_LEDGER}`).hashes,
      naturalized: readJson<{ languages: Record<string, Record<string, string>> }>(
        NATURALIZED_LEDGER
      ).languages,
      app: appLedgers,
    },
  };
}

/**
 * One app surface's catalogs by locale, or why they cannot be read. A surface in a submodule that is not checked out
 * is reported, so the gate fails closed: the portal and email statements are never silently left unchecked.
 */
function loadAppSurface(surface: AppSurface): AppCatalogs | string {
  const { dir, file, submodule } = APP_SOURCES[surface];
  const enDir = path.join(REPO_ROOT, dir, 'en');
  if (!fs.existsSync(enDir) || fs.readdirSync(enDir).length === 0) {
    return submodule
      ? `${submodule} is not checked out (${dir}/en is absent), so the ${surface} statements cannot be checked; run git submodule update --init ${submodule}`
      : `${dir}/en is absent, so the ${surface} statements cannot be checked`;
  }
  const out = {} as AppCatalogs;
  for (const locale of appLocales(surface)) {
    const localeDir = path.join(REPO_ROOT, dir, locale);
    if (!fs.existsSync(localeDir)) return `${dir}/${locale} is absent`;
    if (file) {
      const f = path.join(localeDir, file);
      if (!fs.existsSync(f)) return `${dir}/${locale}/${file} is absent`;
      out[locale] = JSON.parse(fs.readFileSync(f, 'utf8')) as Catalog;
    } else {
      out[locale] = Object.fromEntries(
        fs
          .readdirSync(localeDir)
          .filter((f) => f.endsWith('.json'))
          .map((f) => [
            f.replace(/\.json$/, ''),
            JSON.parse(fs.readFileSync(path.join(localeDir, f), 'utf8')) as Catalog,
          ])
      );
    }
  }
  return out;
}

export const REGISTRY: Registry = {
  rules: LICENSING_RULES,
  exempt: RULE_EXEMPT,
  exemptCount: EXEMPT_COUNT,
};

// ------------------------------------------------------------------ controls

const clone = <T>(x: T): T => structuredClone(x);

/** Set a catalog string at a dotted key (with `#id` segments) in place. */
function setKey(root: Catalog, key: string, fn: (s: string) => string): void {
  const concrete = concreteKey(root, key);
  if (!concrete) throw new Error(`control: no ${key} to plant into`);
  const segs = concrete.split('.');
  let node: unknown = root;
  for (const seg of segs.slice(0, -1)) {
    node = Array.isArray(node) ? node[Number(seg)] : (node as Record<string, unknown>)[seg];
  }
  const last = segs[segs.length - 1];
  const holder = node as Record<string, unknown>;
  const before = holder[last] as string;
  const after = fn(before);
  if (after === before) throw new Error(`control: the plant changed nothing at ${key}`);
  holder[last] = after;
}

const TERMS_65 = 'pages.termsOfService.sections.plans.subsections.clusters.content';

interface Control {
  name: string;
  /** A substring every finding the plant must produce contains (with the plant's place). */
  expect: string;
  plant: (
    src: Sources,
    reg: { rules: LicensingRule[]; exempt: Registry['exempt'][number][]; exemptCount: number }
  ) => void;
}

const CONTROLS: Control[] = [
  {
    name: 'legal: a wrong digit in ja (七(8) for 七(7))',
    expect: `A new-machine-free-days ja.json ${TERMS_65}.2`,
    plant: (s) => setKey(s.catalogs.ja, `${TERMS_65}.2`, (t) => t.replace('七(7)', '七(8)')),
  },
  {
    name: 'legal: a wrong word in de (sechs (5) for fünf (5))',
    expect: `A machines-per-license de.json ${TERMS_65}.1`,
    plant: (s) => setKey(s.catalogs.de, `${TERMS_65}.1`, (t) => t.replace('fünf (5)', 'sechs (5)')),
  },
  {
    name: 'legal: the word beside another digit in en (five (6))',
    expect: `A machines-per-license en.json ${TERMS_65}.1`,
    plant: (s) => setKey(s.catalogs.en, `${TERMS_65}.1`, (t) => t.replace('five (5)', 'five (6)')),
  },
  {
    name: 'legal: a digit without its word in zh (一百(100) to (100))',
    expect: `A new-machines-at-once zh.json ${TERMS_65}.2`,
    plant: (s) => setKey(s.catalogs.zh, `${TERMS_65}.2`, (t) => t.replace('一百(100)', '(100)')),
  },
  {
    name: 'placeholder: a dropped {{newDays}} in ar (typed 7)',
    expect: 'A new-machine-free-days ar.json pages.pricing.machinesBand.body: lost {{newDays}}',
    plant: (s) =>
      setKey(s.catalogs.ar, 'pages.pricing.machinesBand.body', (t) =>
        t.replace('{{newDays}}', '7')
      ),
  },
  {
    name: 'placeholder: a number word beside the placeholder in de',
    expect:
      'A all-machines-wait-days de.json pages.pricing.trustSection.points.4.body: states 30 as the word',
    plant: (s) =>
      setKey(
        s.catalogs.de,
        'pages.pricing.trustSection.points.4.body',
        (t) => `${t} (dreißig Tage)`
      ),
  },
  {
    name: 'literal: a wrong figure in the fr Enterprise card (50 for 40)',
    expect: 'A enterprise-minimum fr.json pages.pricing.plans.enterprise.description',
    plant: (s) =>
      setKey(s.catalogs.fr, 'pages.pricing.plans.enterprise.description', (t) =>
        t.replace('40', '50')
      ),
  },
  {
    name: 'literal docs: a wrong digit in the ja page on machines (4 for 5)',
    expect: 'A machines-per-license docs/ja/subscription-licensing-slots.md',
    plant: (s) => {
      const page = s.docs.ja['subscription-licensing-slots.md'];
      const at = page.indexOf('\n# ');
      const digit = page.indexOf('5', at);
      if (at < 0 || digit < 0) throw new Error('control: the ja page on machines moved');
      s.docs.ja['subscription-licensing-slots.md'] =
        `${page.slice(0, digit)}4${page.slice(digit + 1)}`;
    },
  },
  {
    name: 'literal docs: a locale page that lost a heading',
    expect: 'A machines-per-license docs/de/account-management.md',
    plant: (s) => {
      s.docs.de['account-management.md'] = s.docs.de['account-management.md'].replace(
        /\n## [^\n]*\n/,
        '\n'
      );
    },
  },
  {
    name: 'C: an unregistered new English key states the slot hold',
    expect: 'C slot-hold-hours en.json pages.pricing.plantedRule',
    plant: (s) => {
      (s.catalogs.en.pages as { pricing: Record<string, unknown> }).pricing.plantedRule =
        'A machine keeps its slot for 5 hours after its last license.';
    },
  },
  {
    name: 'C: an unregistered English docs line states the monthly figure',
    expect: 'C monthly-machines-per-license docs/en/installation.md',
    plant: (s) => {
      s.docs.en['installation.md'] += '\nEach license covers 5 different machines a month.\n';
    },
  },
  {
    name: 'C: an exemption added without raising the count',
    expect: 'C RULE_EXEMPT has',
    plant: (_s, r) => {
      r.exempt.push({
        rule: 'slot-hold-hours',
        where: 'pages.pricing.table.fairUse.line',
        reason: 'duplicate',
      });
    },
  },
  {
    name: 'D: a retired phrase in English',
    expect:
      'D monthly-machines-per-license en.json pages.pricing.sizeIt.licenses.one: retired claim',
    plant: (s) =>
      setKey(
        s.catalogs.en,
        'pages.pricing.sizeIt.licenses.one',
        (t) => `${t} Use many machines over time.`
      ),
  },
  {
    name: 'D: a retired phrase in an English docs page',
    expect: 'D renewal-after-paid-plan-ends-days docs/en/license-chain.md',
    plant: (s) => {
      s.docs.en['license-chain.md'] += '\nOn an Account on the Free plan renewals stop.\n';
    },
  },
  {
    name: 'D: a retired figure in a locale of the rule (ja billing answer carries 15)',
    expect:
      'D annual-free-months ja.json pages.pricing.faq.items.#billing.answer: carries the retired figure 15',
    plant: (s) =>
      setKey(s.catalogs.ja, 'pages.pricing.faq.items.#billing.answer', (t) => `${t} 15%`),
  },
  {
    name: 'C: a new English FAQ answer states the free months off by one',
    expect: 'C annual-free-months en.json pages.pricing.faq.items.',
    plant: (s) => {
      const items = (s.catalogs.en.pages as { pricing: { faq: { items: unknown[] } } }).pricing.faq
        .items;
      items.push({
        question: 'Annual?',
        answer: 'Paid plans bill monthly or annually. Three months are free.',
      });
    },
  },
  {
    name: 'A: the billing answer drops {{freeMonths}} for a typed figure',
    expect:
      'A annual-free-months en.json pages.pricing.faq.items.#billing.answer: lost {{freeMonths}}',
    plant: (s) =>
      setKey(s.catalogs.en, 'pages.pricing.faq.items.#billing.answer', (t) =>
        t.replace('{{freeMonths}}', '2')
      ),
  },
  {
    name: 'D: the retired monthly markup in an English FAQ answer',
    expect: 'D annual-free-months en.json pages.pricing.faq.items.',
    plant: (s) =>
      setKey(
        s.catalogs.en,
        'pages.pricing.faq.items.#billing.answer',
        (t) => `${t} Monthly billing costs 15% more than annual.`
      ),
  },
  {
    name: 'D: the old one-machine-per-plan phrasing in an English docs page',
    expect: 'D slot-hold-hours docs/en/account-management.md',
    plant: (s) => {
      s.docs.en['account-management.md'] += '\nPaid plans each include one machine.\n';
    },
  },
  {
    name: 'B: a rule that loses its docs statements and gives no reason',
    expect: 'B copy-license-days: no docs statement',
    plant: (_s, r) => {
      const i = r.rules.findIndex((x) => x.id === 'copy-license-days');
      r.rules[i] = {
        ...r.rules[i],
        statements: r.rules[i].statements.filter((st) => st.surface !== 'docs'),
      };
    },
  },
  {
    name: 'V: renet changes the free grace (48 hours) and the JSON is not regenerated',
    expect: `V ${VALUES_JSON}: renet`,
    plant: (s) => {
      s.renet =
        'const MachineIDGracePeriod = 40 * 24 * time.Hour\nconst FreeMachineIDGracePeriod = 48 * time.Hour\n';
    },
  },
  {
    name: 'V: the account renews a copy after 6 days and the JSON is not regenerated',
    expect: `V ${VALUES_JSON}: the account server says`,
    plant: (s) => {
      s.account = [
        'const forkHardExpiryMs = Math.min(subscriptionExpiryMs ?? nowMs + 9 * day, nowMs + 9 * day);',
        "nowMs + (kind === 'grand' ? 30 : 6) * day",
      ].join('\n');
    },
  },
  {
    name: 'V: a copy may renew only on the day it ends',
    expect: `V ${ACCOUNT_SUBSCRIPTION}: computeRepoLicenseWindows no longer has the shape`,
    plant: (s) => {
      s.account = [
        'const forkHardExpiryMs = Math.min(subscriptionExpiryMs ?? nowMs + 7 * day, nowMs + 7 * day);',
        "nowMs + (kind === 'grand' ? 30 : 7) * day",
      ].join('\n');
    },
  },
  {
    name: 'placeholder: a locale types 40 for {{graceDays}} in the hardware answer (de)',
    expect:
      'A machine-id-grace-days de.json pages.pricing.faq.items.#hardware.answer: lost {{graceDays}}',
    plant: (s) =>
      setKey(s.catalogs.de, 'pages.pricing.faq.items.#hardware.answer', (t) =>
        t.replace('{{graceDays}}', '40')
      ),
  },
  {
    name: 'placeholder: a locale types 72 beside {{freeGraceHours}} in the hardware answer (fr)',
    expect:
      'A machine-id-grace-hours-never-paid-free fr.json pages.pricing.faq.items.#hardware.answer: states 72 as a digit',
    plant: (s) =>
      setKey(s.catalogs.fr, 'pages.pricing.faq.items.#hardware.answer', (t) => `${t} (72 h)`),
  },
  {
    name: 'literal docs: the ru Moving a VM section states 48 for the never-paid 72 hours',
    expect: 'A machine-id-grace-hours-never-paid-free docs/ru/subscription-licensing-operations.md',
    plant: (s) => {
      const page = s.docs.ru['subscription-licensing-operations.md'];
      s.docs.ru['subscription-licensing-operations.md'] = page.replace('72 часа', '48 часов');
      if (s.docs.ru['subscription-licensing-operations.md'] === page) {
        throw new Error('control: ru Moving a VM section moved');
      }
    },
  },
];

/** An app catalog of a surface the real sources hold (a control on an absent surface cannot plant). */
function appCatalog(s: Sources, surface: AppSurface, locale: RuleLocale): Catalog {
  const c = s.app[surface]?.[locale];
  if (!c) throw new Error(`control: the ${surface} surface is not loaded`);
  return c;
}

/** Add a string at a new dotted path of a catalog. */
function addKey(root: Catalog, dotted: string, text: string): void {
  const segs = dotted.split('.');
  let node = root as Record<string, unknown>;
  for (const seg of segs.slice(0, -1)) {
    node[seg] ??= {};
    node = node[seg] as Record<string, unknown>;
  }
  node[segs[segs.length - 1]] = text;
}

/** The CLI, portal and email controls (step 4 surfaces, the D figure on them, and the L ledgers). */
const APP_CONTROLS: Control[] = [
  {
    name: 'cli placeholder: the removal note types 7 for {{days}}',
    expect: 'A removed-machine-return-days cli en commands.machine.remove.placeNote: lost {{days}}',
    plant: (s) =>
      setKey(appCatalog(s, 'cli', 'en'), 'commands.machine.remove.placeNote', (t) =>
        t.replace('{{days}}', '7')
      ),
  },
  {
    name: 'cli placeholder: the removal note states 24 beside {{hours}}',
    expect:
      'A removed-machine-undo-hours cli en commands.machine.remove.placeNote: states 24 as a digit',
    plant: (s) =>
      setKey(appCatalog(s, 'cli', 'en'), 'commands.machine.remove.placeNote', (t) => `${t} (24)`),
  },
  {
    name: 'portal placeholder: ja types 7 for {{days}} in the note on new machines',
    expect: 'A new-machine-free-days portal ja machines:planNote: lost {{days}}',
    plant: (s) =>
      setKey(appCatalog(s, 'portal', 'ja'), 'machines.planNote', (t) => t.replace('{{days}}', '7')),
  },
  {
    name: 'email placeholder: ar states 7 beside {{freeDays}} in the mail before a machine counts',
    expect: 'A new-machine-free-days email ar machines.willCount.body: states 7 as a digit',
    plant: (s) =>
      setKey(appCatalog(s, 'email', 'ar'), 'machines.willCount.body', (t) => `${t} (7)`),
  },
  {
    name: 'portal placeholder: de types 7 for {{days}} in the note on new machines',
    expect: 'A new-machine-free-days portal de machines:planNote: lost {{days}}',
    plant: (s) =>
      setKey(appCatalog(s, 'portal', 'de'), 'machines.planNote', (t) => t.replace('{{days}}', '7')),
  },
  {
    name: 'portal placeholder: fr spells the free days out (sept jours) beside {{days}}',
    expect:
      'A new-machine-free-days portal fr dashboard:inventory.slotsDetail: states 7 as the word',
    plant: (s) =>
      setKey(
        appCatalog(s, 'portal', 'fr'),
        'dashboard.inventory.slotsDetail',
        (t) => `${t} (sept jours)`
      ),
  },
  {
    name: 'portal prose: tr states the 30 days in the over-plan line',
    expect: 'A all-machines-wait-days portal tr machines:overPlanFrom: states 30',
    plant: (s) =>
      setKey(appCatalog(s, 'portal', 'tr'), 'machines.overPlanFrom', (t) => `${t} (30)`),
  },
  {
    name: 'email placeholder: ru types 7 for {{freeDays}} in the mail before a machine counts',
    expect: 'A new-machine-free-days email ru machines.willCount.body: lost {{freeDays}}',
    plant: (s) =>
      setKey(appCatalog(s, 'email', 'ru'), 'machines.willCount.body', (t) =>
        t.replace('{{freeDays}}', '7')
      ),
  },
  {
    name: 'C cli: an unregistered English CLI key states the slot hold',
    expect: 'C slot-hold-hours cli en warnings.plantedSlotHold',
    plant: (s) =>
      addKey(
        appCatalog(s, 'cli', 'en'),
        'warnings.plantedSlotHold',
        'A slot frees up 5 hours after its last license activity.'
      ),
  },
  {
    name: 'C email: an unregistered English email key states the soft landing',
    expect: 'C renewal-after-paid-plan-ends-days email en planted.softLanding',
    plant: (s) =>
      addKey(
        appCatalog(s, 'email', 'en'),
        'planted.softLanding',
        'Your 30-day soft landing starts.'
      ),
  },
  {
    name: 'C portal: an unregistered English portal key fills {{perSlot}}',
    expect: 'C monthly-machines-per-slot-no-charge portal en usage.plantedPerSlot',
    plant: (s) =>
      addKey(
        appCatalog(s, 'portal', 'en'),
        'usage.plantedPerSlot',
        '{{perSlot}} different machines a month on this plan.'
      ),
  },
  {
    name: 'D portal: the deleted "unlimited distinct machines" claim comes back in English',
    expect:
      'D monthly-machines-per-license portal en common.machineSlotsBannerUnlimited: retired claim',
    plant: (s) =>
      addKey(
        appCatalog(s, 'portal', 'en'),
        'common.machineSlotsBannerUnlimited',
        'The number of distinct machines you can manage is unlimited.'
      ),
  },
  {
    name: 'D portal: ko carries the retired 15 in the yearly switch button',
    expect:
      'D annual-free-months portal ko billing:annualSwitchButton: carries the retired figure 15',
    plant: (s) =>
      setKey(appCatalog(s, 'portal', 'ko'), 'billing.annualSwitchButton', (t) => `${t} 15%`),
  },
  {
    name: 'S: private/account not checked out fails the portal surface (fail closed)',
    expect: 'S portal: private/account is not checked out',
    plant: (s) => {
      s.app.portal = undefined;
      s.appMissing.portal =
        'private/account is not checked out (private/account/web/src/i18n/locales/en is absent)';
    },
  },
  {
    name: 'S: private/account not checked out fails the email surface (fail closed)',
    expect: 'S email: private/account is not checked out',
    plant: (s) => {
      s.app.email = undefined;
      s.appMissing.email =
        'private/account is not checked out (private/account/src/i18n/locales/en is absent)';
    },
  },
  {
    name: 'L www: the English of a registered key changes and the hash ledger is not rewritten',
    expect: 'L machines-per-license www en pages.pricing.sizeIt.licenses.one: the English hash is',
    plant: (s) =>
      setKey(s.catalogs.en, 'pages.pricing.sizeIt.licenses.one', (t) => `${t} Corrected.`),
  },
  {
    name: 'L www: ja keeps a translation naturalized against the old English of Terms 6.5',
    expect: `L new-machine-free-days www ja ${TERMS_65}.2: `,
    plant: (s) => {
      s.ledgers.naturalized.ja = { ...s.ledgers.naturalized.ja, [`${TERMS_65}.2`]: '00000000' };
    },
  },
  {
    name: 'L www: et has no naturalization record for the billing answer',
    expect: 'L annual-free-months www et pages.pricing.faq.items.#billing.answer: ',
    plant: (s) => {
      const key = concreteKey(s.catalogs.en, 'pages.pricing.faq.items.#billing.answer');
      if (!key) throw new Error('control: no billing answer');
      const et = { ...s.ledgers.naturalized.et };
      delete et[key];
      s.ledgers.naturalized.et = et;
    },
  },
  {
    name: 'L portal: the English note on new machines changes and the manifest is not regenerated',
    expect: 'L new-machine-free-days portal en machines:planNote: the English hash is',
    plant: (s) =>
      setKey(appCatalog(s, 'portal', 'en'), 'machines.planNote', (t) => `${t} Corrected.`),
  },
  {
    name: 'L email: the account-emails manifest lost the mail before a machine counts',
    expect: 'L new-machine-free-days email en machines.willCount.body: ',
    plant: (s) => {
      const ledger = { ...s.ledgers.app.email };
      delete ledger['machines.willCount.body'];
      s.ledgers.app.email = ledger;
    },
  },
];

/** Each control plants into a fresh copy and must produce a finding the real sources do not. */
export function controlCases(real: Sources): ControlCase[] {
  const baseline = new Set(runChecks(real, REGISTRY));
  const cases: ControlCase[] = [];
  for (const c of [...CONTROLS, ...APP_CONTROLS]) {
    const src = clone(real);
    const reg = {
      rules: [...REGISTRY.rules],
      exempt: [...REGISTRY.exempt],
      exemptCount: REGISTRY.exemptCount,
    };
    let detail: string | undefined;
    let ok = false;
    try {
      c.plant(src, reg);
      const fresh = runChecks(src, reg).filter((f) => !baseline.has(f));
      ok = fresh.some((f) => f.includes(c.expect));
      if (!ok)
        detail = `no new finding containing "${c.expect}"; new: ${JSON.stringify(fresh.slice(0, 3))}`;
    } catch (e) {
      detail = `the plant threw: ${(e as Error).message}`;
    }
    cases.push({ name: `control fires: ${c.name}`, ok, detail });
  }
  return cases;
}

/** Helper cases in both directions: what must pass and what must fail. */
export function helperCases(): ControlCase[] {
  const { cases, check } = controlRecorder();
  check(
    'legal en "five (5) hours" passes',
    legalProblem('en', 'after five (5) hours', 5, false) === undefined
  );
  check('legal ja "五(5)時間" passes', legalProblem('ja', '五(5)時間後', 5, false) === undefined);
  check(
    'legal tr "beş (5)" passes',
    legalProblem('tr', 'olaydan beş (5) saat', 5, false) === undefined
  );
  check(
    'legal ru "пятью (5)" passes',
    legalProblem('ru', 'чем пятью (5) разными', 5, false) === undefined
  );
  check(
    'legal ar "الثلاثين (30)" passes',
    legalProblem('ar', 'خلال الثلاثين (30) يومًا', 30, false) === undefined
  );
  check(
    'legal ar Arabic-Indic "خمس (٥)" passes',
    legalProblem('ar', 'بعد خمس (٥) ساعات', 5, false) === undefined
  );
  check(
    'legal en "six (5)" fails',
    legalProblem('en', 'after six (5) hours', 5, false) !== undefined
  );
  check(
    'legal en "five (6)" fails',
    legalProblem('en', 'after five (6) hours', 5, false) !== undefined
  );
  check(
    'legal en "5 hours" (no word) fails',
    legalProblem('en', 'after 5 hours', 5, false) !== undefined
  );
  check(
    'legal ja digits-only "40" passes when exempted',
    legalProblem('ja', '（記載がない場合は40）', 40, true) === undefined
  );
  check(
    'legal ko "다섯(5)" passes',
    legalProblem('ko', '사건으로부터 다섯(5)시간', 5, false) === undefined
  );
  check(
    'legal de "fünfzig (5)" fails (a longer word)',
    legalProblem('de', 'nach fünfzig (5) Stunden', 5, false) !== undefined
  );
  check(
    'placeholder keeps {{hours}} and no 5: passes',
    placeholderProblem('en', 'for {{hours}} hours after', 'hours', 5) === undefined
  );
  check(
    'placeholder with a typed 5 fails',
    placeholderProblem('en', 'for {{hours}} hours, 5 more', 'hours', 5) !== undefined
  );
  check(
    'placeholder with "five" fails in en',
    placeholderProblem('en', '{{hours}} or five hours', 'hours', 5) !== undefined
  );
  check(
    'placeholder word scan skips ko syllables ("모두")',
    placeholderProblem('ko', '모두 {{perSlot}}대', 'perSlot', 2) === undefined
  );
  check(
    'placeholder missing fails',
    placeholderProblem('fr', 'pendant 5 heures', 'hours', 5) !== undefined
  );
  check(
    'countedAmong counts an Arabic number word with its article',
    JSON.stringify(countedAmong('خلال الأيام الثلاثين التي تلي', [30], 'ar')) === '[30]'
  );
  check(
    'placeholder allows a registered incidental digit, not a second one',
    placeholderProblem('en', '{{perLicense}} a month; 1 to 5 licenses', 'perLicense', 5, 1) ===
      undefined &&
      placeholderProblem('en', '{{perLicense}}, 5 a month; 1 to 5 licenses', 'perLicense', 5, 1) !==
        undefined
  );
  check(
    'countedAmong counts only expected values',
    JSON.stringify(countedAmong('5 of 12, 5 and 40', [5, 40])) === '[5,5,40]'
  );
  check(
    'docsProse drops dates, code and gen-docs regions',
    !/2026|99/.test(
      docsProse('a 2026-12-18 b `99` <!-- >>> gen-docs: x -->99<!-- <<< gen-docs -->')
    )
  );
  check(
    "docsProse drops a locale's plan-limit table, its literal rows too, and keeps other tables",
    docsProse('a\n| Free | 3 |\n| Pro | {{limit:PRO.x}} |\nb\n| Hold | 5 |\n') ===
      'a\nb\n| Hold | 5 |\n'
  );
  check(
    'goHours reads N * 24 * time.Hour',
    goHours('const MachineIDGracePeriod = 40 * 24 * time.Hour', 'MachineIDGracePeriod') === 960
  );
  check(
    'goHours reads N * time.Hour',
    goHours('const FreeMachineIDGracePeriod = 72 * time.Hour', 'FreeMachineIDGracePeriod') === 72
  );
  check(
    'resolveKey picks an item by #id',
    resolveKey(
      {
        a: {
          items: [
            { id: 'x', v: '1' },
            { id: 'y', v: '2' },
          ],
        },
      },
      'a.items.#y.v'
    ) === '2'
  );
  check(
    'an Order Form override clause beside the value is not another figure (placeholder, legal, literal)',
    placeholderProblem(
      'en',
      '{{perSlot}} per machine slot, unless an Order Form states otherwise',
      'perSlot',
      3
    ) === undefined &&
      legalProblem(
        'en',
        'three (3) per Machine slot, unless the Order Form states otherwise',
        3,
        false
      ) === undefined &&
      JSON.stringify(countedAmong('3 per slot, or the number the Order Form states', [3])) === '[3]'
  );
  check(
    'the per-slot rule carries its Order Form override, and the clause matches it',
    LICENSING_RULES.find((r) => r.id === 'monthly-machines-per-slot-no-charge')?.override?.en.test(
      '3 per slot, unless an Order Form states otherwise'
    ) === true
  );
  check(
    'legal "three (3)" passes in de and ru, "drei (2)" fails',
    legalProblem('de', 'drei (3) verschiedene', 3, false) === undefined &&
      legalProblem('ru', 'трёх (3) разных', 3, false) === undefined &&
      legalProblem('de', 'drei (2) verschiedene', 2, false) !== undefined
  );
  check(
    'appPath turns a portal namespace key into its dotted path',
    appPath({ surface: 'portal', key: 'machines:planNote' }) === 'machines.planNote' &&
      appPath({ surface: 'cli', key: 'errors.a.b' }) === 'errors.a.b'
  );
  check(
    'prose passes words, fails a digit or a number word',
    proseProblem('en', 'how many different machines a month', 5) === undefined &&
      proseProblem('en', 'up to 5 machines', 5) !== undefined &&
      proseProblem('de', 'bis zu fünf Maschinen', 5) !== undefined
  );
  check(
    'sectionAt stops at the next heading',
    sectionAt('# A\none\n## B\ntwo\n', 0) === '# A\none'
  );
  return cases;
}

// ------------------------------------------------------------------ main

function writeValues(src: Sources): number {
  if (src.renet === undefined || src.account === undefined) {
    console.error(
      `${RED}✗${NC} --write-values needs both submodules checked out (${RENET_TYPES}, ${ACCOUNT_SUBSCRIPTION})`
    );
    return 1;
  }
  const grace = goHours(src.renet, 'MachineIDGracePeriod');
  const free = goHours(src.renet, 'FreeMachineIDGracePeriod');
  const w = accountWindows(src.account);
  if (grace === undefined || free === undefined || !w) {
    console.error(
      `${RED}✗${NC} a source no longer has the shape the generator reads; update goHours()/accountWindows()`
    );
    return 1;
  }
  const out = {
    $comment: (src.values as unknown as { $comment: string }).$comment,
    renet: { source: RENET_TYPES, machineIdGraceHours: grace, freeMachineIdGraceHours: free },
    account: { source: ACCOUNT_SUBSCRIPTION, ...w },
  };
  // tree-write: mode --write-values regenerates the values JSON, never a gate run
  fs.writeFileSync(path.join(REPO_ROOT, VALUES_JSON), `${JSON.stringify(out, null, 2)}\n`);
  console.log(`wrote ${VALUES_JSON}`);
  return 0;
}

function main(argv: string[]): number {
  const src = loadSources();
  if (argv.includes('--write-values')) return writeValues(src);
  requireControls('rule-registry helper cases and controls', () => [
    ...helperCases(),
    ...controlCases(src),
  ]);
  if (argv.includes('--selftest')) return 0;
  const statements = REGISTRY.rules.reduce((n, r) => n + r.statements.length, 0);
  if (statements < MIN_STATEMENTS) {
    console.error(
      `${RED}✗${NC} VACUOUS: ${statements} registered statements, floor ${MIN_STATEMENTS}`
    );
    return 1;
  }
  const notes: string[] = [];
  const findings = runChecks(src, REGISTRY, notes);
  for (const n of [...new Set(notes)]) console.log(`${YELLOW}note${NC} ${n}`);
  const appCount = REGISTRY.rules.reduce((n, r) => n + appStatements(r).length, 0);
  if (appCount < MIN_APP_STATEMENTS) {
    console.error(
      `${RED}✗${NC} VACUOUS: ${appCount} CLI, portal and email statements, floor ${MIN_APP_STATEMENTS}`
    );
    return 1;
  }
  const summary = `${REGISTRY.rules.length} rules, ${statements} statements (${appCount} CLI, portal and email), ${RULE_LOCALES.length} locales, ${Object.keys(src.docs.en).length} English docs pages, ${REGISTRY.exempt.length} exemptions`;
  if (findings.length === 0) {
    console.log(`${GREEN}✓${NC} every licensing rule statement agrees with its value (${summary})`);
    return 0;
  }
  return reportFindings({
    header: `\n${RED}✗${NC} ${findings.length} finding(s):\n`,
    items: findings,
    limit: Infinity,
    indent: '  ',
    remedy: [
      `\n${summary}`,
      'Correct the statement (a placeholder key through a fragment and retranslation; a Terms or ESL clause with the word and digit; a docs section with the registered figures), or register the new statement in packages/shared/src/subscription/rule-registry.ts. Never type a value into the registry.',
    ],
  });
}

if (isEntryPoint(import.meta.filename)) process.exit(main(process.argv.slice(2)));
