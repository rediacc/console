/**
 * The one list of languages, `packages/locales/site-locales.json`, and every place that is written from it.
 *
 * A language is one entry with a stage. `hidden` keeps it out of every surface; `open` shows it on the website, the
 * portal, the orders, the mails and the legal pages. `englishForNow` names the surfaces that answer in English until
 * their texts follow. It may stand on a hidden entry, so that opening a language changes one word.
 *
 * Bundlers and the type system need literals and static imports, so those are written into the code by
 * `npx tsx scripts/gen/gen-locale-list.ts` and compared by `check:ci-locale-sources`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { isKnownLocale, isSiteLocale, KNOWN_LOCALES } from '@rediacc/locales';

const LIST_FILE = 'packages/locales/site-locales.json';

/**
 * Surfaces that may lag behind. The others open together: an order needs its page, its mail and its terms. `media` is the
 * narration of the videos with its captions, `cli` the command reference on the website (rdc itself is English), `operator`
 * the pages of the portal that only the operator sees. A legal text
 * follows by itself: `languages` in .ci/config/legal-texts.json names the languages it has (scripts/lib/english-for-now.ts).
 */
const LATER_SURFACES = ['search', 'docs', 'blog', 'media', 'cli', 'agent', 'operator'] as const;
type LaterSurface = (typeof LATER_SURFACES)[number];

/** A language of the list that no surface shows yet. It may have files already; the gates judge them once it opens. */
export const isHiddenLocale = (code: string): boolean => isKnownLocale(code) && !isSiteLocale(code);
/** One of them, for the controls of a gate; undefined while every language is open. */
export const aHiddenLocale = (): string | undefined => KNOWN_LOCALES.find(isHiddenLocale);

interface LanguageEntry {
  code: string;
  /** The language in its own words, for the menus. */
  name: string;
  flag: string;
  /** The tag of the `hreflang` links and of the sitemap. */
  hreflang: string;
  ogLocale: string;
  stage: 'hidden' | 'open';
  englishForNow?: LaterSurface[];
}

export interface LocaleList {
  siteLocales: string[];
  defaultLocale: string;
  /** Every language in the order of the menus: Latin names from A to Z, then the other scripts. */
  menuOrder: string[];
  languages: LanguageEntry[];
}

/** A language, or a language with its script (`zh-Hant`). A region is no text of its own here. */
const CODE = /^[a-z]{2}(-[A-Z][a-z]{3})?$/;

const byCode = (a: string, b: string) => Number(a > b) - Number(a < b);

const sameSet = (a: readonly string[], b: readonly string[]) =>
  [...a].sort(byCode).join() === [...b].sort(byCode).join();

export function readLocaleList(root: string): LocaleList {
  return JSON.parse(fs.readFileSync(path.join(root, LIST_FILE), 'utf-8')) as LocaleList;
}

/** What is wrong with the list itself. */
export function listProblems(list: LocaleList): string[] {
  const problems: string[] = [];
  const codes = list.languages.map((l) => l.code);
  if (new Set(codes).size !== codes.length) problems.push('a language stands twice in the list');
  for (const l of list.languages) {
    if (!CODE.test(l.code)) problems.push(`"${l.code}" is no language code such as pl or zh-Hant`);
    if (l.stage !== 'hidden' && l.stage !== 'open') {
      problems.push(`${l.code}: stage "${String(l.stage)}" is neither hidden nor open`);
    }
    for (const field of ['name', 'flag', 'hreflang', 'ogLocale'] as const) {
      if (!l[field]) problems.push(`${l.code}: ${field} is missing`);
    }
    for (const surface of l.englishForNow ?? []) {
      if (!LATER_SURFACES.includes(surface)) {
        problems.push(`${l.code}: ${surface} cannot stay English while the website is open`);
      }
    }
  }
  const first = list.languages[0];
  if (first?.code !== 'en' || first.stage !== 'open' || first.englishForNow?.length) {
    problems.push('English is the first entry and open everywhere');
  }
  if (!sameSet(list.menuOrder, codes)) problems.push('menuOrder does not name each language once');
  return problems;
}

const openCodes = (list: LocaleList) =>
  list.languages.filter((l) => l.stage === 'open').map((l) => l.code);

const openOn = (list: LocaleList, surface: LaterSurface) =>
  list.languages
    .filter((l) => l.stage === 'open' && !l.englishForNow?.includes(surface))
    .map((l) => l.code);

