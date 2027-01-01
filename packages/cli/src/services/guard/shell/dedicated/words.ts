import { type Substitution, tokenize, type WordToken } from '../tokenize.js';
import { analyzeScript, commandWords, stdinOf } from './redirects.js';
import {
  basename,
  type Ctx,
  decodeEscapes,
  expandBraces,
  MAX_DEPTH,
  parsePipelines,
  type RW,
  rw,
  Scope,
  type Stdin,
  textOf,
  UNKNOWN,
} from './state.js';

// Word resolution

const SPLITTING_KINDS = new Set(['parameter', 'command', 'backtick']);

/** Separates the positional parameters inside `$@`'s value until field splitting. */
const FIELD_SEP = '\u0000';

/** `$@` keeps the parameters apart for field splitting; `$*` joins them with IFS's first character. */
function positionalJoined(scope: Scope, star: boolean): string | null {
  if (!scope.positional || scope.positional.includes(null)) return null;
  return scope.positional.join(
    star ? (lookupVar(scope, 'IFS') ?? DEFAULT_IFS).charAt(0) : FIELD_SEP
  );
}

const DEFAULT_IFS = ' \t\n';

function lookupVar(scope: Scope, name: string): string | null {
  if (name === 'IFS' && !scope.vars.has('IFS')) return DEFAULT_IFS;
  return scope.vars.get(name) ?? null;
}

