#!/usr/bin/env tsx
/**
 * The work on the translations of the legal texts (scripts/lib/legal-texts.ts). It alone writes the register
 * (.ci/config/legal-translations.json and the one of private/account) and the state that the programs read;
 * check:ci-legal-translations refuses a register that somebody else wrote.
 *
 *   npm run legal:translations                              what is out of date, part by part
 *   npm run legal:translations -- list                      every legal text with its languages and their state
 *   npm run legal:translations -- work --out <file>         a work file for a translator, a person or a model
 *   npm run legal:translations -- take <file> --reader <name>       puts the answers into the texts
 *   npm run legal:translations -- record --reader <name>    a translation was corrected in its own file
 *   npm run legal:translations -- confirm --text <id> --lang <l> --part <p> --reader <name> --reason <why>
 *                                                           an unchanged translation still says the same, or a
 *                                                           difference in numbers is right; <p> may end with *
 *   npm run legal:translations -- state                     writes only the state for the programs
 *
 * `--text <id>` and `--lang <l>` narrow every command. A reader is the name of the person or the model that read the
 * text; the day is today, or `--day`.
 *
 * `start` writes the first register from the history of git and refuses to run where one exists.
 */
import fs from 'node:fs';
import path from 'node:path';
import { exitWithMainIfEntryPoint } from '../lib/entry-point.js';
import {
  differences,
  type Fault,
  faultsOf,
  fileOf,
  formsOf,
  formsText,
  grouped,
  hashOf,
  isCopied,
  knownPairs,
  type LegalText,
  loadList,
  loadRegister,
  type Parts,
  pairOf,
  partsOf,
  privateSide,
  type Read,
  type Reading,
  type Register,
  readFrom,
  renderRegister,
  renderState,
  type Side,
  sealOf,
  stateOf,
  versionOf,
  websiteSide,
} from '../lib/legal-texts.js';
import { type Edit, withEdits } from '../lib/legal-texts-edit.js';
import { oldOriginals, originsOf } from '../lib/legal-texts-history.js';
import { REPO_ROOT } from '../lib/repo-root.js';

class Refused extends Error {}

interface Options {
  command: string;
  file: string | null;
  out: string | null;
  text: string | null;
  lang: string | null;
  part: string | null;
  reader: string | null;
  reason: string | null;
  day: string;
}
const NAMES = ['out', 'text', 'lang', 'part', 'reader', 'reason', 'day'] as const;
export function parse(
  argv: readonly string[],
  today = new Date().toISOString().slice(0, 10)
): Options {
  const options: Options = {
    ...{ command: 'status', file: null, out: null, text: null, lang: null, part: null },
    ...{ reader: null, reason: null, day: today },
  };
  const words: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? '';
    const name = NAMES.find((known) => arg === `--${known}`);
    if (name) {
      const value = argv[++i];
      if (value === undefined || value.startsWith('--')) throw new Refused(`${arg} needs a value`);
      options[name] = value;
    } else if (arg.startsWith('--')) throw new Refused(`unknown option ${arg}`);
    else words.push(arg);
  }
  options.command = words[0] ?? 'status';
  options.file = words[1] ?? null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(options.day)) throw new Refused('--day is YYYY-MM-DD');
  return options;
}

/** One side with everything that was read of it. */
export class Desk {
  readonly list;
  readonly register: Register;
  readonly read: Read;
  constructor(readonly side: Side) {
    this.read = readFrom(side.root);
    this.list = loadList(side);
    this.register = loadRegister(side);
  }

  texts({
    text,
    lang,
  }: Pick<Options, 'text' | 'lang'>): { text: LegalText; languages: string[] }[] {
    return this.list.texts
      .filter((entry) => text === null || entry.id === text)
      .map((entry) => ({
        text: entry,
        languages: entry.languages.filter((language) => lang === null || language === lang),
      }));
  }

  original(text: LegalText): Parts {
    const parts = partsOf(text, text.original, this.read);
    if (!parts) throw new Refused(`${text.id}: ${fileOf(text, text.original)} has no text`);
    return parts;
  }

  readings(text: LegalText, language: string): Reading[] {
    return this.register.texts[text.id]?.[language] ?? [];
  }

  faults(text: LegalText, language: string): Fault[] {
    return faultsOf(
      text,
      language,
      this.original(text),
      partsOf(text, language, this.read),
      this.readings(text, language)
    );
  }

