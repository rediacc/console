#!/usr/bin/env tsx
/**
 * i18n-stamp-keys: record a naturalization fingerprint for hand-naturalized www keys that
 * live OUTSIDE the pipeline's surfaces.
 *
 * WHY THIS EXISTS. `check-i18n-ledger-growth.ts` requires every NEW English key to arrive
 * with a fingerprint in `.naturalized-hashes.json` for every locale. The only stamping tool
 * was `private/growth/i18n_pipeline ./run.sh --mark-done --group <selector>`, and that
 * pipeline only knows the homepage/marketing/persona/solution surfaces: on the legal pages
 * it printed "0 stamped, 0 failed parity, 0 stale scanned, 2027 orphans" (measured
 * 2026-11-11 with `--lang de --group pages.termsOfService`). A key no tool can stamp keeps
 * the growth gate red forever, which invites exactly the `--all-stale` shortcut that once
 * stamped 23,561 keys to close 12.
 *
 * WHAT IT WRITES. The fingerprint is the English CRC32 computed by `flattenAndHash` from
 * scripts/lib/crc32.ts, the same function `check-i18n-naturalization.ts` compares against,
 * keyed by the same dotted flat key (array indices as `.0`). Existing ledger entries are
 * never rewritten and never reordered: new entries are appended per language, and the file
 * is re-serialized in the pipeline's own shape (two-space indent, non-ASCII unescaped,
 * trailing newline). An already-stamped key is left alone whether fresh or stale; restamping
 * a stale key would hide the very drift the naturalization gate exists to report.
 *
 * --restamp is the one exception (PLAN-legal-wording-consistency D8): an existing entry is
 * rewritten in place, keeping its position, only where it is stale AND the locale value
 * differs from `git show <rev>:<locale file>`, <rev> being HEAD or the --since value (the key
 * was re-translated after <rev>), under the same refusals as a new stamp. A stale key whose locale value equals HEAD
 * is listed ("unchanged") and left alone, so drift stays visible.
 *
 * WHAT IT REFUSES, per key: a missing or empty locale value; a value byte-identical to
 * English unless the key is structural (`.id` anchors, `.slug`, `.methodologyHref` paths, `rdc` lines under `.command`), the word is the same in that language (SAME_WORD), or the value carries no
 * letters at all; a {{placeholder}} set that differs from English. Refused keys are listed
 * and left unstamped, and the run exits 1, mirroring the pipeline's --mark-done contract.
 * It refuses an empty prefix: there is no whole-catalog mode.
 *
 * --confirm goes with --restamp and says that somebody read the unchanged translation and that it still says what the new
 * English says, for example after a change of spelling. Every --prefix is then one whole key, never a group.
 *
 * Usage:
 *   npx tsx scripts/gen/i18n-stamp-keys.ts --prefix <key-prefix> [--prefix ...] [--lang <l> ...] [--restamp [--since <rev>] [--confirm]] [--write]
 *
 * Without --write it lists what would be stamped and writes nothing.
 *
 * Exit codes: 0 every targeted key stamped or already stamped; 1 a key was refused or a file
 * could not be read; 2 usage error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_LOCALE, isSiteLocale, NON_ENGLISH_LOCALES } from '@rediacc/locales';
import { CLI_CONTRACT } from '../../packages/shared/src/cli-contract/data/contract.generated.js';
import { rightAsInEnglish } from '../gates/check-translation-completeness.js';
import { flattenAndHash } from '../lib/crc32.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { type Glossary, readGlossary, sameWordsInBoth } from '../lib/glossary.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_TRANSLATIONS_DIR = path.join(HERE, '../../packages/www/src/i18n/translations');
const LEDGER_NAME = '.naturalized-hashes.json';

type Json = Record<string, unknown>;
export type Ledger = Json & { languages?: Record<string, Record<string, string>> };

/** Same walk as flattenAndHash, keeping the string values instead of their CRCs. */
export function flattenValues(node: unknown, prefix = '', out: Record<string, string> = {}) {
  if (Array.isArray(node)) {
    node.forEach((v, i) => flattenValues(v, prefix ? `${prefix}.${i}` : String(i), out));
  } else if (node !== null && typeof node === 'object') {
    for (const [k, v] of Object.entries(node as Json)) {
      flattenValues(v, prefix ? `${prefix}.${k}` : k, out);
    }
  } else if (typeof node === 'string') {
    out[prefix] = node;
  }
  return out;
}

