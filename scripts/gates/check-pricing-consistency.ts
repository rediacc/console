#!/usr/bin/env tsx
/**
 * check-pricing-consistency — blocking gate tying packages/www's displayed
 * plan-limit numbers to packages/shared's canonical PLAN_LIMITS and PLAN_LIMIT_TABLE.
 *
 * Before this script existed, nothing caught drift between the canonical
 * subscription constants and the marketing site's copy — the numbers were
 * hand-copied into three places inside en.json plus two documentation pages,
 * and they silently disagreed with each other and with the canonical source.
 *
 * Scope: this only checks the ENGLISH source (en.json + docs/en/*.md). The 12
 * translated locale files carry the same digits embedded in translated prose,
 * which can't be generically parsed across 12 languages. Coverage for those
 * relies on the existing i18n staleness gate (check-i18n-naturalization)
 * forcing a re-naturalization pass whenever the English source changes — that
 * is a process control, not a numeric one.
 *
 * PLAN-pricing-plan-model.md Design 5 adds four rules on top of the limit checks:
 * prices (docs table and the pricing page copy) against PLAN_PRICING, the user /
 * repository / CPU / hosted-R2 dimensions against PLAN_CAPS, PLAN_LIMITS and
 * FREE_PROFESSIONAL_LIMITS, floating-licence ranges against PLAN_FLOATING_LICENCES,
 * and every locale's technicalSummary.values against PLAN_LIMITS. The free Professional user count
 * the English pricing copy types (operator decision 2026-12-17: 2 users, 10 for education and
 * open-source projects) is held to freeProfessionalUserCap, and the machines it covers to FREE_PROFESSIONAL_MACHINES. An Enterprise figure a quote may raise
 * (ENTERPRISE_QUOTE_RAISABLE, operator decision 2026-12-17) reads `"Set in your quote (default N)"` with N its PLAN_LIMITS
 * value, and Enterprise repositories read "No limit" (the account server enforces no cap). The hero's "from" price and
 * every paid column's yearly price are {{price}} placeholders. The rule prose this gate used to judge, the annual saving
 * (`"2 months free"`) and the old one-machine phrasings, is registered in
 * packages/shared/src/subscription/rule-registry.ts and held by check-rule-registry in every language. Every run first
 * proves each rule can fail: the planted controls below mutate an in-memory copy of
 * the sources and each must produce a finding, or the gate itself fails.
 *
 * SERVICES (operator decision 2026-12-23): the price list, private/account/src/pricing/catalog.default.ts, is the one
 * source of what Enterprise includes and what is an option. Every language states the included support's reply target
 * and the free training seats as the list has them, and English never promises a paid service as included.
 *
 * ENTERPRISE LIST PRICE (2026-12-23): the price per license stands wherever a price or its place is shown, in every
 * language, on the page, in its structured data and in the quote's PDF; no text sends the reader to ask for a price.
 *
 * Fix a failure: update packages/shared/src/subscription/constants.ts (if the
 * canonical value should change) or the www content (if it drifted from the
 * canonical value) so both sides agree again.
 *
 * ---- gate ----
 * step: Pricing consistency
 * needs: node
 * lane: quality-content
 * ---- end gate ----
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type PlanCode, planDisplayName } from '@rediacc/shared/subscription';
// The PM1 dimensions are not re-exported by the subscription index (packages/shared/src/subscription/index.ts, outside PM4's Owns, reported to the lead), so they come from the constants module directly.
import {
  FREE_PROFESSIONAL_LIMITS,
  FREE_PROFESSIONAL_MACHINES,
  FREE_PROFESSIONAL_SPECIAL_USER_CAP,
  isEnterpriseQuoteRaisable,
  LARGE_MACHINE_PASS,
  PLAN_CAPS,
  PLAN_LIMITS,
  PLAN_ORDER,
  PLAN_PRICING,
} from '@rediacc/shared/subscription/constants';
import { PLAN_LIMIT_TABLE } from '@rediacc/shared/subscription/plan-limit-table';

import { ENTERPRISE_PRICE_ON_REQUEST_FROM as PAGE_ON_REQUEST_FROM } from '../../packages/www/src/components/pricing/quote-reasons.js';
import { CATALOG } from '../../private/account/src/pricing/catalog.default.js';
import { ENTERPRISE_PRICE_ON_REQUEST_FROM as PDF_ON_REQUEST_FROM } from '../../private/account/src/pricing/quote-text.js';
import { machinesCell, setupsCell } from '../lib/plan-limit-cells.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(__dirname, '..', '..');
const WWW_TRANSLATIONS_DIR = path.join(REPO_ROOT, 'packages/www/src/i18n/translations');
const WWW_DOCS_DIR = path.join(REPO_ROOT, 'packages/www/src/content/docs');
const WWW_DOCS_EN_DIR = path.join(WWW_DOCS_DIR, 'en');

const PLAN_ID_BY_CODE: Record<string, string> = {
  COMMUNITY: 'community',
  PROFESSIONAL: 'professional',
  BUSINESS: 'business',
  ENTERPRISE: 'enterprise',
};

// Paid tiers display their monthly cap with a "+" suffix (room to grow /
// contact for more); Community is a fixed free-tier cap, no suffix.
const PAID_PLAN_CODES = PLAN_ORDER.filter((code) => code !== 'COMMUNITY');

// FREE is a plan code but not a priced card: it has no technicalSummary column and no row in either docs table, so a loop over PLAN_ORDER would report its absence as drift. Its limits are judged where they are defined, in packages/shared; this gate ties the DISPLAYED numbers of the priced plans to them.
const PRICED_PLAN_CODES = PLAN_ORDER.filter((code) => code !== 'FREE');

/** The slice of a translation catalog this gate reads. */
interface TechnicalSummaryCell {
  jobsPerMonth?: string;
  repoSize?: string;
  floatingLicenses?: string;
  usersTeams?: string;
  repositories?: string;
}
interface PricingCopy {
  technicalSummary?: {
    metrics?: { key: string; label: string; tooltip?: string }[];
    values?: Record<string, TechnicalSummaryCell>;
  };
  [section: string]: unknown;
}
interface Catalog {
  pages?: { pricing?: PricingCopy; refundPolicy?: unknown };
}

/** The pricing copy of a catalog, for the planted controls that mutate it. */
function pricingCopy(catalog: Catalog): PricingCopy & {
  technicalSummary: {
    metrics: { tooltip?: string }[];
    values: Record<string, TechnicalSummaryCell>;
  };
} {
  const ts = catalog.pages?.pricing?.technicalSummary;
  if (!catalog.pages?.pricing || !ts?.metrics || !ts.values) {
    throw new Error('catalog has no pages.pricing.technicalSummary to plant into');
  }
  return catalog.pages.pricing as ReturnType<typeof pricingCopy>;
}

/** The pricing FAQ items of a catalog, for the planted controls that add one. */
function faqItems(catalog: Catalog): { answer: string }[] {
  const copy = pricingCopy(catalog) as { faq?: { items?: { answer: string }[] } };
  if (!copy.faq?.items) throw new Error('catalog has no pages.pricing.faq.items to plant into');
  return copy.faq.items;
}