  /**
   * Adds a reading. A pair of today moves to the place where its part stands now, one that is stale stays as the witness
   * of what the translation was made from, and what no part holds any more goes.
   */
  add(text: LegalText, language: string, reading: Omit<Reading, 'seal'> | null): void {
    const original = this.original(text);
    const translation = partsOf(text, language, this.read) ?? new Map<string, string>();
    const added = reading ? [reading] : [];
    const all = [...this.readings(text, language), ...added];
    const { pairs, byTranslation } = knownPairs(all as Reading[]);
    const placed = new Map<object, Record<string, string>>();
    for (const [part, words] of translation) {
      const from = original.get(part);
      if (from === undefined) continue;
      const pair = pairOf(from, words);
      const known = byTranslation.get(hashOf(words));
      const owner = pairs.get(pair) ?? known?.reading;
      if (!owner) continue;
      const kept = placed.get(owner) ?? {};
      kept[part] = pairs.has(pair) ? pair : `${known?.original} ${hashOf(words)}`;
      placed.set(owner, kept);
    }
    const next = all.flatMap((entry) => {
      const parts = placed.get(entry);
      if (!parts) return [];
      const whole = { ...entry, parts };
      return [{ ...whole, seal: sealOf(whole) }];
    });
    this.register.texts[text.id] = { ...this.register.texts[text.id], [language]: next };
  }

  save(): void {
    // tree-write: safe the gate enters this module through its controls alone, with a desk in the folder that bench() made with mkdtemp; its real run only reads
    fs.writeFileSync(path.join(this.side.root, this.side.register), renderRegister(this.register));
    this.saveState();
  }

  saveState(): void {
    if (!this.list.state) return;
    const state = renderState(stateOf(this.list, this.register, this.read));
    // tree-write: safe the gate enters this module through its controls alone, with a desk in the folder that bench() made with mkdtemp; its real run only reads
    fs.writeFileSync(path.join(this.side.root, this.list.state), state);
  }
}

export function desks(root: string): Desk[] {
  const own = privateSide(path.join(root, 'private/account'));
  const sides = [websiteSide(root), own].filter((side) =>
    fs.existsSync(path.join(side.root, side.list))
  );
  if (sides.length < 2) console.log('private/account is not checked out: its texts are left out.');
  return sides.map((side) => new Desk(side));
}

const readerOf = ({ reader }: Options): string => {
  if (!reader?.trim()) {
    throw new Refused('--reader names the person or the model that read the text');
  }
  return reader.trim();
};

// ─── The work file ────────────────────────────────────────────────────

/** The words of a part as a translator writes them: a text, or its forms by number. */
type Words = string | Record<string, string>;
export interface WorkItem {
  text: string;
  title: string;
  language: string;
  part: string;
  why: string;
  /** The original that today's translation was made from; null when git no longer has it, or for a new part. */
  oldOriginal: Words | null;
  newOriginal: Words | null;
  today: Words | null;
  /** For the translator. An unchanged answer is refused: `confirm` with a reason is the way for one that still fits. */
  answer: Words | null;
}
export interface WorkFile {
  help: string[];
  items: WorkItem[];
}
const HELP = [
  'Write each translation into `answer`: the whole part, not only the changed words. Leave an item with `answer: null` for later.',
  'Keep every placeholder ({{name}}), tag, link and number. Use the words of the rest of the text; `today` shows them.',
  'An object holds the forms by number (one, few, other); write the forms of your language.',
  'An item without `newOriginal` is gone from the original: `take` removes it, and there is nothing to write.',
  'Then: npm run legal:translations -- take <this file> --reader "<your name>"',
];
const wordsOf = (text: string | undefined | null): Words | null => {
  if (text === undefined || text === null) return null;
  try {
    return /^(?:zero|one|two|few|many|other): /.test(text) ? formsOf(text) : text;
  } catch {
    return text;
  }
};
const textOf = (words: Words): string => (typeof words === 'string' ? words : formsText(words));

