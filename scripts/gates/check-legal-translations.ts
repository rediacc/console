#!/usr/bin/env tsx
/**
 * check:ci-legal-translations -- no legal text is out of date in any language (scripts/lib/legal-texts.ts).
 *
 * WHY. A contract has one original and up to twelve translations. When the original changes and one language is
 * forgotten, a customer or a partner agrees to words that no longer hold. The hash manifests of the catalogs do not see
 * that: they hold one hash for each English key, which the generator renews for all languages at once.
 *
 * FINDINGS
 *   1. a part whose original changed, that is missing, that nobody recorded, whose placeholders, tags, links or numbers
 *      differ, or that still holds the words of the original: named with its text, language and part
 *   2. a register that `npm run legal:translations` did not write: a broken seal, a reading without its reader, day or
 *      reason, a text or language that the list does not name
 *   3. against the main line: a part that was marked as fresh although neither its words changed nor a reader wrote why,
 *      a second `start`, and an original that changed under the version it was published with. Terms and the other
 *      documents of legal-documents.json have their versions, notice period and archives in check:ci-terms-version
 *   4. a text that no list names: a language on the disk, a translated file in a watched folder, a key of the contract
 *      words, a document of legal-documents.json
 *   5. the state that the programs read differs from the register
 *   6. a translation that is far shorter than its language needs, so a part of the paragraph is probably missing
 *      (scripts/lib/legal-texts-length.ts); `confirm` with a reason keeps a short one that says everything
 *
 * The texts of private/account are checked where it is checked out. Under CI their findings are counted and not quoted,
 * because the log is public.
 *
 * Controls (--selftest) plant each fault into a copy of a small text in a temporary folder.
 *
 * ---- gate ----
 * step: Legal translations
 * needs: node, submodules
 * selftest: true
 * lane: quality-i18n
 * why: a customer or a partner must never agree to a translation that says something else than its original
 * ---- end gate ----
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { type LegalTranslationState } from '../../packages/shared/src/locale/legal-translations.js';
import {
  confirm,
  Desk,
  describe,
  parse,
  record,
  refused,
  start,
  take,
  workOf,
} from '../gen/legal-translations.js';
import { type ControlCase, summarizeControls } from '../lib/controls.js';
import { exitWithMainIfEntryPoint } from '../lib/entry-point.js';
import {
  type Fault,
  fileOf,
  jsonAt,
  type LegalText,
  PRIVATE_LIST,
  PRIVATE_REGISTER,
  pairOf,
  partsOf,
  privateSide,
  READING_KINDS,
  type Read,
  type Register,
  renderState,
  type Side,
  sealOf,
  stateOf,
  versionOf,
  WEBSITE_LIST,
  WEBSITE_REGISTER,
  websiteSide,
} from '../lib/legal-texts.js';
import { gitIn, readAt } from '../lib/legal-texts-history.js';
import { type LengthPair, shortened } from '../lib/legal-texts-length.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import { inCi, requireSubmodule, submodulePath } from '../lib/submodule-presence.js';

const NAME = 'check:ci-legal-translations';
const TOOL = 'npm run legal:translations --';
const MANIFEST = '.ci/config/legal-documents.json';

export interface Findings {
  faults: Fault[];
  others: string[];
  texts: number;
  parts: number;
}

/** Files under a folder, relative to the side. */
function filesUnder(root: string, folder: string): string[] {
  const full = path.join(root, folder);
  if (!fs.existsSync(full)) return [];
  return fs
    .readdirSync(full, { recursive: true, encoding: 'utf8' })
    .map((file) => path.posix.join(folder, file.split(path.sep).join('/')));
}

