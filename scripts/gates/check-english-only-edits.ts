#!/usr/bin/env node
/**
 * Gate: an English text must not change its meaning while a translation stays as it was.
 *
 * It is the mirror of check-locale-only-edits.ts, which asks "this translation changed, did its English change too?".
 *
 * WHY. The hash manifests hold one hash for each English key, and the generator renews it for all languages at once. So
 * an English text can say something new, the translations can still say the old thing, and hashes and completeness are
 * green. It happened: English changed what a step does, and twelve languages went on describing the old one.
 *
 * THE RULE. For every key whose English differs between the base and the working tree, each language that had a value at
 * the base must have a different value now, or stand in .ci/config/translations-still-right.json with a reason. The base
 * is the merge base with origin/main; for private/account it is the commit that the merge base points to.
 *
 * NOT JUDGED
 *   - English that changed only in letter case, white space, punctuation or British and American spelling (sameMeaning)
 *   - a key that is new in English, or that a language did not have at the base or does not have now (completeness)
 *   - a value that equals the English of today (completeness and check:ci-locale-values)
 *   - the pages of the docs, which have validate:translation-freshness
 *   - a key that changed twice inside one range: only the two ends are compared
 *
 * THE LIST. An entry counts only while the English text still has the hash in it, so the next change of the English
 * asks again. An entry that this range does not need is counted and is no fault; --prune removes those.
 *
 * Usage:
 *   npx tsx scripts/gates/check-english-only-edits.ts [--selftest] [--base <ref>] [--prune]
 *
 * Exit codes:
 *   0 - every changed English text has new translations, or an entry
 *   1 - a translation was left behind, the list is broken, or the gate could not compare
 *   2 - usage error
 *
 * ---- gate ----
 * step: English-only edits
 * needs: node, submodules
 * id: check:ci-i18n-english-only
 * run: tsx scripts/gates/check-english-only-edits.ts --selftest
 * lane: quality-i18n
 * why: a visitor must not read the old meaning of a text in one language and the new one in another
 * ---- end gate ----
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { blockerContract } from '../lib/blocker-validator.js';
import { controlRecorder, refused, runControls } from '../lib/controls.js';
import { exitWithMainIfEntryPoint } from '../lib/entry-point.js';
import { gitIn, rangeArgs, readAt, resolveBase } from '../lib/git-base.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import { runDir } from '../lib/runtmp.js';
import { inCi, requireSubmodule, submodulePath } from '../lib/submodule-presence.js';

const NAME = 'check-english-only-edits';
const LIST = '.ci/config/translations-still-right.json';
const ACCOUNT = 'private/account';
const MIN_REASON = 20;
/** From this many entries with the same words on, a reason says nothing about any one of them. */
const SHARED_REASON = 24;

/** The texts of one file by their key. A key is the list of its parts as JSON: some names hold dots, so a joined key would be ambiguous. */
type Texts = Map<string, string>;

export interface Entry {
  /** The English file, from the root of the repository. */
  file: string;
  key: string[];
  /** hashOf the English text that the translations were compared with. */
  english: string;
  languages: 'all' | string[];
  reason: string;
}

interface Finding {
  file: string;
  key: string[];
  before: string;
  now: string;
  languages: string[];
  /** Every language that was compared for this key kept its text. */
  all: boolean;
  /** An entry exists, but for another English text. */
  oldEntry: boolean;
  quiet: boolean;
}

interface Result {
  /** English texts with a new meaning. */
  changed: number;
  /** Pairs of a language and such a text. */
  compared: number;
  findings: Finding[];
  used: Set<Entry>;
}

interface Catalog {
  /** The repository that holds the texts. */
  root: string;
  base: string;
  /** From the repository root to `root`, with a slash at the end, or empty. */
  prefix: string;
  /** `{lang}/` stands for one folder for each language, `{lang}.json` for one file. */
  pattern: string;
  /** True while a catalog may have no second language. */
  englishOnly?: boolean;
  /** Its texts are not quoted in a public log. */
  quiet?: boolean;
}

export const hashOf = (text: string): string =>
  createHash('sha256').update(text).digest('hex').slice(0, 12);