// ─── Writing literals ─────────────────────────────────────────────────

const quote = (text: string) => `'${text}'`;
const key = (code: string) => (code.includes('-') ? quote(code) : code);
/** `zh-Hant` as part of an identifier: `zhHant`. */
const ident = (code: string) => code.replace('-', '');
const capital = (code: string) => ident(code).replace(/^./, (c) => c.toUpperCase());

const LINE_WIDTH = 100;

/** An array the way the formatter writes it: one line while it fits, else one item for each line. */
function arrayLiteral(codes: readonly string[], room: number, indent = ''): string {
  const line = `[${codes.map(quote).join(', ')}]`;
  if (line.length <= room) return line;
  return `[\n${codes.map((c) => `${indent}  ${quote(c)},\n`).join('')}${indent}]`;
}

const recordLiteral = (rows: readonly (readonly [string, string])[]) =>
  `{\n${rows.map(([code, value]) => `  ${key(code)}: ${value},\n`).join('')}}`;

/** Replace the bracketed literal that follows `anchor`. */
function putLiteral(
  text: string,
  anchor: string,
  write: (room: number) => string,
  end = ';'
): string {
  const at = text.indexOf(anchor);
  if (at < 0) throw new Error(`no "${anchor}"`);
  const start = at + anchor.length;
  let depth = 0;
  let i = start;
  do {
    if (i >= text.length) throw new Error(`"${anchor}" never ends`);
    if ('[{'.includes(text[i])) depth++;
    if (']}'.includes(text[i])) depth--;
    i++;
  } while (depth > 0);
  const lineStart = text.lastIndexOf('\n', at) + 1;
  return (
    text.slice(0, start) + write(LINE_WIDTH - (start - lineStart) - end.length) + text.slice(i)
  );
}

interface LineRun {
  /** Text the run follows; the start of the file when left out. */
  after?: string;
  /** Matches one line of the run and captures its language. */
  line: RegExp;
  write: (code: string) => string[];
  /** Imports are sorted by path; the other runs keep their order and get a new language at the end. */
  sorted?: boolean;
}

/** Rewrite the first run of lines that name one language each. */
function putLines(text: string, run: LineRun, codes: readonly string[]): string {
  const lines = text.split('\n');
  const from = run.after === undefined ? 0 : lines.findIndex((l) => l.includes(run.after ?? ''));
  const start = from < 0 ? -1 : lines.findIndex((l, i) => i >= from && run.line.test(l));
  if (start < 0) throw new Error(`no line like ${run.line.source} after "${run.after ?? ''}"`);
  let end = start;
  while (end < lines.length && run.line.test(lines[end])) end++;
  const present = [
    ...new Set(lines.slice(start, end).map((l) => run.line.exec(l)?.[1] as string)),
  ].filter((c) => codes.includes(c));
  const wanted = [...present, ...codes.filter((c) => !present.includes(c))];
  if (run.sorted) wanted.sort(byCode);
  lines.splice(start, end - start, ...wanted.flatMap(run.write));
  return lines.join('\n');
}

const CAPTURE = "'?([a-z]{2}(?:-[A-Z][a-z]{3})?)'?";
const jsonImport = (name: string, file: string) =>
  `import ${name} from '${file}' with { type: 'json' };`;

/** One JSON file for each language, imported and put into the record after `record` under its code. */
function putTexts(
  text: string,
  record: string,
  file: (code: string) => string,
  attribute: boolean,
  codes: readonly string[]
): string {
  const pattern = file('CODE').replace(/[.]/g, '\\.').replace('CODE', CAPTURE);
  const imports: LineRun = {
    line: new RegExp(`^import \\w+ from '${pattern}'`),
    write: (c) => {
      const line = jsonImport(ident(c), file(c));
      return [attribute ? line : line.replace(" with { type: 'json' }", '')];
    },
    sorted: true,
  };
  const map: LineRun = {
    after: record,
    line: new RegExp(`^ {2}${CAPTURE}(?:: \\w+)?,$`),
    write: (c) => [ident(c) === c ? `  ${c},` : `  ${key(c)}: ${ident(c)},`],
  };
  return putLines(putLines(text, imports, codes), map, codes);
}

type Writer = (text: string, list: LocaleList) => string;

