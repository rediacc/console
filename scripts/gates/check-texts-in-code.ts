#!/usr/bin/env tsx
/**
 * No sentence in another language than English inside a code file.
 *
 * WHY. A sentence in code is a sentence no translator finds and no completeness check counts: contracts, invoices,
 * notifications and the start page of the app each kept their own, and a new language meant an edit in forty files.
 * Translations stand in JSON (ruling D46), and this gate keeps them there.
 *
 * WHAT IT READS. Every string literal, template and JSX text of the TypeScript and JavaScript files, also one that is
 * cut into a list or a chain, the markup and the strings of `.astro` and `.html` files, and the string literals of
 * Python, Go, shell and SQL, in this repository and in its submodules. Not read: tests, fixtures and gates (they quote
 * what they check), the studies of the AI lab, catalogs written in the format of their platform (`/locales/`),
 * generated files, and the record directories. Comments are never read.
 *
 * WHAT IS A SENTENCE. Each sentence of a string is judged alone, and each side of ` / `, because our documents print
 * two languages in one line. Another script is one from three words on, from two when it ends as a sentence, and from
 * four letters on when it writes no spaces. In Latin letters it needs function words of the language or letters English
 * does not have, and one of them is enough in a line that ends as a sentence and holds no word that English has for
 * itself. A name, an address, a pattern, a single term and a list of words are none; a sentence of nothing but nouns
 * and verbs without such a word or letter is not seen. English stays allowed: it is the source language, and
 * check-component-hardcoded-strings looks after it where it is shown.
 *
 * THE EXEMPTIONS are the files whose sentences are no text for a reader, each with the reason. A file that no longer
 * needs its entry fails the run, so the list only gets shorter.
 *
 * Usage: tsx scripts/gates/check-texts-in-code.ts [--selftest]
 *
 * ---- gate ----
 * step: Texts in code
 * needs: node, submodules
 * selftest: true
 * lane: quality-i18n
 * ---- end gate ----
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { parseSync } from 'oxc-parser';
import { equalityRecorder, summarizeControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { STOPWORDS, stripNonLanguage } from '../lib/language-detect.js';
import { readLocaleList } from '../lib/locale-list.js';
import { excludeArgs, underRecordDir } from '../lib/record-dirs.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import { declaredSubmodules, requireSubmodule } from '../lib/submodule-presence.js';

/** Files whose sentences are read by a program and not by a person, or that a generator writes. */
export const ALLOWED: readonly { file: string; reason: string }[] = [];

const CODE = /\.(?:[cm]?[jt]sx?|astro|html|py|go|sh|sql)$/;
const SKIPPED = [
  // A test quotes the text it checks, and a fixture is what a test reads.
  /(?:^|\/)(?:tests?|__tests__|__mocks__|e2e|e2e-tests|fixtures?|testdata)\//,
  /(?:\.(?:test|spec|control)\.[cm]?[jt]sx?|_test\.go|(?:^|\/)(?:test_[^/]*|conftest)\.py)$/,
  /(?:^|\/)locales\//,
  // A document with its language in the name (`agreement.de.html`) is a translation already.
  /\.[a-z]{2}(?:-[A-Z][a-z]{3})?\.html$/,
  /\.generated\.|(?:^|\/)generated\/|\.d\.[cm]?ts$|\.min\.js$/,
  /(?:^|\/)node_modules\//,
  // A gate quotes the text it looks for, like a test; developers read these files and nobody else does.
  /^scripts\/(?:gates|lib)\/|(?:^|\/)scripts\/(?:[^/]+\/)*check-[^/]*\.[cm]?[jt]s$/,
  // Prompts in several languages that a model is measured with: data of a study, no text of the product.
  /^private\/ai-lab\/(?:studies|sim)\//,
];
export const isCode = (file: string): boolean =>
  CODE.test(file) && !SKIPPED.some((pattern) => pattern.test(file)) && !underRecordDir(file);

// ─── What is a sentence ───────────────────────────────────────────────