/** The languages in which the file of a text exists. */
function languagesOnDisk(root: string, text: LegalText, read: Read): string[] {
  const slot = /\{\.?lang\}/.exec(text.file);
  if (!slot) {
    // One file with every language: `at` holds the slot.
    const source = read(text.file);
    const before = (text.at ?? '').split('{lang}')[0]?.replace(/\/$/, '') ?? '';
    const holder = source === null ? null : jsonAt(JSON.parse(source), before);
    return Object.keys((holder as object | null) ?? {}).filter((key) => LANGUAGE.test(key));
  }
  // The folder above the slot; `{lang}` can be a folder itself.
  const folder = path.posix.dirname(text.file.slice(0, slot.index).concat('x'));
  if (!fs.existsSync(path.join(root, folder))) return [];
  return fs
    .readdirSync(path.join(root, folder))
    .flatMap((entry) => entry.split('.'))
    .filter((word, i, all) => LANGUAGE.test(word) && all.indexOf(word) === i)
    .filter((language) => partsOf(text, language, read) !== null);
}
const LANGUAGE = /^[a-z]{2}(?:-[A-Z][a-z]{3})?$/;
const NAMED_LANGUAGE = /\.[a-z]{2}(?:-[A-Z][a-z]{3})?\.(?:html|md|json)$/;

