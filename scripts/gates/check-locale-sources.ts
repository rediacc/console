#!/usr/bin/env tsx
// ---- gate ----
// step: Locale sources
// needs: node, submodules
// selftest: true
// lane: quality-i18n
// ---- end gate ----

import { execFileSync } from 'node:child_process';
/**
 * One source for the site's locale set, enforced.
 *
 * Before `packages/locales` existed there were 31 hand-maintained copies of the locale
 * list in the console tree, in five different orderings, plus more in the submodules. They
 * drifted: eslint carried 8, two media gates carried 10, `VIDEO_LANGS` carried 11, and
 * nothing could tell a deliberate subset from a stale copy. This gate stops that
 * reappearing — without it, the consolidation lasts exactly until the next person hardcodes
 * a list.
 *
 * WHAT IT FLAGS: an array literal of >= MIN_CODES site-locale codes, declared anywhere
 * outside the allowlist. Deliberate subsets are fine, but they must be built with
 * `subset()` from `@rediacc/locales`, which throws on an unknown code — a hardcoded literal
 * cannot make that promise.
 *
 * Usage:
 *   tsx scripts/gates/check-locale-sources.ts [--root <dir>] [--selftest]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { equalityRecorder, summarizeControls } from '../lib/controls.js';
import {
  type LocaleList,
  listProblems,
  missingTexts,
  readLocaleList,
  WRITTEN_FILES,
  writtenFiles,
} from '../lib/locale-list.js';
import { excludeArgs } from '../lib/record-dirs.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Every language of the list: a copied list of hidden languages is as stray as one of open ones. */
const SITE_CODES = new Set(readLocaleList(REPO_ROOT).languages.map((l) => l.code));