const PLACEHOLDER = /\{\{[^}]*\}\}/g;
const placeholders = (s: string) => (s.match(PLACEHOLDER) ?? []).sort().join('\u0000');

const COMMANDS = new Map(CLI_CONTRACT.commands.map((c) => [c.pathKey, c]));

/** The program-wide flags of packages/cli/src/cli.ts, which the contract's commands do not list: flag to "takes a value". */
const GLOBAL_FLAGS = new Map(
  Object.entries({
    '-o': true,
    '--output': true,
    '--config': true,
    '-l': true,
    '--lang': true,
    '-q': false,
    '--quiet': false,
    '-y': false,
    '--yes': false,
    '--confirm-grand': true,
    '--fields': true,
    '--proxy': true,
    '--license-region': true,
    '--accept-terms': false,
    '--allow-stored-key': false,
    '-b': false,
    '--background': false,
  })
);

/**
 * Whether a value parses as one `rdc` command line of the CLI contract: a known command, known
 * flags, no more arguments than it takes (every word after `--` is one), and no sentence
 * punctuation closing a word, a quoted word included, or standing alone. A sentence that merely
 * opens with a command is prose and needs a translation.
 */
function isCommandLine(value: string): boolean {
  const words = value.match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
  // The split leaves the dot of `"docker ps".` as a word of its own.
  const closesSentence = (w: string) => /(?:^|[\p{L}\p{N}>])[.,;:!?]+$/u.test(w);
  if (words[0] !== 'rdc' || words.some(closesSentence)) return false;
  let end = words.length;
  while (end > 1 && !COMMANDS.has(words.slice(1, end).join(' '))) end--;
  const command = COMMANDS.get(words.slice(1, end).join(' '));
  if (!command) return false;
  let args = 0;
  for (let i = end; i < words.length; i++) {
    const word = words[i];
    if (word === '--') {
      args += words.length - i - 1;
      break;
    }
    if (!word.startsWith('-')) {
      args++;
      continue;
    }
    const [flag, inline] = word.split('=', 2);
    const option = command.options.find(
      (o) => flag === `--${o.long}` || (o.short !== undefined && flag === `-${o.short}`)
    );
    const valueTaking = option ? option.valueTaking : GLOBAL_FLAGS.get(flag);
    if (valueTaking === undefined) return false;
    if (valueTaking && inline === undefined) i++;
  }
  return command.positionals.some((p) => p.variadic) || args <= command.positionals.length;
}

/** Words that a language spells like English, each for that language alone. */
const SAME_WORD: Readonly<Record<string, ReadonlySet<string>>> = {
  de: new Set(['Blog', 'Gold', 'Name', 'Test']),
  es: new Set(['Blog', 'Fork', 'No', 'Partners']),
  et: new Set(['Test']),
  fr: new Set(['Auto', 'Blog', 'Date', 'Note', 'Test']),
  it: new Set(['Africa', 'Blog', 'Flag', 'Fork', 'Gold', 'Home', 'No', 'Test']),
  // "Gold" is the name of a partner level.
  ja: new Set(['Gold']),
  pt: new Set(['Blog', 'Flag', 'Fork', 'Gold']),
  ru: new Set(['Gold']),
  tr: new Set(['Blog', 'Fork', 'Gold']),
  zh: new Set(['Gold']),
};

const GLOSSARIES = new Map<string, Glossary | null>();
/** The word list of a language: it names whole texts that read the same in both. */
function glossaryOf(lang: string): Glossary | null {
  if (!GLOSSARIES.has(lang)) GLOSSARIES.set(lang, readGlossary(path.join(HERE, '../..'), lang));
  return GLOSSARIES.get(lang) ?? null;
}

