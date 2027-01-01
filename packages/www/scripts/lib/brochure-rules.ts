/**
 * What a brochure may say: every number has a source or a place in this repository, every source is used, every rdc
 * command exists, no promise from the list below, and the PDF belongs to the text. scripts/gates/check-brochures.ts
 * runs it, scripts/__tests__/brochures.test.ts holds each rule.
 *
 * It cannot see whether a source really says the sentence. That is the work of the person who writes the `read` date.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  type Block,
  BROCHURE_DIR,
  type Brochure,
  fromRoot,
  readPdf,
  sourceStamp,
} from './brochure-render.js';
import { parseRdcCommand } from './cli-reference-catalog.js';

/** Promises that are wrong or that nobody can keep. */
const FORBIDDEN: [RegExp, string][] = [
  [/zero[- ]knowledge/i, 'zero knowledge'],
  [/never (?:sees?|saw|seen)\b/i, 'never sees'],
  [/(?:cannot|can not|can't) be reached/i, 'cannot be reached'],
  [/\bcomplian(?:t|ce)\b/i, 'compliant'],
  [/\bcertifi(?:ed|cation)\b/i, 'certified'],
  [/\bguarantee/i, 'guarantee'],
  [/\brdc keygen\b/i, 'rdc keygen'],
  [/\bschrems\b/i, 'Schrems'],
  [/\b(?:veeam|rubrik|druva|commvault|cohesity|acronis|zerto|datto)\b/i, 'a named competitor'],
  [/[\u2013\u2014\u2015]/, 'a long dash'],
];

/** Names with a digit that are no numbers. */
const NAMES = /\b(?:S3|NIS2)\b/g;

/** A share in words needs a source as well as one in digits. */
const SHARE =
  /\b(?:per ?cent|half of|a third of|a quarter of|two thirds|three quarters|majority|most (?:companies|organizations|businesses|attacks|people))\b/i;

const MAX_PAGES = { exec: 4, cto: 6 } as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The units of text that need their own source mark: a sentence, a number card, or a row of a table. */
export function statements(brochure: Brochure): string[] {
  const out: string[] = [];
  const say = (...texts: (string | undefined)[]): void => {
    for (const t of texts) if (t) out.push(...t.split(/(?<=[.!?](?:\s?\[\^[\w-]+\])*)\s+(?!\[\^)/));
  };
  const block = (b: Block): void => {
    say(b.title);
    if ('intro' in b) say(b.intro);
    if ('after' in b) say(b.after);
    switch (b.type) {
      case 'text':
        say(...b.text);
        break;
      case 'list':
      case 'steps':
        say(...b.items);
        break;
      case 'cards':
        for (const c of b.items) say(c.title, c.text);
        break;
      case 'numbers':
        for (const n of b.items) out.push(`${n.value} ${n.text}`);
        break;
      case 'table':
        say(b.caption, ...b.head);
        for (const row of b.rows) out.push(row.join(' | '));
        break;
      case 'note':
        say(b.text);
        break;
      case 'picture':
        say(b.alt, b.caption);
        break;
      case 'questions':
        for (const q of b.items) say(q.question, q.why);
        break;
    }
  };
  say(brochure.title, brochure.subtitle, brochure.audience, brochure.cover.heading);
  say(brochure.cover.picture?.alt, ...brochure.cover.points);
  for (const page of brochure.pages) {
    say(page.title, page.lead);
    page.blocks.forEach(block);
  }
  return out;
}

/** The rdc commands of the command blocks, whole, with lines that end in a backslash joined. */
function blockCommands(brochure: Brochure): string[] {
  return brochure.pages
    .flatMap((p) => p.blocks)
    .flatMap((b) =>
      b.type === 'commands'
        ? b.lines
            .join('\n')
            .replace(/\\\n\s*/g, '')
            .split('\n')
        : []
    )
    .filter((l) => /^rdc\s/.test(l.trim()));
}

const contractCommands = (): Set<string> =>
  new Set(
    (
      JSON.parse(
        fs.readFileSync(fromRoot('packages/shared/src/cli-contract/data/contract.json'), 'utf8')
      ) as { commands: { pathKey: string }[] }
    ).commands.map((c) => c.pathKey)
  );

function commandFindings(brochure: Brochure, said: string[]): string[] {
  const known = contractCommands();
  const out: string[] = [];
  const judge = (command: string, whole: boolean): void => {
    const read = parseRdcCommand(command) as {
      ok: boolean;
      reason?: string;
      flag?: string;
      commandPath?: string;
    };
    // A command named inside a sentence may leave out its arguments. A command without a page in the reference is
    // still a command; the contract decides below.
    const allowed = whole
      ? /^missing-reference-entry$/
      : /^missing-(?:required|mandatory|reference)|^rule-/;
    const named = allowed.test(read.reason ?? '');
    if (!read.ok && !named)
      out.push(`command "${command}": ${read.reason} ${read.flag ?? ''}`.trim());
    else if (read.commandPath && !known.has(read.commandPath))
      out.push(`command "${command}" is not in the contract`);
  };
  for (const c of blockCommands(brochure)) judge(c, true);
  for (const [, c] of said.join('\n').matchAll(/`(rdc [^`]+)`/g)) judge(c, false);
  return out;
}

function numberFindings(brochure: Brochure, said: string[]): string[] {
  const out: string[] = [];
  for (const sentence of said) {
    if (/\[\^[\w-]+\]/.test(sentence)) continue;
    let rest = sentence
      .replace(/`[^`]*`/g, '')
      .replace(/\]\(https:[^)]*\)/g, ']')
      .replace(NAMES, '');
    for (const f of brochure.facts) rest = rest.replaceAll(f.text, '');
    if (/\d/.test(rest) || SHARE.test(rest))
      out.push(`number without a source mark or a product fact: "${sentence}"`);
  }
  for (const f of brochure.facts) {
    if (!said.some((s) => s.includes(f.text))) out.push(`product fact "${f.text}" is not used`);
    const file = fromRoot(f.place);
    if (!fs.existsSync(file)) out.push(`product fact "${f.text}": ${f.place} does not exist`);
    else if (!fs.readFileSync(file, 'utf8').includes(f.quote))
      out.push(`product fact "${f.text}": ${f.place} does not say "${f.quote}" any more`);
    const digits: string[] = f.text.match(/\d+/g) ?? [];
    const quoted: string[] = f.quote.match(/\d+/g) ?? [];
    if (digits.some((d) => !quoted.includes(d)))
      out.push(`product fact "${f.text}": its quote holds another number`);
  }
  return out;
}