const words = (list: string): string[] => list.split(' ');
/**
 * Function words of languages the site does not have yet, for the ones written without a letter English lacks.
 * language-detect.ts holds the languages of the site and refuses any other.
 */
const MORE_STOPWORDS: Record<string, string[]> = {
  de: words('der die das und ist nur zu von im ein zum zur wir bei uns wer'),
  nl: words('de het een en van dat niet met voor zijn wij geen naar ook als bij wordt deze aan'),
  sv: words('och att det som en av inte med den till har vi kan om eller detta'),
  da: words('og at det som en af ikke med den til har vi kan om eller dette'),
  fi: words('ja on ei se ovat voi tai kun joka mutta sen kanssa ovat'),
  pl: words('i w nie na jest do to z nas po lub oraz od przez jest'),
  cs: words('a je na se to v ne do nebo od jsou pro ale jako'),
  hr: words('i je na se da u ne za ili od su nije kao koji'),
  hu: words('az egy nem hogy van meg ha vagy csak ezt'),
  ro: words('de la nu cu un pe sau din este sunt pentru care'),
  lt: words('ir yra nuo už kad jei tai kaip bei arba pagal'),
  lv: words('un ir no ka par vai kas ar uz pēc'),
  id: words('yang dan di ke dari ini itu tidak untuk dengan atau adalah'),
};
const ENGLISH = new Set([
  ...STOPWORDS.en,
  ...words('a an and as at be by can do for if in is it its no of on or so the to we what who'),
  // Words of another language that English texts of this repository use as their own.
  ...words('per com son plus pro via met en'),
]);
/** English words that other languages write the same way: no proof of an English line. */
const SHARED = new Set(
  words('a an as do for in is no of on so to was we who will has have also must en')
);
const FOREIGN: readonly ReadonlySet<string>[] = [
  ...new Set([...Object.keys(STOPWORDS), ...Object.keys(MORE_STOPWORDS)]),
]
  .filter((language) => language !== 'en')
  .map(
    (language) =>
      new Set(
        [...(STOPWORDS[language] ?? []), ...(MORE_STOPWORDS[language] ?? [])].filter(
          (word) => !ENGLISH.has(word)
        )
      )
  );

