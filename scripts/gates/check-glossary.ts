#!/usr/bin/env tsx
/**
 * The texts of a language against its word list (docs/i18n/glossary/<language>.json).
 *
 * 1. The list itself: its language is one of packages/locales/site-locales.json, every entry has its two words, and the
 *    words of the order button name the law with a link, the place and the day somebody read it. Where no law names the
 *    words, the entry says so: `uncertain` with a note.
 * 2. The order button of the portal has exactly the words of the list.
 * 3. A word that the list forbids for an English word stands in no translation of a text with that English word. Where the
 *    text also has another English word whose translation holds the forbidden one, nothing can be said and nothing is.
 *
 * The texts of an open language are judged; `--locale <code>` judges one language alone, a hidden one too, and is red when
 * it has no list. The first 13 languages were written before the lists and have none.
 *
 * Usage: npx tsx scripts/gates/check-glossary.ts [--root <dir>] [--locale <code>] [--selftest]
 *
 * ---- gate ----
 * step: Glossary
 * needs: node, submodules
 * selftest: true
 * lane: quality-i18n
 * ---- end gate ----
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { isKnownLocale, isSiteLocale } from '@rediacc/locales';
import { equalityRecorder, summarizeControls } from '../lib/controls.js';
import { OPERATOR_FILES } from '../lib/english-for-now.js';
import {
  avoidedBy,
  GLOSSARY_DIR,
  type Glossary,
  holdsAvoided,
  namesConcept,
  ORDER_BUTTON,
  readGlossary,
  standsIn,
  termsOf,
  withoutNames,
  withoutRight,
} from '../lib/glossary.js';
import { flatten } from '../lib/language-detect.js';
import { requireSubmodule, submodulePath } from '../lib/submodule-presence.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const PORTAL = 'private/account/web/src/i18n/locales';
const BUTTON = { file: `${PORTAL}/{lang}/orders.json`, key: 'button' };

/** Every file of texts of a language, with `{lang}` where the code stands. */
function textFiles(root: string): string[] {
  const folders = [PORTAL, 'private/account/src/i18n/locales'];
  const inFolders = folders.flatMap((folder) => {
    const dir = path.join(root, folder, 'en');
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((file) => file.endsWith('.json'))
      .filter(
        (file) => folder !== PORTAL || !OPERATOR_FILES.some((name) => `${name}.json` === file)
      )
      .map((file) => `${folder}/{lang}/${file}`);
  });
  return [
    'packages/www/src/i18n/translations/{lang}.json',
    'packages/mobile/src/locales/{lang}.json',
    ...inFolders,
  ].filter((file) => fs.existsSync(path.join(root, file.replace('{lang}', 'en'))));
}

const textsIn = (root: string, file: string, lang: string): Record<string, string> => {
  const full = path.join(root, file.replace('{lang}', lang));
  return fs.existsSync(full) ? flatten(JSON.parse(fs.readFileSync(full, 'utf-8'))) : {};
};

export function listProblems(name: string, glossary: Glossary): string[] {
  const problems: string[] = [];
  if (glossary.language !== name) problems.push(`its language is "${glossary.language}"`);
  if (!isKnownLocale(name))
    problems.push('the language is not in packages/locales/site-locales.json');
  const terms = termsOf(glossary);
  for (const term of terms) if (!term.en || !term.term) problems.push(`"${term.en}" has no word`);
  const button = terms.find((term) => term.en === ORDER_BUTTON);
  if (!button) return [...problems, `no entry "${ORDER_BUTTON}"`];
  const { source } = button;
  const read =
    source?.law &&
    source.place &&
    /^https:\/\//.test(source.link) &&
    /^\d{4}-\d\d-\d\d$/.test(source.day);
  if (!read && !(button.uncertain && button.note)) {
    problems.push(
      'the words of the order button name no law with its link, place and day, and no note says that there is none'
    );
  }
  return problems;
}

/** The forbidden words of one translation. */
export function forbiddenIn(glossary: Glossary, english: string, translation: string): string[] {
  const text = withoutNames(translation);
  // Almost no translation holds a forbidden word, and the search for the English words is the slow half.
  if (!holdsAvoided(glossary, text)) return [];
  const terms = termsOf(glossary);
  const suspects = terms.filter(
    (term) =>
      term.en !== ORDER_BUTTON &&
      avoidedBy(term).some((word) => standsIn(withoutRight(text, term), word)) &&
      namesConcept(english, term)
  );
  if (suspects.length === 0) return [];
  const present = terms.filter((term) => namesConcept(english, term));
  return suspects.flatMap((term) =>
    avoidedBy(term)
      .filter((word) => standsIn(withoutRight(text, term), word) && !standsIn(term.term, word))
      // "pristupni ključ (passkey)" explains the word of the list by the other one.
      .filter((word) => !text.includes(`(${word}`))
      // The word belongs to another entry: one that the English names, or a longer word around it.
      .filter((word) => !present.some((other) => other !== term && standsIn(other.term, word)))
      .filter(
        (word) =>
          !terms.some((o) => o.term !== word && o.term.includes(word) && text.includes(o.term))
      )
      .map((word) => `"${word}" for "${term.en}", the list says "${term.term}"`)
  );
}