const NEEDS_WORDS = new Set<Fault['kind']>(['stale', 'missing', 'extra', 'copied']);
export function workOf(desk: Desk, options: Pick<Options, 'text' | 'lang'>): WorkItem[] {
  const old = oldOriginals(desk.side);
  return desk.texts(options).flatMap(({ text, languages }) => {
    const original = desk.original(text);
    return languages.flatMap((language) => {
      const translation = partsOf(text, language, desk.read);
      const { byTranslation } = knownPairs(desk.readings(text, language));
      const seen = new Set<string>();
      return desk.faults(text, language).flatMap(({ part, kind, detail }) => {
        if (!NEEDS_WORDS.has(kind) || seen.has(part)) return [];
        seen.add(part);
        const today = translation?.get(part);
        const from = today === undefined ? undefined : byTranslation.get(hashOf(today))?.original;
        const oldWords = from === undefined || kind === 'extra' ? null : old(text, from);
        return {
          ...{ text: text.id, title: text.title, language, part, why: `${kind}: ${detail}` },
          oldOriginal: wordsOf(oldWords),
          newOriginal: wordsOf(original.get(part)),
          today: wordsOf(today),
          answer: null,
        };
      });
    });
  });
}

/** Why an answer cannot be taken; empty: it can. */
export function refusalsOf(
  text: LegalText,
  item: WorkItem,
  original: string | undefined,
  today: string | undefined
): string[] {
  if (item.newOriginal === null)
    return original === undefined ? [] : ['the original has this part again'];
  if (original === undefined || textOf(item.newOriginal) !== original) {
    return ['the original changed after this file was written; make a new one'];
  }
  if ((item.today === null ? undefined : textOf(item.today)) !== today) {
    return ['the translation changed after this file was written; make a new one'];
  }
  if (item.answer === null) return [];
  const answer = textOf(item.answer);
  if (answer.trim() === '') return ['the answer is empty'];
  if (answer === today) {
    return [
      'the answer is the translation of today; if it still fits, use "confirm" with a reason',
    ];
  }
  return [
    ...(isCopied(original, answer) ? ['the answer is the original, not a translation'] : []),
    ...differences(original, answer, { original: text.original, translation: item.language }),
  ];
}

const ownItems = (desk: Desk, items: readonly WorkItem[]) =>
  items.flatMap((item) => {
    const text = desk.list.texts.find((entry) => entry.id === item.text);
    return text ? [{ text, item }] : [];
  });

/** What stands against the answers, for every item of a side. */
export const refused = (desk: Desk, items: readonly WorkItem[]): string[] =>
  ownItems(desk, items).flatMap(({ text, item }) => {
    const why = text.languages.includes(item.language)
      ? refusalsOf(
          text,
          item,
          desk.original(text).get(item.part),
          partsOf(text, item.language, desk.read)?.get(item.part)
        )
      : ['the text has no such language'];
    return why.map((line) => `${item.text} [${item.language}] ${item.part}: ${line}`);
  });

/** Writes the answers into the texts and records them. `refused` was asked before. */
export function take(desk: Desk, items: readonly WorkItem[], options: Options): number {
  const groups = grouped(
    ownItems(desk, items).filter(({ item }) => item.answer !== null || item.newOriginal === null),
    ({ item }) => `${item.text} ${item.language}`
  );
  // Every new source is made before the first one is written; two texts can stand in one file.
  const sources = new Map<string, string>();
  const done = [...groups.values()].flatMap((group) => {
    const [first] = group;
    if (!first) return [];
    const { text } = first;
    const { language } = first.item;
    const edits: Edit[] = group.map(({ item }) => ({
      part: item.part,
      words: item.answer === null ? null : textOf(item.answer),
    }));
    const file = fileOf(text, language);
    const source = sources.get(file) ?? desk.read(file);
    const original = desk.read(fileOf(text, text.original));
    if (source === null || original === null) throw new Refused(`${file} does not exist`);
    try {
      sources.set(file, withEdits(text, language, source, original, edits));
    } catch (error) {
      throw new Refused(`${text.id} [${language}] ${(error as Error).message}`);
    }
    return [{ text, language, edits }];
  });
  // tree-write: safe the gate enters this module through its controls alone, with a desk in the folder that bench() made with mkdtemp; its real run only reads
  for (const [file, source] of sources) fs.writeFileSync(path.join(desk.side.root, file), source);
  for (const { text, language, edits } of done) {
    const original = desk.original(text);
    const translation = partsOf(text, language, desk.read);
    const parts = Object.fromEntries(
      edits.flatMap(({ part, words }) =>
        words === null
          ? []
          : [[part, pairOf(original.get(part) ?? '', translation?.get(part) ?? '')]]
      )
    );
    desk.add(text, language, reading(desk, text, options, 'translated', parts));
  }
  return done.reduce((sum, { edits }) => sum + edits.length, 0);
}