const MIN_WORDS = 4;
/** An address and a name have capitals; a sentence has words between them. */
const MIN_SMALL_WORDS = 3;
/** Another script needs no function word as a proof. Two words can be a number or the name of a register. */
const MIN_OTHER_WORDS = 3;
const MIN_OTHER_WORDS_ENDED = 2;
/** A script without spaces has no words to count. */
const MIN_LETTERS = 4;
/** A short line is a sentence when it ends like one. */
const MIN_SHORT_WORDS = 3;
const SENTENCE_END = /[.!?…]["'»“”)]*\s*$/;
/** `e.V.` ends a name. */
const ABBREVIATION_END = /\.\p{L}{1,3}\.\s*$/u;
/** Where one text ends and the next begins: after a full stop, at a line, and between two languages. */
const PARTS = /(?<=[.!?。！？؟])\s+|(?<=[。！？])|\n|\\n|\s\/\s/;
/** A language in its own words is a name. */
const LANGUAGE_NAMES = new Set(readLocaleList(REPO_ROOT).languages.map(({ name }) => name));
const UNSPACED = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}]/gu;
const LATIN = /^\p{sc=Latin}/u;
/** A Latin letter that English does not have. */
const ACCENTED = /[^\p{ASCII}\P{L}]/u;
/** Marks that only a pattern or a piece of a program has. */
const PATTERN = /^import \w|\brequire\('|\(\?[:!=<iP]|\\[bdswBDSWZ]|\[\^/;
/** A hash or another code with digits in it. The next one: the name of a host, a module or a field: `com.docker.compose`. */
const MIXED = /\b(?=\w*\d)(?=\w*[a-z])\w{4,}\b/gi;
const DOTTED = /[\w-]+(?:\.[\w-]+)+(?:\/[\w./-]+)?/g;
/** `en, de, es` or `ar|de|en`: a list of codes. */
const CODES = /\b[a-zA-Z]{2}\b(?:['"]?\s*[,|/]\s*['"]?[a-zA-Z]{2}\b){2,}/g;

/** Whether the text holds a sentence of another language than English. */
export function isForeignSentence(text: string): boolean {
  if (PATTERN.test(text)) return false;
  return isForeign(text) || text.split(PARTS).some(isForeign);
}

function isForeign(text: string): boolean {
  if (LANGUAGE_NAMES.has(text.trim())) return false;
  const plain = stripNonLanguage(text.replace(MIXED, ' '))
    .replace(/\\[nrt]/g, ' ')
    .replace(DOTTED, ' ')
    .replace(CODES, ' ');
  const written = plain.match(/[\p{L}\p{M}]+(?:['’]\p{L}+)*/gu) ?? [];
  // A code of a country and a single letter are no words.
  const latin = written.filter((word) => LATIN.test(word) && !/^(?:\p{Lu}{1,3}|.)$/u.test(word));
  const unspaced = plain.match(UNSPACED)?.length ?? 0;
  if (unspaced >= MIN_LETTERS && unspaced > latin.length) return true;
  const other = written.filter((word) => !LATIN.test(word) && !/^.$/u.test(word)).length;
  const ended = SENTENCE_END.test(text) && !ABBREVIATION_END.test(text);
  const enough = ended ? MIN_OTHER_WORDS_ENDED : MIN_OTHER_WORDS;
  if (unspaced === 0 && other >= enough && other > latin.length) return true;
  if (latin.length < MIN_SHORT_WORDS) return false;
  // A list of words has neither a capital nor a mark; a sentence has one of them.
  if (!/\p{Lu}|[.,;:!?]/u.test(plain)) return false;
  const found = [...new Set(latin.map((word) => word.toLowerCase()))];
  const english = found.filter((word) => ENGLISH.has(word)).length;
  const foreign = Math.max(
    ...FOREIGN.map((stops) => found.filter((w) => stops.has(w) || ACCENTED.test(w)).length)
  );
  const small = latin.filter((word) => /^\p{Ll}/u.test(word)).length;
  const plainly = found.some((word) => ENGLISH.has(word) && !SHARED.has(word));
  if (foreign > 0 && !plainly && small > 0 && ended) return true;
  if (latin.length < MIN_WORDS || small < MIN_SMALL_WORDS) return false;
  return foreign >= 2 && foreign > english;
}

// ─── Reading the strings of a file ────────────────────────────────────

interface Text {
  text: string;
  offset: number;
}
type Node = { type?: string; start?: number; [key: string]: unknown };

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).type === 'string';

/** The text of a string, a template, a list of strings or a chain joined with `+`; a value in between is a space. */
function textOf(node: Node): string | null {
  if (node.type === 'Literal') return typeof node.value === 'string' ? node.value : null;
  if (node.type === 'JSXText') return String(node.value);
  if (node.type === 'TemplateLiteral') {
    const quasis = node.quasis as { value: { cooked: string | null; raw: string } }[];
    return quasis.map(({ value }) => value.cooked ?? value.raw).join(' ');
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    const [left, right] = [textOf(node.left as Node), textOf(node.right as Node)];
    return left === null && right === null ? null : `${left ?? ' '}${right ?? ' '}`;
  }
  // Only a list that is joined is one text; the entries of any other list are read one by one.
  if (node.type === 'CallExpression') {
    const { object, property } = node.callee as { object?: Node; property?: Node };
    if (property?.name !== 'join' || object?.type !== 'ArrayExpression') return null;
    const parts = (object.elements as (Node | null)[]).map((part) => (part ? textOf(part) : null));
    return parts.some((part) => part !== null) ? parts.map((part) => part ?? ' ').join(' ') : null;
  }
  return null;
}

/** The string of `'a b c'.split(' ')`: words, no text. A mark of a sentence in it makes it one. */
function wordList(node: Node): unknown {
  if (node.type !== 'CallExpression') return null;
  const callee = node.callee as Node;
  const called = callee.type === 'MemberExpression' && (callee.property as Node).name === 'split';
  const [separator] = node.arguments as (Node | undefined)[];
  if (!called || separator?.value !== ' ') return null;
  const words = textOf(callee.object as Node);
  return words !== null && !/[.,;:!?]/.test(words) ? callee.object : null;
}

function moduleTexts(file: string, source: string): Text[] {
  const { program, errors } = parseSync(file, source);
  if (errors.length > 0)
    throw new Error(`${file}: oxc could not parse it (${errors[0]?.message}), so it was not read`);
  const texts: Text[] = [];
  const lists = new Set<unknown>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(visit);
    if (!isNode(value) || lists.has(value)) return;
    const words = wordList(value);
    if (words) lists.add(words);
    const text = textOf(value);
    if (text !== null) texts.push({ text, offset: value.start ?? 0 });
    // The parts of a chain were read with it; a template still holds code between its texts.
    if (text !== null && value.type === 'BinaryExpression') return;
    if (text !== null && value.type === 'CallExpression' && isForeignSentence(text)) return;
    for (const child of Object.values(value)) if (typeof child === 'object') visit(child);
  };
  visit(program);
  return texts;
}

const matches = (source: string, pattern: RegExp): Text[] =>
  [...source.matchAll(pattern)].map((match) => ({
    text: match.slice(1).find((group) => group !== undefined) ?? '',
    offset: match.index,
  }));
/** Keeps every offset, so a finding names the right line. */
const blank = (source: string, pattern: RegExp): string =>
  source.replace(pattern, (comment) => comment.replace(/[^\n]/g, ' '));

/** Strings that Python joins because nothing stands between them. */
const PY_STRING =
  /(?:\b[rbuf]{1,2})?(?:"""([\s\S]*?)"""|'''([\s\S]*?)'''|"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)')/giy;
function pythonTexts(code: string): Text[] {
  const texts: Text[] = [];
  const opening = /["']|\b[rbuf]{1,2}["']/gi;
  let start = opening.exec(code);
  while (start !== null) {
    let text = '';
    PY_STRING.lastIndex = start.index;
    for (let match = PY_STRING.exec(code); match; match = PY_STRING.exec(code)) {
      text += match.slice(1).find(Boolean) ?? '';
      const gap = code.slice(PY_STRING.lastIndex).search(/\S|$/);
      opening.lastIndex = PY_STRING.lastIndex;
      PY_STRING.lastIndex += gap;
    }
    if (text) texts.push({ text, offset: start.index });
    start = opening.exec(code);
  }
  return texts;
}

/** The text between two tags, with the values in it as spaces. */
function markupTexts(code: string): Text[] {
  let plain = code;
  // The innermost braces first. One with a tag in it holds markup; a string in the others is read as a string.
  for (let before = ''; before !== plain; ) {
    before = plain;
    plain = blank(plain, /\{[^{}<]*\}/g);
  }
  return matches(plain, />([^<>]+)</g);
}

/** Strings on one line and Go's raw strings; good enough for languages without a parser here. */
const QUOTED = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`([^`]*)`/g;

export function textsIn(file: string, source: string): Text[] {
  if (/\.[cm]?[jt]sx?$/.test(file)) return moduleTexts(file, source);
  if (file.endsWith('.astro')) {
    const code = blank(source, /\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|(?:^|\s)\/\/[^\n]*/g);
    const markup = blank(
      code,
      /^---[\s\S]*?\n---|<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g
    );
    return [...matches(code, QUOTED), ...markupTexts(markup)];
  }
  if (file.endsWith('.html')) {
    return markupTexts(blank(source, /<!--[\s\S]*?-->|<style[\s\S]*?<\/style>/gi));
  }
  if (/\.(?:sh|sql)$/.test(file)) {
    const comment = file.endsWith('.sh') ? /(?:^|\s)#[^\n]*/g : /--[^\n]*|\/\*[\s\S]*?\*\//g;
    return matches(blank(source, comment), QUOTED);
  }
  if (file.endsWith('.py')) {
    // A docstring is a comment; a whole-line comment can hold a quote that would open a string.
    const code = blank(source, /^[ \t]*[rbuf]*("""|''')[\s\S]*?\1|^[ \t]*#[^\n]*/gim);
    return pythonTexts(code);
  }
  // Go. `strings.Fields` is the list of words that `split` is above.
  const code = blank(source, /\/\*[\s\S]*?\*\/|^[ \t]*\/\/[^\n]*|\bFields\([`"][^`"]*[`"]\)/gm);
  return matches(code, /"((?:[^"\\\n]|\\.)*)"|`([^`]*)`/g);
}

/** A text of `textsIn` at its place, cut for the report. */
export interface Finding extends Pick<Text, 'text'> {
  file: string;
  line: number;
}

/** A cheap look first: a parser runs only on a file that can hold a finding. */
const CANDIDATE = new RegExp(
  `[^\\p{ASCII}]|\\b(?:${[...new Set(FOREIGN.flatMap((stops) => [...stops]))]
    .filter((word) => /^[a-z]{2,}$/.test(word))
    .join('|')})\\b`,
  'iu'
);

export function findingsIn(file: string, source: string): Finding[] {
  if (!CANDIDATE.test(source)) return [];
  const seen = new Set<number>();
  return textsIn(file, source).flatMap(({ text, offset }) => {
    if (!isForeignSentence(text) || seen.has(offset)) return [];
    seen.add(offset);
    const line = source.slice(0, offset).split('\n').length;
    return [{ file, line, text: text.replace(/\s+/g, ' ').trim().slice(0, 100) }];
  });
}

// ─── The run ──────────────────────────────────────────────────────────

/** Tracked files and new ones, as paths from the root of this repository. */
function filesOf(repo: string): string[] {
  const listed = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard', ...excludeArgs()],
    { cwd: path.join(REPO_ROOT, repo), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
  );
  return listed
    .split('\0')
    .filter(Boolean)
    .map((file) => path.posix.join(repo, file));
}

/** Findings outside the exemptions, and exemptions that nothing needs. */
export function judge(
  findings: readonly Finding[],
  allowed: readonly { file: string; reason: string }[]
): { red: Finding[]; unused: string[] } {
  const exempt = new Set(allowed.map((entry) => entry.file));
  const hit = new Set(findings.map((finding) => finding.file));
  return {
    red: findings.filter((finding) => !exempt.has(finding.file)),
    unused: [...exempt].filter((file) => !hit.has(file)),
  };
}

function main(): number {
  const present = declaredSubmodules().filter((repo) =>
    requireSubmodule('texts in code', [path.join(REPO_ROOT, repo, '.git')])
  );
  const files = ['', ...present]
    .flatMap(filesOf)
    .filter(
      (file) =>
        isCode(file) && fs.statSync(path.join(REPO_ROOT, file), { throwIfNoEntry: false })?.isFile()
    );
  if (files.length < 1000) {
    console.error(
      `✗ VACUOUS: only ${files.length} code files were found, so the tree was not read.`
    );
    return 1;
  }
  const findings = files.flatMap((file) =>
    findingsIn(file, fs.readFileSync(path.join(REPO_ROOT, file), 'utf8'))
  );
  const here = ALLOWED.filter(
    ({ file }) =>
      !file.startsWith('private/') || present.some((repo) => file.startsWith(`${repo}/`))
  );
  const { red, unused } = judge(findings, here);
  for (const { file, line, text } of red) console.error(`✗ ${file}:${line}  ${text}`);
  for (const file of unused) {
    console.error(`✗ ${file}: it holds no such sentence any more, so its entry in ALLOWED goes.`);
  }
  if (red.length > 0) {
    console.error(
      `\n${red.length} sentence(s) of another language in ${new Set(red.map((f) => f.file)).size} code file(s). ` +
        'Move them to a JSON file of that language and read them from there.'
    );
  }
  if (red.length + unused.length > 0) return 1;
  console.log(`✓ No sentence of another language in ${files.length} code files.`);
  return 0;
}

function selftest(): number {
  const { cases, check } = equalityRecorder();
  const found = (file: string, source: string) => findingsIn(file, source).map(({ line }) => line);

  // ---- a planted sentence is red, in every language and every kind of file ----
  const sentences: Record<string, string> = {
    German: 'Sie erhalten diese Provision für jeden Kunden einmal.',
    'German without an umlaut': 'Einen Bonus gibt es nicht, und der Rest wird sofort gezahlt.',
    Dutch: 'U krijgt geen toegang tot onze systemen en betaalt niets.',
    French: 'Le contrat est conclu pour une année avec votre entreprise.',
    Lithuanian: 'Šis priedas yra sutarties dalis ir galioja nuo tada.',
    Polish: 'Umowa jest zawarta na czas nieokreślony i nie wymaga zgody.',
    Greek: 'Η σύμβαση ισχύει για έναν χρόνο',
    Arabic: 'هناك إصلاح بانتظار موافقة مسؤول الفريق',
    Japanese: '修正がチーム管理者の承認を待っています。',
    Thai: 'สัญญานี้มีผลทันที',
  };
  for (const [language, text] of Object.entries(sentences)) {
    check(`${language}: a sentence in a string is red`, found('src/a.ts', `\nf('${text}');`), [2]);
  }
  // ---- short and plain ones ----
  for (const text of [
    'Der Vertrag endet am 31. Dezember.',
    'Die Rechnung ist bezahlt.',
    'Der Vertrag endet in 30 Tagen.',
    'Steuerfrei nach § 19 UStG (Kleinunternehmer).',
    'Widerruf innerhalb vierzehn Tagen möglich.',
    'Payez votre facture maintenant.',
    'La factura está pagada.',
    'De factuur is betaald.',
    'Faktura jest zapłacona.',
    '发票已付清。',
    'お支払いが完了しました',
    'Счёт оплачен полностью.',
    'Το τιμολόγιο πληρώθηκε',
    'تم دفع الفاتورة',
    '결제가 완료되었습니다.',
  ])
    check(`"${text}" is red`, found('src/a.ts', `f("${text}");`), [1]);

  const { German: german } = sentences;
  check(
    'a second language beside English is red',
    found('src/a.ts', `f('You get the fee for each of the customers once. / ${german}');`),
    [1]
  );
  check(
    'a sentence behind an English one is red',
    found('src/a.ts', `f('This is the text that you and we have signed. ${german}');`),
    [1]
  );
  check(
    'a sentence in a joined list is red, once',
    found(
      'src/a.ts',
      "f(['Sie erhalten diese', 'Provision für', 'jeden Kunden einmal.'].join(' '));"
    ),
    [1]
  );
  check(
    'a sentence that is split at its lines is red',
    found('src/a.ts', `f('${german}\\n${german}'.split('\\n'));`),
    [1]
  );
  check(
    'a sentence that is split at spaces is red',
    found('a.ts', `f('${german}'.split(' '));`),
    [1]
  );
  check(
    'a string of Python over several lines is red, once',
    found(
      'a.py',
      'X = (\n  "Sie erhalten diese "\n  "Provision für jeden "\n  "Kunden einmal."\n)'
    ),
    [2]
  );
  check(
    'markup of an Astro page with a value in it is red',
    found('src/a.astro', '<p>Sie erhalten {n} Prozent für {x.map((y) => y)} jeden einmal.</p>'),
    [1]
  );
  check('a page of HTML is red', found('a.html', `<body>\n<p>${german}</p>`), [2]);
  check('a string of a shell script is red', found('a.sh', `# x\necho "${german}"`), [2]);
  check('a string of SQL is red', found('a.sql', `insert into t values ('${german}');`), [1]);
  check(
    'a template with values in it is red',
    found('src/a.ts', 'f(`Sie erhalten ${n} Prozent für jeden ${x} einmal.`);'),
    [1]
  );
  check(
    'a sentence cut into parts is red, once',
    found('src/a.ts', "f('Sie erhalten diese ' +\n 'Provision für jeden ' +\n 'Kunden einmal.');"),
    [1]
  );
  check('text between tags is red', found('src/a.tsx', `f(<p>${german}</p>);`), [1]);
  check('markup of an Astro page is red', found('src/a.astro', `---\n---\n<p>${german}</p>`), [3]);
  check('a string of Python is red', found('a.py', `X = "${german}"`), [1]);
  check('a string of Go is red', found('a.go', `var x = "${german}"`), [1]);

  // ---- what is no sentence of another language (controls) ----
  const quiet: [string, string, string][] = [
    ['English', 'a.ts', "f('You get this commission once for each customer, and no more.');"],
    ['a comment', 'a.ts', `// ${german}\n/* ${german} */ f();`],
    ['a comment of Python', 'a.py', `# "${german}"\n"""${german}"""\nx = 1`],
    ['a comment of Go', 'a.go', `// "${german}"\nvar x = 1`],
    ['the names of languages', 'a.ts', "f({ ja: '日本語', ru: 'Русский', lt: 'Lietuvių' });"],
    [
      'a term in an English sentence',
      'a.ts',
      "f('Put the entry (Eintragung für Vertreter) here.');",
    ],
    ['an address', 'a.ts', "f('Straßburger Straße 8, 77694 Kehl, Germany');"],
    [
      'a list of words',
      'a.ts',
      "f('ersten zweiten dritten vierten fünften der die das'.split(' '));",
    ],
    ['a list of words that code cuts later', 'a.go', 'x := "der die das und oder nicht für"'],
    ['a list of words in Go', 'a.go', 'var x = strings.Fields("Der die das und oder nicht")'],
    ['codes of countries', 'a.ts', "f('AE AF AM AZ BD BH DE ES LA LB');"],
    ['codes of languages', 'a.ts', "f('Preferred language (en, de, es, fr, ja, et, la)');"],
    ['numbers in words', 'a.ts', "f(['семьдесят два', 'أربع وعشرون']);"],
    ['the name of a language in Chinese', 'a.ts', "f({ x: '繁體中文' });"],
    ['the name of a body', 'a.ts', "f('Zentrum für Schlichtung des Bundes e.V.');"],
    ['a comment of a shell script', 'a.sh', `# "${german}"\nx=1`],
    ['the name of a module', 'a.py', 'x = "com.cloudflare.api.account.zone.%s"'],
    ['a pattern', 'a.ts', "f('(?:der|die|das|und|nicht|für|über)');"],
  ];
  for (const [name, file, source] of quiet)
    check(`${name} is quiet (control)`, found(file, source), []);

  // ---- which files are read ----
  // The names of files that do not exist are joined here: test_gate_paths_exist.py looks for every whole path in this file.
  const read = (...parts: string[]) => isCode(parts.join('/'));
  check('code of a service is read', read('private/account', 'src/services/a.ts'), true);
  check('a service named like a check is read', read('src/services/check-order.ts'), true);
  check('a check of a package is not read', read('packages/www', 'scripts/check-a.js'), false);
  for (const file of [
    'src/__tests__/a.ts',
    'src/a.test.tsx',
    'pkg/a_test.go',
    'tests/test_a.py',
    'pkg/i18n/locales/de.go',
    'src/a.generated.ts',
    'src/de.json',
    'docs/agreement.de.html',
  ])
    check(`${file} is not read (control)`, read(file), false);

  // ---- the exemptions ----
  const one = [{ file: 'a.ts', line: 1, text: german }];
  const allowed = [{ file: 'a.ts', reason: 'x' }];
  check('a finding without an exemption is red', judge(one, []).red.length, 1);
  check('an exempt file is quiet', judge(one, allowed), { red: [], unused: [] });
  check('an exemption that nothing needs is red', judge([], allowed).unused, ['a.ts']);
  return summarizeControls(cases);
}

if (isEntryPoint(import.meta.filename))
  process.exit(process.argv.includes('--selftest') ? selftest() : main());