function hasPatternChars(s: string): boolean {
  return /[*?[\]$`]/.test(s);
}

function substringOp(base: string, op: string): string | null {
  const m = /^:\s*(-?\d+)(?::\s*(\d+))?$/.exec(op);
  if (!m) return null;
  const start = Number(m[1]) < 0 ? Math.max(0, base.length + Number(m[1])) : Number(m[1]);
  return m[2] === undefined ? base.slice(start) : base.slice(start, start + Number(m[2]));
}

const CASE_OPS: Record<string, (v: string) => string> = {
  '^^': (v) => v.toUpperCase(),
  ',,': (v) => v.toLowerCase(),
  '^': (v) => v.charAt(0).toUpperCase() + v.slice(1),
  ',': (v) => v.charAt(0).toLowerCase() + v.slice(1),
};

/** `${x/a/b}` and `${x//a/b}` with literal patterns only. */
function replaceOp(base: string, op: string): string | null {
  const m = /^(\/\/?)([^/]*)\/?(.*)$/s.exec(op);
  if (!m) return null;
  const [, slashes, pat, to] = m;
  if (pat === '' || hasPatternChars(pat) || hasPatternChars(to)) return null;
  return slashes === '//' ? base.split(pat).join(to) : base.replace(pat, () => to);
}

/** `${x#a}`, `${x%a}` (and the doubled forms) with literal patterns only. */
function stripOp(base: string, op: string): string | null {
  const m = /^(##?|%%?)(.*)$/s.exec(op);
  if (!m || hasPatternChars(m[2])) return null;
  const pat = m[2];
  if (m[1].startsWith('#')) return base.startsWith(pat) ? base.slice(pat.length) : base;
  return base.endsWith(pat) ? base.slice(0, base.length - pat.length) : base;
}

function patternOp(base: string, op: string): string | null {
  return op.startsWith('/') ? replaceOp(base, op) : stripOp(base, op);
}

/** Substring, case and literal pattern operators on a known variable. */
function parameterOperator(scope: Scope, body: string): string | null {
  const m = /^([A-Za-z_]\w*)([\s\S]+)$/.exec(body);
  if (!m) return null;
  const base = lookupVar(scope, m[1]);
  if (base === null) return null;
  const op = m[2];
  if (Object.hasOwn(CASE_OPS, op)) return CASE_OPS[op](base);
  return op.startsWith(':') ? substringOp(base, op) : patternOp(base, op);
}

/** `${name:-word}` and friends, with `word` taken only when it is a literal. */
function defaultExpansion(scope: Scope, body: string): string | null {
  const m = /^([A-Za-z_]\w*)(:?)([-=])([\s\S]*)$/.exec(body);
  if (!m) return null;
  const [, name, colon, , word] = m;
  if (scope.vars.has(name)) {
    const value = scope.vars.get(name) ?? null;
    if (value === null) return null;
    if (value !== '' || colon === '') return value;
  }
  return /[$`]/.test(word) ? null : word;
}

function parameterValue(scope: Scope, body: string): string | null {
  if (/^[A-Za-z_]\w*$/.test(body)) return lookupVar(scope, body);
  if (body === '@' || body === '*') return positionalJoined(scope, body === '*');
  if (/^[1-9]\d*$/.test(body)) return scope.positional?.[Number(body) - 1] ?? null;
  if (body === '0') return scope.vars.get('0') ?? null;
  if (/^[A-Za-z_]\w*:?[-=]/.test(body)) return defaultExpansion(scope, body);
  return parameterOperator(scope, body);
}

function substitutionValue(sub: Substitution, ctx: Ctx): string | null {
  switch (sub.kind) {
    case 'parameter':
      return parameterValue(ctx.scope, sub.body);
    case 'command':
    case 'backtick':
      return evalScriptText(sub.body, ctx);
    case 'ansi-c':
      return decodeEscapes(sub.body, 'ansi');
    case 'locale':
      return /[$`]/.test(sub.body) ? null : sub.body;
    default:
      return null;
  }
}

/** Where the source text of `sub` starts and ends in `value`, searching from `from`. */
function locateSubstitution(
  value: string,
  from: number,
  sub: Substitution
): [number, number] | null {
  const scan = (open: string, closeCh: string): [number, number] | null => {
    const start = value.indexOf(open, from);
    if (start === -1) return null;
    for (let i = start + open.length; i < value.length; i++) {
      if (value[i] === '\\') i++;
      else if (value[i] === closeCh) return [start, i + 1];
    }
    return null;
  };
  if (sub.kind === 'backtick') return scan('`', '`');
  if (sub.kind === 'locale') return scan('$"', '"');
  const sources = sourceCandidates(sub);
  let best: [number, number] | null = null;
  for (const src of sources) {
    const at = value.indexOf(src, from);
    if (at !== -1 && (!best || at < best[0])) best = [at, at + src.length];
  }
  return best;
}

function sourceCandidates(sub: Substitution): string[] {
  switch (sub.kind) {
    case 'parameter':
      return [`\${${sub.body}}`, `$${sub.body}`];
    case 'command':
      return [`$(${sub.body})`];
    case 'arithmetic':
      return [`$((${sub.body}))`];
    case 'process':
      return [`<(${sub.body})`, `>(${sub.body})`];
    case 'ansi-c':
      return [`$'${sub.body}'`];
    default:
      return [];
  }
}

function countOccurrences(haystack: string, needle: string): number {
  let n = 0;
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + 1)) n++;
  return n;
}

/** One step of quote tracking: the index to continue from, or -1 when a single quote straddles `to`. */
function quoteStep(raw: string, i: number, to: number, state: { dq: boolean }): number {
  const c = raw[i];
  if (c === '\\') return i + 2;
  if (c === '"') {
    state.dq = !state.dq;
    return i + 1;
  }
  if (c !== "'" || state.dq) return i + 1;
  const close = raw.indexOf("'", i + 1);
  return close === -1 || close >= to ? -1 : close + 1;
}

/** Advances the double-quote state over `raw[from, to)`; `null` when a single quote straddles `to`. */
function advanceQuotes(raw: string, from: number, to: number, inDq: boolean): boolean | null {
  const state = { dq: inDq };
  for (let i = from; i < to; ) {
    i = quoteStep(raw, i, to, state);
    if (i === -1) return null;
  }
  return state.dq;
}

/** For each expansion, whether it sits inside double quotes (and so is not word-split). */
function quotedFlags(token: WordToken): boolean[] | null {
  const flags: boolean[] = [];
  let cursor = 0;
  let inDq = false;
  for (const sub of token.substitutions) {
    const span = locateSubstitution(token.raw, cursor, sub);
    if (!span) return null;
    const state = advanceQuotes(token.raw, cursor, span[0], inDq);
    if (state === null) return null;
    inDq = state;
    flags.push(inDq || sub.kind === 'locale');
    cursor = span[1];
  }
  return flags;
}

/** One stretch of a word: literal text, or an expansion's value split on IFS, or `"$@"` split per parameter. */
interface Segment {
  text: string;
  split: false | 'ifs' | 'fields';
}

type Span = [start: number, end: number, sub: Substitution, split: Segment['split']];

function splitKind(sub: Substitution, quoted: boolean): Segment['split'] {
  if (!quoted && SPLITTING_KINDS.has(sub.kind)) return 'ifs';
  // A quoted "$@" still expands to one word per positional parameter.
  return sub.kind === 'parameter' && sub.body === '@' ? 'fields' : false;
}

function locateSpans(token: WordToken): Span[] | null {
  const quoted = quotedFlags(token);
  if (!quoted) return null;
  const spans: Span[] = [];
  let cursor = 0;
  for (const [k, sub] of token.substitutions.entries()) {
    const span = locateSubstitution(token.value, cursor, sub);
    if (!span) return null;
    spans.push([span[0], span[1], sub, splitKind(sub, quoted[k])]);
    cursor = span[1];
  }
  return spans;
}

/** A quoted literal identical to an expansion's source would make the positions ambiguous. */
function ambiguousSpans(value: string, spans: Span[]): boolean {
  const sources = spans.map(([s, e]) => value.slice(s, e));
  return sources.some(
    (src) => countOccurrences(value, src) > sources.filter((x) => x === src).length
  );
}

/** Replaces every expansion in the word's value; `null` when any is unknown or ambiguous. */
function substitute(token: WordToken, ctx: Ctx): Segment[] | null {
  const { value } = token;
  const spans = locateSpans(token);
  if (!spans || ambiguousSpans(value, spans)) return null;
  const out: Segment[] = [];
  let cursor = 0;
  for (const [start, end, sub, split] of spans) {
    const v = substitutionValue(sub, ctx);
    if (v === null) return null;
    out.push({ text: value.slice(cursor, start), split: false }, { text: v, split });
    cursor = end;
  }
  out.push({ text: value.slice(cursor), split: false });
  return out;
}

/** Field splitting: only the unquoted expansion values break the word apart. */
function ifsPattern(scope: Scope): RegExp {
  const ifs = lookupVar(scope, 'IFS') ?? DEFAULT_IFS;
  return new RegExp(`[${(ifs + FIELD_SEP).replace(/[\\\]^-]/g, '\\$&')}]+`);
}

const FIELD_PATTERN = new RegExp(FIELD_SEP);

function splitSegments(segments: Segment[], keepEmpty: boolean, ifs: RegExp): string[] {
  const words: string[] = [''];
  for (const seg of segments) {
    if (!seg.split) {
      words[words.length - 1] += seg.text;
      continue;
    }
    seg.text.split(seg.split === 'ifs' ? ifs : FIELD_PATTERN).forEach((part, k) => {
      if (k > 0) words.push('');
      words[words.length - 1] += part;
    });
  }
  return keepEmpty ? words : words.filter((w) => w !== '');
}

/** Judges the scripts inside a word's command and process substitutions. */
function judgeSubstitutionBodies(token: WordToken, ctx: Ctx): void {
  if (!ctx.findings) return;
  for (const sub of token.substitutions) {
    if (sub.kind === 'command' || sub.kind === 'backtick' || sub.kind === 'process') {
      analyzeScript(sub.body, { ...ctx, depth: ctx.depth + 1, inSubstitution: true });
    }
  }
}

export function resolveWord(token: WordToken, ctx: Ctx, split = true): RW[] {
  judgeSubstitutionBodies(token, ctx);
  if (token.substitutions.length === 0) {
    const words = token.brace ? expandBraces(token.value) : [token.value];
    if (!words) return [UNKNOWN];
    return words.map((w) => rw(w, token.glob, token.tilde));
  }
  if (token.brace) return [UNKNOWN];
  const segments = substitute(token, ctx);
  if (segments === null) return [UNKNOWN];
  if (!split)
    return [
      rw(
        segments
          .map((s) => s.text)
          .join('')
          .split(FIELD_SEP)
          .join(' '),
        token.glob,
        token.tilde
      ),
    ];
  return splitSegments(segments, token.quoted, ifsPattern(ctx.scope)).map((w) =>
    rw(w, token.glob, token.tilde)
  );
}

export function resolveSingle(token: WordToken | undefined, ctx: Ctx): RW {
  if (!token) return UNKNOWN;
  const words = resolveWord(token, ctx, false);
  return words.length === 1 ? words[0] : UNKNOWN;
}

/** Splits a literal string the way the shell would and resolves its words. */
export function wordsOfString(src: string, ctx: Ctx): RW[] | null {
  const lexed = tokenize(src);
  if (!lexed.ok) return null;
  const out: RW[] = [];
  for (const token of lexed.tokens) {
    if (token.kind !== 'word') return null;
    out.push(...resolveWord(token, ctx));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Text producers: what a pipeline stage prints, when the detector can tell

function stdinText(stdin: Stdin): string | null {
  if (stdin.kind === 'none') return '';
  return stdin.kind === 'text' ? stdin.text : null;
}

function echoText(args: string[]): string {
  let i = 0;
  let newline = true;
  let escapes = false;
  for (; i < args.length && /^-[neE]+$/.test(args[i]); i++) {
    if (args[i].includes('n')) newline = false;
    if (args[i].includes('e')) escapes = true;
    if (args[i].includes('E')) escapes = false;
  }
  const body = args.slice(i).join(' ');
  return (escapes ? decodeEscapes(body, 'echo') : body) + (newline ? '\n' : '');
}

const PRINTF_SPEC = /%([-+ #0]*\d*(?:\.\d+)?)([sbdicxXo%])/g;

function printfOnce(format: string, args: string[], at: { i: number }): string {
  return decodeEscapes(
    format.replace(PRINTF_SPEC, (_m, _flags: string, conv: string) => {
      if (conv === '%') return '%';
      const arg = args[at.i++] ?? '';
      // %b's escapes are decoded below with the format's own.
      return conv === 'b' ? decodeEscapes(arg, 'echo').replace(/\\/g, '\\\\') : arg;
    }),
    'printf'
  );
}

export function printfText(args: string[]): string | null {
  if (args.length === 0) return null;
  const [format, ...rest] = args;
  const at = { i: 0 };
  let out = printfOnce(format, rest, at);
  for (let rounds = 0; at.i > 0 && at.i < rest.length && rounds < 100; rounds++) {
    out += printfOnce(format, rest, at);
  }
  return out;
}

function hasFlag(args: string[], short: string, long: string): boolean {
  return args.some((a) => a === long || (/^-[A-Za-z]+$/.test(a) && a.includes(short)));
}

function base64Text(args: string[], input: string | null): string | null {
  if (input === null || !hasFlag(args, 'd', '--decode')) return null;
  const clean = input.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=_-]*$/.test(clean)) return null;
  return Buffer.from(clean, 'base64').toString('utf8');
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Text(args: string[], input: string | null): string | null {
  if (input === null || !hasFlag(args, 'd', '--decode')) return null;
  const clean = input.replace(/[\s=]+/g, '').toUpperCase();
  let bits = '';
  for (const c of clean) {
    const v = BASE32_ALPHABET.indexOf(c);
    if (v === -1) return null;
    bits += v.toString(2).padStart(5, '0');
  }
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map((b) => Number.parseInt(b, 2))).toString('utf8');
}

function xxdText(args: string[], input: string | null): string | null {
  const flags = args.join('');
  if (input === null || !flags.includes('r') || !flags.includes('p')) return null;
  const clean = input.replace(/\s+/g, '');
  if (!/^(?:[0-9a-fA-F]{2})*$/.test(clean)) return null;
  return Buffer.from(clean, 'hex').toString('utf8');
}

function revText(args: string[], input: string | null): string | null {
  if (input === null || args.length > 0) return null;
  return input
    .split('\n')
    .map((line) => [...line].reverse().join(''))
    .join('\n');
}

const TR_CLASSES: Record<string, string> = {
  '[:lower:]': 'abcdefghijklmnopqrstuvwxyz',
  '[:upper:]': 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  '[:digit:]': '0123456789',
};

function expandTrSet(set: string): string {
  let s = set;
  for (const [cls, chars] of Object.entries(TR_CLASSES)) s = s.split(cls).join(chars);
  s = decodeEscapes(s, 'printf');
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i + 1] === '-' && i + 2 < s.length) {
      for (let c = s.charCodeAt(i); c <= s.charCodeAt(i + 2); c++) out += String.fromCharCode(c);
      i += 2;
    } else out += s[i];
  }
  return out;
}

