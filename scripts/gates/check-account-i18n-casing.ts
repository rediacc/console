#!/usr/bin/env tsx
/**
 * The account portal's English copy is sentence case, American spelling and free of code
 * identifiers (agent/plans/PLAN-settings-ui-gates.md SU8c, rulings R1 and R4 in
 * agent/programs/settings-ui/02-decisions.md, corrected ASKED:2026-12-06T09:44Z).
 *
 * WHY THIS EXISTS. The settings UI brief (finding F13) found "Change Password" beside "Current
 * password", "Team Members" beside "Pending invitations", and `licence` beside `license` in the
 * same dialog (agent/programs/settings-ui/01-verified-context.md, *Copy, measured*: 25 licence
 * hits against 135 license). Each page picked its own casing and spelling, and nothing refused
 * the next one.
 *
 * THE RULES, over every string in private/account/web/src/i18n/locales/en/*.json; each finding
 * keyed `<ns>:<key path> <rule>:<token>[#n]`:
 *   title-case   a heading, label, button or tab (a key whose name ends in Title, Label, Button,
 *                Btn, Heading, Header, Section, Tab, MenuItem, Column, Cta or Action, or sits
 *                under a `tabs`/`labels`/... parent) carrying a capitalized word after the first
 *                word of its clause. Proper nouns (PROPER_NOUNS), acronyms (API, 2FA) and mixed
 *                case (macOS) are not Title Case. A clause restarts after `.`, `!`, `?`, `:`, a
 *                dash and an opening parenthesis. The token is the whole string, so a rewrite is
 *                looked at again.
 *   british      licence, organisation, colour and their inflections, in any English string
 *                (R4: American spelling).
 *   identifier   a camelCase identifier (`allowGrandRepos`, `refreshBy`) inside an English
 *                string, which renders a field name to the user. The same class in TSX (a
 *                camelCase identifier in JSX text) is scripts/gates/check-account-raw-keys.ts.
 *
 * SHRINK-ONLY BASELINE: .ci/config/account-i18n-casing.json, seeded 2026-12-11. A finding not in
 * it fails; an entry no finding matches fails as stale until drained with `--write-baseline`,
 * which refuses to ADD an id (scripts/lib/shrink-only-baseline.ts). The settings-ui migration
 * batches drain it.
 *
 * WHAT IT CANNOT SEE: a string composed at runtime from fragments, a label rendered from a
 * non-`en` source (a server response, a TS constant), and a key whose name carries no role word
 * (it is checked for spelling and identifiers only).
 *
 * Usage:
 *   npx tsx scripts/gates/check-account-i18n-casing.ts [--selftest]
 *   npx tsx scripts/gates/check-account-i18n-casing.ts --write-baseline [--first-seed]
 *   ACCOUNT_I18N_CASING_BASELINE          REFUSED when set: only the committed baseline is read
 *   SUBMODULE_PRESENCE_ROOT=<dir>         read private/account from a mirror (the shared seam)
 *
 * Wiring (package.json, scripts/ci-runner/manifest.ts, the ci-quality.yml step and the gate
 * contract) is box SU8e of the same plan.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { GREEN, NC, RED } from '../lib/console.js';
import { type ControlCase, requireControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { refuseFindings } from '../lib/findings-report.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import { commitBaseline, sharedSelftestCases } from '../lib/shrink-only-baseline.js';
import { requireSubmodule, submodulePath } from '../lib/submodule-presence.js';
import { foldedControl } from './lib/run-control.js';

export const RULES = ['title-case', 'british', 'identifier'] as const;
export type Rule = (typeof RULES)[number];

export interface Finding {
  ns: string;
  key: string;
  rule: Rule;
  token: string;
}

export const REMEDY: Record<Rule, string> = {
  'title-case': 'sentence case: capitalize the first word and proper nouns only',
  british: 'American spelling: license, organization, color',
  identifier: 'name the setting in words through its own key; never render the field name',
};

/**
 * Proper nouns that stay capitalized mid-sentence. The five the plan names (GitHub, GitLab,
 * Rediacc, Google, Microsoft), the third-party products the copy names, and the plan tiers,
 * which are product names ("Get Professional free"). A common word never goes here.
 */