/** A value byte-identical to English is acceptable only where translating it is wrong. */
export function identicalAllowed(key: string, value: string, lang: string): boolean {
  if (SAME_WORD[lang]?.has(value)) return true;
  // A text that names rdc may be prose; the rule for command lines below decides.
  if (!/\brdc\b/.test(value) && rightAsInEnglish(value, key, lang)) return true;
  const list = glossaryOf(lang);
  if (list && sameWordsInBoth(list, value)) return true;
  // Provinces of Canada and parts of Ukraine: a name is translated only where a language has its own.
  if (/^pages\.availability\.areas\.[a-z-]+$/.test(key)) return true;
  if (/\.(id|slug)$/.test(key)) return true; // anchors and URL slugs stay byte-identical
  if (/\.legend\.\d+\.tone$/.test(key)) return true; // the colour role a diagram's legend reads, a name of the visual kit
  // A site path stays byte-identical, but only a value that is one: a lowercase slug path (`/blog/x`), never a sentence or a capitalised word like `/Methodology`.
  if (key.endsWith('.methodologyHref') && /^\/[a-z0-9][a-z0-9\-/]*$/.test(value)) return true;
  // A command typed as it stands is the same in every language.
  if (key.endsWith('.command') && isCommandLine(value)) return true;
  return !/\p{L}/u.test(value); // numbers, symbols, punctuation only
}

export function underPrefix(key: string, prefixes: readonly string[]): boolean {
  return prefixes.some((p) => key === p || key.startsWith(`${p}.`));
}

export interface LangPlan {
  stamp: [string, string][];
  refused: { key: string; reason: string }[];
  alreadyStamped: number;
  /** --restamp only: stale entries whose locale value changed since HEAD, rewritten in place. */
  restamp: [string, string][];
  /** --restamp only: stale entries whose locale value equals HEAD, listed and left alone. */
  unchanged: string[];
}

/**
 * The whole judgement, pure so the control drives the same code the CLI does.
 * `enHashes` must come from flattenAndHash so the fingerprint is the gate's own.
 */
export function planStamps(input: {
  enValues: Record<string, string>;
  enHashes: Record<string, string>;
  localeValues: Record<string, Record<string, string>>;
  ledger: Ledger;
  prefixes: readonly string[];
  langs: readonly string[];
  /** Flattened locale values at HEAD per language; its presence turns --restamp on. */
  headValues?: Record<string, Record<string, string>>;
  confirm?: boolean;
}): Record<string, LangPlan> {
  validatePrefixes(input.prefixes);
  const keys = Object.keys(input.enHashes).filter((k) => underPrefix(k, input.prefixes));
  const plans: Record<string, LangPlan> = {};
  for (const lang of input.langs) {
    const stamped = input.ledger.languages?.[lang] ?? {};
    const loc = input.localeValues[lang] ?? {};
    const plan: LangPlan = {
      stamp: [],
      refused: [],
      alreadyStamped: 0,
      restamp: [],
      unchanged: [],
    };
    for (const key of keys) {
      const en = input.enValues[key];
      const tr = loc[key];
      const exists = Object.hasOwn(stamped, key);
      if (exists) {
        const head = input.headValues?.[lang];
        if (!head || stamped[key] === input.enHashes[key]) {
          plan.alreadyStamped++;
          continue;
        }
        const confirmed = input.confirm && input.prefixes.includes(key);
        if (Object.hasOwn(head, key) && head[key] === tr && !confirmed) {
          plan.unchanged.push(key);
          continue;
        }
      }
      if (typeof tr !== 'string' || (!tr.trim() && en.trim())) {
        plan.refused.push({ key, reason: 'locale value missing or empty' });
      } else if (tr === en && !identicalAllowed(key, tr, lang)) {
        plan.refused.push({ key, reason: `identical to English: ${JSON.stringify(en)}` });
      } else if (placeholders(tr) !== placeholders(en)) {
        plan.refused.push({ key, reason: 'placeholder set differs from English' });
      } else {
        (exists ? plan.restamp : plan.stamp).push([key, input.enHashes[key]]);
      }
    }
    plans[lang] = plan;
  }
  return plans;
}

export function validatePrefixes(prefixes: readonly string[]): void {
  if (prefixes.length === 0) throw new Error('at least one --prefix is required');
  for (const p of prefixes) {
    if (!p.trim() || p.startsWith('.') || p.endsWith('.')) {
      throw new Error(`refusing prefix ${JSON.stringify(p)}: no whole-catalog mode exists`);
    }
  }
}