export function judge(root: string, lang: string, glossary: Glossary): string[] {
  const findings: string[] = [];
  const button = termsOf(glossary).find((term) => term.en === ORDER_BUTTON);
  const said = textsIn(root, BUTTON.file, lang)[BUTTON.key];
  if (button && said && said.toLocaleLowerCase(lang) !== button.term.toLocaleLowerCase(lang)) {
    findings.push(`the order button says "${said}", the list says "${button.term}"`);
  }
  for (const file of textFiles(root)) {
    const english = textsIn(root, file, 'en');
    for (const [key, text] of Object.entries(textsIn(root, file, lang))) {
      // A citation keeps the title of its source.
      if (!english[key] || english[key] === text || /(^|\.)references\.items\./.test(key)) continue;
      for (const word of forbiddenIn(glossary, english[key], text)) {
        findings.push(`${file.replace('{lang}', lang)} ${key}: ${word}`);
      }
    }
  }
  return findings;
}

function selftest(): number {
  const { cases, check } = equalityRecorder();
  const source = {
    law: 'Kodeks',
    link: 'https://example.org/a',
    day: '2026-12-24',
    place: 'art. 17',
  };
  const list: Glossary = {
    language: 'pl',
    keepEnglish: [],
    terms: {
      product: [
        { en: 'fork (of a repository)', term: 'fork', avoid: ['rozgałęzienie'] },
        { en: 'storage', term: 'pamięć', avoid: ['repozytorium'] },
        { en: 'repository', term: 'repozytorium' },
        { en: 'executor', term: 'moduł', avoid: ['wykonawca (a person)'] },
      ],
      legal: [
        { en: ORDER_BUTTON, term: 'zamówienie z obowiązkiem zapłaty', source, avoid: ['Kup'] },
      ],
    },
  };
  check('a complete list has no problem', listProblems('pl', list).length, 0);
  check('a list of another language is caught', listProblems('cs', list).length, 1);
  check('a list of an unknown language is caught', listProblems('xx', list).length, 2);
  const button = (over: object): Glossary => ({
    ...list,
    terms: { legal: [{ ...list.terms.legal[0], ...over }] },
  });
  check(
    'a button without a law is caught',
    listProblems('pl', button({ source: undefined })).length,
    1
  );
  check(
    'a law without the day is caught',
    listProblems('pl', button({ source: { ...source, day: '' } })).length,
    1
  );
  check(
    'a button without a law and with a note passes',
    listProblems('pl', button({ source: undefined, uncertain: true, note: 'No law.' })).length,
    0
  );
  const words = (en: string, pl: string) => forbiddenIn(list, en, pl).length;
  check('a forbidden word is caught', words('Two forks', 'Dwa: rozgałęzienie'), 1);
  check('the word is found whatever its case', words('A fork', 'Rozgałęzienie'), 1);
  check('a longer word is another word', words('A fork', 'rozgałęzieniem'), 0);
  check('without the English word nothing is forbidden', words('A branch', 'rozgałęzienie'), 0);
  check(
    'the word of another term in the text is allowed',
    words('storage of a repository', 'repozytorium'),
    0
  );
  check('the same word without that term is caught', words('storage', 'repozytorium'), 1);
  check('a reason in brackets is no part of the word', words('The executor', 'Ten wykonawca'), 1);
  const sense = (over: object): Glossary => ({
    ...list,
    terms: { a: [{ en: 'fee (partner)', term: 'prowizja', avoid: ['opłata'], ...over }] },
  });
  const fee = (glossary: Glossary, en: string) => forbiddenIn(glossary, en, 'Opłata').length;
  check(
    'a word in another sense is no finding',
    fee(sense({ when: ['partner'] }), 'A bank fee'),
    0
  );
  check(
    'the same word in its sense is one',
    fee(sense({ when: ['partner'] }), 'Fees of partners'),
    1
  );
  check(
    'a word around it makes another word',
    fee(sense({ notIn: ['bank fee'] }), 'A bank fee'),
    0
  );
  check(
    'an expression that is right may hold the word',
    fee(sense({ right: ['Opłata'] }), 'Fees of partners'),
    0
  );
  check(
    'and outside of it the word stays a finding',
    fee(sense({ right: ['Opłata bankowa'] }), 'Fees of partners'),
    1
  );
  check('code and options are no words', words('A fork', '`rozgałęzienie` --rozgałęzienie'), 0);
  check('a name is no word of the translation', words('An executor', 'Oracle Wykonawca Server'), 0);
  const thai: Glossary = {
    ...list,
    terms: { a: [{ en: 'admin', term: 'ผู้ดูแลระบบ', avoid: ['แอดมิน'] }] },
  };
  check('a script without spaces', forbiddenIn(thai, 'Ask an admin', 'ถามแอดมินก่อน').length, 1);

  // The one search for all avoided words answers as the search for each of them does.
  const mixed: Glossary = {
    ...list,
    terms: { a: [{ en: 'x', term: 'y', avoid: ['Kupić', 'MI', 'a.b', 'แอดมิน', 'dwa słowa'] }] },
  };
  const each = (text: string) => avoidedBy(mixed.terms.a[0]).some((word) => standsIn(text, word));
  for (const [text, held] of [
    ['chcę kupić', true],
    ['kupiće', false],
    ['mi', false],
    ['to MI', true],
    ['a.b', true],
    ['axb', false],
    ['ถามแอดมินก่อน', true],
    ['to dwa słowa', true],
    ['dwa inne', false],
  ] as const) {
    check(`one search for all words: "${text}"`, holdsAvoided(mixed, text), held);
    check(`and word by word: "${text}"`, each(text), held);
  }
  check(
    'a list without avoided words finds none',
    holdsAvoided({ ...list, terms: {} }, 'x'),
    false
  );

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'glossary-'));
  const write = (file: string, body: object) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), JSON.stringify(body));
  };
  write(`${PORTAL}/en/orders.json`, { button: 'Order with obligation to pay', a: 'A fork' });
  write(`${PORTAL}/pl/orders.json`, { button: 'Zamówienie z obowiązkiem zapłaty', a: 'Fork' });
  write(`${PORTAL}/en/admin.json`, { a: 'A fork' });
  write(`${PORTAL}/pl/admin.json`, { a: 'Rozgałęzienie' });
  check('right words, and a file of the operator is not read', judge(root, 'pl', list).length, 0);
  write(`${PORTAL}/pl/orders.json`, { button: 'Zamawiam i płacę', a: 'Rozgałęzienie' });
  check('another button and a forbidden word', judge(root, 'pl', list).length, 2);
  fs.rmSync(root, { recursive: true, force: true });
  return summarizeControls(cases);
}