function sourceFindings(brochure: Brochure, all: string): string[] {
  const out: string[] = [];
  const ids = brochure.sources.map((s) => s.id);
  for (const s of brochure.sources) {
    if (!all.includes(`[^${s.id}]`)) out.push(`source "${s.id}" is not used`);
    if (!s.title || !s.publisher || !s.year)
      out.push(`source "${s.id}" needs title, publisher and year`);
    if (!s.url.startsWith('https://')) out.push(`source "${s.id}" needs an https address`);
    if (!DAY.test(s.read)) out.push(`source "${s.id}" needs the day it was read, YYYY-MM-DD`);
  }
  for (const [, id] of all.matchAll(/\[\^([\w-]+)\]/g))
    if (!ids.includes(id)) out.push(`source mark [^${id}] names no source`);
  if (brochure.pages.flatMap((p) => p.blocks).filter((b) => b.type === 'sources').length !== 1)
    out.push('a brochure has one block of the type "sources", with the line on legal advice');
  return out;
}

/** Everything that is wrong with the text. The PDF is judged by `pdfFindings`. */
export function textFindings(name: string, brochure: Brochure): string[] {
  const said = statements(brochure);
  const all = said.join('\n');
  const commands = brochure.pages
    .flatMap((p) => p.blocks)
    .flatMap((b) => (b.type === 'commands' ? b.lines : []));
  const drawings = [
    brochure.cover.picture?.file,
    ...brochure.pages
      .flatMap((p) => p.blocks)
      .map((b) => (b.type === 'picture' ? b.file : undefined)),
  ]
    .filter((f): f is string => Boolean(f))
    .map((f) =>
      fs.readFileSync(path.join(BROCHURE_DIR, 'pictures', f), 'utf8').replace(/<[^>]*>/g, ' ')
    );
  const everything = [
    all,
    ...commands,
    ...drawings,
    ...brochure.sources.flatMap((s) => [s.title, s.publisher, s.place ?? '']),
  ].join('\n');
  const out: string[] = [];
  for (const [pattern, word] of FORBIDDEN)
    if (pattern.test(everything))
      out.push(`the text holds ${word}: "${pattern.exec(everything)?.[0]}"`);
  const kind = /-(exec|cto)$/.exec(name)?.[1] as keyof typeof MAX_PAGES | undefined;
  if (!kind) out.push('the file name ends with -exec or -cto');
  else if (brochure.pages.length + 1 > MAX_PAGES[kind])
    out.push(`${brochure.pages.length + 1} pages, at most ${MAX_PAGES[kind]}`);
  if (!DAY.test(brochure.date)) out.push('the date has the form YYYY-MM-DD');
  return [
    ...out,
    ...numberFindings(brochure, said),
    ...sourceFindings(brochure, all),
    ...commandFindings(brochure, said),
  ];
}

/** Whether public/assets/<name>.pdf was built from exactly this text and template. */
export function pdfFindings(
  name: string,
  brochure: Brochure,
  pdf: ReturnType<typeof readPdf> = readPdf(name)
): string[] {
  const again = `run: npm run build:brochures -w @rediacc/www -- ${name}`;
  if (!pdf) return [`public/assets/${name}.pdf is missing, ${again}`];
  if (pdf.stamp !== sourceStamp(brochure))
    return [`public/assets/${name}.pdf is not built from this text, ${again}`];
  if (pdf.pages !== brochure.pages.length + 1)
    return [
      `public/assets/${name}.pdf has ${pdf.pages} pages, the text has ${brochure.pages.length + 1}`,
    ];
  return [];
}