/** A quoted language code, with its script where it has one (`zh-Hant`). */
const CODE_LITERAL = /['"]([a-z]{2}(?:-[A-Z][a-z]{3})?)['"]/g;

/** An array of at least this many locale codes is a locale LIST, not a coincidence. */
const MIN_CODES = 5;

/**
 * Files allowed to declare a locale list, each with the reason. Anything not here must
 * import from `@rediacc/locales`.
 */
const ALLOWED: Array<{ file: string; reason: string }> = [
  { file: 'packages/locales/index.js', reason: 'THE source of truth' },
  {
    file: 'packages/locales/index.d.ts',
    reason: 'hand-written literal tuple; the gate checks it matches index.js',
  },
  {
    file: 'packages/shared/src/i18n/types.ts',
    reason:
      'the ONE deliberate copy: private/account/Dockerfile compiles this package in isolation ' +
      'with no workspace context, so it cannot depend on an unpublished workspace package',
  },
  {
    file: 'scripts/gates/check-locale-sources.ts',
    reason: 'this gate needs the codes to recognise a locale list at all',
  },
  {
    file: 'scripts/gates/check-i18n-cross-locale.ts',
    reason: 'per-language stopword tables, keyed by locale but not a locale set',
  },
];

type Finding = { file: string; line: number; codes: string[] };

export function findStrayLocaleLists(root: string, files: string[]): Finding[] {
  const allowed = new Set(ALLOWED.map((a) => a.file));
  const findings: Finding[] = [];
  // Array literals only. A `Set([...])` or a call argument is caught by the same shape.
  const arrayRe = /\[[^\][]*\]/g;

  for (const rel of files) {
    if (allowed.has(rel)) continue;
    // Generated artifacts are derived from a real source; policing the output instead of
    // the generator just teaches people to edit generated files.
    if (/\.generated\.|\/generated\//.test(rel)) continue;
    const abs = path.join(root, rel);
    let text: string;
    try {
      text = fs.readFileSync(abs, 'utf-8');
    } catch {
      continue;
    }
    if (!text.includes("'en'") && !text.includes('"en"')) continue; // cheap pre-filter

    for (const m of text.matchAll(arrayRe)) {
      const codes = [...m[0].matchAll(CODE_LITERAL)].map((x) => x[1]);
      const uniq = [...new Set(codes)];
      if (uniq.length < MIN_CODES) continue;
      if (!uniq.every((c) => SITE_CODES.has(c))) continue;
      // A literal handed to subset() is the SANCTIONED form — subset() throws on an
      // unknown code, which is the whole guarantee this gate is asking for. Flagging it
      // would condemn the exact pattern the error message recommends. Same for the
      // `as readonly [...]` tuple that types such a call.
      const before = text.slice(Math.max(0, (m.index ?? 0) - 120), m.index);
      if (/\bsubset\s*\(\s*['"][^'"]*['"]\s*,\s*$/.test(before)) continue;
      if (/\bas\s+readonly\s*$/.test(before)) continue;
      findings.push({
        file: rel,
        line: text.slice(0, m.index).split('\n').length,
        codes: uniq,
      });
    }
  }
  return findings;
}

/**
 * All THREE declarations of the locale list must agree, in the same order.
 *
 * `index.js` holds the literal, `index.d.ts` restates it as a tuple for the type system, and
 * `site-locales.json` is the copy that non-JS consumers read — `packages/locales/site_locales.py`
 * loads it for the Python pipelines, which live in gitignored trees and cannot import the JS.
 *
 * The JSON was previously unchecked, so JS and Python could silently disagree about which
 * languages the site ships. That is the same drift this whole gate exists to prevent, one
 * level up: a consolidation that leaves its own sources unpoliced has just relocated the bug.
 */
function checkDeclarationMatchesSource(root: string): string[] {
  const js = path.join(root, 'packages/locales/index.js');
  const dts = path.join(root, 'packages/locales/index.d.ts');
  const json = path.join(root, 'packages/locales/site-locales.json');
  if (!fs.existsSync(js) || !fs.existsSync(dts)) return [];
  const grab = (p: string) => {
    const t = fs.readFileSync(p, 'utf-8');
    const m = t.match(/SITE_LOCALES[^[]*\[([^\]]*)\]/);
    return m ? [...m[1].matchAll(CODE_LITERAL)].map((x) => x[1]) : [];
  };
  const a = grab(js);
  const b = grab(dts);
  if (a.length === 0 || b.length === 0) return [];

  const problems: string[] = [];
  if (a.join(',') !== b.join(',')) {
    problems.push(`packages/locales/index.d.ts tuple [${b}] does not match index.js [${a}]`);
  }
  if (!fs.existsSync(json)) {
    problems.push(
      'packages/locales/site-locales.json is MISSING. site_locales.py reads it, so every ' +
        'Python pipeline would fail at import.'
    );
    return problems;
  }
  let parsed: { siteLocales?: unknown; defaultLocale?: unknown };
  try {
    parsed = JSON.parse(fs.readFileSync(json, 'utf-8'));
  } catch (e) {
    problems.push(`packages/locales/site-locales.json is not valid JSON: ${String(e)}`);
    return problems;
  }
  const c = Array.isArray(parsed.siteLocales) ? parsed.siteLocales.map(String) : [];
  if (c.join(',') !== a.join(',')) {
    problems.push(
      `packages/locales/site-locales.json [${c}] does not match index.js [${a}]. ` +
        'The Python pipelines read the JSON and the site reads index.js, so they now ship ' +
        'different locale sets.'
    );
  }
  if (parsed.defaultLocale !== 'en') {
    problems.push(
      `packages/locales/site-locales.json defaultLocale is ${JSON.stringify(parsed.defaultLocale)}, ` +
        'expected "en" (NON_ENGLISH_LOCALES is derived by removing it).'
    );
  }
  return problems;
}

/** The list, every place written from it, and the texts of each open language. */
function checkListIsFollowed(root: string): string[] {
  const list = readLocaleList(root);
  const { files, problems } = writtenFiles(root, list);
  return [
    ...listProblems(list).map((p) => `packages/locales/site-locales.json: ${p}`),
    ...problems,
    ...files
      .filter((f) => f.current !== f.expected)
      .map(
        (f) =>
          `${f.file} does not follow packages/locales/site-locales.json. ` +
          'Run: npx tsx scripts/gen/gen-locale-list.ts'
      ),
    ...missingTexts(root, list).map((f) => `${f} is missing, and its language is open`),
  ];
}

function trackedFiles(root: string): string[] {
  const out = execFileSync(
    'git',
    [
      'ls-files',
      '--cached',
      '--others',
      '--exclude-standard',
      ...excludeArgs(),
      '*.ts',
      '*.js',
      '*.tsx',
      '*.mjs',
    ],
    { cwd: root, encoding: 'utf-8', maxBuffer: 32 * 1024 * 1024 }
  );
  return out
    .split('\n')
    .filter((f) => f && !f.includes('node_modules') && !f.includes('/locales/'));
}

function selftest(): void {
  const { cases, check } = equalityRecorder();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'locale-src-'));
  const w = (rel: string, body: string) => {
    fs.mkdirSync(path.join(root, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), body);
  };

  w('src/stray.ts', "const L = ['en','de','es','fr','ja','ar'];\n");
  check(
    'a stray 6-code list is reported',
    findStrayLocaleLists(root, ['src/stray.ts']).map((f) => f.file),
    ['src/stray.ts']
  );

  // Control: a short list is a coincidence, not a locale set.
  w('src/short.ts', "const PAIR = ['en','de'];\n");
  check(
    'a 2-code list is NOT reported (control)',
    findStrayLocaleLists(root, ['src/short.ts']).length,
    0
  );

  // Control: codes that are not site locales are somebody else's enum.
  w('src/other.ts', "const X = ['aa','bb','cc','dd','ee','ff'];\n");
  check(
    'non-locale codes are NOT reported (control)',
    findStrayLocaleLists(root, ['src/other.ts']).length,
    0
  );

  // Control: importing the real source is the point, and must be clean.
  w('src/good.ts', "import { SITE_LOCALES } from '@rediacc/locales';\nconst L = SITE_LOCALES;\n");
  check(
    'importing the source is NOT reported (control)',
    findStrayLocaleLists(root, ['src/good.ts']).length,
    0
  );

  // Control: an allowlisted file is exempt.
  w('packages/shared/src/i18n/types.ts', "const L = ['en','de','es','fr','ja','ar'];\n");
  check(
    'an allowlisted file is exempt (control)',
    findStrayLocaleLists(root, ['packages/shared/src/i18n/types.ts']).length,
    0
  );

  // Control: a literal passed to subset() is the SANCTIONED form and must be exempt — without this the gate condemns the exact pattern its own error message recommends.
  w('src/sub.ts', "const NIS2 = subset('nis2', ['en','de','es','fr','et','it','pt']);\n");
  check(
    'a subset() literal is NOT reported (control)',
    findStrayLocaleLists(root, ['src/sub.ts']).length,
    0
  );

  // Control: generated artifacts are policed at their generator, not their output.
  w('src/thing.generated.ts', "const L = ['en','de','es','fr','ja','ar'];\n");
  check(
    'a .generated. file is NOT reported (control)',
    findStrayLocaleLists(root, ['src/thing.generated.ts']).length,
    0
  );

  // ---- the three-way source agreement (index.js / index.d.ts / site-locales.json) ---- Each case writes a fresh locale package into its own temp root, so a perturbation cannot leak into the next case or into the real repo.
  const threeWay = (
    name: string,
    jsCodes: string[],
    dtsCodes: string[],
    jsonBody: string | null,
    expectMatch: RegExp | null
  ) => {
    const r = fs.mkdtempSync(path.join(os.tmpdir(), 'locale-3way-'));
    fs.mkdirSync(path.join(r, 'packages/locales'), { recursive: true });
    const lit = (c: string[]) => c.map((x) => `'${x}'`).join(', ');
    fs.writeFileSync(
      path.join(r, 'packages/locales/index.js'),
      `export const SITE_LOCALES = [${lit(jsCodes)}];\n`
    );
    fs.writeFileSync(
      path.join(r, 'packages/locales/index.d.ts'),
      `export declare const SITE_LOCALES: readonly [${lit(dtsCodes)}];\n`
    );
    if (jsonBody !== null) {
      fs.writeFileSync(path.join(r, 'packages/locales/site-locales.json'), jsonBody);
    }
    const got = checkDeclarationMatchesSource(r);
    if (expectMatch === null) check(name, got, []);
    else {
      cases.push({
        name,
        ok: got.some((g) => expectMatch.test(g)),
        detail: `expected /${expectMatch.source}/\n        got      ${JSON.stringify(got)}`,
      });
    }
    fs.rmSync(r, { recursive: true, force: true });
  };

  const THREE = ['en', 'de', 'es'];
  const okJson = JSON.stringify({ siteLocales: THREE, defaultLocale: 'en' });

  // Control: all three agreeing must report NOTHING. If this ever fails, every other case below is meaningless because the check would be firing unconditionally.
  threeWay('all three sources agreeing report nothing (control)', THREE, THREE, okJson, null);
  threeWay(
    'site-locales.json disagreeing with index.js is caught',
    THREE,
    THREE,
    JSON.stringify({ siteLocales: ['en', 'de'], defaultLocale: 'en' }),
    /site-locales\.json .* does not match index\.js/
  );
  threeWay(
    'a mere ORDER difference in the JSON is caught',
    THREE,
    THREE,
    JSON.stringify({ siteLocales: ['en', 'es', 'de'], defaultLocale: 'en' }),
    /site-locales\.json .* does not match index\.js/
  );
  threeWay(
    'index.d.ts disagreeing with index.js is caught',
    THREE,
    ['en', 'de'],
    okJson,
    /index\.d\.ts tuple .* does not match index\.js/
  );
  threeWay(
    'a missing site-locales.json is caught',
    THREE,
    THREE,
    null,
    /site-locales\.json is MISSING/
  );
  threeWay(
    'malformed JSON is caught, not thrown',
    THREE,
    THREE,
    '{ this is not json',
    /not valid JSON/
  );
  threeWay(
    'a non-en defaultLocale is caught',
    THREE,
    THREE,
    JSON.stringify({ siteLocales: THREE, defaultLocale: 'de' }),
    /defaultLocale is "de"/
  );

  // ---- a planted language, on a copy of the files that are written from the list ----
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'locale-plant-'));
  const put = (rel: string, body: string) => {
    fs.mkdirSync(path.join(copy, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(copy, rel), body);
  };
  const real = readLocaleList(REPO_ROOT);
  // The planted languages start hidden, also in a tree where they are open already.
  const PLANTED = ['pl', 'zh-Hant'];
  for (const entry of real.languages) if (PLANTED.includes(entry.code)) entry.stage = 'hidden';
  const written = WRITTEN_FILES.filter((f) => fs.existsSync(path.join(REPO_ROOT, f)));
  for (const f of written) put(f, fs.readFileSync(path.join(REPO_ROOT, f), 'utf-8'));
  put('packages/locales/site-locales.json', JSON.stringify(real, null, 2));
  for (const f of writtenFiles(copy, real).files) put(f.file, f.expected);
  // One entry is the folder of another, so each is written only while it is still missing.
  const putTexts = (list: LocaleList) => {
    for (const f of missingTexts(copy, list))
      if (missingTexts(copy, list).includes(f)) put(f, '{}');
  };
  putTexts(real);
  const plant = (change: (list: LocaleList) => void) => {
    const list = structuredClone(real);
    change(list);
    put('packages/locales/site-locales.json', JSON.stringify(list, null, 2));
  };
  const open = (code: string, englishForNow: string[]) => (list: LocaleList) => {
    const entry = list.languages.find((l) => l.code === code);
    Object.assign(entry ?? {}, { stage: 'open', englishForNow });
  };
  check('the unchanged list reports nothing (control)', checkListIsFollowed(copy), []);

  for (const code of PLANTED) {
    plant(open(code, []));
    const list = readLocaleList(copy);
    check(
      `${code} opened by its entry alone makes every written file stale`,
      written.filter((f) => !checkListIsFollowed(copy).some((p) => p.startsWith(`${f} does not`))),
      []
    );
    check(
      `${code} opened without its texts names each missing one`,
      missingTexts(copy, list).length > 0 &&
        missingTexts(copy, list).every((f) => f.includes(code)),
      true
    );
    for (const f of writtenFiles(copy, list).files) put(f.file, f.expected);
    putTexts(list);
    check(`${code} is open everywhere after one run of the writer`, checkListIsFollowed(copy), []);
    check(
      `${code} stands in every written file`,
      written.filter(
        (f) => !new RegExp(`\\b${code}\\b`).test(fs.readFileSync(path.join(copy, f), 'utf-8'))
      ),
      []
    );
  }

  const cliLocales = (list: LocaleList) =>
    writtenFiles(copy, list)
      .files.find((f) => f.file === 'packages/locales/index.d.ts')
      ?.expected.split('const CLI_LOCALES')[1]
      .split(';')[0];
  plant(open('pl', ['docs', 'cli']));
  check(
    'a language whose command reference is English for now stays out of its languages',
    cliLocales(readLocaleList(copy)),
    cliLocales(real)
  );
  plant((list) => Object.assign(list.languages[1], { englishForNow: ['mails'] }));
  check(
    'a mail cannot stay English while the website is open',
    listProblems(readLocaleList(copy)).length,
    1
  );
  plant((list) => list.menuOrder.pop());
  check(
    'a language without a place in the menu is caught',
    listProblems(readLocaleList(copy)).length,
    1
  );
  fs.rmSync(copy, { recursive: true, force: true });

  fs.rmSync(root, { recursive: true, force: true });
  if (summarizeControls(cases) !== 0) process.exit(1);
}