function trText(args: string[], input: string | null): string | null {
  if (input === null || args.length !== 2 || args[0].startsWith('-')) return null;
  const from = expandTrSet(args[0]);
  const to = expandTrSet(args[1]);
  if (to.length === 0) return null;
  const map = new Map<string, string>();
  for (let i = 0; i < from.length; i++) map.set(from[i], to[Math.min(i, to.length - 1)]);
  return [...input].map((c) => map.get(c) ?? c).join('');
}

type Producer = (args: string[], input: string | null) => string | null;

const PRODUCERS: Record<string, Producer> = {
  echo: (args) => echoText(args),
  printf: (args) => (args[0] === '-v' ? null : printfText(args)),
  base64: base64Text,
  base32: base32Text,
  xxd: xxdText,
  rev: revText,
  tr: trText,
  cat: (args, input) => (args.length === 0 ? input : null),
  // A path lookup prints where the program lives: `$(which cat)` is `cat`.
  which: (args) => (args.length === 1 ? `/usr/bin/${args[0]}\n` : null),
  command: (args) =>
    args.length === 2 && /^-[vV]$/.test(args[0]) ? `/usr/bin/${args[1]}\n` : null,
  type: (args) => (args.length === 2 && /^-[pP]$/.test(args[0]) ? `/usr/bin/${args[1]}\n` : null),
};