function main(): number {
  const argv = process.argv.slice(2);
  if (argv.includes('--selftest')) return selftest() === 0 ? 0 : 1;
  const value = (flag: string) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
  const root = path.resolve(value('--root') ?? REPO_ROOT);
  const asked = value('--locale');
  if (argv.includes('--locale') && !isKnownLocale(asked)) {
    console.error(
      `✗ --locale takes a language of packages/locales/site-locales.json, not ${asked}`
    );
    return 1;
  }
  // Without the submodule the order button and the texts of the portal and the mails are not judged. Under CI that is no pass.
  if (root === REPO_ROOT)
    requireSubmodule('the texts of the portal and the mails', [
      submodulePath('private/account/.git'),
    ]);
  const names = fs
    .readdirSync(path.join(root, GLOSSARY_DIR))
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .filter((name) => !asked || name === asked);
  if (names.length === 0) {
    console.error(`✗ VACUOUS: no word list${asked ? ` for ${asked}` : ''} in ${GLOSSARY_DIR}`);
    return 1;
  }
  let count = 0;
  let judged = 0;
  for (const name of names) {
    const glossary = readGlossary(root, name) as Glossary;
    const findings = listProblems(name, glossary).map((p) => `${GLOSSARY_DIR}/${name}.json: ${p}`);
    if (asked || isSiteLocale(name)) {
      judged++;
      findings.push(...judge(root, name, glossary));
    }
    for (const finding of findings) console.error(`✗ ${name}: ${finding}`);
    count += findings.length;
  }
  if (judged === 0) {
    console.error('✗ VACUOUS: no word list belongs to an open language, so no text was compared');
    return 1;
  }
  if (count > 0) {
    console.error(
      `\n${count} finding(s). Take the word of the list; if the list is wrong, correct it there first.`
    );
    return 1;
  }
  console.log(
    `✓ ${names.length} word list(s) are complete, and the texts of ${judged} language(s) follow them`
  );
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