const WRITERS: Readonly<Record<string, Writer>> = {
  [LIST_FILE]: (text, list) => {
    const codes = openCodes(list).map((c) => `"${c}"`);
    const line = `[${codes.join(', ')}]`;
    const lines = `[\n    ${codes.join(',\n    ')}\n  ]`;
    return putLiteral(text, '"siteLocales": ', (room) => (line.length <= room ? line : lines));
  },

  'packages/locales/index.js': (text, list) => {
    const open = list.languages.filter((l) => l.stage === 'open');
    const facts = (field: 'name' | 'flag' | 'hreflang' | 'ogLocale') => () =>
      recordLiteral(open.map((l) => [l.code, quote(l[field])]));
    const later = LATER_SURFACES.map((surface) => {
      const codes = open.filter((l) => l.englishForNow?.includes(surface)).map((l) => l.code);
      return [surface, arrayLiteral(codes, LINE_WIDTH - surface.length - 5, '  ')] as const;
    });
    let out = text;
    const put = (name: string, write: (room: number) => string) => {
      out = putLiteral(out, `const ${name} = `, write);
    };
    put('SITE_LOCALES', (room) => arrayLiteral(openCodes(list), room));
    put('KNOWN_LOCALES', (room) =>
      arrayLiteral(
        list.languages.map((l) => l.code),
        room
      )
    );
    put('LOCALE_MENU_ORDER', (room) =>
      arrayLiteral(
        list.menuOrder.filter((c) => openCodes(list).includes(c)),
        room
      )
    );
    put('ENGLISH_FOR_NOW', () => recordLiteral(later));
    put('LOCALE_NAMES', facts('name'));
    put('LOCALE_FLAGS', facts('flag'));
    put('LOCALE_HREFLANGS', facts('hreflang'));
    put('LOCALE_OG', facts('ogLocale'));
    return out;
  },

  'packages/locales/index.d.ts': (text, list) => {
    const tuple = (from: string, name: string, codes: string[]) =>
      putLiteral(from, `const ${name}: readonly `, (room) => arrayLiteral(codes, room));
    let out = tuple(text, 'SITE_LOCALES', openCodes(list));
    out = tuple(
      out,
      'KNOWN_LOCALES',
      list.languages.map((l) => l.code)
    );
    return tuple(out, 'CLI_LOCALES', openOn(list, 'cli'));
  },

  'packages/shared/src/i18n/types.ts': (text, list) => {
    const tuple = (from: string, name: string, codes: string[]) =>
      putLiteral(from, `const ${name} = `, (room) => arrayLiteral(codes, room), ' as const;');
    let out = tuple(text, 'SUPPORTED_LANGUAGES', openCodes(list));
    out = tuple(
      out,
      'KNOWN_LANGUAGES',
      list.languages.map((l) => l.code)
    );
    out = tuple(
      out,
      'SCRIPT_LANGUAGES',
      list.languages.map((l) => l.code).filter((c) => c.includes('-'))
    );
    const names = list.languages.filter((l) => l.stage === 'open');
    return putLiteral(out, 'const LANGUAGE_NAMES: Record<SupportedLanguage, string> = ', () =>
      recordLiteral(names.map((l) => [l.code, quote(l.name)]))
    );
  },

  'packages/mobile/src/strings.ts': (text, list) =>
    putTexts(text, 'const STRINGS', (c) => `./locales/${c}.json`, true, openCodes(list)),

  'private/account/web/src/sw/push-messages.ts': (text, list) =>
    putTexts(
      text,
      'const PUSH_TEXTS',
      (c) => `../i18n/locales/${c}/push.json`,
      false,
      openCodes(list)
    ),

  'private/account/src/services/data-copy/copy-page.ts': (text, list) =>
    putTexts(
      text,
      'const WORDS',
      (c) => `../../i18n/locales/${c}/dataCopy.json`,
      true,
      openCodes(list)
    ),

  'packages/www/src/i18n/utils.ts': (text, list) => {
    const codes = openCodes(list);
    const imports: LineRun = {
      line: new RegExp(`^import \\w+ from './translations/${CAPTURE}\\.json';`),
      write: (c) => [`import ${ident(c)}Translations from './translations/${c}.json';`],
      sorted: true,
    };
    const map: LineRun = {
      after: 'const translations:',
      line: new RegExp(`^ {2}${CAPTURE}: \\w+Translations,`),
      write: (c) => [`  ${key(c)}: ${ident(c)}Translations,`],
    };
    return putLines(putLines(text, imports, codes), map, codes);
  },

  'packages/www/src/i18n/react.ts': (text, list) =>
    putLines(
      text,
      {
        after: 'const catalogs',
        line: new RegExp(`^ {2}${CAPTURE}: \\(\\) => import\\(`),
        write: (c) => [`  ${key(c)}: () => import('./client/${c}.json'),`],
        sorted: true,
      },
      // English too: a page loads its own language and no second one.
      openCodes(list)
    ),

  'private/account/web/src/i18n/config.ts': (text, list) => {
    const glob = /'\.\/locales\/\{[^}]*\}\/\*\.json'/;
    if (!glob.test(text)) throw new Error('no glob over the open languages');
    return text.replace(glob, `'./locales/{${openCodes(list).join(',')}}/*.json'`);
  },

  'private/account/src/i18n/index.ts': (text, list) => {
    const codes = openCodes(list);
    const record = 'as unknown as NestedRecord';
    const imports: LineRun = {
      line: new RegExp(
        `^import \\w+ from './locales/${CAPTURE}/(?:emails|forensicsReport)\\.json' `
      ),
      write: (c) => [
        jsonImport(ident(c), `./locales/${c}/emails.json`),
        jsonImport(`forensicsReport${capital(c)}`, `./locales/${c}/forensicsReport.json`),
      ],
      sorted: true,
    };
    const mails: LineRun = {
      after: 'const resources',
      line: new RegExp(`^ {2}${CAPTURE}: \\{ emails: `),
      write: (c) => [`  ${key(c)}: { emails: ${ident(c)} ${record} },`],
    };
    const reports: LineRun = {
      after: 'const reportResources',
      line: new RegExp(`^ {2}${CAPTURE}: forensicsReport`),
      write: (c) => [`  ${key(c)}: forensicsReport${capital(c)} ${record},`],
    };
    return putLines(putLines(putLines(text, imports, codes), mails, codes), reports, codes);
  },
};