/** Every file the gate reads, loaded once so the planted controls can mutate a copy. */
interface Sources {
  /** Parsed en.json. */
  en: Catalog;
  /** Parsed locale catalogs by file name, English excluded. */
  locales: Record<string, Catalog>;
  /** English docs by file name. */
  docs: Record<string, string>;
  /** Locale docs pages, keyed `<locale>/<file name>`. */
  localeDocs: Record<string, string>;
  /** The price list's services (private/account catalog.default.ts). */
  services: typeof CATALOG.services;
  /** The files that name Enterprise's price, by the name used in a finding. */
  code: Record<keyof typeof ENTERPRISE_PRICE_PLACES, string>;
  /** From how many licenses the page and the quote's PDF name no Enterprise total. */
  onRequestFrom: { page: number; pdf: number };
}

type Findings = string[];

/** Anti-vacuity floor: the first 13 languages have a catalog each and later ones only add to it, so a directory read that finds fewer lost its corpus. */
const MIN_CATALOGS = 13;

/** Anti-vacuity floor: the first 12 translated locales carry both pages. */
const MIN_LOCALE_DOCS = 24;

function loadSources(): Sources {
  const locales: Record<string, Catalog> = {};
  let en: Catalog | undefined;
  for (const name of fs
    .readdirSync(WWW_TRANSLATIONS_DIR)
    .filter((f) => /^[a-z]{2}(?:-[A-Z][a-z]{3})?\.json$/.test(f))) {
    const parsed = JSON.parse(fs.readFileSync(path.join(WWW_TRANSLATIONS_DIR, name), 'utf8'));
    if (name === 'en.json') en = parsed;
    else locales[name] = parsed;
  }
  const found = Object.keys(locales).length + (en ? 1 : 0);
  if (found < MIN_CATALOGS) {
    throw new Error(
      `VACUOUS: ${found} translation catalog(s) in ${WWW_TRANSLATIONS_DIR}, floor ${MIN_CATALOGS}; the read lost its corpus`
    );
  }
  const docs: Record<string, string> = {};
  const localeDocs: Record<string, string> = {};
  const PAGES = ['subscription-licensing.md', 'account-management.md'];
  for (const name of PAGES) {
    docs[name] = fs.readFileSync(path.join(WWW_DOCS_EN_DIR, name), 'utf8');
  }
  for (const loc of Object.keys(locales).map((n) => n.replace(/\.json$/, ''))) {
    for (const name of PAGES) {
      const file = path.join(WWW_DOCS_DIR, loc, name);
      if (fs.existsSync(file)) localeDocs[`${loc}/${name}`] = fs.readFileSync(file, 'utf8');
    }
  }
  if (Object.keys(localeDocs).length < MIN_LOCALE_DOCS) {
    throw new Error(
      `VACUOUS: ${Object.keys(localeDocs).length} locale docs page(s) read, floor ${MIN_LOCALE_DOCS}; the read lost its corpus`
    );
  }
  if (!en) throw new Error('en.json not found');
  return {
    en,
    locales,
    docs,
    localeDocs,
    services: structuredClone(CATALOG.services),
    code: Object.fromEntries(
      Object.entries(ENTERPRISE_PRICE_PLACES).map(([name, { file }]) => [
        name,
        fs.readFileSync(path.join(REPO_ROOT, file), 'utf8'),
      ])
    ) as Sources['code'],
    onRequestFrom: { page: PAGE_ON_REQUEST_FROM, pdf: PDF_ON_REQUEST_FROM },
  };
}

/** "2,000+" -> 2000; "10" -> 10; strips thousands separators and a trailing "+". */
function parseCount(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').replace(/\+$/, '').trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function hasPlusSuffix(raw: string): boolean {
  return raw.trim().endsWith('+');
}

/** The floating-licence cell the pricing page carries for a plan: its range, "Custom" where the plan is quoted. */
function licenceCell(code: PlanCode): string {
  const { min, max } = PLAN_LIMIT_TABLE[code].floatingLicences;
  if (max === null) return 'Custom';
  return min === max ? String(min) : `${min} to ${max}`;
}

/**
 * The floating-licence cell is the plan's range from PLAN_LIMIT_TABLE (one machine per licence), never a bare
 * count; ENTERPRISE is sold through partners with negotiated terms, so it displays "Custom".
 */
function machinesDisplayMatches(code: PlanCode, raw: string): boolean {
  return raw.trim() === licenceCell(code);
}

function isUnlimitedText(raw: string): boolean {
  return /^(unlimited|no limit|per quote|custom)$/i.test(raw.trim());
}

/** "No limit", exactly: a cap the account server does not enforce (Enterprise repositories), never "Per quote". */
function isNoLimitText(raw: string): boolean {
  return /^no limit$/i.test(raw.trim());
}

/**
 * The value of an Enterprise default a quote may raise, as the pricing page writes it: the number in the brackets, which is
 * for each license where the words say so, and a size in GB (1 TB is 1024). Null when the cell is not in that form.
 */
function quoteDefaultValue(raw: string): number | null {
  const m =
    /^Set in your quote \(default (\d[\d,]*(?:\.\d+)?)\s*(GB|TB)?(?: per license)?\)$/i.exec(
      raw.trim()
    );
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  return m[2]?.toUpperCase() === 'TB' ? n * 1024 : n;
}

/** A displayed cap cell against a PLAN_CAPS value: null is "Unlimited" / "Per quote", a number is that number. */
function capCellMatches(cap: number | null, raw: string): boolean {
  if (cap === null) return isUnlimitedText(raw);
  return parseCount(raw.replace(/\s*per licen[cs]e\s*$/i, '')) === cap;
}