const reading = (
  desk: Desk,
  text: LegalText,
  options: Options,
  kind: Reading['kind'],
  parts: Record<string, string>
): Omit<Reading, 'seal'> => ({
  day: options.day,
  reader: readerOf(options),
  kind,
  ...(kind === 'read' ? { reason: options.reason?.trim() ?? '' } : {}),
  version: versionOf(text, desk.read),
  parts,
});

/** Records what somebody corrected in the file of a translation. A stale part stays stale: its words did not change. */
export function record(desk: Desk, options: Options): { recorded: number; left: Fault[] } {
  let recorded = 0;
  const left: Fault[] = [];
  for (const { text, languages } of desk.texts(options)) {
    const original = desk.original(text);
    for (const language of languages) {
      const faults = desk.faults(text, language);
      const wrong = new Set(
        faults.filter(({ kind }) => kind !== 'unrecorded').map(({ part }) => part)
      );
      const translation = partsOf(text, language, desk.read);
      const parts = Object.fromEntries(
        faults.flatMap(({ part }) => {
          const words = translation?.get(part);
          const from = original.get(part);
          return wrong.has(part) || words === undefined || from === undefined
            ? []
            : [[part, pairOf(from, words)]];
        })
      );
      const count = Object.keys(parts).length;
      if (translation) {
        desk.add(
          text,
          language,
          count > 0 ? reading(desk, text, options, 'translated', parts) : null
        );
      }
      recorded += count;
      left.push(...faults.filter(({ part, kind }) => wrong.has(part) && kind !== 'unrecorded'));
    }
  }
  return { recorded, left };
}

const MIN_REASON = 12;
export function confirm(desk: Desk, options: Options): number {
  const { text: id, lang, part: wanted, reason } = options;
  if (!id || !lang || !wanted) throw new Refused('confirm needs --text, --lang and --part');
  if ((reason?.trim().length ?? 0) < MIN_REASON) {
    throw new Refused('--reason says why the translation still stands, in a sentence');
  }
  const [entry] = desk.texts(options);
  if (!entry) return 0;
  const { text, languages } = entry;
  const original = desk.original(text);
  let confirmed = 0;
  for (const language of languages) {
    const translation = partsOf(text, language, desk.read);
    const open = new Set(
      desk
        .faults(text, language)
        .filter(({ kind }) => kind !== 'missing' && kind !== 'extra')
        .map(({ part }) => part)
        .filter((part) =>
          wanted.endsWith('*') ? part.startsWith(wanted.slice(0, -1)) : part === wanted
        )
    );
    // A short translation is no fault of the register (legal-texts-length.ts), so its part has to be named in full.
    if (original.has(wanted) && translation?.has(wanted)) open.add(wanted);
    const parts = Object.fromEntries(
      [...open].map((part) => [
        part,
        pairOf(original.get(part) ?? '', translation?.get(part) ?? ''),
      ])
    );
    if (open.size === 0) continue;
    desk.add(text, language, reading(desk, text, options, 'read', parts));
    confirmed += open.size;
  }
  return confirmed;
}

/** The first register: what git says about the origin of each translation of today. */
export function start(desk: Desk, options: Options): void {
  if (Object.keys(desk.register.texts).length > 0) {
    throw new Refused(
      `${desk.side.register} exists; a second start would hide what is out of date`
    );
  }
  const origins = originsOf(desk.side, desk.list.texts, desk.read);
  for (const { text, languages } of desk.texts({ text: null, lang: null })) {
    for (const language of languages) {
      const translation = partsOf(text, language, desk.read) ?? new Map<string, string>();
      const versions = new Map<string, Record<string, string>>();
      for (const [part, { original, version }] of origins.get(text.id)?.get(language) ?? []) {
        const parts = versions.get(version) ?? {};
        parts[part] = pairOf(original, translation.get(part) ?? '');
        versions.set(version, parts);
      }
      for (const [version, parts] of versions) {
        desk.add(text, language, { ...reading(desk, text, options, 'start', parts), version });
      }
    }
    console.log(`  ${text.id}`);
  }
}

// ─── Printing ─────────────────────────────────────────────────────────

const SHOWN = 12;
export function describe(faults: readonly Fault[], limit = SHOWN): string[] {
  const groups = grouped(faults, ({ text, language }) => `${text} [${language}]`);
  return [...groups].flatMap(([name, own]) => [
    `${name}: ${own.length}`,
    ...own
      .slice(0, limit)
      .map(({ part, kind, detail }) => `  ${part || 'the text'}: ${kind}, ${detail}`),
    ...(own.length > limit
      ? [`  and ${own.length - limit} more: --text ${own[0]?.text} --lang ${own[0]?.language}`]
      : []),
  ]);
}