/** Append new entries per language; never rewrites or reorders an existing one. */
export function applyStamps(ledger: Ledger, plans: Record<string, LangPlan>): void {
  ledger.languages ??= {};
  for (const [lang, plan] of Object.entries(plans)) {
    const entries = (ledger.languages[lang] ??= {});
    for (const [key, crc] of plan.stamp) {
      if (!Object.hasOwn(entries, key)) entries[key] = crc;
    }
    // Assigning an existing key keeps its position in the object.
    for (const [key, crc] of plan.restamp) entries[key] = crc;
  }
}

export const serializeLedger = (ledger: Ledger) => `${JSON.stringify(ledger, null, 2)}\n`;

interface Args {
  prefixes: string[];
  langs: string[];
  write: boolean;
  restamp: boolean;
  /** --restamp only: the revision the comparison base is read from; HEAD by default. */
  since: string | undefined;
  /** --restamp only: the unchanged translations of the named keys were read and still fit. */
  confirm: boolean;
}

export function parseArgs(argv: readonly string[]): Args {
  const args: Args = {
    prefixes: [],
    langs: [],
    write: false,
    restamp: false,
    since: undefined,
    confirm: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--write') args.write = true;
    else if (a === '--restamp') args.restamp = true;
    else if (a === '--confirm') args.confirm = true;
    else if (a === '--since') {
      const v = argv[++i];
      if (v === undefined || v === '' || v.startsWith('-')) {
        throw new Error('--since needs a revision');
      }
      args.since = v;
    } else if (a === '--prefix' || a === '--lang') {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      (a === '--prefix' ? args.prefixes : args.langs).push(v);
    } else throw new Error(`unknown argument: ${a}`);
  }
  validatePrefixes(args.prefixes);
  if (args.since !== undefined && !args.restamp) {
    throw new Error('--since only applies with --restamp');
  }
  if (args.confirm && !args.restamp) throw new Error('--confirm only applies with --restamp');
  for (const l of args.langs) {
    if (!isSiteLocale(l) || l === DEFAULT_LOCALE) {
      throw new Error(`--lang ${l} is not a non-English site locale (@rediacc/locales)`);
    }
  }
  if (args.langs.length === 0) args.langs = [...NON_ENGLISH_LOCALES];
  return args;
}

/** Flattened values of `<lang>.json` as committed at `rev` (HEAD by default); `{}` when the file is not in that revision's tree, so every key reads as changed. A bad revision, a non-git directory or an unparsable file throws with its own cause. */
export function gitHeadValues(dir: string, lang: string, rev = 'HEAD'): Record<string, string> {
  const git = (args: string[]): string =>
    execFileSync('git', args, {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
    });
  try {
    git(['rev-parse', '--verify', '--quiet', `${rev}^{commit}`]);
  } catch {
    throw new Error(`cannot resolve revision ${rev} in ${dir}; --restamp needs a git tree`);
  }
  // Only a path absent from the revision's tree reads as {}: a listing that fails, or a `show` that fails for a path the tree names (corrupt object, I/O error), throws with its own cause.
  let listed: string;
  try {
    listed = git(['ls-tree', '--name-only', rev, '--', `${lang}.json`]);
  } catch (e) {
    throw new Error(`cannot list ${lang}.json at ${rev} in ${dir}: ${(e as Error).message}`);
  }
  if (listed.trim() === '') return {};
  let raw: string;
  try {
    raw = git(['show', `${rev}:./${lang}.json`]);
  } catch (e) {
    throw new Error(`git show ${rev}:${lang}.json failed: ${(e as Error).message}`);
  }
  try {
    return flattenValues(JSON.parse(raw));
  } catch (e) {
    throw new Error(`${rev}:${lang}.json is not readable JSON: ${(e as Error).message}`);
  }
}