function checkEnJson(src: Sources): Findings {
  const out: Findings = [];
  const fail = (m: string) => out.push(m);
  const pricing = src.en.pages?.pricing;
  if (!pricing) {
    fail('en.json: pages.pricing not found');
    return out;
  }

  // 1. technicalSummary.values[plan].jobsPerMonth / floatingLicenses
  const tsValues = pricing.technicalSummary?.values ?? {};
  for (const code of PRICED_PLAN_CODES) {
    const planId = PLAN_ID_BY_CODE[code];
    const entry = tsValues[planId];
    if (!entry) {
      fail(`en.json technicalSummary.values.${planId} missing`);
      continue;
    }
    const canonicalIssuances = PLAN_LIMITS[code].maxRepoLicenseIssuancesPerMonth;
    // An Enterprise figure a quote may raise names its default in the quote form, and its default must be the constant.
    if (isEnterpriseQuoteRaisable(code, 'maxRepoLicenseIssuancesPerMonth')) {
      const shown = quoteDefaultValue(entry.jobsPerMonth ?? '');
      if (shown !== canonicalIssuances) {
        fail(
          `en.json technicalSummary.values.${planId}.jobsPerMonth = "${entry.jobsPerMonth}" is not ` +
            `"Set in your quote (default N)" with N = PLAN_LIMITS.${code}.maxRepoLicenseIssuancesPerMonth = ${canonicalIssuances}`
        );
      }
    }
    if (isEnterpriseQuoteRaisable(code, 'maxRepositorySizeGb')) {
      const shown = quoteDefaultValue(String(entry.repoSize ?? ''));
      if (shown !== PLAN_LIMITS[code].maxRepositorySizeGb) {
        fail(
          `en.json technicalSummary.values.${planId}.repoSize = "${entry.repoSize}" is not ` +
            `"Set in your quote (default N)" with N = PLAN_LIMITS.${code}.maxRepositorySizeGb = ${PLAN_LIMITS[code].maxRepositorySizeGb} GB`
        );
      }
    }
    const jobsPerMonth = isEnterpriseQuoteRaisable(code, 'maxRepoLicenseIssuancesPerMonth')
      ? canonicalIssuances
      : parseCount(entry.jobsPerMonth ?? '');
    if (jobsPerMonth !== canonicalIssuances) {
      fail(
        `en.json technicalSummary.values.${planId}.jobsPerMonth = "${entry.jobsPerMonth}" ` +
          `(parsed ${jobsPerMonth}) does not match PLAN_LIMITS.${code}.maxRepoLicenseIssuancesPerMonth = ${canonicalIssuances}`
      );
    }
    // Widened for the membership test only: PAID_PLAN_CODES is the three paid tiers, `code` is a PlanCode and may be COMMUNITY. At runtime .includes
    // simply returns false for it, which is the intended answer; the cast just
    // stops the narrow tuple type from rejecting the question.
    if (
      (PAID_PLAN_CODES as readonly PlanCode[]).includes(code) &&
      !isEnterpriseQuoteRaisable(code, 'maxRepoLicenseIssuancesPerMonth') &&
      !hasPlusSuffix(entry.jobsPerMonth ?? '')
    ) {
      fail(
        `en.json technicalSummary.values.${planId}.jobsPerMonth = "${entry.jobsPerMonth}" ` +
          'is missing the "+" display convention for a paid tier'
      );
    }

    if (!machinesDisplayMatches(code, entry.floatingLicenses ?? '')) {
      fail(
        `en.json technicalSummary.values.${planId}.floatingLicenses = "${entry.floatingLicenses}" ` +
          `does not match PLAN_LIMIT_TABLE.${code}.floatingLicences = "${licenceCell(code)}"`
      );
    }

    // 2. The user and repository caps (R5), PLAN_CAPS.
    for (const [key, cap] of [
      ['usersTeams', PLAN_CAPS[code].maxUsers],
      ['repositories', PLAN_CAPS[code].maxRepositories],
    ] as const) {
      const cell = String(entry[key] ?? '');
      if (code === 'ENTERPRISE' && key === 'repositories' && !isNoLimitText(cell)) {
        fail(
          `en.json technicalSummary.values.${planId}.repositories = "${cell}" is not "No limit" (PLAN_CAPS.ENTERPRISE.maxRepositories is null, enforced nowhere)`
        );
      }
      if (!capCellMatches(cap, cell)) {
        fail(
          `en.json technicalSummary.values.${planId}.${key} = "${cell}" does not match ` +
            `PLAN_CAPS.${code}.${key === 'usersTeams' ? 'maxUsers' : 'maxRepositories'} = ${cap ?? 'unlimited'}`
        );
      }
    }
  }

  // 3. Prices. A plan price printed on the pricing page must be one PLAN_PRICING or the large-machine add-on carries. Scoped to pages.pricing minus professionalServices (a different product), so the refund-policy copy that still prints the old prices is PC5's, not this gate's.
  const allowed = allowedPriceDollars();
  const scoped: Record<string, unknown> = { ...pricing };
  delete scoped.professionalServices;
  for (const { where, text } of stringsOf(scoped, 'pages.pricing')) {
    for (const amount of recurringDollarAmounts(text)) {
      if (!allowed.has(amount)) {
        fail(
          `en.json ${where}: price $${amount} per period is not in PLAN_PRICING ` +
            `(allowed: ${[...allowed].map((n) => `$${n}`).join(', ')})`
        );
      }
    }
  }
  return out;
}

/** A pricing string about free Professional: these are the strings whose user count is free Professional's. */
const FREE_PRO_TEXT = /free if you qualify|free Professional|Professional is free/i;
/** The parenthetical that names the education and open-source cap beside the general one. */
const SPECIAL_USERS = /\((\d+) for education and open-source projects\)/;

/**
 * The free Professional user count in the English pricing copy: in every string about free Professional,
 * each "N users" is the general cap (FREE_PROFESSIONAL_LIMITS.maxUsers), the parenthetical names
 * FREE_PROFESSIONAL_SPECIAL_USER_CAP, and a string that names education with a user count carries that
 * parenthetical, so education is never told the general cap alone. Strings with {{users}} placeholders
 * are filled from the constants and carry no digits to judge.
 */
function checkFreeProfessionalUsers(src: Sources): Findings {
  const out: Findings = [];
  for (const { where, text } of stringsOf(src.en.pages?.pricing, 'pages.pricing')) {
    if (!FREE_PRO_TEXT.test(text)) continue;
    const counts = [...text.matchAll(/\b(\d+) users\b/g)].map((m) => Number(m[1]));
    for (const n of counts) {
      if (n !== FREE_PROFESSIONAL_LIMITS.maxUsers) {
        out.push(
          `en.json ${where}: free Professional "${n} users" does not match FREE_PROFESSIONAL_LIMITS.maxUsers = ${FREE_PROFESSIONAL_LIMITS.maxUsers}`
        );
      }
    }
    const paren = SPECIAL_USERS.exec(text);
    if (paren && Number(paren[1]) !== FREE_PROFESSIONAL_SPECIAL_USER_CAP) {
      out.push(
        `en.json ${where}: "${paren[0]}" does not match FREE_PROFESSIONAL_SPECIAL_USER_CAP = ${FREE_PROFESSIONAL_SPECIAL_USER_CAP}`
      );
    }
    if (counts.length > 0 && /\beducation\b/i.test(text) && !paren) {
      out.push(
        `en.json ${where}: names education and ${FREE_PROFESSIONAL_LIMITS.maxUsers} users without "(${FREE_PROFESSIONAL_SPECIAL_USER_CAP} for education and open-source projects)"`
      );
    }
  }
  return out;
}

/** A machine count stated as what a plan covers: "covers 3 machines", "3 machines at the same time", "up to three machines". */
const MACHINES_AT_ONCE =
  /(?<=\b(?:covers?|up to) )(\d+|one|two|three|four|five) machines?\b|\b(\d+|one|two|three|four|five) machines?\b(?= (?:at once|at the same time))/gi;
const WORD_COUNTS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };

/**
 * The machines free Professional covers in the English pricing copy (PLAN-license-machines.md): in every string about
 * free Professional, each machine count stated as covered is FREE_PROFESSIONAL_MACHINES. A string that states it beside
 * another plan's names free Professional's first or alone. Strings with {{machines}} placeholders are filled from the constants.
 */
function checkFreeProfessionalMachines(src: Sources): Findings {
  const out: Findings = [];
  for (const { where, text } of stringsOf(src.en.pages?.pricing, 'pages.pricing')) {
    if (!FREE_PRO_TEXT.test(text)) continue;
    for (const m of text.matchAll(MACHINES_AT_ONCE)) {
      const raw = (m[1] ?? m[2]).toLowerCase();
      const n = WORD_COUNTS[raw] ?? Number(raw);
      if (n !== FREE_PROFESSIONAL_MACHINES) {
        out.push(
          `en.json ${where}: free Professional "${m[0]}" does not match FREE_PROFESSIONAL_MACHINES = ${FREE_PROFESSIONAL_MACHINES}`
        );
      }
    }
  }
  return out;
}

