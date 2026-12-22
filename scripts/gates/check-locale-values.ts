#!/usr/bin/env tsx
/**
 * One table-driven gate for the rules that judge a single translated value against its English
 * source: placeholder parity, eaten currency amounts and untranslated fallbacks. Each rule is one
 * row in RULES (the sets it reads, a judge, its controls); the scan and the control run are shared.
 * It replaces three single-rule gates
 * (agent/plans/PLAN-tooling-code-reduction.md CR4, the pattern-only i18n and locale members).
 *
 * placeholders: a locale's `{{name}}` set must equal English's. DROPPED loses information, INVENTED
 *   renders literally to the reader, and a naturalization mask sentinel (`⟦n⟧`, U+27E6 digits
 *   U+27E7) English does not carry is an unrestored product name. Compared as sets, not counts.
 * currency: a value equal to English with every `$<digit>` deleted lost a currency amount to an
 *   unescaped `$n` backreference (Arabic shipped `.88M` for `$4.88M`, 2026-08-27). Legitimate
 *   localisation, where the amount is rewritten wholesale, does not match.
 * untranslated: a value byte-identical to English and at least MIN_LENGTH long is the sync
 *   fallback, not a translation (`commands.repo.promote.confirm` shipped in English in all twelve
 *   locales). A value with no prose left after placeholders, flags and live command words cannot
 *   differ from English and is exempt by construction, so there is no allowlist to go stale.
 *
 * `--selftest` runs only the controls: every rule must fire on its planted defect and stay silent
 * on the legitimate look-alike. A plain run also runs them first, so a regex that stopped matching
 * fails the gate instead of reporting a clean tree.
 *
 * ---- gate ----
 * step: i18n locale values
 * needs: node, submodules
 * id: check:ci-locale-values
 * lane: quality-i18n
 * ---- end gate ----
 */
import fs from 'node:fs';
import path from 'node:path';
import { isEntryPoint } from '../lib/entry-point.js';
import { requireSubmodule, submodulePath } from '../lib/submodule-presence.js';

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const SOURCE = 'en';
/** Below this an identical value is not evidence: "OK", "ID", a product name. The shortest real defect was 38. */
const MIN_LENGTH = 30;

/** `flat` sets keep one JSON per locale (www/ja.json), `dir` sets a directory per locale of JSON files (cli/ja/cli.json). */
interface LocaleSet {
  name: string;
  dir: string;
  layout: 'flat' | 'dir';
  /** The `.git` entry of the private submodule the set lives in; absent for in-tree sets. */
  submoduleMarker?: string;
}

const LOCALE_SETS: LocaleSet[] = [
  { name: 'cli', dir: path.join(ROOT, 'packages/cli/src/i18n/locales'), layout: 'dir' },
  { name: 'www', dir: path.join(ROOT, 'packages/www/src/i18n/translations'), layout: 'flat' },
  {
    name: 'account-web',
    dir: submodulePath('private/account/web/src/i18n/locales'),
    layout: 'dir',
    submoduleMarker: submodulePath('private/account/.git'),
  },
];

type Flat = Record<string, string>;

function flatten(node: unknown, prefix = '', out: Flat = {}): Flat {
  if (typeof node === 'string') out[prefix] = node;
  else if (node && typeof node === 'object')
    for (const [k, v] of Object.entries(node as Record<string, unknown>))
      flatten(v, prefix ? `${prefix}.${k}` : k, out);
  return out;
}