export function run(
  argv: readonly string[],
  dir: string,
  headReader: (dir: string, lang: string, rev: string) => Record<string, string> = gitHeadValues
): number {
  let args: Args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    process.stderr.write(`i18n-stamp-keys: ${(e as Error).message}\n`);
    return 2;
  }
  const read = (name: string) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
  const enTree = read('en.json') as Json;
  const ledgerPath = path.join(dir, LEDGER_NAME);
  const ledgerRaw = fs.readFileSync(ledgerPath, 'utf8');
  const ledger = JSON.parse(ledgerRaw) as Ledger;
  if (serializeLedger(JSON.parse(ledgerRaw) as Ledger) !== ledgerRaw) {
    process.stderr.write(
      `i18n-stamp-keys: ${ledgerPath} is not in the pipeline's serialized shape; refusing ` +
        'to rewrite it (a write would reformat unrelated lines).\n'
    );
    return 1;
  }
  const localeValues: Record<string, Record<string, string>> = {};
  for (const l of args.langs) {
    const file = path.join(dir, `${l}.json`);
    if (!fs.existsSync(file)) {
      process.stderr.write(`i18n-stamp-keys: ${file} does not exist for site locale ${l}\n`);
      return 1;
    }
    localeValues[l] = flattenValues(read(`${l}.json`));
  }
  let headValues: Record<string, Record<string, string>> | undefined;
  if (args.restamp) {
    try {
      headValues = Object.fromEntries(
        args.langs.map((l) => [l, headReader(dir, l, args.since ?? 'HEAD')])
      );
    } catch (e) {
      process.stderr.write(`i18n-stamp-keys: ${(e as Error).message}\n`);
      return 1;
    }
  }
  const enHashes = flattenAndHash(enTree, '');
  const plans = planStamps({
    enValues: flattenValues(enTree),
    enHashes,
    localeValues,
    ledger,
    prefixes: args.prefixes,
    langs: args.langs,
    headValues,
    confirm: args.confirm,
  });
  const matched = Object.keys(enHashes).filter((k) => underPrefix(k, args.prefixes)).length;
  if (matched === 0) {
    process.stderr.write(
      `i18n-stamp-keys: no English key under ${args.prefixes.join(', ')}; nothing to stamp.\n`
    );
    return 1;
  }

  let refusedTotal = 0;
  const verb = args.write ? 'stamped' : 'would stamp';
  const rverb = args.write ? 'restamped' : 'would restamp';
  for (const lang of args.langs) {
    const p = plans[lang];
    refusedTotal += p.refused.length;
    process.stdout.write(
      `  ${lang}: ${verb} ${p.stamp.length}, already stamped ${p.alreadyStamped}, ` +
        (args.restamp ? `${rverb} ${p.restamp.length}, unchanged ${p.unchanged.length}, ` : '') +
        `refused ${p.refused.length}\n`
    );
    if (!args.write) for (const [k] of p.stamp) process.stdout.write(`    + ${k}\n`);
    if (!args.write) for (const [k] of p.restamp) process.stdout.write(`    ~ ${k}\n`);
    for (const k of p.unchanged)
      process.stdout.write(
        `    = ${k}: stale, locale value unchanged since ${args.since ?? 'HEAD'}\n`
      );
    for (const r of p.refused) process.stdout.write(`    ! ${r.key}: ${r.reason}\n`);
  }
  if (args.write) {
    applyStamps(ledger, plans);
    const next = serializeLedger(ledger);
    // tree-write: safe the target is the caller's ledger; check:ci-standalone-selftests enters this module through i18n-stamp-keys.control.ts, which points it at a file under mkdtemp (os.tmpdir()), never the repo ledger
    if (next !== ledgerRaw) fs.writeFileSync(ledgerPath, next);
  } else {
    process.stdout.write('dry run: nothing written (pass --write to stamp)\n');
  }
  if (refusedTotal > 0) {
    process.stderr.write(
      `i18n-stamp-keys: ${refusedTotal} key(s) refused and left unstamped; fix the locale ` +
        'value from the English source, then rerun.\n'
    );
    return 1;
  }
  return 0;
}

// The CLI runs against every translations dir listed here (one today), the same shape sync-translations.ts uses for its locale dirs; run() takes the dir as a parameter so the control can hand it a mkdtemp fixture.
const TRANSLATIONS_DIRS = [DEFAULT_TRANSLATIONS_DIR];

if (isEntryPoint(import.meta.filename)) {
  for (const d of TRANSLATIONS_DIRS) {
    process.exitCode = Math.max(Number(process.exitCode ?? 0), run(process.argv.slice(2), d));
  }
}