function allowedPriceDollars(): Set<number> {
  const out = new Set<number>();
  for (const code of PRICED_PLAN_CODES) {
    for (const cents of [
      PLAN_PRICING[code].monthlyPriceCents,
      PLAN_PRICING[code].annualPriceCents,
    ]) {
      if (cents > 0) out.add(cents / 100);
    }
  }
  out.add(LARGE_MACHINE_PASS.monthlyPriceCents / 100);
  out.add(LARGE_MACHINE_PASS.annualPriceCents / 100);
  return out;
}

/** Dollar amounts followed by a billing period ("$49/month", "$599 per year", "$69 a month", "$550/yr"). */
function recurringDollarAmounts(text: string): number[] {
  const out: number[] = [];
  const re =
    /\$\s?(\d[\d,]*(?:\.\d+)?)\s*(?:\/\s*|per\s+|a\s+|each\s+)(?:month|mo|year|yr|annum)\b/gi;
  for (const m of text.matchAll(re)) out.push(Number(m[1].replace(/,/g, '')));
  return out;
}

function* stringsOf(node: unknown, where: string): Generator<{ where: string; text: string }> {
  if (typeof node === 'string') yield { where, text: node };
  else if (Array.isArray(node)) {
    for (const [i, v] of node.entries()) yield* stringsOf(v, `${where}[${i}]`);
  } else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) yield* stringsOf(v, `${where}.${k}`);
  }
}

/** The digit runs of a cell, space-joined, so a range keeps its two ends apart. */
function digitGroups(cell: string): string {
  return (cell.match(/\d+/g) ?? []).join(' ');
}

/**
 * Every locale's technicalSummary.values must agree with PLAN_LIMITS. The prose around the
 * digits is translated and not parseable, but the digits are not: strip everything but them
 * and compare. A cell with no digits ("Custom" in some script) says nothing and is skipped.
 */
function checkLocales(src: Sources): Findings {
  const out: Findings = [];
  for (const [name, catalog] of Object.entries(src.locales)) {
    const values = catalog.pages?.pricing?.technicalSummary?.values;
    if (!values) {
      out.push(`${name}: pages.pricing.technicalSummary.values not found`);
      continue;
    }
    const note = (_planId: string, _field: string, message: string) => {
      out.push(message);
    };
    for (const code of PRICED_PLAN_CODES) {
      const planId = PLAN_ID_BY_CODE[code];
      const entry = values[planId];
      if (!entry) {
        out.push(`${name}: technicalSummary.values.${planId} missing`);
        continue;
      }
      const jobsDigits = String(entry.jobsPerMonth ?? '').replace(/\D/g, '');
      if (jobsDigits !== String(PLAN_LIMITS[code].maxRepoLicenseIssuancesPerMonth)) {
        note(
          planId,
          'jobsPerMonth',
          `${name}: technicalSummary.values.${planId}.jobsPerMonth = "${entry.jobsPerMonth}" ` +
            `contradicts PLAN_LIMITS.${code}.maxRepoLicenseIssuancesPerMonth = ${PLAN_LIMITS[code].maxRepoLicenseIssuancesPerMonth}`
        );
      }
      // Digit groups, not the digits run together: "1 bis 5" is [1, 5], and a bare "15" must not match it.
      const licDigits = digitGroups(String(entry.floatingLicenses ?? ''));
      if (
        licDigits !== '' &&
        code !== 'ENTERPRISE' &&
        licDigits !== digitGroups(licenceCell(code))
      ) {
        note(
          planId,
          'floatingLicenses',
          `${name}: technicalSummary.values.${planId}.floatingLicenses = "${entry.floatingLicenses}" ` +
            `contradicts PLAN_LIMIT_TABLE.${code}.floatingLicences = "${licenceCell(code)}"`
        );
      }
    }
  }
  return out;
}

/** Plan label in the generated plan-limits table, by plan code: the public name of the shared helper, as doc-providers.ts renders it. */
const DOC_PLAN_LABEL: Record<PlanCode, string> = {
  FREE: planDisplayName('FREE'),
  COMMUNITY: planDisplayName('COMMUNITY'),
  PROFESSIONAL: planDisplayName('PROFESSIONAL'),
  BUSINESS: planDisplayName('BUSINESS'),
  ENTERPRISE: planDisplayName('ENTERPRISE'),
};

/** The floating-licence cell of the generated docs table: the range, "N and up" when open-ended. */
function docLicenceCell(code: PlanCode): string {
  const { min, max } = PLAN_LIMIT_TABLE[code].floatingLicences;
  if (max === null) return `${min} and up`;
  return min === max ? String(min) : `${min} to ${max}`;
}

const PLAN_LIMITS_REGION = /<!-- >>> gen-docs: plan-limits -->([\s\S]*?)<!-- <<< gen-docs -->/;

/** The plan-limits table inside a page's generated region, rows by plan label. */
function parseRegionTable(content: string): Map<string, Record<string, string>> | null {
  const region = PLAN_LIMITS_REGION.exec(content);
  if (!region) return null;
  const lines = region[1].split('\n').filter((l) => l.trim().startsWith('|'));
  if (lines.length < 3) return null;
  const split = (l: string) =>
    l
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((c) => c.trim());
  const headers = split(lines[0]);
  const rows = new Map<string, Record<string, string>>();
  for (const line of lines.slice(2)) {
    const cells = split(line);
    rows.set(cells[0], Object.fromEntries(headers.map((h, j) => [h, cells[j] ?? ''])));
  }
  return rows;
}

/**
 * The generated plan-limits table of an English docs page, every cell against PLAN_LIMIT_TABLE: the floating-licence
 * range, one machine per licence, the per-licence dimensions and the caps; no price. check:ci-doc-region-parity
 * holds the region to the provider's output; this judges the semantics (a range, never a bare count) directly.
 */
function checkPlanLimitsRegion(src: Sources, fileName: string): Findings {
  const out: Findings = [];
  const rows = parseRegionTable(src.docs[fileName]);
  if (!rows) {
    out.push(`${fileName}: generated plan-limits table (gen-docs: plan-limits region) not found`);
    return out;
  }
  // A price depends on the customer's country, so the docs name none.
  for (const [plan, row] of rows) {
    for (const [header, cell] of Object.entries(row)) {
      if (/price|USD|EUR/i.test(header) || /[$€]\s?\d/.test(cell)) {
        out.push(
          `${fileName} row ${plan}: "${header}" = "${cell}" is a price; the pricing page has the prices`
        );
      }
    }
  }
  for (const code of PLAN_ORDER) {
    const label = DOC_PLAN_LABEL[code];
    const row = rows.get(label);
    if (!row) {
      out.push(`${fileName}: plan-limits table row for ${label} not found`);
      continue;
    }
    const entry = PLAN_LIMIT_TABLE[code];
    const expectText = (header: string, expected: string) => {
      if ((row[header] ?? '').trim() !== expected) {
        out.push(
          `${fileName} row ${label}: "${header}" = "${row[header]}" does not match PLAN_LIMIT_TABLE.${code} = "${expected}"`
        );
      }
    };
    const expectCap = (header: string, cap: number | null, what: string) => {
      if (!capCellMatches(cap, row[header] ?? '')) {
        out.push(
          `${fileName} row ${label}: "${header}" = "${row[header]}" does not match ${what} = ${cap ?? 'unlimited'}`
        );
      }
    };
    expectText('Licenses', docLicenceCell(code));
    expectText('Machines', machinesCell(entry));
    expectText('Repository size (GB)', String(entry.limits.maxRepositorySizeGb));
    expectText('Setups per month', setupsCell(entry));
    expectCap('Users', entry.caps.maxUsers, `PLAN_LIMIT_TABLE.${code}.caps.maxUsers`);
    expectCap(
      'Repositories',
      entry.caps.maxRepositories,
      `PLAN_LIMIT_TABLE.${code}.caps.maxRepositories`
    );
    if (code === 'ENTERPRISE' && !isNoLimitText(row.Repositories)) {
      out.push(
        `${fileName} row ${label}: "Repositories" = "${row.Repositories}" is not "No limit" (PLAN_CAPS.ENTERPRISE.maxRepositories is null, enforced nowhere)`
      );
    }
    expectCap(
      'CPUs per machine',
      entry.caps.maxCpusPerMachine,
      `PLAN_LIMIT_TABLE.${code}.caps.maxCpusPerMachine`
    );
  }
  return out;
}