function main(): void {
  const argv = process.argv.slice(2);
  if (argv.includes('--selftest')) return selftest();
  const i = argv.indexOf('--root');
  const root = i >= 0 ? path.resolve(argv[i + 1]) : REPO_ROOT;

  const files = trackedFiles(root);
  // Refuse on an empty scan: a gate that reports "all clear" over nothing is worse than no gate, because it reads as a pass. (anti-vacuity root pattern 1)
  if (files.length < 50) {
    console.error(`✗ Refusing to run: only ${files.length} source file(s) found under ${root}.`);
    process.exit(1);
  }

  const findings = findStrayLocaleLists(root, files);
  const mismatches = [...checkDeclarationMatchesSource(root), ...checkListIsFollowed(root)];

  if (findings.length === 0 && mismatches.length === 0) {
    console.log(
      `✓ No stray locale lists across ${files.length} file(s); index.js, index.d.ts and ` +
        `site-locales.json all agree, and every place written from the list follows it.`
    );
    return;
  }
  for (const m of mismatches) console.error(`✗ ${m}`);
  if (findings.length) {
    console.error(`✗ ${findings.length} hardcoded locale list(s) outside packages/locales:\n`);
    for (const f of findings) console.error(`  ${f.file}:${f.line}  [${f.codes.join(',')}]`);
    console.error(
      '\nImport SITE_LOCALES (or NON_ENGLISH_LOCALES) from @rediacc/locales. For a deliberate\n' +
        'subset use subset(name, codes), which throws on an unknown code — a hardcoded literal\n' +
        'cannot. If the file genuinely must declare its own, add it to ALLOWED with the reason.'
    );
  }
  process.exit(1);
}

main();