function load(set: LocaleSet, locale: string): Flat {
  if (set.layout === 'flat')
    return flatten(JSON.parse(fs.readFileSync(path.join(set.dir, `${locale}.json`), 'utf-8')));
  const out: Flat = {};
  const dir = path.join(set.dir, locale);
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json')))
    flatten(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')), f.replace(/\.json$/, ''), out);
  return out;
}

function localesOf(set: LocaleSet): string[] {
  const names = fs.readdirSync(set.dir);
  return (
    set.layout === 'flat'
      ? names
          .filter((f) => f.endsWith('.json') && f !== `${SOURCE}.json`)
          .map((f) => f.slice(0, -5))
      : names.filter((n) => n !== SOURCE && fs.statSync(path.join(set.dir, n)).isDirectory())
  ).sort();
}

function liveCommandWords(): Set<string> {
  const words = new Set<string>(['rdc']);
  type N = { name?: string; subcommands?: N[] };
  const walk = (n: N): void => {
    if (n.name) words.add(n.name.toLowerCase());
    for (const s of n.subcommands ?? []) walk(s);
  };
  walk(
    JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/cli/scripts/command-tree.json'), 'utf-8'))
  );
  return words;
}

let commandWords: Set<string> | undefined;
/** True when no translatable prose remains once placeholders and flag bodies are stripped. */
function isPureCommandOrFormat(value: string): boolean {
  commandWords ??= liveCommandWords();
  const bare = value.replace(/\{\{\w+\}\}/g, ' ').replace(/(^|\s)-{1,2}[a-zA-Z][\w-]*/g, ' ');
  for (const [word] of bare.matchAll(/[A-Za-z]{2,}/g))
    if (!commandWords.has(word.toLowerCase())) return false;
  return true;
}

const names = (s: string, re: RegExp, group: number): Set<string> =>
  new Set([...s.matchAll(re)].map((m) => m[group]));
const only = (a: Set<string>, b: Set<string>): string[] =>
  [...a].filter((x) => !b.has(x)).sort(byCodeUnit);

interface Control {
  name: string;
  en: string;
  loc: string;
  fires: boolean;
}

interface Rule {
  id: string;
  /** The locale sets the rule reads. */
  sets: string[];
  /** The findings for one value; empty when it is fine. */
  judge: (en: string, loc: string) => string[];
  controls: Control[];
  hint: string;
}

const PLACEHOLDER = /\{\{(\w+)\}\}/g;
const SENTINEL = /⟦\d+⟧/g;
const EN_TR = 'How we stack up against other vendors on the tech, not the price tag';

const RULES: Rule[] = [
  {
    id: 'placeholders',
    sets: ['cli', 'www', 'account-web'],
    judge: (en, loc) => [
      ...only(names(en, PLACEHOLDER, 1), names(loc, PLACEHOLDER, 1)).map(
        (p) => `DROPPED {{${p}}} (information silently lost)`
      ),
      ...only(names(loc, PLACEHOLDER, 1), names(en, PLACEHOLDER, 1)).map(
        (p) => `INVENTED {{${p}}} (renders literally to the user)`
      ),
      ...only(names(loc, SENTINEL, 0), names(en, SENTINEL, 0)).map(
        (t) =>
          `UNRESTORED mask sentinel ${t} (replace it with the words English has, usually the product name)`
      ),
    ],
    hint: "A locale's placeholders must match English's exactly, and no mask sentinel may survive.",
    controls: [
      {
        name: 'the shipped tr leak "⟦0⟧ vs rakipler" fires',
        en: EN_TR,
        loc: '⟦0⟧ vs rakipler: teknik bazında',
        fires: true,
      },
      {
        name: 'a multi-digit sentinel beside a correct placeholder fires',
        en: 'Hello {{name}}',
        loc: 'Merhaba {{name}} ⟦12⟧',
        fires: true,
      },
      {
        name: 'the same tr value with the product name restored is silent',
        en: EN_TR,
        loc: 'Rediacc vs rakipler: teknik bazında',
        fires: false,
      },
      {
        name: 'look-alike brackets without digits, and plain [0], are silent',
        en: 'See note [0]',
        loc: 'Nota bakın [0] ⟦x⟧',
        fires: false,
      },
      {
        name: 'a dropped {{placeholder}} fires',
        en: 'Clusters: {{clusters}}',
        loc: 'Kümeler:',
        fires: true,
      },
      {
        name: 'an invented {{placeholder}} fires',
        en: 'Hello',
        loc: 'Merhaba {{companyName}}',
        fires: true,
      },
    ],
  },
  {
    id: 'currency',
    sets: ['www'],
    judge: (en, loc) =>
      en.includes('$') && loc !== en && loc === en.replace(/\$\d/g, '')
        ? ['lost the currency amount English carries (a `$<digit>` was eaten)']
        : [],
    hint: 'Restore the amount from English. These are headline figures on the page.',
    controls: [
      { name: 'the eaten `$4.88M` fires', en: '$4.88M', loc: '.88M', fires: true },
      { name: 'the eaten range `$90K–$300K` fires', en: '$90K–$300K', loc: '0K–00K', fires: true },
      {
        name: 'a wholesale rewrite of the amount is silent',
        en: '$4.62 million',
        loc: '462万ドル',
        fires: false,
      },
      { name: 'a value equal to English is silent', en: '$200/hr', loc: '$200/hr', fires: false },
      { name: 'a repaired value is silent', en: '$90K–$300K', loc: '$90K–$300K', fires: false },
    ],
  },
  {
    id: 'untranslated',
    sets: ['cli'],
    judge: (en, loc) =>
      loc === en && en.length >= MIN_LENGTH && !isPureCommandOrFormat(en)
        ? ['identical to English (the fallback, not a translation)']
        : [],
    hint: 'A value identical to English is the FALLBACK, not a translation.',
    controls: [
      {
        name: 'a long prose value identical to English fires',
        en: 'To revert the promotion, run the command below.',
        loc: 'To revert the promotion, run the command below.',
        fires: true,
      },
      {
        name: 'a translated value is silent',
        en: 'To revert the promotion, run the command below.',
        loc: 'Pour annuler la promotion, lancez la commande ci-dessous.',
        fires: false,
      },
      { name: 'a short identical value is silent', en: 'OK', loc: 'OK', fires: false },
      {
        name: 'a pure placeholder-and-flag value is silent',
        en: '{{alpha}} --force {{beta}} {{gamma}} {{delta}}',
        loc: '{{alpha}} --force {{beta}} {{gamma}} {{delta}}',
        fires: false,
      },
    ],
  },
];

/** Run every rule's controls; returns the failures. */
export function runControls(rules: Rule[] = RULES): string[] {
  const bad: string[] = [];
  for (const r of rules)
    for (const c of r.controls) {
      const fired = r.judge(c.en, c.loc).length > 0;
      if (fired !== c.fires) bad.push(`${r.id}: ${c.name} (fired=${fired}, wanted ${c.fires})`);
    }
  return bad;
}

function scan(): number {
  const findings = new Map<string, string[]>();
  const counts = { sets: 0, files: 0 };
  const missing: string[] = [];
  for (const set of LOCALE_SETS) {
    const rules = RULES.filter((r) => r.sets.includes(set.name));
    if (rules.length === 0) continue;
    // A private submodule that is not checked out skips LOCALLY and fails in CI (scripts/lib/submodule-presence.ts).
    if (
      set.submoduleMarker &&
      !requireSubmodule(`${set.name} locale values`, [set.submoduleMarker])
    )
      continue;
    if (!fs.existsSync(set.dir)) {
      missing.push(`[${set.name}] ${path.relative(ROOT, set.dir)} does not exist`);
      continue;
    }
    counts.sets++;
    const english = load(set, SOURCE);
    for (const locale of localesOf(set)) {
      counts.files++;
      for (const [key, value] of Object.entries(load(set, locale))) {
        const en = english[key];
        if (en === undefined) continue;
        for (const r of rules)
          for (const f of r.judge(en, value)) {
            const k = r.id;
            findings.set(k, [
              ...(findings.get(k) ?? []),
              `[${set.name}] ${locale}  ${key}\n      ${f}`,
            ]);
          }
      }
    }
  }
  if (missing.length > 0 || counts.files === 0) {
    console.error(`✗ locale set(s) missing or nothing scanned:\n  ${missing.join('\n  ')}`);
    return 1;
  }
  for (const r of RULES) {
    const list = findings.get(r.id);
    if (!list) continue;
    console.error(`✗ locale values: ${r.id} (${list.length})\n`);
    for (const l of list) console.error(`  ${l}`);
    console.error(`\n  ${r.hint}\n`);
  }
  if (findings.size > 0) return 1;
  const total = RULES.reduce((n, r) => n + r.controls.length, 0);
  console.log(
    `✓ Locale values hold: ${RULES.map((r) => r.id).join(', ')} (${counts.sets} sets, ${counts.files} locale files, ${total} controls passed)`
  );
  return 0;
}

if (isEntryPoint(import.meta.filename)) {
  const bad = runControls();
  if (bad.length > 0) {
    for (const b of bad) console.error(`  FAIL  ${b}`);
    console.error('✗ a control failed; this gate cannot be trusted to see these defects.');
    process.exit(1);
  }
  if (process.argv.includes('--selftest')) {
    console.log(
      `✓ control: ${RULES.reduce((n, r) => n + r.controls.length, 0)} cases across ${RULES.length} rules`
    );
    process.exit(0);
  }
  process.exit(scan());
}