export const PROPER_NOUNS = new Set([
  'GitHub',
  'GitLab',
  'Rediacc',
  'Google',
  'Microsoft',
  'Docker',
  'Cloudflare',
  'Kubernetes',
  'Bitwarden',
  'Ceph',
  'Community',
  'Professional',
  'Business',
  'Enterprise',
]);
/** Multi-word names, blanked before the words are read. */
export const PROPER_PHRASES = ['VS Code'];

/** The last camel word of a key segment that marks a heading, label, button or tab. */
const ROLE_WORDS = new Set([
  'title',
  'label',
  'button',
  'btn',
  'heading',
  'header',
  'section',
  'tab',
  'column',
  'cta',
  'action',
]);
const PLURAL_SUFFIX = /_(?:zero|one|two|few|many|other)$/;

/** True when the key path names a heading, label, button or tab. */
export function isRoleKey(key: string): boolean {
  for (const seg of key.split('.')) {
    const words = seg
      .replace(PLURAL_SUFFIX, '')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .split(/[\s_-]+/)
      .filter(Boolean);
    const last = (words.at(-1) ?? '').replace(/s$/, '');
    if (ROLE_WORDS.has(last)) return true;
    if (last === 'item' && words.at(-2) === 'menu') return true;
  }
  return false;
}