export function produceText(words: RW[], stdin: Stdin): string | null {
  const texts = words.map(textOf);
  if (texts.length === 0 || texts.includes(null)) return null;
  const [head, ...args] = texts as string[];
  const name = basename(head);
  const producer = Object.hasOwn(PRODUCERS, name) ? PRODUCERS[name] : undefined;
  return producer ? producer(args, stdinText(stdin)) : null;
}

/** The text a `$(...)` body prints, with trailing newlines removed; `null` when unknown. */
function evalScriptText(body: string, ctx: Ctx): string | null {
  if (ctx.depth >= MAX_DEPTH) return null;
  const lexed = tokenize(body);
  if (!lexed.ok) return null;
  const pipelines = parsePipelines(lexed.tokens).pipelines.filter((p) =>
    p.some((c) => c.words.length > 0)
  );
  if (pipelines.length !== 1) return null;
  const pure: Ctx = { ...ctx, findings: null, depth: ctx.depth + 1 };
  let text: string | null = '';
  let first = true;
  for (const cmd of pipelines[0]) {
    const piped: Stdin = first ? { kind: 'none' } : { kind: 'text', text };
    const stdin = stdinOf(cmd, piped, pure);
    text = produceText(commandWords(cmd, pure), stdin);
    first = false;
  }
  return text?.replace(/\n+$/, '') ?? null;
}

// ---------------------------------------------------------------------------
