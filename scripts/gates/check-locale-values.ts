#!/usr/bin/env tsx
/**
 * One table-driven gate for the rules that judge a single translated value against its English
 * source: placeholder parity, eaten currency amounts, rdc flags and the Portuguese register. Each rule is one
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
 * cli-flags: the `--flag` tokens must equal English's; a person types them as they stand.
 * pt-register: Portuguese says "utilizador", never the Brazilian "usuário" (review 769b0a28.3).
 * An untranslated value is check-translation-completeness.ts' to judge, in every set.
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
import { LOCALE_SETS, loadLocale, SOURCE_LOCALE, translatedLocales } from '../lib/locale-sets.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import { requireSubmodule } from '../lib/submodule-presence.js';

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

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
  /** The one language the rule is about; absent for a rule every language is held to. */
  locale?: string;
  /** The findings for one value; empty when it is fine. */
  judge: (en: string, loc: string) => string[];
  controls: Control[];
  hint: string;
}

const PLACEHOLDER = /\{\{(\w+)\}\}/g;
/** A long option as a whole token: `--machine`, never the inside of `a--b`. */
const CLI_FLAG = /(?<![\w-])--[a-z][a-z0-9-]*/g;
const BRAZILIAN_USER = /usu[aá]rio/i;
const SENTINEL = /⟦\d+⟧/g;
const EN_TR = 'How we stack up against other vendors on the tech, not the price tag';

const RULES: Rule[] = [
  {
    id: 'placeholders',
    sets: ['www', 'account-web', 'account-emails'],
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
    id: 'cli-flags',
    sets: ['www', 'account-web', 'account-emails'],
    judge: (en, loc) => [
      ...only(names(en, CLI_FLAG, 0), names(loc, CLI_FLAG, 0)).map((f) => `LOST the flag ${f}`),
      ...only(names(loc, CLI_FLAG, 0), names(en, CLI_FLAG, 0)).map(
        (f) => `INVENTED the flag ${f} (English does not name it)`
      ),
    ],
    hint: 'A flag is typed as it stands: it is never translated, inflected or left out.',
    controls: [
      {
        name: 'a translated flag fires',
        en: 'Specify a machine with `--machine`',
        loc: 'Geben Sie mit `--maschine` eine Maschine an',
        fires: true,
      },
      {
        name: 'a case ending glued to a flag fires',
        en: 'Rotate it without --current.',
        loc: 'Pööra see ilma --current-ita.',
        fires: true,
      },
      {
        name: 'a flag that lost its dashes fires',
        en: 'Pass --proxy to go through it',
        loc: 'Mit proxy geht es darüber',
        fires: true,
      },
      {
        name: 'the same flag beside CJK punctuation is silent',
        en: 'formats via `--output`:',
        loc: '--output、複数の形式',
        fires: false,
      },
      {
        name: 'dashes inside a word or a rule are silent',
        en: 'a rule',
        loc: 'a--b --- c',
        fires: false,
      },
    ],
  },
  {
    id: 'pt-register',
    sets: ['www', 'account-web', 'account-emails'],
    locale: 'pt',
    judge: (_en, loc) =>
      BRAZILIAN_USER.test(loc)
        ? ['says the Brazilian "usuário"; European Portuguese says "utilizador"']
        : [],
    hint: 'The Portuguese texts are European Portuguese.',
    controls: [
      {
        name: 'the Brazilian word fires',
        en: 'The user did not confirm',
        loc: 'O Usuário não confirmou',
        fires: true,
      },
      {
        name: 'the European word is silent',
        en: 'The user did not confirm',
        loc: 'O utilizador não confirmou',
        fires: false,
      },
    ],
  },
];

/** The rules one language is held to. */
const rulesFor = (rules: Rule[], locale: string): Rule[] =>
  rules.filter((r) => r.locale === undefined || r.locale === locale);

/** Run every rule's controls; returns the failures. */
export function runControls(rules: Rule[] = RULES): string[] {
  const bad: string[] = [];
  for (const r of rules)
    for (const c of r.controls) {
      const fired = r.judge(c.en, c.loc).length > 0;
      if (fired !== c.fires) bad.push(`${r.id}: ${c.name} (fired=${fired}, wanted ${c.fires})`);
    }
  const scoped = (locale: string): boolean =>
    rulesFor(RULES, locale).some((r) => r.id === 'pt-register');
  if (!scoped('pt') || scoped('de'))
    bad.push('pt-register: read for a language other than Portuguese, or not for Portuguese');
  const plural = { day_one: 'Once a day', day_other: 'Every {{count}} days' };
  const holds = (locale: string, text: string) =>
    RULES[0].judge(placeholderSource(plural, 'day_one', locale, text), text).length === 0;
  if (!holds('ru', 'Раз в {{count}} день'))
    bad.push('placeholders: 21 in the form for one is refused');
  if (holds('de', 'Alle {{count}} Tage'))
    bad.push('placeholders: a number in a form for 1 alone passes');
  if (!holds('de', 'Einmal am Tag')) bad.push('placeholders: a form for 1 alone has to name it');
  return bad;
}

const ONE_OF_MANY = new Map<string, boolean>();
/** Whether the form for one also stands for 21 or 101 in a language, as in Russian and Latvian. */
function oneHoldsMore(locale: string): boolean {
  let more = ONE_OF_MANY.get(locale);
  if (more === undefined) {
    const rules = new Intl.PluralRules(locale);
    more = [21, 101].some((n) => rules.select(n) === 'one');
    ONE_OF_MANY.set(locale, more);
  }
  return more;
}

/**
 * The English text that the placeholders of a translation follow. English may say "once a day" for one; a language whose
 * form for one also stands for 21 names the number there, so that form may follow the plural one.
 */
export function placeholderSource(
  english: Readonly<Record<string, string>>,
  key: string,
  locale: string,
  text: string
): string {
  const other = key.endsWith('_one') ? english[key.replace(/_one$/, '_other')] : undefined;
  return other && text.includes('{{count}}') && oneHoldsMore(locale) ? other : english[key];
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
      missing.push(`[${set.name}] ${path.relative(REPO_ROOT, set.dir)} does not exist`);
      continue;
    }
    counts.sets++;
    const english = loadLocale(set, SOURCE_LOCALE);
    let locales: string[];
    try {
      locales = translatedLocales(set);
    } catch (error) {
      missing.push((error as Error).message);
      continue;
    }
    for (const locale of locales) {
      counts.files++;
      for (const [key, value] of Object.entries(loadLocale(set, locale))) {
        const en = english[key];
        if (en === undefined) continue;
        for (const r of rulesFor(rules, locale))
          for (const f of r.judge(
            r.id === 'placeholders' ? placeholderSource(english, key, locale, value) : en,
            value
          )) {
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