function textsOf(node: unknown, at: string[] = [], out: Texts = new Map()): Texts {
  if (typeof node === 'string') out.set(JSON.stringify(at), node);
  else if (node !== null && typeof node === 'object') {
    // An array gives its positions as keys.
    for (const [key, value] of Object.entries(node)) textsOf(value, [...at, key], out);
  }
  return out;
}

/** British to American, on lower case. Both texts pass through it, so only two different words that become one would be a fault. */
const SPELLINGS: readonly (readonly [RegExp, string])[] = [
  [/\blicenc(e|es|ed|ing)\b/g, 'licens$1'],
  [/([a-z]{4})is(e|es|ed|er|ers|ing|ation|ations|ational)\b/g, '$1iz$2'],
  [/\banalys(e|ed|er|ing)\b/g, 'analyz$1'],
  [/(cancel|label|model|signal|travel)l(ed|er|ers|ing|able)\b/g, '$1$2'],
  [/\b(toward|afterward)s\b/g, '$1'],
  [/(behavi|col|fav|hon)our/g, '$1or'],
  [/\bcentre(s?)\b/g, 'center$1'],
  [/\bcatalogue(s?)\b/g, 'catalog$1'],
  [/\bprogramme(s?)\b/g, 'program$1'],
  [/\b(enrol|fulfil)(s|ment)?\b/g, '$1l$2'],
  [/\bgrey\b/g, 'gray'],
];