/** Finding 4: a legal text that nobody would miss. */
function unlisted(desk: Desk): string[] {
  const { list, read, side } = desk;
  const out: string[] = [];
  const ids = list.texts.map(({ id }) => id);
  for (const id of ids.filter((one, i) => ids.indexOf(one) !== i))
    out.push(`${id} stands twice in ${side.list}`);
  for (const text of list.texts) {
    const known = [text.original, ...text.languages];
    for (const language of languagesOnDisk(side.root, text, read)) {
      if (!known.includes(language)) {
        // Japanese has one line of the invoice words; a person decides what a new file is.
        if (
          text.note?.includes(
            new Intl.DisplayNames(['en'], { type: 'language' }).of(language) ?? language
          )
        )
          continue;
        out.push(`${text.id} exists in ${language}, which ${side.list} does not name`);
      }
    }
  }
  const files = new Set(
    list.texts.flatMap((text) =>
      [text.original, ...text.languages].map((language) => fileOf(text, language))
    )
  );
  for (const file of (list.watch ?? []).flatMap((folder) => filesUnder(side.root, folder))) {
    if (!NAMED_LANGUAGE.test(file) || files.has(file)) continue;
    if (Object.keys(list.copies ?? {}).some((start) => file.startsWith(start))) continue;
    out.push(`${file} is a translated legal text, and ${side.list} does not name it`);
  }
  for (const pattern of list.complete ?? []) {
    const own = list.texts.filter(({ file }) => file === pattern);
    const languages = new Set(own.flatMap(({ original, languages }) => [original, ...languages]));
    for (const language of languages) {
      const source = read(pattern.replaceAll('{lang}', language));
      if (source === null) continue;
      for (const key of Object.keys(JSON.parse(source) as object)) {
        const covered = own.some(
          ({ at, original, languages: others }) =>
            at?.split('/')[0] === key && [original, ...others].includes(language)
        );
        if (!covered)
          out.push(`${pattern} ${key} [${language}] belongs to no text of ${side.list}`);
      }
    }
  }
  if (side.name === 'website') {
    const { documents } = JSON.parse(read(MANIFEST) ?? '{"documents":{}}') as { documents: object };
    for (const id of Object.keys(documents)) {
      if (!ids.includes(id)) out.push(`${id} of ${MANIFEST} is not in ${side.list}`);
    }
  }
  return out;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Finding 2. */
function brokenRegister(desk: Desk): string[] {
  const { list, register, side } = desk;
  const out: string[] = [];
  for (const [id, languages] of Object.entries(register.texts)) {
    const text = list.texts.find((entry) => entry.id === id);
    for (const [language, readings] of Object.entries(languages)) {
      const name = `${side.register}: ${id} [${language}]`;
      if (!text?.languages.includes(language)) out.push(`${name} is no text of ${side.list}`);
      for (const reading of readings) {
        const what = `${name}, reading of ${reading.day} by ${reading.reader}`;
        if (reading.seal !== sealOf(reading))
          out.push(`${what}: the seal is broken; only ${TOOL} writes this file`);
        if (!DAY.test(reading.day) || !reading.reader?.trim())
          out.push(`${what}: a reader and a day are needed`);
        if (!READING_KINDS.includes(reading.kind))
          out.push(`${what}: unknown kind ${reading.kind}`);
        if (reading.kind === 'read' && !reading.reason?.trim())
          out.push(`${what}: the reason is missing`);
      }
    }
  }
  return out;
}

/** Finding 3, for the register: what was marked as fresh since the main line, and how. */
export function unearned(now: Register, before: Register): string[] {
  const out: string[] = [];
  for (const [id, languages] of Object.entries(now.texts)) {
    for (const [language, readings] of Object.entries(languages)) {
      const old = before.texts[id]?.[language];
      if (!old) continue;
      const pairs = new Set(old.flatMap(({ parts }) => Object.values(parts)));
      const words = new Map(
        [...pairs].map((pair) => pair.split(' ').reverse() as [string, string])
      );
      const kept = new Set(readings.flatMap(({ parts }) => Object.values(parts)));
      for (const { kind, reason, parts } of readings) {
        for (const [part, pair] of Object.entries(parts)) {
          if (pairs.has(pair)) continue;
          const [, translation = ''] = pair.split(' ');
          const source = words.get(translation);
          // The words of another part that still stands can be the right words here too.
          const unchanged = source !== undefined && !kept.has(`${source} ${translation}`);
          if (kind === 'start')
            out.push(`${id} [${language}] ${part}: a second start marks it as fresh`);
          else if (unchanged && !(kind === 'read' && reason?.trim())) {
            out.push(
              `${id} [${language}] ${part}: marked as fresh, with the same words and no reason of a reader`
            );
          }
        }
      }
    }
  }
  return out;
}

/** Finding 3, for the originals. Without a version there is nothing that a person could have accepted by it. */
export function changedWithoutVersion(desk: Desk, before: Read): string[] {
  return desk.list.texts.flatMap((text) => {
    if (text.version === 'none' || text.version.startsWith(MANIFEST)) return [];
    try {
      const old = partsOf(text, text.original, before);
      const now = partsOf(text, text.original, desk.read);
      const version = versionOf(text, desk.read);
      if (!old || !now || versionOf(text, before) !== version) return [];
      const changed = [...new Set([...old.keys(), ...now.keys()])].filter(
        (key) => old.get(key) !== now.get(key)
      );
      return changed.length > 0
        ? [
            `${text.id}: ${changed.join(', ')} changed, and the version is still "${version}" (${text.version})`,
          ]
        : [];
    } catch {
      // The main line has no version of this text yet.
      return [];
    }
  });
}

/** Finding 6. */
function shortParts(desk: Desk): string[] {
  const pairs: LengthPair[] = [];
  const confirmed = new Set<string>();
  for (const { text, languages } of desk.texts({ text: null, lang: null })) {
    for (const language of languages) {
      for (const { kind, parts } of desk.register.texts[text.id]?.[language] ?? []) {
        if (kind === 'read') for (const pair of Object.values(parts)) confirmed.add(pair);
      }
      const parts = partsOf(text, language, desk.read);
      for (const [part, original] of desk.original(text)) {
        const translation = parts?.get(part);
        if (translation === undefined || confirmed.has(pairOf(original, translation))) continue;
        pairs.push({ text: text.id, language, part, original, translation });
      }
    }
  }
  return shortened(pairs).map(
    ({ text, language, part, share }) =>
      `${text} [${language}] ${part}: ${Math.round(share * 100)}% of the usual length of this language, so a part of the paragraph may be missing; complete it, or confirm it with a reason`
  );
}

/** The commit of the main line this branch left, or null: then only the tree itself is judged. */
function baseOf(root: string): string | null {
  const base = gitIn(root, ['merge-base', 'origin/main', 'HEAD']);
  return base?.trim() || gitIn(root, ['rev-parse', 'HEAD'])?.trim() || null;
}

export function check(side: Side, base: Read | null): Findings {
  const desk = new Desk(side);
  const out: Findings = { faults: [], others: [], texts: desk.list.texts.length, parts: 0 };
  for (const { text, languages } of desk.texts({ text: null, lang: null })) {
    out.parts += desk.original(text).size * Math.max(1, languages.length);
    for (const language of languages) out.faults.push(...desk.faults(text, language));
  }
  out.others.push(...unlisted(desk), ...brokenRegister(desk), ...shortParts(desk));
  if (base) {
    const source = base(side.register);
    if (source !== null)
      out.others.push(...unearned(desk.register, JSON.parse(source) as Register));
    out.others.push(...changedWithoutVersion(desk, base));
  }
  if (desk.list.state) {
    const wanted = renderState(stateOf(desk.list, desk.register, desk.read));
    if (desk.read(desk.list.state) !== wanted) {
      out.others.push(`${desk.list.state} is not the state of the register; run: ${TOOL} state`);
    }
  }
  return out;
}

const HELP = [
  'How to go on:',
  `  ${TOOL} status --text <id> --lang <language>      every open part`,
  `  ${TOOL} work --out <file> [--text <id>] [--lang <language>]      old and new original beside the translation, for a translator`,
  `  ${TOOL} take <file> --reader <name>      puts the answers into the texts`,
  `  ${TOOL} record --reader <name>      after a correction by hand in the file of a translation`,
  `  ${TOOL} confirm --text <id> --lang <language> --part <part> --reader <name> --reason <why>      the translation still says the same`,
];

/** Prints the findings of one side; `quiet` counts them. */
function report({ faults, others }: Findings, side: Side, quiet: boolean): number {
  const count = faults.length + others.length;
  if (count === 0) return 0;
  if (quiet) {
    console.error(
      `x ${count} findings in the legal texts of ${side.list} in private/account. This log is public, so they are not quoted: run ${NAME} in a checkout.`
    );
    return count;
  }
  if (faults.length > 0) {
    console.error(`x ${faults.length} parts of legal texts are not up to date:`);
    console.error(describe(faults).join('\n'));
  }
  for (const line of others) console.error(`x ${line}`);
  return count;
}

function main(argv: string[]): number {
  if (argv.includes('--selftest')) return selftest();
  const sides = [websiteSide(REPO_ROOT)];
  const own = privateSide(submodulePath('private', 'account'));
  const needed = [PRIVATE_LIST, PRIVATE_REGISTER].map((file) => path.join(own.root, file));
  if (requireSubmodule('the legal texts of private/account', needed)) sides.push(own);
  let count = 0;
  let texts = 0;
  let parts = 0;
  for (const side of sides) {
    const base = baseOf(side.root);
    if (!base) console.log(`No git history for ${side.list}: only the tree itself is judged.`);
    const findings = check(side, base ? readAt(side.root, base) : null);
    count += report(findings, side, side.name === 'private' && inCi());
    texts += findings.texts;
    parts += findings.parts;
  }
  if (count > 0) {
    console.error(HELP.join('\n'));
    return 1;
  }
  if (texts === 0 || parts === 0) {
    console.error(
      `${NAME}: VACUOUS: ${texts} legal texts and ${parts} translated parts were found`
    );
    return 1;
  }
  console.log(`${NAME}: ${texts} legal texts, ${parts} translated parts, all up to date.`);
  return 0;
}

// ─── Controls ─────────────────────────────────────────────────────────

const ORIGINAL = {
  hero: { title: 'Terms', effectiveDate: 'Effective Date: January 5, 2027' },
  sections: {
    pay: {
      id: 'pay',
      title: '1. Payment',
      content: [
        'You pay {{amount}} within 14 days after the invoice arrives.',
        'Write to <a href="/en/contact">us</a> if the invoice of $1,500 is wrong.',
      ],
    },
  },
  days: { one: '{{n}} day', other: '{{n}} days' },
};
const GERMAN = {
  hero: { title: 'Bedingungen', effectiveDate: 'Gültig ab: 5. Januar 2027' },
  sections: {
    pay: {
      id: 'pay',
      title: '1. Zahlung',
      content: [
        'Sie zahlen {{amount}} innerhalb von 14 Tagen nach Eingang der Rechnung.',
        'Schreiben Sie <a href="/de/contact">uns</a>, wenn die Rechnung über 1.500 $ falsch ist.',
      ],
    },
  },
  days: { one: '{{n}} Tag', other: '{{n}} Tage' },
};
const HTML = [
  '<h1>Agreement</h1>\n<p>1.1 You get 10 percent.</p>\n<ul>\n<li>One.</li>\n</ul>\n',
  '<h1>Vertrag</h1>\n<p>1.1 Sie erhalten 10 Prozent.</p>\n<ul>\n<li>Eins.</li>\n</ul>\n',
] as const;
const READER = ['--reader', 'A reader', '--day', '2027-01-02'];

type Doc = typeof ORIGINAL;
interface Bench {
  side: Side;
  /** The files as they were when the register was made. */
  base: Read;
  json: (language: 'en' | 'de', change: (doc: Doc) => void) => void;
  file: (name: string, change: (source: string) => string) => void;
}
function bench(): Bench {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'legal-translations-'));
  const write = (file: string, source: string) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), source);
  };
  const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
  write(MANIFEST, json({ documents: {} }));
  write('texts/en.json', json(ORIGINAL));
  write('texts/de.json', json(GERMAN));
  write('contract/agreement.html', HTML[0]);
  write('contract/agreement.de.html', HTML[1]);
  write(
    WEBSITE_LIST,
    json({
      state: 'state.json',
      watch: ['contract'],
      texts: [
        {
          ...{
            id: 'terms',
            title: 'Terms',
            file: 'texts/{lang}.json',
            original: 'en',
            languages: ['de'],
          },
          ...{ version: 'texts/en.json#hero/effectiveDate', runtime: 'digest' },
        },
        {
          ...{ id: 'agreement', title: 'Agreement', file: 'contract/agreement{.lang}.html' },
          ...{ original: 'en', languages: ['de'], version: 'none' },
        },
      ],
    })
  );
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      ['-C', root, '-c', 'user.name=x', '-c', 'user.email=x@example.invalid', ...args],
      {
        stdio: 'ignore',
        env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
      }
    );
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'the texts', '--no-verify');
  const side = websiteSide(root);
  const desk = new Desk(side);
  const quiet = console.log;
  console.log = () => {};
  try {
    start(desk, parse(['start', ...READER]));
  } finally {
    console.log = quiet;
  }
  desk.save();
  git('add', '.');
  git('commit', '-qm', 'the register', '--no-verify');
  const change = (file: string, edit: (source: string) => string) =>
    write(file, edit(fs.readFileSync(path.join(root, file), 'utf8')));
  return {
    side,
    base: readAt(root, 'HEAD'),
    json: (language, edit) =>
      change(`texts/${language}.json`, (source) => {
        const doc = JSON.parse(source) as Doc;
        edit(doc);
        return json(doc);
      }),
    file: change,
  };
}