/** The files written from the list, for a copy of the tree in a control. */
export const WRITTEN_FILES: readonly string[] = Object.keys(WRITERS);

/** A checkout without the private submodule has none of its files; everything else must exist. */
const absentSubmodule = (root: string, file: string) =>
  file.startsWith('private/account/') && !fs.existsSync(path.join(root, 'private/account/src'));

interface WrittenFile {
  file: string;
  current: string;
  expected: string;
}

/** Each file with the text the list asks for. A file whose place cannot be found is a problem, never skipped. */
export function writtenFiles(
  root: string,
  list: LocaleList
): { files: WrittenFile[]; problems: string[] } {
  const files: WrittenFile[] = [];
  const problems: string[] = [];
  for (const [file, write] of Object.entries(WRITERS)) {
    if (absentSubmodule(root, file)) continue;
    try {
      const current = fs.readFileSync(path.join(root, file), 'utf-8');
      files.push({ file, current, expected: write(current, list) });
    } catch (e) {
      problems.push(`${file}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { files, problems };
}

/** The texts an open language needs before its entry says so. */
export function missingTexts(root: string, list: LocaleList): string[] {
  const always = (c: string) => [
    `packages/www/src/i18n/translations/${c}.json`,
    `packages/www/src/i18n/client/${c}.json`,
    `packages/www/src/i18n/client-route/${c}.json`,
    `packages/mobile/src/locales/${c}.json`,
    `private/account/web/src/i18n/locales/${c}/common.json`,
    `private/account/web/src/i18n/locales/${c}/push.json`,
    `private/account/src/i18n/locales/${c}/emails.json`,
    `private/account/src/i18n/locales/${c}/forensicsReport.json`,
    `private/account/src/i18n/locales/${c}/dataCopy.json`,
  ];
  const wanted = [
    ...openCodes(list).flatMap(always),
    ...openOn(list, 'cli').map((c) => `packages/www/src/content/docs/${c}/cli-application.md`),
    ...openOn(list, 'docs').map((c) => `packages/www/src/content/docs/${c}`),
  ];
  return wanted.filter(
    (file) => !absentSubmodule(root, file) && !fs.existsSync(path.join(root, file))
  );
}