function meaningOf(text: string): string {
  let out = text
    .toLowerCase()
    .replace(/['\u2019]/g, '')
    // Punctuation goes, but not where it carries a value: 1.5, 10:30, -5, a percent sign and a placeholder.
    .replace(/(\d[.,:](?=\d)|(?<!\S)-(?=\d)|[%{}])|\p{P}/gu, (_mark, kept?: string) => kept ?? ' ');
  for (const [british, american] of SPELLINGS) out = out.replace(british, american);
  return out.replace(/\s+/g, ' ').trim();
}

/** True when two English texts differ in nothing that a translation would show. */
export const sameMeaning = (before: string, now: string): boolean =>
  before === now || meaningOf(before) === meaningOf(now);

/** The findings of one file. Pure, so that the controls drive the same rule as the real run. */
export function judge(
  file: string,
  before: Texts,
  now: Texts,
  languages: ReadonlyMap<string, { before: Texts; now: Texts }>,
  entries: readonly Entry[],
  quiet = false
): Result {
  const out: Result = { changed: 0, compared: 0, findings: [], used: new Set() };
  for (const [at, text] of now) {
    const old = before.get(at);
    if (old === undefined || sameMeaning(old, text)) continue;
    out.changed++;
    const own = entries.filter((entry) => entry.file === file && JSON.stringify(entry.key) === at);
    const valid = own.filter((entry) => entry.english === hashOf(text));
    const left: string[] = [];
    let compared = 0;
    for (const [language, texts] of languages) {
      const was = texts.before.get(at);
      const is = texts.now.get(at);
      if (was === undefined || is === undefined || is === text) continue;
      compared++;
      if (is !== was) continue;
      const entry = valid.find(
        ({ languages: known }) => known === 'all' || known.includes(language)
      );
      if (entry) out.used.add(entry);
      else left.push(language);
    }
    out.compared += compared;
    if (left.length === 0) continue;
    out.findings.push({
      file,
      key: JSON.parse(at) as string[],
      before: old,
      now: text,
      languages: left,
      all: left.length === compared,
      oldEntry: valid.length < own.length,
      quiet,
    });
  }
  return out;
}

const merge = (into: Result, one: Result): void => {
  into.changed += one.changed;
  into.compared += one.compared;
  into.findings.push(...one.findings);
  for (const entry of one.used) into.used.add(entry);
};

/** The language of a file of a catalog, or null for another file. */
function languageOf(catalog: Catalog, file: string): string | null {
  const [head = '', tail = ''] = catalog.pattern.split('{lang}');
  if (!file.startsWith(head) || !file.endsWith('.json')) return null;
  const rest = file.slice(head.length);
  // A language with or without a script or a region: en, zh-Hant, pt-BR.
  const language = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*(?=[/.])/.exec(rest)?.[0];
  return language !== undefined && rest.slice(language.length).startsWith(tail) ? language : null;
}

/** The files of a catalog whose name is no language, so nobody would compare them. A name with a dot in front is a manifest. */
const nameless = (catalog: Catalog, files: readonly string[]): string[] => {
  const head = catalog.pattern.split('{lang}')[0] ?? '';
  return files.filter(
    (file) =>
      file.startsWith(head) &&
      file.endsWith('.json') &&
      !file.slice(head.length).startsWith('.') &&
      languageOf(catalog, file) === null
  );
};

const fileFor = (catalog: Catalog, english: string, language: string): string =>
  catalog.pattern.split('{lang}')[0] +
  language +
  english.slice(catalog.pattern.indexOf('{lang}') + 'en'.length);

/** Compares one catalog. A string is the reason why it could not. */
export function scan(catalog: Catalog, entries: readonly Entry[]): Result | string {
  const { root, base, pattern, prefix, quiet } = catalog;
  const folder = path.posix.dirname(pattern.split('{lang}')[0] + 'x');
  const listed = gitIn(root, ['ls-tree', '-r', '--name-only', base, '--', `${folder}/`]);
  if (listed === null) return `cannot list ${prefix}${folder} at ${base}`;
  const files = listed.split('\n');
  const unknown = nameless(catalog, files);
  if (unknown.length > 0) return `no language in the name of ${prefix}${unknown[0]}`;
  const atBase = new Set(files.filter((file) => languageOf(catalog, file)));
  const languages = [...new Set([...atBase].map((file) => languageOf(catalog, file) ?? ''))]
    .filter((language) => language !== 'en')
    .sort((a, b) => a.localeCompare(b));
  const english = [...atBase].filter(
    (file) => languageOf(catalog, file) === 'en' && fs.existsSync(path.join(root, file))
  );
  if (english.length === 0)
    return `${prefix}${folder} has no English file both at ${base.slice(0, 12)} and now`;
  if (languages.length === 0 && !catalog.englishOnly)
    return `${prefix}${folder} has only English at ${base.slice(0, 12)}`;

  const old = (file: string): Texts => {
    const source = readAt(root, base)(file);
    // The file is in the list of the commit, so an empty answer is a fault of the clone and not a new file.
    if (source === null) throw new Error(`cannot read ${prefix}${file} at ${base}`);
    return textsOf(JSON.parse(source));
  };
  const today = (file: string): Texts =>
    textsOf(JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')));

  const out: Result = { changed: 0, compared: 0, findings: [], used: new Set() };
  for (const file of english) {
    const before = old(file);
    const now = today(file);
    // Most files have no new English, and then no translation has to be read.
    if (judge(file, before, now, new Map(), []).changed === 0) continue;
    const texts = new Map<string, { before: Texts; now: Texts }>();
    for (const language of languages) {
      const other = fileFor(catalog, file, language);
      if (atBase.has(other) && fs.existsSync(path.join(root, other)))
        texts.set(language, { before: old(other), now: today(other) });
    }
    merge(out, judge(prefix + file, before, now, texts, entries, quiet));
  }
  return out;
}

/** Everything that is wrong with the list itself. */
export function brokenEntries(entries: readonly Entry[], files: readonly RegExp[]): string[] {
  const out: string[] = [];
  const reasons = new Map<string, number>();
  const seen = new Set<string>();
  const isText = (value: unknown): boolean => typeof value === 'string' && value !== '';
  entries.forEach((entry, i) => {
    const name = `entry ${i + 1} (${entry.file} ${JSON.stringify(entry.key)})`;
    if (!files.some((file) => file.test(entry.file)))
      out.push(`${name}: "file" is no English file of a catalog that this gate reads`);
    if (!Array.isArray(entry.key) || entry.key.length === 0 || !entry.key.every(isText))
      out.push(`${name}: "key" is a list with the parts of the key`);
    if (!/^[0-9a-f]{12}$/.test(entry.english))
      out.push(`${name}: "english" is the first 12 digits of the SHA-256 of the English text`);
    const languages = entry.languages === 'all' ? ['all'] : entry.languages;
    if (!Array.isArray(languages) || languages.length === 0 || !languages.every(isText))
      out.push(`${name}: "languages" is "all" or a list of languages`);
    else {
      for (const language of languages) {
        const id = JSON.stringify([entry.file, entry.key, entry.english, language]);
        if (seen.has(id)) out.push(`${name}: ${language} stands in the list twice`);
        seen.add(id);
      }
    }
    const reason = typeof entry.reason === 'string' ? entry.reason.trim() : '';
    const plain = reason.toLowerCase().replace(/[.!?,;:]+$/, '');
    if (reason.length < MIN_REASON)
      out.push(`${name}: the reason has ${reason.length} characters; ${MIN_REASON} are needed`);
    else if (blockerContract().substrings.some((phrase) => plain.includes(phrase)))
      out.push(`${name}: the reason puts the work off and does not say why the texts are right`);
    reasons.set(plain, (reasons.get(plain) ?? 0) + 1);
  });
  for (const [reason, count] of reasons) {
    if (count >= SHARED_REASON)
      out.push(
        `${count} entries share the reason "${reason}"; say for each why its texts are right`
      );
  }
  return out;
}

/** Both texts from a little before their first difference on. */
function excerpts(before: string, now: string): [string, string] {
  let same = 0;
  while (same < before.length && before.charCodeAt(same) === now.charCodeAt(same)) same++;
  const from = same < 40 ? 0 : same - 30;
  const cut = (text: string): string =>
    JSON.stringify(
      `${from > 0 ? '...' : ''}${text.slice(from, from + 120)}${text.length > from + 120 ? '...' : ''}`
    );
  return [cut(before), cut(now)];
}

/** The entry that would accept a finding, ready to paste except for its reason. */
const entryFor = ({ file, key, now, languages, all }: Finding): Entry => ({
  file,
  key,
  english: hashOf(now),
  languages: all ? 'all' : languages,
  reason: '',
});

function describe(finding: Finding): string {
  const { file, key, before, now, languages, oldEntry, quiet } = finding;
  const [was, is] = excerpts(before, now);
  return [
    `  ${file}  ${key.join(' > ')}`,
    ...(quiet
      ? ['      English: not quoted, because this log is public; run the gate in a checkout']
      : [`      English before: ${was}`, `      English now:    ${is}`]),
    `      not changed:    ${languages.join(', ')}`,
    ...(oldEntry ? ['      its entry in the list is for an older English text'] : []),
    `      entry:          ${JSON.stringify(entryFor(finding))}`,
  ].join('\n');
}

const PATTERNS = {
  www: 'packages/www/src/i18n/translations/{lang}.json',
  cli: 'packages/cli/src/i18n/locales/{lang}/',
  web: 'web/src/i18n/locales/{lang}/',
  mail: 'src/i18n/locales/{lang}/',
} as const;

const englishFile = (pattern: string): RegExp =>
  new RegExp(
    `^${pattern.replaceAll('.', '\\.').replace('{lang}', 'en')}${pattern.endsWith('/') ? '[^/]+\\.json' : ''}$`
  );

const FILES = [
  englishFile(PATTERNS.www),
  englishFile(PATTERNS.cli),
  englishFile(`${ACCOUNT}/${PATTERNS.web}`),
  englishFile(`${ACCOUNT}/${PATTERNS.mail}`),
];

/** The catalogs of private/account, none when it is not checked out here, or the reason why they cannot be compared. */
function accountCatalogs(base: string): Catalog[] | string {
  const root = submodulePath(ACCOUNT);
  const folders = [PATTERNS.web, PATTERNS.mail].map((pattern) => path.join(root, pattern, '..'));
  if (!requireSubmodule('the texts of private/account', folders)) return [];
  const commit = gitIn(REPO_ROOT, [
    'rev-parse',
    '--verify',
    '--quiet',
    `${base}:${ACCOUNT}`,
  ])?.trim();
  if (!commit) return `${base} names no commit of ${ACCOUNT}`;
  if (gitIn(root, ['cat-file', '-e', `${commit}^{commit}`]) === null) {
    const fix = `git -C ${ACCOUNT} fetch --depth 1 origin ${commit}`;
    if (inCi()) return `${ACCOUNT} has no commit ${commit}, the one of the base; run: ${fix}`;
    console.log(
      `NOT CHECKED: the texts of ${ACCOUNT}: the commit of the base is not in this clone.`
    );
    console.log(`  Skipped here, outside CI; under CI this is a hard failure. To check: ${fix}`);
    return [];
  }
  return [PATTERNS.web, PATTERNS.mail].map((pattern) => ({
    root,
    base: commit,
    prefix: `${ACCOUNT}/`,
    pattern,
    quiet: inCi(),
  }));
}

function main(argv: string[]): number {
  const args = rangeArgs(argv, selftest, ['--prune']);
  if (typeof args === 'number') return args;
  const explicit = args.base;
  const prune = args.flags.has('--prune');

  const ref = resolveBase(REPO_ROOT, explicit);
  // Without origin/main the range would hold only the work that is not committed, and a runner has none.
  const base =
    ref === null || (ref === 'HEAD' && explicit === null && inCi())
      ? null
      : gitIn(REPO_ROOT, ['merge-base', ref, 'HEAD'])?.trim();
  if (!base) {
    return refused(
      `${NAME}: no base to compare with (${ref ?? explicit ?? 'origin/main'}).`,
      'Fetch origin/main with its history, or name a commit with --base <ref>. Refusing to run without a baseline.'
    );
  }

  const list = path.join(REPO_ROOT, LIST);
  if (!fs.existsSync(list))
    return refused(`${NAME}: ${LIST} is missing. Refusing to run without it.`);
  const source = JSON.parse(fs.readFileSync(list, 'utf8')) as { entries?: Entry[] };
  if (!Array.isArray(source.entries))
    return refused(`${NAME}: ${LIST} has no "entries". Refusing to run without them.`);
  const entries = source.entries;
  const broken = brokenEntries(entries, FILES);
  if (broken.length > 0)
    return refused(`${NAME}: ${LIST} is broken:`, ...broken.map((line) => `  ${line}`));

  const account = accountCatalogs(base);
  if (typeof account === 'string') return refused(`${NAME}: ${account}. Refusing to run.`);
  const result: Result = { changed: 0, compared: 0, findings: [], used: new Set() };
  const own = { root: REPO_ROOT, base, prefix: '' };
  for (const catalog of [
    { ...own, pattern: PATTERNS.www },
    { ...own, pattern: PATTERNS.cli, englishOnly: true },
    ...account,
  ]) {
    const one = scan(catalog, entries);
    if (typeof one === 'string') return refused(`${NAME}: ${one}. Refusing to run.`);
    console.log(
      `${NAME}: ${catalog.prefix}${catalog.pattern}: ${one.changed} English text(s) with a new meaning, ` +
        `${one.compared} translation(s) compared, ${one.findings.length} text(s) with a translation left behind`
    );
    merge(result, one);
  }

  // Entries of a catalog that was not read are neither used nor unused.
  const judged = entries.filter(
    ({ file }) => account.length > 0 || !file.startsWith(`${ACCOUNT}/`)
  );
  const unused = judged.filter((entry) => !result.used.has(entry));
  if (prune && unused.length > 0) {
    const kept = entries.filter((entry) => !unused.includes(entry));
    // tree-write: safe only with --prune, which a person types; the check itself writes nothing
    fs.writeFileSync(list, `${JSON.stringify({ ...source, entries: kept }, null, 2)}\n`);
  }
  console.log(
    `${NAME}: ${LIST}: ${result.used.size} of ${entries.length} entries used, ${unused.length} not needed in this range` +
      (unused.length === 0 ? '' : prune ? ' and removed' : ' (--prune removes them)')
  );

  if (result.findings.length > 0) {
    return refused(
      `${NAME}: ${result.findings.length} English text(s) have a new meaning, and a translation is still the old one:`,
      '',
      ...result.findings.map(describe),
      '',
      'For each one: translate the text again in the languages named. When a translation already says what the English',
      `says now, add the entry to ${LIST} instead, with a reason of its own.`
    );
  }
  console.log(
    `${NAME}: OK - ${result.changed} English text(s) with a new meaning since ${base.slice(0, 12)}, and no translation was left behind` +
      (account.length === 0 ? `. NOT JUDGED: ${ACCOUNT}` : '')
  );
  return 0;
}

/** Controls of the rule: each plants texts and says whether the gate must be red. */
function selftest(): number {
  const { cases, check } = controlRecorder();
  const FILE = 'packages/www/src/i18n/translations/en.json';
  const BEFORE = 'The copy starts by itself. Wait for the mail.';
  const NOW = 'The copy waits for a click. No mail is sent.';
  const GERMAN = 'Die Kopie startet von selbst. Warten Sie auf die Nachricht.';
  const entry = (over: Partial<Entry> = {}): Entry => ({
    file: FILE,
    key: ['link', 'warning'],
    english: hashOf(NOW),
    languages: ['de'],
    reason: 'The German text already says what the new English says.',
    ...over,
  });
  interface Planted {
    before?: unknown;
    now?: unknown;
    german?: [unknown, unknown];
    entries?: Entry[];
  }
  const at = (text: string) => ({ link: { warning: text } });
  const run = ({ before, now, german = [at(GERMAN), at(GERMAN)], entries = [] }: Planted): Result =>
    judge(
      FILE,
      textsOf(before ?? at(BEFORE)),
      textsOf(now ?? at(NOW)),
      new Map([['de', { before: textsOf(german[0]), now: textsOf(german[1]) }]]),
      entries
    );
  const rule = (name: string, planted: Planted, red: boolean): void => {
    const { findings } = run(planted);
    check(
      `${red ? 'RED' : 'green'}: ${name}`,
      findings.length === (red ? 1 : 0),
      JSON.stringify(findings)
    );
  };

  rule('the English changed and the translation stayed', {}, true);
  rule(
    'an entry with the hash of an older English text',
    { entries: [entry({ english: hashOf(BEFORE) })] },
    true
  );
  rule('an entry for another language', { entries: [entry({ languages: ['fr'] })] }, true);
  rule('an entry for another key', { entries: [entry({ key: ['link.warning'] })] }, true);
  rule('a translation that is still the old English', { german: [at(BEFORE), at(BEFORE)] }, true);
  rule('a number changed', { before: at('Save 1.5%'), now: at('Save 15%') }, true);
  rule('a placeholder went away', { before: at('{count} left'), now: at('count left') }, true);
  // The two keys give the same joined name, so a gate that joins the parts would compare the wrong texts.
  const dotted = (inner: string, outer: string) => ({ a: { 'b.c': inner }, 'a.b': { c: outer } });
  rule(
    'a key with a dot in its name',
    {
      before: dotted(BEFORE, 'Same'),
      now: dotted(NOW, 'Same'),
      german: [dotted(GERMAN, 'Alt'), dotted(GERMAN, 'Neu')],
    },
    true
  );
  rule(
    'a text in a list',
    {
      before: { a: ['x', BEFORE] },
      now: { a: ['x', NOW] },
      german: [{ a: ['x', GERMAN] }, { a: ['x', GERMAN] }],
    },
    true
  );

  rule(
    'the translation changed too',
    { german: [at(GERMAN), at('Der Link enthält keinen Schlüssel.')] },
    false
  );
  rule('an entry with the hash of the English of today', { entries: [entry()] }, false);
  rule('an entry for all languages', { entries: [entry({ languages: 'all' })] }, false);
  rule('a key that is new in English', { before: { link: {} } }, false);
  rule('a key that the language did not have at the base', { german: [{}, at(GERMAN)] }, false);
  rule('a value that equals the English of today', { german: [at(NOW), at(NOW)] }, false);
  rule('the English did not change', { now: at(BEFORE) }, false);
  for (const [name, before, now] of [
    [
      'only the spelling changed',
      'A licence for the organisation was cancelled',
      'A license for the organization was canceled',
    ],
    ['only the letter case changed', 'Free License', 'Free license'],
    [
      'only the punctuation changed',
      "Don't close the page, wait",
      'Don\u2019t close the page; wait.',
    ],
    ['only the white space changed', 'Save  changes ', 'Save changes'],
  ] as const) {
    rule(name, { before: at(before), now: at(now) }, false);
  }
  check('one entry is used once', run({ entries: [entry()] }).used.size === 1);
  check(
    'an entry that nothing needs is not used',
    run({ now: at(BEFORE), entries: [entry()] }).used.size === 0
  );

  const faults = (entries: Entry[]): number => brokenEntries(entries, FILES).length;
  check('the list: a good entry passes', faults([entry()]) === 0);
  check('the list: a short reason is refused', faults([entry({ reason: 'still right' })]) === 1);
  check('the list: an unknown file is refused', faults([entry({ file: 'en.json' })]) === 1);
  check(
    'the list: a joined key is refused',
    faults([entry({ key: 'link.warning' as unknown as string[] })]) === 1
  );
  check('the list: a language that stands twice is refused', faults([entry(), entry()]) === 1);
  const many = (count: number): Entry[] =>
    Array.from({ length: count }, (_, i) => entry({ key: ['link', String(i)] }));
  check(
    'the list: many entries with one reason are refused',
    faults(many(SHARED_REASON)) === 1 && faults(many(SHARED_REASON - 1)) === 0
  );

  repositoryControls(check);

  const failed = runControls(cases);
  return failed === 0
    ? 0
    : refused(`${NAME}: ${failed} control(s) failed; the gate cannot be trusted`);
}

/** The same rule through git: a base commit, a change in the working tree, and the catalogs that must be refused. */
function repositoryControls(check: (name: string, ok: boolean, detail?: string) => void): void {
  const root = runDir('english-only-');
  const git = (...args: string[]): string =>
    execFileSync(
      'git',
      ['-C', root, '-c', 'user.name=x', '-c', 'user.email=x@example.invalid', ...args],
      {
        encoding: 'utf8',
        env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
      }
    );
  const write = (file: string, texts: unknown): void => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), JSON.stringify(texts));
  };
  const key = 'team.members';
  write('locales/en/a.json', { [key]: 'Up to 3 members' });
  for (const language of ['de', 'zh-Hant'])
    write(`locales/${language}/a.json`, { [key]: `3 ${language}` });
  write('alone/en/a.json', { [key]: 'Up to 3 members' });
  write('flat/en.json', { a: 'Up to 3 members' });
  write('flat/pt-BR.json', { a: '3 pt' });
  write('flat/.hashes.json', { a: '1' });
  write('odd/en.json', { a: 'Up to 3 members' });
  write('odd/german_old.json', { a: '3 de' });
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'the texts', '--no-verify');
  const base = git('rev-parse', 'HEAD').trim();
  write('locales/en/a.json', { [key]: 'Up to 5 members' });
  write('locales/de/a.json', { [key]: '5 de' });

  write('flat/en.json', { a: 'Up to 5 members' });

  const catalog = (pattern: string): Catalog => ({ root, base, prefix: '', pattern });
  const region = scan(catalog('flat/{lang}.json'), []);
  check(
    'a language with a region is judged, and a manifest is none',
    typeof region !== 'string' && region.findings[0]?.languages.join() === 'pt-BR',
    JSON.stringify(region)
  );
  const odd = scan(catalog('odd/{lang}.json'), []);
  check(
    'a file whose name is no language is refused by its name',
    typeof odd === 'string' && odd.includes('odd/german_old.json'),
    JSON.stringify(odd)
  );
  const found = scan(catalog('locales/{lang}/'), []);
  check(
    'through git: only the language that stayed is named',
    typeof found !== 'string' &&
      found.compared === 2 &&
      JSON.stringify(found.findings.map(({ key, languages }) => [key, languages])) ===
        JSON.stringify([[[key], ['zh-Hant']]]),
    JSON.stringify(found)
  );
  check(
    'a folder without English is refused',
    typeof scan(catalog('nothing/{lang}/'), []) === 'string'
  );
  check(
    'a folder with only English is refused',
    typeof scan(catalog('alone/{lang}/'), []) === 'string'
  );
  check(
    'a folder with only English passes when that is known',
    typeof scan({ ...catalog('alone/{lang}/'), englishOnly: true }, []) !== 'string'
  );
}

exitWithMainIfEntryPoint(import.meta.filename, main);