function selftest(): number {
  const cases: ControlCase[] = [];
  const roots: string[] = [];
  const on = <T>(work: (at: Bench) => T): T => {
    const at = bench();
    roots.push(at.side.root);
    return work(at);
  };
  const seen = ({ side, base }: Bench): string[] => {
    const { faults, others } = check(side, base);
    return [
      ...faults.map(({ text, part, kind, detail }) => `${text} ${part} ${kind} ${detail}`),
      ...others,
    ];
  };
  /** The plant must give a finding that says all of `wanted`. */
  const red = (name: string, plant: (at: Bench) => void, ...wanted: string[]) => {
    const found = on((at) => {
      plant(at);
      return seen(at);
    });
    const ok = found.some((line) => wanted.every((word) => line.includes(word)));
    cases.push({ name, ok, detail: `wanted ${wanted.join(' + ')}, got:\n${found.join('\n')}` });
  };
  const holds = (name: string, test: (at: Bench) => { ok: boolean; detail?: string }) =>
    cases.push({ name, ...on(test) });
  const pay = 'sections/pay/content/0';
  const longer = (doc: Doc) => {
    doc.sections.pay.content[0] = 'You pay {{amount}} within 30 days after the invoice arrives.';
  };
  const state = ({ side }: Bench) => fs.readFileSync(path.join(side.root, 'state.json'), 'utf8');

  holds('CONTROL: texts with their register are clean', (at) => {
    const found = seen(at);
    return { ok: found.length === 0, detail: found.join('\n') };
  });
  red(
    'a changed original names the text, the part and the version',
    (at) => at.json('en', longer),
    `terms ${pay} stale`,
    'January 5, 2027'
  );
  red(
    'a changed original keeps its old version',
    (at) => at.json('en', longer),
    'terms',
    'the version is still'
  );
  red(
    'a changed number in a translation',
    (at) =>
      at.json(
        'de',
        (doc) =>
          void (doc.sections.pay.content[0] =
            GERMAN.sections.pay.content[0]?.replace('14', '10') ?? '')
      ),
    `terms ${pay} differs`,
    'number missing: 14'
  );
  red(
    'a corrected translation that nobody recorded',
    (at) => at.json('de', (doc) => void (doc.sections.pay.title = '1. Bezahlung')),
    'terms sections/pay/title unrecorded'
  );
  red(
    'a removed paragraph',
    (at) => at.json('de', (doc) => void doc.sections.pay.content.pop()),
    'terms sections/pay/content/1 missing'
  );
  red(
    'a removed paragraph of an agreement',
    (at) => at.file('contract/agreement.de.html', (s) => s.replace(/<li>.*<\/li>\n/, '')),
    'agreement 1.1/1 missing'
  );
  red(
    'a paragraph that the original does not have',
    (at) => at.json('de', (doc) => void doc.sections.pay.content.push('Mehr.')),
    'terms sections/pay/content/2 extra'
  );
  red(
    'the words of the original in a translation, also after "record"',
    (at) => {
      at.json('de', (doc) => void (doc.sections.pay.content = [...ORIGINAL.sections.pay.content]));
      const desk = new Desk(at.side);
      record(desk, parse(['record', ...READER]));
      desk.save();
    },
    `terms ${pay} copied`
  );
  red(
    'a changed paragraph of an agreement',
    (at) => at.file('contract/agreement.html', (s) => s.replace('10', '12')),
    'agreement 1.1 stale'
  );
  red(
    'a register that somebody wrote by hand',
    (at) => {
      at.json('en', longer);
      at.file(WEBSITE_REGISTER, (source) => source.replaceAll('"start"', '"translated"'));
    },
    'the seal is broken'
  );
  red(
    'a stale part that is marked as fresh with a valid seal and no reason',
    (at) => {
      at.json('en', longer);
      const desk = new Desk(at.side);
      const [entry] = desk.texts({ text: 'terms', lang: null });
      if (!entry) return;
      const parts = Object.fromEntries(
        [...desk.original(entry.text)].map(([part, words]) => [
          part,
          pairOf(words, partsOf(entry.text, 'de', desk.read)?.get(part) ?? ''),
        ])
      );
      const reading = {
        day: '2027-01-02',
        reader: 'x',
        kind: 'translated' as const,
        version: '1',
        parts,
      };
      desk.register.texts.terms = { de: [{ ...reading, seal: sealOf(reading) }] };
      desk.save();
    },
    `terms [de] ${pay}`,
    'no reason of a reader'
  );
  red(
    'a register without a text of the list',
    (at) => at.file(WEBSITE_REGISTER, () => '{"$comment":[],"texts":{}}'),
    'unrecorded'
  );
  red(
    'a language on the disk that the list does not name',
    // tree-write: safe the root is the folder that bench() made with mkdtemp under os.tmpdir()
    (at) => fs.writeFileSync(path.join(at.side.root, 'texts/fr.json'), JSON.stringify(ORIGINAL)),
    'terms exists in fr'
  );
  red(
    'a translated file that no list names',
    // tree-write: safe the root is the folder that bench() made with mkdtemp under os.tmpdir()
    (at) => fs.writeFileSync(path.join(at.side.root, 'contract/notice.de.md'), 'Hinweis'),
    'contract/notice.de.md'
  );
  red(
    'a published document that the list lacks',
    (at) => at.file(MANIFEST, () => '{"documents":{"privacy":{}}}'),
    'privacy of'
  );
  red(
    'a state that is not the one of the register',
    // tree-write: safe the root is the folder that bench() made with mkdtemp under os.tmpdir()
    (at) => fs.writeFileSync(path.join(at.side.root, 'state.json'), '{}'),
    'state.json is not'
  );

  holds('a translation that keeps one half of its paragraph', () => {
    const original = 'We use the data to answer the requests that you send with the contact form.';
    const full =
      'Wir nutzen die Daten, um Anfragen zu beantworten, die Sie mit dem Formular senden.';
    const pair = (part: number, translation: string): LengthPair => ({
      ...{ text: 'policy', language: 'de', part: String(part), original, translation },
    });
    const complete = Array.from({ length: 40 }, (_, i) => pair(i, full));
    const found = shortened([...complete, pair(40, 'Um Anfragen zu beantworten.')]);
    return {
      ok: shortened(complete).length === 0 && found.map(({ part }) => part).join() === '40',
      detail: JSON.stringify(found),
    };
  });
  holds('"record" leaves a stale part stale', (at) => {
    at.json('en', longer);
    const desk = new Desk(at.side);
    const { recorded, left } = record(desk, parse(['record', ...READER]));
    desk.save();
    const found = seen(at);
    return {
      ok:
        recorded === 0 &&
        left.some(({ kind }) => kind === 'stale') &&
        found.some((line) => line.includes('stale')),
      detail: found.join('\n'),
    };
  });
  holds('"record" takes a corrected translation', (at) => {
    at.json('de', (doc) => void (doc.sections.pay.title = '1. Bezahlung'));
    const desk = new Desk(at.side);
    record(desk, parse(['record', ...READER]));
    desk.save();
    const found = seen(at);
    return { ok: found.length === 0, detail: found.join('\n') };
  });
  holds('a paragraph that only moved stays fresh, also after "record"', (at) => {
    const first = (doc: Doc, words: string) => void doc.sections.pay.content.unshift(words);
    at.json('en', (doc) => first(doc, 'Prices are net.'));
    at.json('de', (doc) => first(doc, 'Preise sind netto.'));
    const before = check(at.side, null).faults;
    const desk = new Desk(at.side);
    record(desk, parse(['record', ...READER]));
    desk.save();
    const after = check(at.side, null).faults;
    return {
      ok: before.length === 1 && before[0]?.part === pay && after.length === 0,
      detail: JSON.stringify([before, after]),
    };
  });
  holds('"confirm" needs a reason, and then the check is green', (at) => {
    at.json('en', (doc) => {
      longerWords(doc);
    });
    const desk = new Desk(at.side);
    const args = ['confirm', '--text', 'terms', '--lang', 'de', '--part', pay, ...READER];
    let without = '';
    try {
      confirm(desk, parse(args));
    } catch (error) {
      without = (error as Error).message;
    }
    confirm(
      desk,
      parse([...args, '--reason', 'Only the English words changed, not their meaning.'])
    );
    desk.save();
    const found = seen(at).filter((line) => !line.includes('the version is still'));
    return {
      ok: without.includes('--reason') && found.length === 0,
      detail: `${without}\n${found.join('\n')}`,
    };
  });
  holds('the state of a stale text is empty, and full again after "take"', (at) => {
    at.json('en', longer);
    new Desk(at.side).saveState();
    const stale = JSON.parse(state(at)) as LegalTranslationState;
    const desk = new Desk(at.side);
    const [item] = workOf(desk, { text: null, lang: null });
    if (!item) return { ok: false, detail: 'no work item' };
    const old = item.oldOriginal === ORIGINAL.sections.pay.content[0];
    const refuse = (answer: string | null) => refused(desk, [{ ...item, answer }]).join('\n');
    const good = 'Sie zahlen {{amount}} innerhalb von 30 Tagen nach Eingang der Rechnung.';
    const wrong = [
      refuse(good.replace('{{amount}}', 'den Betrag')).includes('placeholder missing: {{amount}}'),
      refuse(good.replace('30', '40')).includes('number missing: 30'),
      refuse(`<b>${good}</b>`).includes('tag added'),
      refuse(`${good} https://example.invalid/x`).includes('link added'),
      refuse(textIn(item.newOriginal)).includes('not a translation'),
      refuse(textIn(item.today)).includes('translation of today'),
      refuse(good) === '',
    ];
    take(desk, [{ ...item, answer: good }], parse(['take', ...READER]));
    desk.save();
    const found = seen(at).filter((line) => !line.includes('the version is still'));
    const fresh = JSON.parse(state(at)) as LegalTranslationState;
    return {
      ok:
        stale.terms.languages.de === '' &&
        old &&
        wrong.every(Boolean) &&
        found.length === 0 &&
        fresh.terms.languages.de !== '',
      detail: JSON.stringify({ stale, old, wrong, found, fresh }),
    };
  });
  holds(
    '"take" puts a new section, a new paragraph and new number forms in their place, and takes one out',
    (at) => {
      at.json('en', (doc) => {
        const all = doc as unknown as { sections: Record<string, unknown>; days?: unknown };
        all.sections = {
          start: { id: 'start', title: 'Start', content: ['It starts at once for all of you.'] },
          pay: {
            ...ORIGINAL.sections.pay,
            content: [...ORIGINAL.sections.pay.content, 'We send no reminder by post.'],
          },
        };
        delete all.days;
        (all as Record<string, unknown>).weeks = { one: '{{n}} week', other: '{{n}} weeks' };
      });
      const desk = new Desk(at.side);
      const answers: Record<string, string | Record<string, string>> = {
        'sections/start/id': 'start',
        'sections/start/title': 'Beginn',
        'sections/start/content/0': 'Er beginnt sofort für Sie alle.',
        'sections/pay/content/2': 'Wir senden keine Mahnung mit der Post.',
        weeks: { one: '{{n}} Woche', other: '{{n}} Wochen' },
      };
      const items = workOf(desk, { text: 'terms', lang: null }).map((item) => ({
        ...item,
        answer: answers[item.part] ?? null,
      }));
      const against = refused(desk, items);
      take(desk, items, parse(['take', ...READER]));
      desk.save();
      const found = seen(at).filter((line) => !line.includes('the version is still'));
      const keys = Object.keys(
        JSON.parse(fs.readFileSync(path.join(at.side.root, 'texts/de.json'), 'utf8')).sections
      );
      return {
        ok: against.length === 0 && found.length === 0 && keys.join() === 'start,pay',
        detail: [...against, ...found, keys.join()].join('\n'),
      };
    }
  );
  holds('"take" writes a paragraph of an agreement', (at) => {
    at.file('contract/agreement.html', (source) => source.replace('10', '12'));
    const desk = new Desk(at.side);
    const [item] = workOf(desk, { text: 'agreement', lang: null });
    if (!item) return { ok: false };
    take(desk, [{ ...item, answer: '1.1 Sie erhalten 12 Prozent.' }], parse(['take', ...READER]));
    desk.save();
    const found = seen(at);
    const source = fs.readFileSync(path.join(at.side.root, 'contract/agreement.de.html'), 'utf8');
    return {
      ok: found.length === 0 && source === HTML[1].replace('10', '12'),
      detail: [...found, source].join('\n'),
    };
  });
  holds('a second "start" is refused', (at) => {
    try {
      start(new Desk(at.side), parse(['start', ...READER]));
      return { ok: false };
    } catch (error) {
      return { ok: (error as Error).message.includes('second start') };
    }
  });

  // tree-write: safe the root is the folder that bench() made with mkdtemp under os.tmpdir()
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
  return summarizeControls(cases);
}
const longerWords = (doc: Doc): void => {
  doc.sections.pay.content[0] = 'You will pay {{amount}} within 14 days after the invoice arrives.';
};
const textIn = (words: unknown): string => (typeof words === 'string' ? words : '');

exitWithMainIfEntryPoint(import.meta.filename, main);