const TITLE_WORD = /^[A-Z][a-z]+(?:[-'][A-Za-z][a-z]*)*$/;

/** The Title Case words of one English string: capitalized, not a clause start, not a proper noun. */
export function titleCaseWords(value: string): string[] {
  let s = value.replace(/\{\{[^}]*\}\}/g, ' x ').replace(/<\/?[^>]*>/g, ' ');
  for (const p of PROPER_PHRASES) s = s.split(p).join(' x ');
  const hits: string[] = [];
  for (const clause of s.split(/(?<=[.!?:])\s+|\s+[—–-]\s+|\(|\|/)) {
    const words = clause.trim().split(/\s+/).filter(Boolean);
    for (let i = 1; i < words.length; i++) {
      const w = words[i].replace(/^[^\w]+|[^\w]+$/g, '');
      if (TITLE_WORD.test(w) && !PROPER_NOUNS.has(w)) hits.push(w);
    }
  }
  return hits;
}

const BRITISH =
  /\b(?:licenc(?:e|es|ed|ing)|organis(?:ation|ations|ational|e|ed|es|ing)|colour(?:s|ed|ful|ing)?)\b/gi;

/** British spellings in one string (licence, organisation, colour and inflections). */
export function britishWords(value: string): string[] {
  return [...value.matchAll(BRITISH)].map((m) => m[0]);
}

const IDENTIFIER = /(?<![\w./@\-{$`])[a-z][a-z0-9]+(?:[A-Z][a-z0-9]+)+(?![\w\-(])/g;

/** camelCase identifiers in one string, placeholders and Trans tags (`<addAdmin>`) aside. */
export function identifiers(value: string): string[] {
  const text = value.replace(/\{\{[^}]*\}\}/g, ' ').replace(/<\/?[^>]*>/g, ' ');
  return [...text.matchAll(IDENTIFIER)].map((m) => m[0]);
}

/** Every finding in one namespace's parsed JSON. Pure, so the selftest drives it with fixtures. */
export function scanNamespace(
  ns: string,
  tree: unknown
): { findings: Finding[]; strings: number; roles: number } {
  const findings: Finding[] = [];
  let strings = 0;
  let roles = 0;
  const walk = (node: unknown, prefix: string) => {
    if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) walk(v, prefix ? `${prefix}.${k}` : k);
      return;
    }
    if (typeof node !== 'string') return;
    strings++;
    if (isRoleKey(prefix)) {
      roles++;
      if (titleCaseWords(node).length > 0)
        findings.push({ ns, key: prefix, rule: 'title-case', token: node.trim() });
    }
    for (const w of britishWords(node))
      findings.push({ ns, key: prefix, rule: 'british', token: w });
    for (const w of identifiers(node))
      findings.push({ ns, key: prefix, rule: 'identifier', token: w });
  };
  walk(tree, '');
  return { findings, strings, roles };
}

/**
 * Stable ids, `<ns>:<key> <rule>:<token>`, with `#<n>` from the second identical one. A space,
 * not a colon, follows the key: with a colon, a key ending in `.label` followed by the rule name
 * reads as a GitHub label search (`label:` plus a name) to check:ci-label-refs, which sweeps
 * .ci/config and scripts/.
 */
export function findingIds(findings: readonly Finding[]): Map<string, Finding> {
  const seen = new Map<string, number>();
  const out = new Map<string, Finding>();
  for (const f of findings) {
    const base = `${f.ns}:${f.key} ${f.rule}:${f.token}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    out.set(n === 1 ? base : `${base}#${n}`, f);
  }
  return out;
}

export interface Verdict {
  fresh: { id: string; finding: Finding }[];
  stale: string[];
  baselined: number;
}

export function compare(current: Map<string, Finding>, baseline: readonly string[]): Verdict {
  const known = new Set(baseline);
  const fresh = [...current]
    .filter(([id]) => !known.has(id))
    .map(([id, finding]) => ({ id, finding }));
  const stale = baseline.filter((id) => !current.has(id));
  return { fresh, stale, baselined: baseline.length - stale.length };
}

// ---------------------------------------------------------------- selftest

function controls(): ControlCase[] {
  const rules = (tree: unknown) =>
    scanNamespace('probe', tree)
      .findings.map((f) => `${f.rule}=${f.token}`)
      .join(' ');
  const cases: [string, string, string][] = [
    [
      'CONTROL: a planted "Change Password" section heading is Title Case',
      rules({ changePasswordSection: 'Change Password' }),
      'title-case=Change Password',
    ],
    [
      'CONTROL: a Title Case button fires',
      rules({ saveChangesButton: 'Save Changes' }),
      'title-case=Save Changes',
    ],
    [
      'CONTROL: a hyphenated Title Case word fires',
      rules({ setupTitle: 'Set up Two-Factor authentication' }),
      'title-case=Set up Two-Factor authentication',
    ],
    [
      'CONTROL: a label under a tabs parent fires',
      rules({ tabs: { overview: 'Usage Overview' } }),
      'title-case=Usage Overview',
    ],
    [
      'CONTROL: a menu item fires',
      rules({ rootTokens: { menuItem: 'Root API Tokens' } }),
      'title-case=Root API Tokens',
    ],
    [
      'CONTROL: a planted "licence" fires on any key',
      rules({ renewHint: 'Your licence renews monthly.' }),
      'british=licence',
    ],
    [
      'CONTROL: organisation and colours fire',
      rules({ a: 'Leave the organisation', b: 'Pick colours' }),
      'british=organisation british=colours',
    ],
    [
      'CONTROL: a camelCase identifier in copy fires',
      rules({ policyHint: 'Turn on allowGrandRepos to fork grands.' }),
      'identifier=allowGrandRepos',
    ],
    ['SILENT: sentence case', rules({ changePasswordSection: 'Change password' }), ''],
    [
      'SILENT: proper nouns and acronyms',
      rules({ linkTitle: 'Link GitHub and Google', apiTitle: 'Create API token', b: 'Enable 2FA' }),
      '',
    ],
    ['SILENT: a product phrase', rules({ vscodeTitle: 'Open in VS Code' }), ''],
    [
      'SILENT: a capital after a clause break',
      rules({ promptTitle: 'Small team? Get Professional free', billingLabel: 'Billing: Monthly' }),
      '',
    ],
    [
      'SILENT: Title Case in a description is not a heading',
      rules({ introDescription: 'Read the Terms of Service first.' }),
      '',
    ],
    ['SILENT: a single word', rules({ pageTitle: 'Account' }), ''],
    [
      'SILENT: American spelling and a capital after a placeholder',
      rules({ hint: 'License for {{name}} in your organization' }),
      '',
    ],
    ['SILENT: mixed-case brands are not identifiers', rules({ a: 'macOS and iOS on iPhone' }), ''],
    ['SILENT: a placeholder is not an identifier', rules({ a: 'Hello {{userName}}' }), ''],
    [
      'SILENT: a Trans component tag is not an identifier',
      rules({ a: '<addAdmin>Add a second admin</addAdmin> now.' }),
      '',
    ],
    [
      'SILENT: a path or a dotted name is not an identifier',
      rules({ a: 'See /api/getToken and config.maxSize' }),
      '',
    ],
  ];
  const out: ControlCase[] = cases.map(([name, got, want]) => ({
    name,
    ok: got === want,
    detail: `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`,
  }));
  const twice = findingIds([
    { ns: 'a', key: 'k', rule: 'british', token: 'licence' },
    { ns: 'a', key: 'k', rule: 'british', token: 'licence' },
  ]);
  out.push({
    name: 'CONTROL: a repeated token in one key gets a #n id',
    ok: [...twice.keys()].join() === 'a:k british:licence,a:k british:licence#2',
    detail: JSON.stringify([...twice.keys()]),
  });
  const labelKey = [
    ...findingIds([
      { ns: 'partner', key: 'badges.first_drill.label', rule: 'title-case', token: 'First Drill' },
    ]).keys(),
  ][0];
  out.push({
    name: 'CONTROL: an id for a key ending in .label never reads as a label:<name> reference',
    // The pattern check:ci-label-refs (rediacc_ci.quality.label_references) sweeps .ci/config with.
    ok: !/(?<![\w-])label:[A-Za-z0-9._-]+/.test(labelKey),
    detail: labelKey,
  });
  const cur = findingIds([{ ns: 'a', key: 'k', rule: 'british', token: 'licence' }]);
  const v = compare(cur, ['a:k british:licence', 'a:gone title-case:Old Title']);
  out.push(
    {
      name: 'SILENT: a baselined finding is not fresh',
      ok: v.fresh.length === 0 && v.baselined === 1,
      detail: JSON.stringify(v),
    },
    {
      name: 'CONTROL: a baselined finding that is gone is reported stale',
      ok: v.stale.join() === 'a:gone title-case:Old Title',
      detail: JSON.stringify(v.stale),
    },
    {
      name: 'CONTROL: a finding outside the baseline is fresh',
      ok: compare(cur, []).fresh.length === 1,
      detail: '',
    },
    { name: 'CONTROL: nothing scanned is vacuous', ok: isVacuous(0, 0, 0), detail: '' },
    {
      name: 'SILENT: the floors themselves are not vacuous',
      ok: !isVacuous(MIN_FILES, MIN_STRINGS, MIN_ROLES),
      detail: '',
    }
  );
  for (const c of sharedSelftestCases())
    out.push({ name: c.name, ok: c.ok, detail: c.detail ?? '' });
  return out;
}

// VACUITY FLOORS, measured 2026-12-11 (41 namespaces, 6,871 strings, 1,700-odd role strings):
// far below today, far above zero.
const MIN_FILES = 20;
const MIN_STRINGS = 3000;
const MIN_ROLES = 600;

export function isVacuous(files: number, strings: number, roles: number): boolean {
  return files < MIN_FILES || strings < MIN_STRINGS || roles < MIN_ROLES;
}

function main(): void {
  requireControls('account-i18n-casing controls', controls);
  if (foldedControl(() => import('../__tests__/check-account-i18n-casing.control.ts'))) return;

  const enDir = submodulePath('private/account/web/src/i18n/locales/en');
  if (!requireSubmodule('account portal English copy', [path.join(enDir, 'common.json')]))
    process.exit(0);
  const files = readdirSync(enDir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  let strings = 0;
  let roles = 0;
  const findings: Finding[] = [];
  for (const f of files) {
    const scan = scanNamespace(
      f.slice(0, -5),
      JSON.parse(readFileSync(path.join(enDir, f), 'utf8')) as unknown
    );
    strings += scan.strings;
    roles += scan.roles;
    findings.push(...scan.findings);
  }
  if (isVacuous(files.length, strings, roles)) {
    console.error(
      `${RED}✗${NC} VACUOUS: ${files.length} namespace(s), ${strings} string(s), ${roles} heading/label/button/tab string(s); floors ${MIN_FILES}, ${MIN_STRINGS} and ${MIN_ROLES}. The gate is not seeing the copy, so its green would mean nothing.`
    );
    process.exit(1);
  }
  const current = findingIds(findings);
  // The committed baseline is the only one read. An override from the environment would let any
  // shell turn the gate green with a baseline of its own (review d38dc677.2), so it is refused;
  // the control harness proves staleness by fixing a string in its mirror instead.
  if (process.env.ACCOUNT_I18N_CASING_BASELINE !== undefined) {
    console.error(
      `${RED}✗${NC} ACCOUNT_I18N_CASING_BASELINE is refused: the gate reads only .ci/config/account-i18n-casing.json. Unset it.`
    );
    process.exit(1);
  }
  const baselineFile = path.join(REPO_ROOT, '.ci/config/account-i18n-casing.json');
  const baselineRel = path.relative(REPO_ROOT, baselineFile);

  if (process.argv.includes('--write-baseline')) {
    const ok = commitBaseline({
      path: baselineFile,
      label: baselineRel,
      noun: 'copy-casing finding',
      key: 'findings',
      note: [
        'Shrink-only baseline of scripts/gates/check-account-i18n-casing.ts (PLAN-settings-ui-gates.md SU8c).',
        'Ids are <en namespace>:<key path> <rule>:<token>[#n]. The settings-ui migration batches drain it; it never grows.',
        'Drain with: npx tsx scripts/gates/check-account-i18n-casing.ts --write-baseline',
      ],
      current: [...current.keys()].sort(),
      firstSeed: process.argv.includes('--first-seed'),
      read: (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null),
      write: (p, body) => writeFileSync(p, body),
    });
    process.exit(ok ? 0 : 1);
  }

  if (!existsSync(baselineFile)) {
    console.error(`${RED}✗${NC} ${baselineRel} is missing; the shrink-only baseline must exist.`);
    process.exit(1);
  }
  const baseline = (JSON.parse(readFileSync(baselineFile, 'utf8')) as { findings?: string[] })
    .findings;
  if (!Array.isArray(baseline)) {
    console.error(`${RED}✗${NC} ${baselineRel}: expected { "findings": [ ... ] }.`);
    process.exit(1);
  }
  const v = compare(current, baseline);
  const byRule = RULES.map((r) => `${r} ${findings.filter((f) => f.rule === r).length}`).join(', ');
  const shape = `${files.length} en namespace(s), ${strings} string(s), ${roles} heading/label/button/tab string(s); ${current.size} finding(s) (${byRule}), ${v.baselined} baselined in ${baselineRel}.`;
  const items = [
    ...v.fresh.map(
      ({ finding: f }) =>
        `locales/en/${f.ns}.json ${f.key}: [${f.rule}] ${JSON.stringify(f.token)}: ${REMEDY[f.rule]}`
    ),
    ...v.stale.map(
      (id) =>
        `STALE baseline entry ${id}: the finding is gone; drain it with \`npx tsx scripts/gates/check-account-i18n-casing.ts --write-baseline\``
    ),
  ];
  if (items.length > 0) {
    refuseFindings({
      header: `\n${RED}✗${NC} ${v.fresh.length} new copy finding(s), ${v.stale.length} stale baseline entr(ies) in the account portal's English copy:\n`,
      items,
      limit: 80,
      remedy: [
        `\n${shape}`,
        'Sentence case and American spelling (rulings R4 and the 2026-12-06 correction, agent/plans/PLAN-settings-ui-gates.md SU8c). Fix the string, then the 12 other locales (docs/i18n/CONVENTIONS.md). Do not add it to the baseline.',
      ],
    });
  }
  console.log(`${GREEN}✓${NC} ${shape}`);
}

if (isEntryPoint(import.meta.filename)) main();