/** The plan-limit values that cannot be mistaken for ordinary prose digits: every table number of 20 or more. */
function distinctivePlanLimitNumbers(): Set<number> {
  const out = new Set<number>();
  const add = (n: number | null) => {
    if (n !== null && n >= 20) out.add(n);
  };
  for (const row of Object.values(PLAN_LIMIT_TABLE)) {
    add(row.floatingLicences.min);
    add(row.floatingLicences.max);
    add(row.limits.maxRepositorySizeGb);
    add(row.limits.maxRepoLicenseIssuancesPerMonth);
    add(row.caps.maxUsers);
    add(row.caps.maxRepositories);
    add(row.caps.maxCpusPerMachine);
    add(row.pricing.monthlyPriceCents / 100);
  }
  return out;
}

/**
 * A locale docs page names a plan limit only through a {{limit:<PLAN>.<field>}} placeholder (D1), so a translation carries
 * no plan-limit number that can drift. Only numbers of 20 or more are judged: a small digit such as 1 or 5 is
 * ordinary prose and cannot be told from a limit. Code, links, comments, the generated region and the placeholders are not prose.
 */
function checkLocaleDocDigits(src: Sources): Findings {
  const out: Findings = [];
  const numbers = distinctivePlanLimitNumbers();
  for (const [name, content] of Object.entries(src.localeDocs)) {
    const prose = content
      .replace(/^---\n[\s\S]*?\n---\n/, '')
      .replace(PLAN_LIMITS_REGION, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/```[\s\S]*?```/g, '')
      .replace(/`[^`\n]*`/g, '')
      .replace(/\]\([^)\n]*\)/g, ']')
      .replace(/\{\{limit:[^}]*\}\}/g, '');
    for (const m of prose.matchAll(/\d+(?:[.,   ]\d{3})*/g)) {
      const n = Number(m[0].replace(/[.,   ]/g, ''));
      if (numbers.has(n)) {
        // The finding quotes its surroundings: findings are deduplicated by text, so a bare "39" planted by a control
        // would otherwise collapse into a real "39" finding of the same page and the control could never fail.
        const at = m.index ?? 0;
        const around = prose
          .slice(Math.max(0, at - 24), at + m[0].length + 24)
          .replace(/\s+/g, ' ')
          .trim();
        out.push(
          `${name}: bare plan-limit number "${m[0]}" in prose (near "${around}"); use a {{limit:<PLAN>.<field>}} placeholder (PLAN_LIMIT_TABLE)`
        );
      }
    }
  }
  return out;
}

/**
 * The hero subtitle's "from" price is the {{price}} placeholder, and every paid column's yearly line ("or $550/yr (2
 * months free)") carries its price as {{price}}, never a typed amount, both filled from PLAN_PRICING. The free months
 * themselves (the {{freeMonths}} beside it, the billing answer, the retired saving in percent) are a registered rule of
 * check-rule-registry (packages/shared/src/subscription/rule-registry.ts, annual-free-months).
 */
function checkTypedPrices(src: Sources): Findings {
  const out: Findings = [];
  const pricing = src.en.pages?.pricing;
  const subtitle = (pricing as { hero?: { subtitle?: string } } | undefined)?.hero?.subtitle ?? '';
  if (!subtitle.includes('{{price}}') || /[$€£]\s?\d|\d\s?USD/.test(subtitle)) {
    out.push(
      `en.json pages.pricing.hero.subtitle: the "from" price must be the {{price}} placeholder (filled from PLAN_PRICING), not typed: "${subtitle}"`
    );
  }
  const yearly =
    (pricing as { ui?: { price?: { orYearlySave?: string } } } | undefined)?.ui?.price
      ?.orYearlySave ?? '';
  if (!yearly.includes('{{price}}') || /[$€£]\s?\d|\d\s?USD/.test(yearly)) {
    out.push(
      `en.json pages.pricing.ui.price.orYearlySave: the yearly line must carry its price as {{price}} (PLAN_PRICING), not typed: "${yearly}"`
    );
  }
  return out;
}

/** A currency symbol or code touching a digit, on either side ("$49", "349 $", "49 USD"), in any locale's spelling. */
const LITERAL_PRICE = /(?:[$€£]|USD)\s?\d|\d\s?(?:[$€£]|USD)/;

/**
 * The refund policy prints plan prices through `{{...Price}}` tokens that legal-tokens.ts fills from PLAN_PRICING (PC5), so no catalog may carry a typed price there. The sentence about professional services names no rate for the same reason: no pricing source holds one.
 */
function checkRefundPolicyPrices(src: Sources): Findings {
  const out: Findings = [];
  const catalogs: [string, Catalog][] = [['en.json', src.en], ...Object.entries(src.locales)];
  for (const [name, catalog] of catalogs) {
    for (const { where, text } of stringsOf(catalog.pages?.refundPolicy, 'pages.refundPolicy')) {
      const m = LITERAL_PRICE.exec(text);
      if (m) {
        out.push(
          `${name} ${where}: typed price near "${text.slice(Math.max(0, m.index - 12), m.index + 24)}" in the refund policy; use the {{professionalMonthlyPrice}} style tokens of legal-tokens.ts (PLAN_PRICING)`
        );
      }
    }
  }
  return out;
}

/** The options the texts call optional: each one sold for money in the price list, by the words English uses. */
const OPTIONAL_SERVICES: { service: string; option: string; words: string }[] = [
  { service: 'support', option: 'premium', words: '24/7 support' },
  { service: 'support', option: 'premier', words: 'account manager' },
  { service: 'security', option: 'standard', words: 'security review' },
  { service: 'security', option: 'priority', words: 'quarterly test drills' },
  { service: 'training', option: 'group', words: 'further training' },
  { service: 'migration', option: 'rediaccOnline', words: 'migration' },
  { service: 'recovery', option: 'rediaccSilver', words: 'managed recovery' },
];

/** Where a page may name a paid service only as an option; the legal pages define their own terms. */
const SERVICE_PROMISE =
  /\b(?:24\/7(?:\/365)?|24x7)\b[^.]*\b(?:support|coverage)\b|\baccount manager\b/i;
const NEVER_PROMISED = /\bhotline\b|\bguaranteed response\b/i;
/** What a large order includes at no charge: the one place a paid service is named without "optional". */
const EARNED = /\.enterprise\.free\./;
const LEGAL_PAGES =
  /^pages\.(?:termsOfService|privacyPolicy|enterpriseLicense|serviceLevelAgreement|dataProcessingAgreement|refundPolicy)\b/;
/** Its plans are being reworded on their own (operator decision 2026-12-23, recovery levels). */
const RECOVERY_PAGE = /^pages\.disasterRecovery\b/;

type ServicePage = {
  value: { description: string; statistics: string[] };
};
type ServiceCopy = {
  categories: { items: { id: string; description: string }[] };
};

type EnterpriseCard = { support: string; seats: string; optional: string };

function serviceTexts(catalog: Catalog): {
  faq: string;
  page: ServicePage;
  copy: ServiceCopy;
  card: EnterpriseCard;
} {
  const pages = catalog.pages as unknown as {
    professionalServices?: ServicePage;
    pricing?: {
      professionalServices?: ServiceCopy;
      faq?: { items?: { id?: string; answer: string }[] };
      calculator?: { result?: { enterprise?: EnterpriseCard } };
    };
  };
  const card = pages.pricing?.calculator?.result?.enterprise;
  const faq = pages.pricing?.faq?.items?.find((item) => item.id === 'enterprise')?.answer;
  const copy = pages.pricing?.professionalServices;
  if (!faq || !copy || !card || !pages.professionalServices) {
    throw new Error('VACUOUS: a catalog has no Enterprise answer or no professional services copy');
  }
  return { faq, page: pages.professionalServices, copy, card };
}

/** A figure standing alone in any script: "2 hours", "2時間", never the 2 of "24/7". */
const hasFigure = (text: string, figure: string) =>
  new RegExp(`(?<![\\d/.,])${figure}(?![\\d/.,]\\d|\\d)`).test(text.replace(/\{\{\w+\}\}/g, ''));

function checkServices(src: Sources): Findings {
  const findings: Findings = [];
  const { serviceTypes } = src.services;
  const option = (service: string, id: string) =>
    serviceTypes[service]?.options.find((o) => o.id === id);
  const included = serviceTypes.support.options.find((o) => o.includedWithCapacity);
  if (!included) return ['price list: no support option is included with the licenses'];
  const target = (o: typeof included | undefined) =>
    /\d+/.exec(o?.slas?.find((sla) => sla.sev === 1)?.target ?? '')?.[0] ?? 'none';
  const seats = String(
    serviceTypes.training.options.find((o) => o.freePersons && !o.requiredForTiers?.length)
      ?.freePersons ?? 'none'
  );
  if (!/^business hours/i.test(included.coverage ?? '')) {
    findings.push(
      `price list: the included support covers "${included.coverage}", the site says business hours`
    );
  }

  for (const [name, catalog] of [['en.json', src.en] as const, ...Object.entries(src.locales)]) {
    const { faq, page, card } = serviceTexts(catalog);
    const expected: [string, string, string][] = [
      ['pricing FAQ "enterprise"', faq, target(included)],
      ['pricing FAQ "enterprise" (training seats)', faq, seats],
      ['quote section, included support', card.support, target(included)],
      ['quote section, training seats', card.seats, seats],
      ['professional services, included support', page.value.statistics[0] ?? '', target(included)],
      [
        'professional services, 24/7 support',
        page.value.statistics[1] ?? '',
        target(option('support', 'premium')),
      ],
      [
        'professional services, account manager',
        page.value.statistics[2] ?? '',
        target(option('support', 'premier')),
      ],
    ];
    for (const [where, text, figure] of expected) {
      if (!hasFigure(text, figure)) {
        findings.push(`${name} ${where}: does not say ${figure}, the price list does`);
      }
    }
  }

  const { faq, card } = serviceTexts(src.en);
  const split = faq.indexOf('Optional, priced in your offer:');
  if (split === -1) findings.push('en.json pricing FAQ "enterprise": no list of optional services');
  for (const { service, option: id, words } of OPTIONAL_SERVICES) {
    const found = option(service, id);
    const paid = [found?.price, found?.pricePctOfCapacity, found?.flatPrice, found?.pricePerDay];
    if (!found || found.includedWithCapacity || !paid.some((amount) => (amount ?? 0) > 0)) {
      findings.push(
        `price list: ${service}/${id} is no longer sold, the site calls "${words}" optional`
      );
    }
    if (faq.slice(0, split).includes(words)) {
      findings.push(`en.json pricing FAQ "enterprise": promises "${words}" as included`);
    }
    if (!card.optional.includes(words)) {
      findings.push(`en.json quote section: does not name "${words}" as optional`);
    }
    if (!faq.slice(split).includes(words)) {
      findings.push(`en.json pricing FAQ "enterprise": does not name "${words}" as optional`);
    }
  }
  for (const { where, text } of stringsOf(src.en.pages, 'pages')) {
    if (LEGAL_PAGES.test(where) || EARNED.test(where) || RECOVERY_PAGE.test(where)) continue;
    if (
      NEVER_PROMISED.test(text) ||
      (SERVICE_PROMISE.test(text) && !/\boption(?:al|s)?\b/i.test(text))
    ) {
      findings.push(
        `en.json ${where}: promises a paid service without calling it optional: "${text}"`
      );
    }
  }
  return findings;
}

/** The page and the PDF stop naming an Enterprise price at the same license count, before an amount has six figures. */
function checkPriceOnRequest({ onRequestFrom: { page, pdf } }: Sources): Findings {
  const findings: Findings = [];
  if (page !== pdf)
    findings.push(`price on request: the page from ${page} licenses, the PDF from ${pdf}`);
  const highest = ((Math.max(page, pdf) - 1) * PLAN_PRICING.ENTERPRISE.annualPriceCents) / 100;
  if (highest >= 100_000)
    findings.push(`price on request: up to $${highest} would be shown, six figures`);
  return findings;
}

/**
 * Enterprise's list price per license is public wherever a price or its place is shown: that nobody has to ask for it is
 * the condition for selling encryption software outside the EU without a permit. A total may be left to the offer.
 */
const ENTERPRISE_PRICE_PLACES = {
  'plan table': {
    file: 'packages/www/src/components/pricing/PricingPlanTable.astro',
    says: /enterprise\.rate', \{ price: fmt\.money\(prices\.enterprise\.annual\) \}/,
  },
  'Size it': {
    file: 'packages/www/src/components/pricing/PricingSizeIt.astro',
    says: /enterprise\.rate', \{ price: '\{\{price\}\}' \}/,
  },
  'price in Size it': {
    // The sentence is filled in the list of the location, so the amount stands where the words are made.
    file: 'packages/www/src/components/pricing/size-it-words.ts',
    says: /paidMoney\(model\.enterpriseCents,[^;]*;\s*const quoted = fill\(text\.quoted, \{ price \}\)/,
  },
  'quote form': {
    file: 'packages/www/src/components/pricing/PricingCalculator.astro',
    says: /listPrice: enterpriseListPrice,/,
  },
  'structured data': {
    file: 'packages/www/src/pages/[lang]/pricing.astro',
    says: /plans: listedPlans\(allPlans\)/,
  },
  'text for crawlers': {
    file: 'packages/www/src/components/LlmsInlineScript.astro',
    says: /Enterprise: list price \$\{price\('ENTERPRISE', 'annual'\)\}/,
  },
  'quote PDF': {
    file: 'private/account/src/services/public-quote.service.ts',
    // In the currency of the answer, so from the estimate and not from the dollar constant.
    says: /label: 'List price per license[^}]*enterpriseListPrice\(resolution\)/,
  },
} as const;
/** "Price on request" and "Custom price" in the site's languages, as they once stood on the page. */
const PRICE_WITHHELD =
  /price on request|custom price|السعر عند الطلب|preis auf anfrage|precio a consultar|hind küsimisel|prix sur demande|prezzo su richiesta|価格はお(?:見積もり|問い合わせ)|가격(?:은)? 문의|preço sob consulta|цена по запросу|fiyat talep üzerine|按需(?:报价|提供)/i;

function checkEnterpriseListPrice(src: Sources): Findings {
  const findings: Findings = [];
  for (const [name, { says }] of Object.entries(ENTERPRISE_PRICE_PLACES)) {
    if (!says.test(src.code[name as keyof typeof ENTERPRISE_PRICE_PLACES]))
      findings.push(`Enterprise list price: the ${name} does not name it`);
  }
  for (const [name, catalog] of [['en.json', src.en] as const, ...Object.entries(src.locales)]) {
    const copy = catalog.pages?.pricing as unknown as {
      meta: { description: string };
      calculator: {
        quote: { numberQuoted: string };
        result: { enterprise: { rate: string; onRequest: string } };
      };
      faq: { items: { id: string; answer: string }[] };
    };
    const { rate, onRequest } = copy.calculator.result.enterprise;
    const named: [string, string, string][] = [
      ['rate', rate, '{{price}}'],
      ['onRequest', onRequest, '{{price}}'],
      ['numberQuoted', copy.calculator.quote.numberQuoted, '{{price}}'],
      ['meta description', copy.meta.description, '{{enterprisePrice}}'],
      [
        'FAQ enterprise',
        copy.faq.items.find((item) => item.id === 'enterprise')?.answer ?? '',
        '{{enterprisePrice}}',
      ],
    ];
    for (const [where, text, price] of named) {
      if (!text.includes(price)) findings.push(`${name} ${where}: no Enterprise list price`);
    }
    for (const { where, text } of stringsOf(copy, 'pages.pricing')) {
      if (PRICE_WITHHELD.test(text))
        findings.push(`${name} ${where}: withholds a price: "${text}"`);
    }
  }
  return findings;
}

function runChecks(src: Sources): Findings {
  return [
    ...new Set([
      ...checkEnJson(src),
      ...checkFreeProfessionalUsers(src),
      ...checkFreeProfessionalMachines(src),
      ...checkRefundPolicyPrices(src),
      ...checkTypedPrices(src),
      ...checkLocales(src),
      ...checkPlanLimitsRegion(src, 'subscription-licensing.md'),
      ...checkPlanLimitsRegion(src, 'account-management.md'),
      ...checkLocaleDocDigits(src),
      ...checkServices(src),
      ...checkPriceOnRequest(src),
      ...checkEnterpriseListPrice(src),
    ]),
  ];
}

/**
 * The planted controls: each mutates a deep copy of the real sources the way one drift would, and the rule it names must then report a finding. A rule that stays quiet is a gate that cannot fail.
 */
const CONTROLS: { rule: string; plant: (src: Sources) => void }[] = [
  {
    rule: 'docs: a price in the plan table',
    plant: (s) => {
      s.docs['subscription-licensing.md'] = s.docs['subscription-licensing.md'].replace(
        /(\| Professional \|[^\n]*\| )32 \|/,
        '$1$$53 |'
      );
    },
  },
  {
    rule: 'docs users column',
    plant: (s) => {
      s.docs['subscription-licensing.md'] = s.docs['subscription-licensing.md'].replace(
        /(\| Professional \|[^\n]*)/,
        (row) => row.replace('| 25 |', '| 26 |')
      );
    },
  },
  {
    rule: 'docs floating-licence range',
    plant: (s) => {
      s.docs['subscription-licensing.md'] = s.docs['subscription-licensing.md'].replace(
        '1 to 39',
        '1 to 40'
      );
    },
  },
  {
    rule: 'docs Business machine cell',
    plant: (s) => {
      s.docs['account-management.md'] = s.docs['account-management.md'].replace(
        /\| Business \| 1 to 39 \|/,
        '| Business | 1 |'
      );
    },
  },
  {
    rule: 'locale docs bare plan-limit digit',
    plant: (s) => {
      const key = 'de/account-management.md';
      s.localeDocs[key] += '\nDer Business-Plan umfasst 39 Lizenzen.\n';
    },
  },
  {
    rule: 'pricing page floating-licence cell',
    plant: (s) => {
      pricingCopy(s.en).technicalSummary.values.business.floatingLicenses = '1';
    },
  },
  {
    rule: 'pricing page price copy',
    plant: (s) => {
      pricingCopy(s.en).technicalSummary.metrics[0].tooltip = 'Professional is $49/month.';
    },
  },
  {
    rule: 'pricing page price copy spaced slash',
    plant: (s) => {
      pricingCopy(s.en).technicalSummary.metrics[0].tooltip = 'Professional is $49 / month.';
    },
  },
  {
    rule: 'pricing page price copy spaced per',
    plant: (s) => {
      pricingCopy(s.en).technicalSummary.metrics[0].tooltip = 'Professional is $49 per  month.';
    },
  },
  {
    rule: 'pricing page user cap',
    plant: (s) => {
      pricingCopy(s.en).technicalSummary.values.business.usersTeams = '50';
    },
  },
  {
    rule: 'pricing page repository cap',
    plant: (s) => {
      pricingCopy(s.en).technicalSummary.values.professional.repositories = 'Unlimited';
    },
  },
  {
    rule: 'free Professional user count',
    plant: (s) => {
      faqItems(s.en).push({
        answer: 'Professional is free if you qualify: 10 users, 25 repositories.',
      });
    },
  },
  {
    rule: 'free Professional education users',
    plant: (s) => {
      faqItems(s.en).push({
        answer: `Professional is free for education: ${FREE_PROFESSIONAL_LIMITS.maxUsers} users, 25 repositories.`,
      });
    },
  },
  {
    rule: 'free Professional machines',
    plant: (s) => {
      faqItems(s.en).push({
        answer: 'Professional is free if you qualify: up to 1 machine, 25 repositories.',
      });
    },
  },
  {
    rule: 'free Professional machines in words',
    plant: (s) => {
      faqItems(s.en).push({
        answer: 'Free Professional covers one machine, so it would not fit here.',
      });
    },
  },
  {
    rule: 'locale technicalSummary',
    plant: (s) => {
      pricingCopy(s.locales['de.json']).technicalSummary.values.community.jobsPerMonth = '1.234';
    },
  },
  {
    rule: 'locale floating-licence range',
    plant: (s) => {
      // "1 bis 5" collapses to the digit string "15" when only digits are kept.
      pricingCopy(s.locales['de.json']).technicalSummary.values.professional.floatingLicenses =
        '15';
    },
  },
  {
    rule: 'refund policy typed price',
    plant: (s) => {
      (s.en.pages as { refundPolicy: unknown }).refundPolicy = {
        sections: { paidTiers: { content: ['Professional at $49/month.'] } },
      };
    },
  },
  {
    rule: 'locale refund policy typed price',
    plant: (s) => {
      (s.locales['de.json'].pages as { refundPolicy: unknown }).refundPolicy = {
        sections: { paidTiers: { content: ['Professional für 49 $ im Monat.'] } },
      };
    },
  },
  {
    rule: 'Enterprise setups quote default',
    plant: (s) => {
      pricingCopy(s.en).technicalSummary.values.enterprise.jobsPerMonth =
        'Set in your quote (default 14,000)';
    },
  },
  {
    rule: 'Enterprise setups without the quote form',
    plant: (s) => {
      pricingCopy(s.en).technicalSummary.values.enterprise.jobsPerMonth = '5,000+';
    },
  },
  {
    rule: 'Enterprise repository size quote default',
    plant: (s) => {
      pricingCopy(s.en).technicalSummary.values.enterprise.repoSize =
        'Set in your quote (default 2 TB)';
    },
  },
  {
    rule: 'Enterprise repositories no limit',
    plant: (s) => {
      pricingCopy(s.en).technicalSummary.values.enterprise.repositories = 'Per quote';
    },
  },
  {
    rule: 'docs Enterprise repositories no limit',
    plant: (s) => {
      s.docs['subscription-licensing.md'] = s.docs['subscription-licensing.md'].replace(
        /(\| Enterprise \|(?: [^|]* \|){5}) No limit \|/,
        '$1 Per quote |'
      );
    },
  },
  {
    rule: 'hero subtitle typed price',
    plant: (s) => {
      (pricingCopy(s.en) as { hero?: { subtitle?: string } }).hero = {
        subtitle: 'Two free tiers; paid plans from $55 a month.',
      };
    },
  },
  {
    rule: 'yearly line typed price',
    plant: (s) => {
      const copy = pricingCopy(s.en) as { ui?: { price?: Record<string, string> } };
      copy.ui = {
        ...copy.ui,
        price: { ...copy.ui?.price, orYearlySave: 'or $550/yr ({{freeMonths}} months free)' },
      };
    },
  },
  {
    rule: 'services: the price list changes the included reply target',
    plant: (s) => {
      const sla = s.services.serviceTypes.support.options.find((o) => o.includedWithCapacity)
        ?.slas?.[0];
      if (!sla) throw new Error('control: no included support target');
      sla.target = '4 hours';
    },
  },
  {
    rule: 'services: the price list stops selling the security review',
    plant: (s) => {
      const review = s.services.serviceTypes.security.options.find((o) => o.id === 'standard');
      if (!review) throw new Error('control: no security review');
      review.price = 0;
    },
  },
  {
    rule: 'services: a language states another reply target',
    plant: (s) => {
      const { page } = serviceTexts(s.locales['de.json']);
      page.value.statistics[0] = page.value.statistics[0].replace('2 Stunden', '1 Stunde');
    },
  },
  {
    rule: 'services: 24/7 support promised as included',
    plant: (s) => {
      serviceTexts(s.en).copy.categories.items[1].description =
        'Enterprise comes with 24/7 support.';
    },
  },
  {
    rule: 'services: the quote section states other seats',
    plant: (s) => {
      const { card } = serviceTexts(s.locales['fr.json']);
      card.seats = card.seats.replace('3', '5');
    },
  },
  {
    rule: 'services: a hotline promised',
    plant: (s) => {
      serviceTexts(s.en).page.value.statistics.push('An emergency hotline, as an option');
    },
  },
  {
    rule: 'Enterprise list price: left out of the structured data',
    plant: (s) => {
      s.code['structured data'] = s.code['structured data'].replace(
        'plans: listedPlans',
        'plans: pricedPlans'
      );
    },
  },
  {
    rule: 'Enterprise list price: the PDF keeps the sizes only',
    plant: (s) => {
      s.code['quote PDF'] = s.code['quote PDF'].replace('List price per license', 'Price');
    },
  },
  {
    rule: 'Enterprise list price: a language asks the reader to ask',
    plant: (s) => {
      faqItems(s.locales['de.json']).push({ answer: 'Enterprise: Preis auf Anfrage.' });
    },
  },
  {
    rule: 'Enterprise list price: the FAQ of a language drops it',
    plant: (s) => {
      for (const item of faqItems(s.locales['ja.json'])) {
        item.answer = item.answer.replace('{{enterprisePrice}}', '');
      }
    },
  },
  {
    rule: 'price on request: the PDF from another license count',
    plant: (s) => {
      s.onRequestFrom.pdf = 250;
    },
  },
  {
    rule: 'price on request: six figures on both sides',
    plant: (s) => {
      s.onRequestFrom = { page: 250, pdf: 250 };
    },
  },
  {
    rule: 'issuances (existing)',
    plant: (s) => {
      pricingCopy(s.en).technicalSummary.values.business.jobsPerMonth = '4,000+';
    },
  },
];

/** Silent controls: an on-plan price in each spacing must add no finding, so the spaced-form controls cannot pass by flagging every price. */
const SILENT_CONTROLS: { rule: string; text: string }[] = [
  { rule: 'on-plan price, spaced slash', text: 'Professional is $55 / month.' },
  { rule: 'on-plan price, spaced per', text: 'Professional is $55 per  month.' },
];

/** Runs every planted control against the real sources; returns the rules that stayed quiet (and the silent controls that fired). */
function selfTest(real: Sources): string[] {
  const quiet: string[] = [];
  const baseline = runChecks(real).length;
  for (const { rule, text } of SILENT_CONTROLS) {
    const copy: Sources = structuredClone(real);
    pricingCopy(copy.en).technicalSummary.metrics[0].tooltip = text;
    if (runChecks(copy).length > baseline) quiet.push(`${rule} (flagged an allowed price)`);
  }
  for (const { rule, plant } of CONTROLS) {
    const copy: Sources = structuredClone(real);
    plant(copy);
    const planted = runChecks(copy);
    if (planted.length <= baseline) quiet.push(rule);
  }
  return quiet;
}

function main(): number {
  console.log('Pricing Consistency Check');
  console.log('='.repeat(60));
  console.log(
    'Checking en.json, the locales and the docs against @rediacc/shared/subscription...\n'
  );

  const src = loadSources();
  // `--plant <rule>` applies one planted control to the sources and reports what the gate then says: rc 1 for every rule.
  const plantAt = process.argv.indexOf('--plant');
  if (plantAt !== -1) {
    const wanted = process.argv[plantAt + 1];
    const control = CONTROLS.find((c) => c.rule === wanted);
    if (!control) {
      console.error(
        `unknown control "${wanted}"; known: ${CONTROLS.map((c) => c.rule).join(' | ')}`
      );
      return 2;
    }
    control.plant(src);
    const planted = runChecks(src);
    for (const f of planted) console.error(`  ✗ ${f}`);
    console.error(`\nplanted control "${wanted}": ${planted.length} finding(s)`);
    return planted.length > 0 ? 1 : 0;
  }
  const findings = runChecks(src);
  for (const f of findings) console.error(`  ✗ ${f}`);

  const quiet = selfTest(src);
  for (const rule of quiet) {
    console.error(`  ✗ planted control "${rule}" produced no finding: that rule cannot fail`);
  }

  const total = findings.length + quiet.length;
  if (total > 0) {
    console.error(`\n${total} pricing inconsistency(ies) found.`);
    return 1;
  }
  console.log(
    `✓ All checked pricing numbers match @rediacc/shared/subscription (${CONTROLS.length} planted controls fire)`
  );
  return 0;
}

process.exit(main());