function printList(all: readonly Desk[], options: Options): void {
  for (const desk of all) {
    for (const { text, languages } of desk.texts(options)) {
      const states = languages.map((language) => {
        const count = desk.faults(text, language).length;
        return count === 0 ? language : `${language} (${count} open)`;
      });
      console.log(`${text.id}: ${text.title}`);
      console.log(
        `  ${text.original}, ${desk.original(text).size} parts, version ${versionOf(text, desk.read)}; ${states.join(' ') || 'no translation'}; ${fileOf(text, '{lang}')}`
      );
    }
  }
}

export function run(argv: string[], root: string = REPO_ROOT): number {
  const options = parse(argv);
  const all = desks(root);
  if (options.text !== null && !all.some((desk) => desk.texts(options).length > 0)) {
    throw new Refused(`no legal text "${options.text}"; "list" names them`);
  }
  switch (options.command) {
    case 'list':
      printList(all, options);
      return 0;
    case 'status': {
      const faults = all.flatMap((desk) =>
        desk
          .texts(options)
          .flatMap(({ text, languages }) => languages.flatMap((l) => desk.faults(text, l)))
      );
      if (faults.length === 0) console.log('Every translation of the legal texts is up to date.');
      else
        console.log(describe(faults, options.text ? Number.POSITIVE_INFINITY : SHOWN).join('\n'));
      return 0;
    }
    case 'work': {
      if (!options.out) throw new Refused('work needs --out <file>');
      const items = all.flatMap((desk) => workOf(desk, options));
      const file: WorkFile = { help: HELP, items };
      // tree-write: safe only the command line gets here, and the gate never calls run()
      fs.writeFileSync(options.out, `${JSON.stringify(file, null, 2)}\n`);
      console.log(`${items.length} parts to translate: ${options.out}`);
      return 0;
    }
    case 'take': {
      if (!options.file) throw new Refused('take needs the work file');
      readerOf(options);
      const { items } = JSON.parse(fs.readFileSync(options.file, 'utf8')) as WorkFile;
      const unknown = items.filter(
        ({ text }) => !all.some((desk) => desk.list.texts.some((entry) => entry.id === text))
      );
      if (unknown.length > 0) throw new Refused(`no legal text "${unknown[0]?.text}"`);
      // Every side is asked first: a file that is taken in half leaves a text of two versions.
      const problems = all.flatMap((desk) => refused(desk, items));
      if (problems.length > 0) {
        console.error(`Nothing was taken:\n${problems.join('\n')}`);
        return 1;
      }
      let taken = 0;
      for (const desk of all) {
        const count = take(desk, items, options);
        if (count > 0) desk.save();
        taken += count;
      }
      console.log(`${taken} parts taken.`);
      return 0;
    }
    case 'record': {
      readerOf(options);
      const results = all.map((desk) => record(desk, options));
      for (const desk of all) desk.save();
      const left = results.flatMap((result) => result.left);
      console.log(`${results.reduce((sum, result) => sum + result.recorded, 0)} parts recorded.`);
      if (left.length > 0) console.error(`Not recorded:\n${describe(left).join('\n')}`);
      return left.length > 0 ? 1 : 0;
    }
    case 'confirm': {
      const confirmed = all
        .filter((desk) => desk.texts(options).length > 0)
        .reduce((sum, desk) => {
          const count = confirm(desk, options);
          if (count > 0) desk.save();
          return sum + count;
        }, 0);
      if (confirmed === 0) throw new Refused('no open part has this name; "status" names them');
      console.log(`${confirmed} parts confirmed.`);
      return 0;
    }
    case 'state':
      for (const desk of all) desk.saveState();
      return 0;
    case 'start': {
      readerOf(options);
      const empty = all.filter((desk) => Object.keys(desk.register.texts).length === 0);
      for (const desk of empty.length > 0 ? empty : all) {
        start(desk, options);
        desk.save();
      }
      return 0;
    }
    default:
      throw new Refused(`unknown command ${options.command}`);
  }
}

function main(argv: string[]): number {
  try {
    return run(argv);
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    console.error(error.message);
    return 1;
  }
}
exitWithMainIfEntryPoint(import.meta.filename, main);
