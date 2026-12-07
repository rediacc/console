/**
 * The dedicated-command detector (PLAN-sma-guardrails GR15, rulings R18, R19).
 *
 * A free-form shell command that only wraps a read with a dedicated rdc
 * command is refused, naming that command: file readers name `rdc repo cat`,
 * container log readers `rdc repo logs`, and the listings with a typed read
 * `rdc machine status`. Commands without a dedicated equivalent (a DB console,
 * an application's own upgrade tool) are left to the R17 allow-list.
 *
 * The detector normalises before it matches, so a spelling cannot hide the
 * program: quotes and backslash escapes, ANSI-C strings, brace expansion and
 * `$IFS`, env and command prefixes (env, sudo, nice, timeout, xargs, find
 * -exec, watch, busybox), absolute and globbed program paths, shell wrappers
 * (`sh -c`, `eval`, `su -c`, here-documents and here-strings), command and
 * process substitution, variables, `set --`, aliases and functions, text piped
 * to a shell after echo, printf, base64, xxd, rev or tr, and interpreter
 * one-liners that open a file or run a shell string. Reads through redirects
 * count too: `< file`, descriptors opened with `exec N<file`, a redirect onto a
 * group, subshell or print-only `while read` loop, and paths reached through
 * `cd`, /proc/self/cwd, /dev/fd/N or a copy, move or link made earlier in the
 * same command. Input it cannot reduce
 * (an unknown variable as the program, a script file, a download piped to a
 * shell, an unreadable token) is `opaque`: never refused on a guess, and never
 * read-only (`classifyShellCommand` makes it read-write).
 *
 * File reads name `rdc repo cat` only for paths inside the repository: a
 * relative path, or one under the repository mount. A host path such as
 * `/etc/os-release`, a pseudo file under /dev, /proc or /sys, or a home path has
 * no dedicated equivalent and is allowed here. Inside a container
 * (`context: 'container'`, and the inner command of `docker exec`) the files
 * are the container's, so file readers are not refused there.
 */

import { judgeReadOnly } from './readonly.js';
import { type ShellToken, type Substitution, tokenize, type WordToken } from './tokenize.js';

export type DedicatedContext = 'repo' | 'container';

export interface DedicatedOptions {
  /** Where the command runs: a repository shell (default) or inside a container. */
  context?: DedicatedContext;
}

export type DedicatedVerdict =
  | { kind: 'refused'; program: string; dedicated: string; reason: string }
  | { kind: 'clear' }
  | { kind: 'opaque'; reason: string };

export type ShellClassification =
  | { class: 'refused'; program: string; dedicated: string; reason: string }
  | { class: 'read-only'; programs: string[] }
  | { class: 'read-write'; reason: string };

/** Nested scripts (sh -c, eval, substitutions) deeper than this are opaque. */
const MAX_DEPTH = 10;
/** Brace expansion past this many words is opaque. */
const MAX_BRACE_WORDS = 256;

const REPO_CAT = 'rdc repo cat <ref>';
const REPO_LOGS = 'rdc repo logs <ref>';
const MACHINE_STATUS = 'rdc machine status';
/** Fallbacks: the path of a bare /proc/<pid>/cwd and /proc/<pid>/root, the placeholder for a read with no path, and the context when none is given. */
const CURRENT_DIR = '.';
const ROOT_DIR = '/';
const PATH_PLACEHOLDER = '<path>';
const DEFAULT_CONTEXT: DedicatedContext = 'repo';
const MOUNT_PREFIX = /^\/mnt\/rediacc\/mounts\/[^/]+(?:\/(.*))?$/;
const PSEUDO_PREFIX = /^\/(?:dev|proc|sys|run)(?:\/|$)/;
const CONTAINER_LOG =
  /(?:^|\/)containers\/[^/]+\/[^/]+-json\.log(?:\.\d+)?$|^\/var\/log\/(?:pods|containers)\//;
const STDOUT_FILES = new Set(['/dev/stdout', '/dev/fd/1', '/proc/self/fd/1', '/dev/tty', '-']);

// ---------------------------------------------------------------------------
// Resolved words and analysis state

/** A word after quote removal and the expansions the detector could evaluate. */
type RW = { unknown: false; text: string; glob: boolean; tilde: boolean } | { unknown: true };

const UNKNOWN: RW = { unknown: true };

function rw(text: string, glob = false, tilde = false): RW {
  return { unknown: false, text, glob, tilde };
}

function textOf(word: RW | undefined): string | null {
  return word && !word.unknown ? word.text : null;
}

interface Refusal {
  program: string;
  dedicated: string;
  reason: string;
}

class Findings {
  refusal: Refusal | null = null;
  opaque: string | null = null;
  private refusalDepth = Number.POSITIVE_INFINITY;

  /** Keeps the first refusal at the shallowest depth: the outer command, not a substitution inside it. */
  refuse(program: string, dedicated: string, depth: number): void {
    if (depth >= this.refusalDepth) return;
    this.refusalDepth = depth;
    this.refusal = {
      program,
      dedicated,
      reason: `${program} wraps a read that has a dedicated rdc command; use \`${dedicated}\` instead`,
    };
  }

  obscure(reason: string): void {
    this.opaque ??= reason;
  }
}

/** The working directory: inside the repository (`sub` relative to its root, `null` when unknown), elsewhere, or unknown outside. */
type Cwd =
  | { kind: 'repo'; sub: string | null }
  | { kind: 'abs'; path: string }
  | { kind: 'outside' };

class Scope {
  vars = new Map<string, string | null>();
  aliases = new Map<string, string>();
  /** `null` until `set --` names them: unknown. */
  positional: (string | null)[] | null = null;
  cwd: Cwd = { kind: 'repo', sub: '' };
  /** File descriptors `exec N<file` left open. */
  fds = new Map<string, RW>();
  /** Paths a copy, move or link made out of a repository file. */
  pathAliases = new Map<string, RW>();
  /** Shell functions defined in the script, by name. */
  functions = new Map<string, Cmd[][]>();

  child(): Scope {
    const next = new Scope();
    next.vars = new Map(this.vars);
    next.aliases = new Map(this.aliases);
    next.fds = new Map(this.fds);
    next.pathAliases = new Map(this.pathAliases);
    next.functions = new Map(this.functions);
    next.positional = this.positional;
    next.cwd = this.cwd;
    return next;
  }
}

interface Ctx {
  scope: Scope;
  /** `null` in pure evaluation: substitution bodies are evaluated for text, not judged. */
  findings: Findings | null;
  depth: number;
  context: DedicatedContext;
  inSubstitution: boolean;
}

type Stdin = { kind: 'none' } | { kind: 'text'; text: string | null } | { kind: 'file'; path: RW };

interface Flow {
  /** xargs, find -exec and parallel add arguments the detector cannot see. */
  extraUnknown: boolean;
  aliasSeen: ReadonlySet<string>;
}

interface Call {
  name: string;
  args: RW[];
  stdin: Stdin;
  ctx: Ctx;
  flow: Flow;
  findings: Findings;
}

// ---------------------------------------------------------------------------
// Parsing the token stream into pipelines

interface Redir {
  op: string;
  fd?: string;
  target?: WordToken;
  heredoc?: string;
}

interface Cmd {
  words: WordToken[];
  redirects: Redir[];
}

/** A `(` opens a subshell before pipeline `at`; a `)` closes the one that ends before `at`. */
interface ParenEvent {
  type: 'open' | 'close';
  at: number;
}

interface ParsedScript {
  pipelines: Cmd[][];
  events: ParenEvent[];
}

/**
 * Where the builder stands inside a `case` statement: reading the subject up to
 * `in`, reading an arm's pattern up to its `)`, or in an arm's body. A pattern
 * is not a command: read as one, `*)` was a globbed program name that matched
 * `df` (vm:check vmc-12071538-d68932, 2026-12-07).
 */
type CaseState = 'subject' | 'pattern' | 'body';

/** The operators that end a case arm and open the next pattern. */
const ARM_ENDS = new Set([';;', ';&', ';;&']);

/** A `:` word: the head under which a pattern's words are kept, so their substitutions are still judged and the words themselves never are. */
function patternHead(start: number): WordToken {
  return {
    kind: 'word',
    value: ':',
    raw: ':',
    start,
    quoted: false,
    substitutions: [],
    glob: false,
    brace: false,
    tilde: false,
    assignment: false,
  };
}

class PipelineBuilder {
  readonly pipelines: Cmd[][] = [];
  readonly events: ParenEvent[] = [];
  private current: Cmd[] = [{ words: [], redirects: [] }];
  private readonly pendingHeredocs: Redir[] = [];
  private awaitingTarget: Redir | null = null;
  private readonly cases: CaseState[] = [];

  add(token: ShellToken): void {
    if (token.kind === 'word') this.word(token);
    else if (token.kind === 'redirect') this.redirect(token.raw, token.op, token.fd);
    else if (token.kind === 'heredoc') this.heredoc(token.body);
    else if (token.kind === 'operator') this.operator(token.op);
  }

  finish(): ParsedScript {
    this.endPipeline();
    return { pipelines: this.pipelines, events: this.events };
  }

  private last(): Cmd {
    return this.current[this.current.length - 1];
  }

  private word(token: WordToken): void {
    if (this.awaitingTarget) {
      this.awaitingTarget.target = token;
      this.awaitingTarget = null;
      return;
    }
    if (this.casePattern(token)) return;
    this.last().words.push(token);
  }

  /** Moves the `case` state on `token`; true when the token is a pattern word. Each pattern after the first arm's opens its own command, so its words are kept under a `:` head; the first arm's pattern sits on the `case x in` command, whose head is `case`, so its words are never judged as a program either. */
  private casePattern(token: WordToken): boolean {
    const top = this.cases.length - 1;
    const state = this.cases[top];
    const atStart = this.current.length === 1 && this.last().words.length === 0;
    const keyword = token.quoted ? null : token.value;
    if (atStart && keyword === 'esac' && state !== undefined && state !== 'subject') {
      this.cases.pop();
      return false;
    }
    if (state === 'pattern') {
      if (atStart) this.last().words.push(patternHead(token.start));
      this.last().words.push(token);
      return true;
    }
    this.caseKeyword(keyword, atStart);
    return false;
  }

  /** `case` opens a statement at a command's start; `in` after its subject opens the first pattern. */
  private caseKeyword(keyword: string | null, atStart: boolean): void {
    const top = this.cases.length - 1;
    if (this.cases[top] === 'subject' && keyword === 'in' && this.last().words.length >= 2) {
      this.cases[top] = 'pattern';
    } else if (atStart && keyword === 'case') {
      this.cases.push('subject');
    }
  }

  private redirect(_raw: string, op: string, fd: string | undefined): void {
    const redir: Redir = { op, ...(fd !== undefined && { fd }) };
    this.last().redirects.push(redir);
    this.awaitingTarget = redir;
    if (op === '<<' || op === '<<-') this.pendingHeredocs.push(redir);
  }

  private heredoc(body: string): void {
    const redir = this.pendingHeredocs.shift();
    if (redir) redir.heredoc = body;
  }

  private operator(op: string): void {
    this.awaitingTarget = null;
    if (this.caseOperator(op)) return;
    if (op === '|' || op === '|&') {
      this.current.push({ words: [], redirects: [] });
      return;
    }
    this.endPipeline();
    if (op === '(' || op === ')')
      this.events.push({ type: op === '(' ? 'open' : 'close', at: this.pipelines.length });
  }

  /** Moves the `case` state on `op`; true when the operator belongs to the `case` syntax. `(` before a pattern, `|` between alternatives and line breaks are part of the pattern; its `)` opens the arm's body, and `;;`, `;&` or `;;&` the next pattern. */
  private caseOperator(op: string): boolean {
    const top = this.cases.length - 1;
    const state = this.cases[top];
    if (state === 'pattern') {
      if (op === ')') {
        this.cases[top] = 'body';
        this.endPipeline();
      }
      return true;
    }
    if (state !== 'body' || !ARM_ENDS.has(op)) return false;
    this.cases[top] = 'pattern';
    this.endPipeline();
    return true;
  }

  private endPipeline(): void {
    this.pipelines.push(this.current);
    this.current = [{ words: [], redirects: [] }];
  }
}

function parsePipelines(tokens: ShellToken[]): ParsedScript {
  const builder = new PipelineBuilder();
  for (const token of tokens) builder.add(token);
  return builder.finish();
}

// ---------------------------------------------------------------------------
// Escapes, brace expansion, globs

const SIMPLE_ESCAPES: Record<string, string> = {
  n: '\n',
  t: '\t',
  r: '\r',
  a: '\x07',
  b: '\b',
  f: '\f',
  v: '\v',
  e: '\x1b',
  E: '\x1b',
  '\\': '\\',
  "'": "'",
  '"': '"',
  '?': '?',
};

type EscapeMode = 'ansi' | 'echo' | 'printf';

/** Decodes one escape at `s[i]` (the char after the backslash); returns [text, consumed]. */
function decodeEscape(s: string, i: number, mode: EscapeMode): [string, number] {
  const c = s[i];
  if (Object.hasOwn(SIMPLE_ESCAPES, c)) return [SIMPLE_ESCAPES[c], 1];
  const hex = /^x([0-9a-fA-F]{1,2})/.exec(s.slice(i));
  if (hex) return [String.fromCharCode(Number.parseInt(hex[1], 16)), hex[0].length];
  const uni = /^(?:u([0-9a-fA-F]{1,4})|U([0-9a-fA-F]{1,8}))/.exec(s.slice(i));
  if (uni && mode !== 'echo') {
    return [String.fromCodePoint(Number.parseInt(uni[1] ?? uni[2], 16)), uni[0].length];
  }
  const octal = (mode === 'echo' ? /^0([0-7]{0,3})/ : /^([0-7]{1,3})/).exec(s.slice(i));
  if (octal) return [String.fromCharCode(Number.parseInt(octal[1] || '0', 8)), octal[0].length];
  return [`\\${c ?? ''}`, c === undefined ? 0 : 1];
}

function decodeEscapes(s: string, mode: EscapeMode): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '\\') {
      out += s[i];
      continue;
    }
    if (mode === 'echo' && s[i + 1] === 'c') return out;
    const [text, used] = decodeEscape(s, i + 1, mode);
    out += text;
    i += used;
  }
  return out;
}

interface BraceSpan {
  open: number;
  close: number;
  parts: string[];
}

function braceSequence(body: string): string[] | null {
  const num = /^(-?\d+)\.\.(-?\d+)$/.exec(body);
  const chr = /^([a-zA-Z])\.\.([a-zA-Z])$/.exec(body);
  if (!num && !chr) return null;
  const from = num ? Number(num[1]) : (chr as RegExpExecArray)[1].charCodeAt(0);
  const to = num ? Number(num[2]) : (chr as RegExpExecArray)[2].charCodeAt(0);
  if (Math.abs(to - from) > MAX_BRACE_WORDS) return null;
  const step = from <= to ? 1 : -1;
  const out: string[] = [];
  for (let v = from; v !== to + step; v += step) out.push(num ? String(v) : String.fromCharCode(v));
  return out;
}

/** Splits `{a,b{c,d}}`'s body at its top-level commas. */
function topLevelParts(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body.charAt(i);
    depth += Number(ch === '{') - Number(ch === '}');
    if (depth === 0 && ch === ',') {
      parts.push(body.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(body.slice(start));
  return parts;
}

function matchingBrace(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    depth += Number(s[i] === '{') - Number(s[i] === '}');
    if (depth === 0) return i;
  }
  return -1;
}

function findBraceSpan(s: string): BraceSpan | null {
  for (let open = s.indexOf('{'); open !== -1; open = s.indexOf('{', open + 1)) {
    if (s[open - 1] === '$') continue;
    const close = matchingBrace(s, open);
    if (close === -1) return null;
    const body = s.slice(open + 1, close);
    const parts = topLevelParts(body);
    if (parts.length >= 2) return { open, close, parts };
    const seq = braceSequence(body);
    if (seq) return { open, close, parts: seq };
  }
  return null;
}

/** Bash brace expansion; `null` past the word budget. */
function expandBraces(s: string, budget = { left: MAX_BRACE_WORDS }): string[] | null {
  const span = findBraceSpan(s);
  if (!span) return [s];
  const out: string[] = [];
  for (const part of span.parts) {
    const expanded = expandBraces(s.slice(0, span.open) + part + s.slice(span.close + 1), budget);
    if (!expanded) return null;
    budget.left -= expanded.length;
    if (budget.left < 0) return null;
    out.push(...expanded);
  }
  return out;
}

/** One `[...]` class at `i`: its regex text and the index of its `]`. */
function globClass(pattern: string, i: number): [string, number] {
  const close = pattern.indexOf(']', i + 2);
  if (close === -1) return ['\\[', i];
  const body = pattern
    .slice(i + 1, close)
    .replace(/^!/, '^')
    .replace(/\\/g, '\\\\');
  return [`[${body}]`, close];
}

const GLOB_SINGLE: Record<string, string> = { '*': '.*', '?': '.' };

function globToRegExp(pattern: string): RegExp {
  let re = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '[') {
      const [cls, end] = globClass(pattern, i);
      re += cls;
      i = end;
    } else re += GLOB_SINGLE[c] ?? c.replace(/[.+^${}()|\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

function hasGlobChars(s: string): boolean {
  return /[*?[]/.test(s);
}

function basename(path: string): string {
  const trimmed = path.replace(/\/+$/, '');
  return trimmed.slice(trimmed.lastIndexOf('/') + 1);
}

// ---------------------------------------------------------------------------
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

function resolveWord(token: WordToken, ctx: Ctx, split = true): RW[] {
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

function resolveSingle(token: WordToken | undefined, ctx: Ctx): RW {
  if (!token) return UNKNOWN;
  const words = resolveWord(token, ctx, false);
  return words.length === 1 ? words[0] : UNKNOWN;
}

/** Splits a literal string the way the shell would and resolves its words. */
function wordsOfString(src: string, ctx: Ctx): RW[] | null {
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

function printfText(args: string[]): string | null {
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

function produceText(words: RW[], stdin: Stdin): string | null {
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
// Command words, assignments, stdin

function isAssignmentText(word: RW | undefined): boolean {
  const t = textOf(word);
  return t !== null && /^[A-Za-z_]\w*=/.test(t);
}

function setAssignment(token: WordToken, ctx: Ctx): void {
  const name = token.value.slice(0, token.value.indexOf('='));
  const resolved = resolveSingle(token, ctx);
  const text = textOf(resolved);
  ctx.scope.vars.set(name, text === null ? null : text.slice(text.indexOf('=') + 1));
}

/** The command's words after its leading assignments; an assignment-only command sets variables. */
function commandWords(cmd: Cmd, ctx: Ctx): RW[] {
  let i = 0;
  while (i < cmd.words.length && cmd.words[i].assignment) i++;
  const prefix = cmd.words.slice(0, i);
  if (i === cmd.words.length) {
    for (const token of prefix) setAssignment(token, ctx);
    return [];
  }
  for (const token of prefix) resolveWord(token, ctx, false);
  return cmd.words.slice(i).flatMap((token) => resolveWord(token, ctx));
}

/** `N<file` on a descriptor other than stdin: remembered for a later `<&N`. */
function openDescriptor(redir: Redir, ctx: Ctx, fds: Map<string, RW>): void {
  if (redir.op === '<' || redir.op === '<>')
    fds.set(redir.fd as string, resolveSingle(redir.target, ctx));
}

function textStdin(redir: Redir, ctx: Ctx): Stdin | null {
  if (redir.op === '<<<') {
    const t = textOf(resolveSingle(redir.target, ctx));
    return { kind: 'text', text: t === null ? null : `${t}\n` };
  }
  if (redir.op === '<<' || redir.op === '<<-') {
    return { kind: 'text', text: redir.heredoc === undefined ? null : `${redir.heredoc}\n` };
  }
  return redir.op === '<>' ? { kind: 'text', text: null } : null;
}

function duplicatedStdin(redir: Redir, ctx: Ctx, fds: Map<string, RW>): Stdin {
  const dup = fds.get(textOf(resolveSingle(redir.target, ctx)) ?? '');
  return dup ? { kind: 'file', path: dup } : { kind: 'text', text: null };
}

function redirectStdin(redir: Redir, ctx: Ctx, fds: Map<string, RW>): Stdin | null {
  if (redir.fd !== undefined && redir.fd !== '0') {
    openDescriptor(redir, ctx, fds);
    return null;
  }
  if (redir.op === '<') {
    const path = resolveSingle(redir.target, ctx);
    fds.set('0', path);
    return { kind: 'file', path };
  }
  return redir.op === '<&' ? duplicatedStdin(redir, ctx, fds) : textStdin(redir, ctx);
}

/** The command's stdin; `fds` collects the descriptors its `N<file` redirects open. */
function stdinOf(cmd: Cmd, piped: Stdin, ctx: Ctx, fds = new Map(ctx.scope.fds)): Stdin {
  let stdin = piped;
  for (const redir of cmd.redirects) {
    const fromRedirect = redirectStdin(redir, ctx, fds);
    if (fromRedirect) stdin = fromRedirect;
    else if (redir.target) resolveWord(redir.target, ctx);
  }
  return stdin;
}

function stdinOfRedirects(redirects: Redir[], ctx: Ctx): Stdin {
  return stdinOf({ words: [], redirects }, { kind: 'none' }, ctx);
}

// ---------------------------------------------------------------------------
// Script analysis

function analyzeScript(src: string, ctx: Ctx): void {
  const findings = ctx.findings;
  if (!findings) return;
  if (ctx.depth > MAX_DEPTH) {
    findings.obscure(`nested deeper than ${MAX_DEPTH} levels`);
    return;
  }
  const lexed = tokenize(src);
  if (!lexed.ok) {
    findings.obscure(`unreadable shell input: ${lexed.error}`);
    return;
  }
  const parsed = parsePipelines(lexed.tokens);
  const inherited = compoundRedirects(parsed, ctx);
  const definitions = collectFunctions(parsed, ctx.scope);
  parsed.pipelines.forEach((pipeline, i) => {
    if (definitions.has(i)) return;
    const redirects = inherited.get(i);
    analyzePipeline(pipeline, ctx, redirects ? stdinOfRedirects(redirects, ctx) : { kind: 'none' });
  });
}

function analyzePipeline(cmds: Cmd[], ctx: Ctx, initial: Stdin): void {
  const kept = ctx.scope.fds.get('0');
  let piped: Stdin = initial.kind === 'none' && kept ? { kind: 'file', path: kept } : initial;
  for (const cmd of cmds) {
    const fds = new Map(ctx.scope.fds);
    const stdin = stdinOf(cmd, piped, ctx, fds);
    const words = commandWords(cmd, ctx);
    // A bare `exec N<file` keeps the descriptor open for the rest of the script.
    if (words.length === 1 && textOf(words[0]) === 'exec') ctx.scope.fds = fds;
    if (words.length > 0 || cmd.words.length === 0) {
      analyzeWords(words, stdin, ctx, { extraUnknown: false, aliasSeen: new Set() });
    }
    piped = { kind: 'text', text: produceText(words, stdin) };
  }
}

// ---------------------------------------------------------------------------
// Redirects onto compound commands: `{ cat; } < f`, `(cat) < f`, `done < f`

const OPENERS = new Set(['{', 'while', 'until', 'for', 'if', 'case', 'select']);
const CLOSER_OF: Record<string, readonly string[]> = {
  '}': ['{'],
  done: ['while', 'until', 'for', 'select'],
  fi: ['if'],
  esac: ['case'],
  ')': ['('],
};
const LEADING_KEYWORDS = new Set(['do', 'then', 'else', 'elif', '!']);
/** A `while read` loop whose body only prints is a file reader. */
const PRINT_ONLY = new Set([
  'echo',
  'printf',
  'read',
  'true',
  'false',
  ':',
  'cat',
  'while',
  'until',
]);

/** The first word of a command, past assignments and leading keywords. */
function leadingWord(cmd: Cmd | undefined): string | null {
  const words = (cmd?.words ?? []).filter((w) => !w.assignment).map((w) => w.value);
  while (words.length > 0 && LEADING_KEYWORDS.has(words[0])) words.shift();
  return words[0] ?? null;
}

interface Opener {
  at: number;
  kind: string;
}

function commandPrintsOnly(cmd: Cmd): boolean {
  const head = leadingWord(cmd);
  if (head === 'cat') return cmd.words.length === 1;
  return head === null || PRINT_ONLY.has(head);
}

function loopPrintsOnly(pipelines: Cmd[][], from: number, to: number): boolean {
  return pipelines.slice(from, to + 1).every((pipeline) => pipeline.every(commandPrintsOnly));
}

function closeCompound(
  script: ParsedScript,
  opener: Opener,
  closeAt: number,
  redirects: Redir[],
  ctx: Ctx,
  out: Map<number, Redir[]>
): void {
  if (redirects.length === 0) return;
  for (let k = opener.at; k < closeAt; k++) if (!out.has(k)) out.set(k, redirects);
  const stdin = stdinOfRedirects(redirects, ctx);
  const isReadLoop = opener.kind === 'while' || opener.kind === 'until';
  if (
    ctx.findings &&
    isReadLoop &&
    stdin.kind === 'file' &&
    loopPrintsOnly(script.pipelines, opener.at, closeAt - 1)
  ) {
    const call: Call = {
      name: `${opener.kind} read`,
      args: [],
      stdin,
      ctx,
      flow: { extraUnknown: false, aliasSeen: new Set() },
      findings: ctx.findings,
    };
    refuseRead(call, [stdin.path]);
  }
}

/** Pops the innermost opener when `closer` matches it. */
function popOpener(stack: Opener[], closer: string): Opener | null {
  const top = stack[stack.length - 1];
  if (!top || !CLOSER_OF[closer].includes(top.kind)) return null;
  stack.pop();
  return top;
}

const FUNCTION_NAME = /^[A-Za-z_][\w.-]*$/;

/** The index of the `}` closing the group that opens at pipeline `from`, or -1. */
function groupEnd(pipelines: Cmd[][], from: number): number {
  let depth = 0;
  for (let k = from; k < pipelines.length; k++) {
    const head = leadingWord(pipelines[k][0]);
    depth += Number(head === '{') - Number(head === '}');
    if (depth === 0) return k;
  }
  return -1;
}

/** `f ( ) {`: the pipeline after the name is the empty `( )`, and the one after that opens the body. */
function bodyAfterParens(script: ParsedScript, i: number): number {
  const parens =
    script.events.some((e) => e.type === 'open' && e.at === i + 1) &&
    script.pipelines[i + 1]?.[0].words.length === 0;
  return parens && leadingWord(script.pipelines[i + 2]?.[0]) === '{' ? i + 2 : -1;
}

/** Where a definition's `{` body starts: `f() {`, `function f {`, `function f() {`. */
function functionBodyStart(
  script: ParsedScript,
  i: number
): { name: string; start: number } | null {
  const words = script.pipelines[i][0].words.map((w) => w.value);
  const viaParens = bodyAfterParens(script, i);
  if (words.length === 1 && FUNCTION_NAME.test(words[0]) && viaParens !== -1) {
    return { name: words[0], start: viaParens };
  }
  if (words[0] !== 'function' || !FUNCTION_NAME.test(words[1] ?? '')) return null;
  if (words[2] === '{') return { name: words[1], start: i };
  return words.length === 2 && viaParens !== -1 ? { name: words[1], start: viaParens } : null;
}

/** Registers the script's function definitions; returns the indices of the definition heads, which run nothing. */
function collectFunctions(script: ParsedScript, scope: Scope): Set<number> {
  const heads = new Set<number>();
  script.pipelines.forEach((pipeline, i) => {
    if (pipeline.length !== 1) return;
    const def = functionBodyStart(script, i);
    const end = def ? groupEnd(script.pipelines, def.start) : -1;
    if (!def || end === -1) return;
    scope.functions.set(def.name, script.pipelines.slice(def.start, end + 1));
    if (def.start !== i) heads.add(i);
  });
  return heads;
}

/** A call of a defined function runs its body with the call's arguments as `$1`... */
function callFunction(name: string, args: RW[], stdin: Stdin, ctx: Ctx): boolean {
  const body = ctx.scope.functions.get(name);
  if (!body) return false;
  // The depth bound also ends a recursive function.
  if (ctx.depth >= MAX_DEPTH) {
    ctx.findings?.obscure(`function ${name} nests deeper than ${MAX_DEPTH} levels`);
    return true;
  }
  const scope = ctx.scope.child();
  scope.positional = args.map(textOf);
  const inner: Ctx = { ...ctx, scope, depth: ctx.depth + 1 };
  body.forEach((pipeline, k) =>
    analyzePipeline(pipeline, inner, k === 0 ? stdin : { kind: 'none' })
  );
  return true;
}

/** A `)` closing a subshell; its redirects sit on the empty command that follows it. */
function closeParens(
  script: ParsedScript,
  i: number,
  stack: Opener[],
  ctx: Ctx,
  out: Map<number, Redir[]>
): void {
  for (const ev of script.events.filter((e) => e.at === i)) {
    if (ev.type === 'open') {
      stack.push({ at: i, kind: '(' });
      continue;
    }
    const opener = popOpener(stack, ')');
    const first = script.pipelines[i][0];
    if (opener && first.words.length === 0)
      closeCompound(script, opener, i, first.redirects, ctx, out);
  }
}

/** For each pipeline inside a compound command with an input redirect, the redirects it inherits. */
function compoundRedirects(script: ParsedScript, ctx: Ctx): Map<number, Redir[]> {
  const out = new Map<number, Redir[]>();
  const stack: Opener[] = [];
  script.pipelines.forEach((pipeline, i) => {
    closeParens(script, i, stack, ctx, out);
    const head = leadingWord(pipeline[0]) ?? '';
    const opener = head !== ')' && Object.hasOwn(CLOSER_OF, head) ? popOpener(stack, head) : null;
    if (opener) closeCompound(script, opener, i, pipeline[0].redirects, ctx, out);
    if (OPENERS.has(head)) stack.push({ at: i, kind: head });
  });
  return out;
}

function childCtx(ctx: Ctx, context: DedicatedContext = ctx.context): Ctx {
  return { ...ctx, scope: ctx.scope.child(), depth: ctx.depth + 1, context, inSubstitution: false };
}

function analyzeScriptWord(call: Call, script: RW | undefined): void {
  const text = textOf(script);
  if (text === null) call.findings.obscure(`${call.name} runs a script the normaliser cannot read`);
  else analyzeScript(text, childCtx(call.ctx));
}

const RESERVED_PREFIX = new Set([
  '!',
  '{',
  'then',
  'do',
  'else',
  'elif',
  'if',
  'while',
  'until',
  'coproc',
]);
const RESERVED_SKIP = new Set([
  '}',
  'fi',
  'done',
  'esac',
  'for',
  'case',
  'select',
  'in',
  '[[',
  ']]',
  'test',
  '[',
  ':',
]);

function analyzeWords(words: RW[], stdin: Stdin, ctx: Ctx, flow: Flow): void {
  const findings = ctx.findings as Findings;
  if (words.length === 0) {
    emptyCommand(stdin, ctx, findings);
    return;
  }
  const [head, ...args] = words;
  if (head.unknown) {
    findings.obscure('the program name is not a static word');
    return;
  }
  if (expandAlias(head.text, args, stdin, ctx, flow) || callFunction(head.text, args, stdin, ctx))
    return;
  const reserved = reservedWord(head.text, args);
  if (reserved) {
    if (reserved !== 'skip') analyzeWords(reserved, stdin, ctx, flow);
    return;
  }
  const name = basename(head.text);
  const call: Call = { name, args, stdin, ctx, flow, findings };
  if (head.glob && hasGlobChars(name)) globProgram(call);
  else dispatch(call);
}

/** `$(<file)` reads the file into the substitution. */
function emptyCommand(stdin: Stdin, ctx: Ctx, findings: Findings): void {
  if (!ctx.inSubstitution || stdin.kind !== 'file') return;
  const call: Call = {
    name: '$(<file)',
    args: [],
    stdin,
    ctx,
    flow: { extraUnknown: false, aliasSeen: new Set() },
    findings,
  };
  refuseRead(call, [stdin.path]);
}

function reservedWord(head: string, args: RW[]): RW[] | 'skip' | null {
  if (RESERVED_PREFIX.has(head)) return args;
  if (RESERVED_SKIP.has(head)) return 'skip';
  if (head === 'function') return args.slice(1);
  return null;
}

function expandAlias(head: string, args: RW[], stdin: Stdin, ctx: Ctx, flow: Flow): boolean {
  const alias = ctx.scope.aliases.get(head);
  if (alias === undefined || flow.aliasSeen.has(head)) return false;
  const words = wordsOfString(alias, ctx);
  if (!words) {
    ctx.findings?.obscure(`alias ${head} cannot be read`);
    return true;
  }
  const aliasSeen = new Set(flow.aliasSeen).add(head);
  analyzeWords([...words, ...args], stdin, ctx, { ...flow, aliasSeen });
  return true;
}

function globProgram(call: Call): void {
  const re = globToRegExp(call.name);
  const candidates = KNOWN_PROGRAMS.filter((p) => re.test(p));
  for (const candidate of candidates) {
    dispatch({ ...call, name: candidate });
    if (call.findings.refusal) return;
  }
  call.findings.obscure(`program name ${call.name} is a glob`);
}

function inner(call: Call, words: RW[], flow: Flow = call.flow, ctx: Ctx = call.ctx): void {
  if (words.length > 0) analyzeWords(words, call.stdin, ctx, flow);
}

// ---------------------------------------------------------------------------
// Option parsing

interface OptSpec {
  /** Short options that take a value. */
  short?: string;
  /** Long options that take a value as the next word (`--opt=v` always works). */
  long?: readonly string[];
  /** `-5` style numeric options. */
  numeric?: boolean;
}

interface Parsed {
  flags: Set<string>;
  values: Map<string, RW>;
  operands: RW[];
  /** Index of the first word after the options, when stopping at the first operand. */
  end: number;
}

class OptionParser {
  readonly parsed: Parsed = { flags: new Set(), values: new Map(), operands: [], end: 0 };
  private i = 0;
  private operandsOnly = false;

  constructor(
    private readonly args: RW[],
    private readonly spec: OptSpec,
    private readonly stopAtOperand: boolean
  ) {}

  run(): Parsed {
    for (; this.i < this.args.length; this.i++) {
      if (this.step(this.args[this.i])) {
        this.parsed.end = this.i;
        return this.parsed;
      }
    }
    this.parsed.end = this.args.length;
    return this.parsed;
  }

  /** Returns true to stop. */
  private step(arg: RW): boolean {
    const t = textOf(arg);
    if (t === '--' && !this.operandsOnly) return this.endOfOptions();
    if (t === null || this.operandsOnly || t === '-' || !t.startsWith('-'))
      return this.operand(arg);
    if (t.startsWith('--')) this.long(t);
    else if (this.spec.numeric && /^-\d+$/.test(t)) this.parsed.values.set('#', rw(t.slice(1)));
    else this.shortCluster(t);
    return false;
  }

  private endOfOptions(): boolean {
    this.operandsOnly = true;
    if (!this.stopAtOperand) return false;
    this.i++;
    return true;
  }

  private operand(arg: RW): boolean {
    if (this.stopAtOperand) return true;
    this.parsed.operands.push(arg);
    return false;
  }

  private next(): RW {
    this.i++;
    return this.args[this.i] ?? UNKNOWN;
  }

  private long(t: string): void {
    const eq = t.indexOf('=');
    const name = eq === -1 ? t : t.slice(0, eq);
    this.parsed.flags.add(name);
    if (eq !== -1) this.parsed.values.set(name, rw(t.slice(eq + 1)));
    else if (this.spec.long?.includes(name)) this.parsed.values.set(name, this.next());
  }

  private shortCluster(t: string): void {
    for (let k = 1; k < t.length; k++) {
      const c = t[k];
      this.parsed.flags.add(`-${c}`);
      if (this.spec.short?.includes(c)) {
        const rest = t.slice(k + 1);
        this.parsed.values.set(`-${c}`, rest === '' ? this.next() : rw(rest));
        return;
      }
    }
  }
}

function parseOptions(args: RW[], spec: OptSpec, stopAtOperand: boolean): Parsed {
  return new OptionParser(args, spec, stopAtOperand).run();
}

function anyOf(parsed: Parsed, names: readonly string[]): boolean {
  return names.some((n) => parsed.flags.has(n) || parsed.values.has(n));
}

function valueOf(parsed: Parsed, names: readonly string[]): string | null {
  for (const n of names) {
    const v = textOf(parsed.values.get(n));
    if (v !== null) return v;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Refusals

type PathClass =
  | { kind: 'repo'; rel: string | null }
  | { kind: 'logs' }
  | { kind: 'outside' }
  | null;

/** POSIX path normalisation without touching the file system; a relative result may start with `..`. */
function normalizePath(path: string): string {
  const absolute = path.startsWith('/');
  const out: string[] = [];
  const parts = path.split('/').filter((part) => part !== '' && part !== '.');
  for (const part of parts) {
    const pops = part === '..' && out.length > 0 && out[out.length - 1] !== '..';
    if (pops) out.pop();
    else if (part !== '..' || !absolute) out.push(part);
  }
  return (absolute ? '/' : '') + out.join('/');
}

function joinPath(dir: string, rel: string): string {
  return normalizePath(dir === '' ? rel : `${dir}/${rel}`);
}

function classifyRelative(path: string, scope: Scope): PathClass {
  const { cwd } = scope;
  if (cwd.kind === 'outside') return { kind: 'outside' };
  if (cwd.kind === 'abs') return classifyAbsolute(joinPath(cwd.path, path), scope, 0);
  if (cwd.sub === null) return { kind: 'repo', rel: null };
  const rel = joinPath(cwd.sub, path);
  if (rel === '..' || rel.startsWith('../')) return { kind: 'outside' };
  return { kind: 'repo', rel: rel === '' ? '.' : rel };
}

const PROC_CWD = /^\/proc\/(?:self|thread-self|\d+)\/cwd(?:\/(.*))?$/;
const PROC_ROOT = /^\/proc\/(?:self|thread-self|\d+)\/root(\/.*)?$/;
const FD_PATH = /^\/(?:dev\/fd|proc\/(?:self|thread-self|\d+)\/fd)\/(\d+)$/;

/** /proc views of the working directory and root, and descriptors opened with `exec N<file`. */
function classifyProc(t: string, scope: Scope, hops: number): PathClass | undefined {
  const cwd = PROC_CWD.exec(t);
  if (cwd) return classifyRelative(cwd[1] ?? CURRENT_DIR, scope);
  const root = PROC_ROOT.exec(t);
  if (root) return classifyAbsolute(root[1] ?? ROOT_DIR, scope, hops + 1);
  const fd = FD_PATH.exec(t);
  const opened = fd ? scope.fds.get(fd[1]) : undefined;
  return opened ? classifyPathAt(opened, scope, hops + 1) : undefined;
}

function classifyAbsolute(path: string, scope: Scope, hops: number): PathClass {
  const t = normalizePath(path);
  if (CONTAINER_LOG.test(t)) return { kind: 'logs' };
  const viaProc = classifyProc(t, scope, hops);
  if (viaProc !== undefined) return viaProc;
  if (PSEUDO_PREFIX.test(t)) return { kind: 'outside' };
  const mount = MOUNT_PREFIX.exec(t);
  if (mount) return mount[1] ? { kind: 'repo', rel: mount[1] } : { kind: 'outside' };
  return { kind: 'outside' };
}

function expandTilde(t: string, scope: Scope): string | null {
  const home = scope.vars.get('HOME');
  if (home === undefined || home === null || !/^~(?:\/|$)/.test(t)) return null;
  return home + t.slice(1);
}

function classifyPathAt(path: RW, scope: Scope, hops: number): PathClass {
  if (path.unknown || hops > 8) return { kind: 'repo', rel: null };
  const t = path.text;
  if (t === '-' || t === '') return null;
  const alias = scope.pathAliases.get(normalizePath(t));
  if (alias) return classifyPathAt(alias, scope, hops + 1);
  if (path.tilde) {
    const home = expandTilde(t, scope);
    return home === null ? { kind: 'outside' } : classifyPathAt(rw(home), scope, hops + 1);
  }
  if (CONTAINER_LOG.test(t)) return { kind: 'logs' };
  return t.startsWith('/') ? classifyAbsolute(t, scope, hops) : classifyRelative(t, scope);
}

function classifyPath(path: RW, scope: Scope): PathClass {
  return classifyPathAt(path, scope, 0);
}

/** Refuses a read of the first path inside the repository; returns true when it refused. */
function refuseRead(call: Call, paths: RW[], suffix = ''): boolean {
  if (call.ctx.context === 'container') return false;
  const all = call.flow.extraUnknown ? [...paths, UNKNOWN] : paths;
  for (const path of all) {
    const cls = classifyPath(path, call.ctx.scope);
    if (cls?.kind === 'logs') {
      call.findings.refuse(call.name, REPO_LOGS, call.ctx.depth);
      return true;
    }
    if (cls?.kind === 'repo') {
      call.findings.refuse(
        call.name,
        `${REPO_CAT} --remote-file ${cls.rel ?? PATH_PLACEHOLDER}${suffix}`,
        call.ctx.depth
      );
      return true;
    }
  }
  return false;
}

const STDIN_FILES = new Set(['-', '/dev/stdin', '/dev/fd/0', '/proc/self/fd/0']);

/** The files a reader reads: its operands (`-` and /dev/stdin meaning its stdin), or its stdin file. */
function readPaths(call: Call, operands: RW[]): RW[] {
  const stdinFile = call.stdin.kind === 'file' ? [call.stdin.path] : [];
  if (operands.length === 0) return stdinFile;
  return operands.flatMap((o) => (STDIN_FILES.has(textOf(o) ?? '') ? stdinFile : [o]));
}

// ---------------------------------------------------------------------------
// File readers

const READERS: Record<string, OptSpec> = {
  cat: {},
  tac: { short: 's', long: ['--separator'] },
  nl: { short: 'bdfhilnsvw' },
  head: { short: 'nc', long: ['--lines', '--bytes'], numeric: true },
  tail: { short: 'ncs', long: ['--lines', '--bytes', '--pid', '--sleep-interval'], numeric: true },
  less: { short: 'bhjkoOpPtTxyz' },
  more: { short: 'n' },
  most: {},
  pg: {},
  bat: {
    short: 'lHrmp',
    long: ['--language', '--line-range', '--highlight-line', '--style', '--theme'],
  },
  batcat: {
    short: 'lHrmp',
    long: ['--language', '--line-range', '--highlight-line', '--style', '--theme'],
  },
  view: {},
  strings: { short: 'ntse', numeric: true },
  xxd: { short: 'cglos' },
  od: { short: 'AjNtwS' },
  hexdump: { short: 'nsef' },
  hd: { short: 'nsef' },
  base64: { short: 'w', long: ['--wrap'] },
  base32: { short: 'w', long: ['--wrap'] },
  zcat: {},
  zless: {},
  zmore: {},
  bzcat: {},
  xzcat: {},
  lzcat: {},
  zstdcat: {},
  expand: { short: 't', long: ['--tabs'] },
  unexpand: { short: 't', long: ['--tabs'] },
  fold: { short: 'w', long: ['--width'] },
  pr: { short: 'hwlNoW', long: ['--header', '--width', '--length'] },
};

function lineCountSuffix(name: string, parsed: Parsed): string {
  if (name !== 'head' && name !== 'tail') return '';
  const n = valueOf(parsed, ['-n', '--lines', '#']);
  return n !== null && /^\d+$/.test(n) ? ` --${name} ${n}` : '';
}

function readerHandler(call: Call): void {
  const parsed = parseOptions(call.args, READERS[call.name], false);
  refuseRead(call, readPaths(call, parsed.operands), lineCountSuffix(call.name, parsed));
}

function decompressHandler(call: Call): void {
  const parsed = parseOptions(call.args, { short: 'S', long: ['--suffix'] }, false);
  const toStdout = anyOf(parsed, ['-c', '--stdout', '--to-stdout']);
  const decompress =
    /^(?:gun|bun|un)/.test(call.name) || anyOf(parsed, ['-d', '--decompress', '--uncompress']);
  if (toStdout && decompress) refuseRead(call, readPaths(call, parsed.operands));
}

function ddHandler(call: Call): void {
  const texts = call.args.map(textOf);
  const of = texts.find((t) => t?.startsWith('of='));
  if (of && !STDOUT_FILES.has(of.slice(3))) return;
  const input = texts.find((t) => t?.startsWith('if='));
  refuseRead(call, input ? [rw(input.slice(3))] : readPaths(call, []));
}

function teeHandler(call: Call): void {
  if (call.stdin.kind === 'file') refuseRead(call, [call.stdin.path]);
}

function pasteHandler(call: Call): void {
  const parsed = parseOptions(call.args, { short: 'd', long: ['--delimiters'] }, false);
  if (parsed.operands.length <= 1) refuseRead(call, readPaths(call, parsed.operands));
}

/** diff and comm against /dev/null print the other file whole. */
function nullPairHandler(call: Call): void {
  const spec: OptSpec =
    call.name === 'diff'
      ? { short: 'UCWxXIF', long: ['--label', '--width'] }
      : { long: ['--output-delimiter'] };
  const parsed = parseOptions(call.args, spec, false);
  const ops = parsed.operands;
  if (ops.length !== 2) return;
  const nullAt = ops.findIndex((o) => textOf(o) === '/dev/null');
  if (nullAt !== -1) refuseRead(call, [ops[1 - nullAt]]);
}

/** Records `dest` (and `dest/<name>` for a directory) as an alias of a repository file. */
function aliasCopies(call: Call, sources: RW[], dest: string): void {
  for (const src of sources) {
    if (classifyPath(src, call.ctx.scope)?.kind !== 'repo') continue;
    const base = normalizePath(dest);
    call.ctx.scope.pathAliases.set(base, src);
    const name = textOf(src);
    if (name !== null)
      call.ctx.scope.pathAliases.set(normalizePath(`${base}/${basename(name)}`), src);
  }
}

/** cp to stdout reads; cp, mv, ln and install elsewhere make a path that still names the file. */
function copyHandler(call: Call): void {
  const parsed = parseOptions(
    call.args,
    { short: 'tSmogC', long: ['--target-directory', '--suffix', '--mode', '--owner', '--group'] },
    false
  );
  const ops = parsed.operands;
  const target = valueOf(parsed, ['-t', '--target-directory']);
  const dest = target ?? textOf(ops[ops.length - 1]);
  const sources = target === null ? ops.slice(0, -1) : ops;
  if (dest === null || sources.length === 0) return;
  if (call.name === 'cp' && STDOUT_FILES.has(dest)) refuseRead(call, sources);
  else aliasCopies(call, sources, dest);
}

function iconvHandler(call: Call): void {
  const parsed = parseOptions(
    call.args,
    { short: 'fto', long: ['--from-code', '--to-code', '--output'] },
    false
  );
  if (!anyOf(parsed, ['-o', '--output'])) refuseRead(call, readPaths(call, parsed.operands));
}

/** vim -R is a viewer; with a command (-c, +cmd) it is an editor run. */
function vimHandler(call: Call): void {
  const parsed = parseOptions(call.args, { short: 'cSuiTtqwWs', long: ['--cmd'] }, false);
  const scripted =
    anyOf(parsed, ['-c', '--cmd', '-S', '-s']) ||
    parsed.operands.some((o) => textOf(o)?.startsWith('+'));
  if (anyOf(parsed, ['-R']) && !scripted) refuseRead(call, readPaths(call, parsed.operands));
}

/** `cut -c1-` and `cut -f1-` print every line whole. */
function cutHandler(call: Call): void {
  const parsed = parseOptions(
    call.args,
    {
      short: 'bcfd',
      long: ['--bytes', '--characters', '--fields', '--delimiter', '--output-delimiter'],
    },
    false
  );
  const list = valueOf(parsed, ['-c', '-b', '-f', '--bytes', '--characters', '--fields']);
  if (list !== null && /^1?-$/.test(list) && !anyOf(parsed, ['--complement']))
    refuseRead(call, readPaths(call, parsed.operands));
}

const JQ_TWO_VALUES = new Set(['--arg', '--argjson', '--slurpfile', '--rawfile']);
const JQ_ONE_VALUE = new Set(['-L', '--indent']);

/** How many following words a jq option consumes; -1 for `-f`, whose filter comes from a file. */
function jqArity(t: string | null): number {
  if (t === null) return 0;
  if (t === '-f' || t === '--from-file') return -1;
  if (JQ_TWO_VALUES.has(t)) return 2;
  return JQ_ONE_VALUE.has(t) ? 1 : 0;
}

function jqOperands(args: RW[]): RW[] | null {
  const operands: RW[] = [];
  for (let i = 0; i < args.length; i++) {
    const t = textOf(args[i]);
    const arity = jqArity(t);
    if (arity === -1) return null;
    if (arity > 0) i += arity;
    else if (t === null || !t.startsWith('-')) operands.push(args[i]);
  }
  return operands;
}

/** `jq . file` prints the file whole. */
function jqHandler(call: Call): void {
  const operands = jqOperands(call.args);
  if (!operands) return;
  if (call.name === 'yq' && /^(?:e|eval)$/.test(textOf(operands[0]) ?? '')) operands.shift();
  if (textOf(operands[0])?.trim() === '.') refuseRead(call, readPaths(call, operands.slice(1)));
}

const DOCKER_SOCKET = /docker[^/]*\.sock$/;
const API_LOGS = /\/containers\/([^/?]+)\/logs\b/;
const API_LIST = /\/containers\/json\b/;

function curlSocket(texts: (string | null)[]): string | null {
  for (let i = 0; i < texts.length; i++) {
    const t = texts[i];
    if (t === '--unix-socket') return texts[i + 1] ?? null;
    if (t?.startsWith('--unix-socket=')) return t.slice('--unix-socket='.length);
  }
  return null;
}

/** curl file:// reads a file; curl on a docker socket calls the logs or list API. */
function curlHandler(call: Call): void {
  const texts = call.args.map(textOf);
  for (const t of texts) {
    if (t?.startsWith('file://') && refuseRead(call, [rw(t.slice('file://'.length))])) return;
  }
  const socket = curlSocket(texts);
  if (socket === null || !DOCKER_SOCKET.test(socket)) return;
  const logs = texts.map((t) => (t === null ? null : API_LOGS.exec(t))).find((m) => m);
  if (logs) call.findings.refuse(call.name, `${REPO_LOGS} --container ${logs[1]}`, call.ctx.depth);
  else if (texts.some((t) => t !== null && API_LIST.test(t))) refuseStatus(call, 'containers');
}

const TMUX_RUNS = new Set([
  'new',
  'new-session',
  'new-window',
  'neww',
  'split-window',
  'splitw',
  'respawn-pane',
  'respawnp',
  'respawn-window',
  'respawnw',
  'run-shell',
  'run',
]);

/** tmux runs its last words as a shell command in a new session, window or pane. */
function tmuxHandler(call: Call): void {
  const global = parseOptions(call.args, { short: 'LSfc' }, true);
  const shell = global.values.get('-c');
  if (shell) {
    analyzeScriptWord(call, shell);
    return;
  }
  const sub = textOf(call.args[global.end]);
  if (sub === null || !TMUX_RUNS.has(sub)) return;
  const rest = call.args.slice(global.end + 1);
  const parsed = parseOptions(rest, { short: 'sntcxyFeEltpT' }, true);
  const words = rest.slice(parsed.end).map(textOf);
  if (words.length === 0) return;
  if (words.includes(null)) call.findings.obscure('tmux runs a command the normaliser cannot read');
  else analyzeScript(words.join(' '), childCtx(call.ctx));
}

function mapfileHandler(call: Call): void {
  if (call.stdin.kind === 'file') refuseRead(call, [call.stdin.path]);
}

const SED_PRINT_ONLY = /^\s*(?:(?:\d+|\$)(?:\s*,\s*(?:\d+|\$))?)?\s*p\s*;?\s*$/;

function sedHandler(call: Call): void {
  const parsed = parseOptions(
    call.args,
    { short: 'efl', long: ['--expression', '--file', '--line-length'] },
    false
  );
  if (anyOf(parsed, ['-i', '--in-place', '-f', '--file'])) return;
  const quiet = anyOf(parsed, ['-n', '--quiet', '--silent']);
  const fromE = valueOf(parsed, ['-e', '--expression']);
  const script = fromE ?? textOf(parsed.operands[0]);
  const files = fromE === null ? parsed.operands.slice(1) : parsed.operands;
  if (script === null) return;
  const printsAll = SED_PRINT_ONLY.test(script) || (!quiet && script.trim() === '');
  if (printsAll) refuseRead(call, readPaths(call, files));
}

const AWK_PRINT_ALL = new Set(['1', '{print}', '{print;}', '{print$0}', '{print$0;}']);
const AWK_GETLINE = /getline\b[^"]*<\s*"([^"]+)"/;
const AWK_SYSTEM = /system\s*\(\s*"([^"]+)"\s*\)/g;

function awkHandler(call: Call): void {
  const parsed = parseOptions(
    call.args,
    { short: 'Fvf', long: ['--field-separator', '--assign', '--file'] },
    false
  );
  if (anyOf(parsed, ['-f', '--file'])) return;
  const script = textOf(parsed.operands[0]);
  if (script === null) return;
  const norm = script.replace(/\s+/g, '');
  const files = parsed.operands.slice(1);
  if (AWK_PRINT_ALL.has(norm) || /^NR(?:<=?|>=?)\d+$/.test(norm)) {
    if (refuseRead(call, readPaths(call, files))) return;
  }
  const getline = AWK_GETLINE.exec(script);
  if (getline && refuseRead(call, [rw(getline[1])])) return;
  for (const m of script.matchAll(AWK_SYSTEM)) refuseShellString(call, m[1]);
}

const GREP_MATCH_ALL = new Set(['', '^', '$', '.', '.*', '^.*', '.*$', '^.*$']);
const GREP_SPEC: OptSpec = {
  short: 'efmABCdDgtTM',
  long: [
    '--regexp',
    '--file',
    '--max-count',
    '--after-context',
    '--before-context',
    '--context',
    '--include',
    '--exclude',
    '--exclude-dir',
    '--glob',
    '--type',
  ],
  numeric: true,
};

function grepHandler(call: Call): void {
  const parsed = parseOptions(call.args, GREP_SPEC, false);
  if (
    anyOf(parsed, [
      '-v',
      '--invert-match',
      '-c',
      '--count',
      '-l',
      '-L',
      '-q',
      '--quiet',
      '-f',
      '--file',
    ])
  )
    return;
  const fromE = valueOf(parsed, ['-e', '--regexp']);
  const pattern = fromE ?? textOf(parsed.operands[0]);
  const files = fromE === null ? parsed.operands.slice(1) : parsed.operands;
  if (pattern !== null && GREP_MATCH_ALL.has(pattern)) refuseRead(call, readPaths(call, files));
}

// ---------------------------------------------------------------------------
// Wrappers that run another command

interface WrapperSpec {
  spec: OptSpec;
  /** Flags that mean the wrapper runs nothing (`command -v`, `sudo -l`). */
  lookups?: readonly string[];
  /** Options whose value is a shell string (`su -c`, `flock -c`). */
  shellFlags?: readonly string[];
  /** Without a shell string the wrapper runs nothing the detector can see. */
  shellOnly?: boolean;
  /** Positional words between the options and the command (timeout's duration). */
  skip?: number;
  /** NAME=VALUE words before the command (sudo, env). */
  assignments?: boolean;
  /** Collect options across the whole line (su takes `-c` after the user). */
  permute?: boolean;
}

const WRAPPERS: Record<string, WrapperSpec> = {
  sudo: {
    spec: {
      short: 'CDghprRtTUu',
      long: [
        '--user',
        '--group',
        '--host',
        '--prompt',
        '--chdir',
        '--chroot',
        '--role',
        '--type',
        '--other-user',
      ],
    },
    lookups: ['-e', '--edit', '-l', '--list', '-v', '--validate', '-V', '--version', '-k', '-K'],
    assignments: true,
  },
  doas: { spec: { short: 'uC' } },
  command: { spec: {}, lookups: ['-v', '-V'] },
  builtin: { spec: {} },
  exec: { spec: { short: 'a' } },
  nice: { spec: { short: 'n', long: ['--adjustment'], numeric: true } },
  nohup: { spec: {} },
  setsid: { spec: {} },
  unbuffer: { spec: {} },
  catchsegv: { spec: {} },
  time: { spec: { short: 'fo', long: ['--format', '--output'] } },
  timeout: { spec: { short: 'sk', long: ['--signal', '--kill-after'] }, skip: 1 },
  stdbuf: { spec: { short: 'ioe', long: ['--input', '--output', '--error'] } },
  ionice: {
    spec: { short: 'cnpPu', long: ['--class', '--classdata', '--pid', '--pgid', '--uid'] },
  },
  taskset: { spec: {}, skip: 1 },
  chrt: { spec: {}, skip: 1 },
  chroot: { spec: { long: ['--userspec', '--groups'] }, skip: 1 },
  strace: { spec: { short: 'abeEIoOpPsSuUX' } },
  ltrace: { spec: { short: 'aeEflnopsSuwxX' } },
  flock: {
    spec: { short: 'wEc', long: ['--timeout', '--conflict-exit-code', '--command'] },
    shellFlags: ['-c', '--command'],
    skip: 1,
  },
  runuser: {
    spec: { short: 'ugGcsw', long: ['--user', '--group', '--command', '--shell'] },
    shellFlags: ['-c', '--command'],
  },
  su: {
    spec: {
      short: 'csgGw',
      long: ['--command', '--shell', '--group', '--supp-group', '--whitelist-environment'],
    },
    shellFlags: ['-c', '--command'],
    shellOnly: true,
    permute: true,
  },
  screen: {
    spec: { short: 'ScehptTX' },
    lookups: ['-X', '-r', '-R', '-x', '-ls', '-list', '-wipe', '-Q'],
  },
  'systemd-run': {
    spec: {
      short: 'pEuMH',
      long: [
        '--unit',
        '--property',
        '--setenv',
        '--uid',
        '--gid',
        '--working-directory',
        '--machine',
        '--host',
        '--description',
        '--slice',
        '--on-calendar',
        '--on-active',
      ],
    },
  },
  nsenter: { spec: { short: 'tSG', long: ['--target', '--setuid', '--setgid'] } },
  pkexec: { spec: { long: ['--user'] } },
  script: {
    spec: {
      short: 'cBEIOT',
      long: ['--command', '--log-io', '--log-in', '--log-out', '--log-timing'],
    },
    shellFlags: ['-c', '--command'],
    shellOnly: true,
    permute: true,
  },
};

function commandStart(args: RW[], from: number, w: WrapperSpec): number {
  let i = from + (w.skip ?? 0);
  if (textOf(args[i]) === '--') i++;
  while (w.assignments && isAssignmentText(args[i])) i++;
  return i;
}

function wrapperHandler(call: Call): void {
  const w = WRAPPERS[call.name];
  const parsed = parseOptions(call.args, w.spec, !w.permute);
  if (w.lookups && anyOf(parsed, w.lookups)) return;
  const shellFlag = w.shellFlags?.find((f) => parsed.values.has(f));
  if (shellFlag) {
    analyzeScriptWord(call, parsed.values.get(shellFlag));
    return;
  }
  if (w.shellOnly) return;
  inner(call, call.args.slice(commandStart(call.args, parsed.end, w)));
}

const ENV_VALUE_OPTIONS = new Set(['-u', '-C', '--unset', '--chdir']);
const MAX_ENV_STEPS = 256;

/** `env -S STRING`: the words that replace it and the index of the last word it used. */
function envSplit(
  args: RW[],
  i: number,
  t: string,
  ctx: Ctx
): { words: RW[] | null; last: number } | null {
  const m = /^(?:-S|--split-string=?)(.*)$/.exec(t);
  if (!m) return null;
  const src = m[1] === '' ? textOf(args[i + 1]) : m[1];
  return { words: src === null ? null : wordsOfString(src, ctx), last: m[1] === '' ? i + 1 : i };
}

/** An env option or a NAME=VALUE word, before the command. */
function isEnvPrefix(t: string | null): t is string {
  return t !== null && (t.startsWith('-') || /^[A-Za-z_]\w*=/.test(t));
}

/** One env prefix word: the words that follow it (rewritten for `-S`), or `null` when unreadable. */
function envStep(args: RW[], i: number, t: string, ctx: Ctx): { args: RW[]; i: number } | null {
  const split = t === '-' ? null : envSplit(args, i, t, ctx);
  if (!split) return { args, i: i + (ENV_VALUE_OPTIONS.has(t) ? 2 : 1) };
  return split.words ? { args: [...split.words, ...args.slice(split.last + 1)], i: 0 } : null;
}

/** env: options, NAME=VALUE words, `-S` split strings, then the command. */
function envHandler(call: Call): void {
  let state: { args: RW[]; i: number } | null = { args: call.args, i: 0 };
  // A `-S` string can expand to another `-S` forever (`x='-S $x'; env -S "$x"`), so the steps are bounded.
  for (
    let t = textOf(state.args[0]), steps = 0;
    isEnvPrefix(t);
    t = textOf(state.args[state.i]), steps++
  ) {
    state = steps < MAX_ENV_STEPS ? envStep(state.args, state.i, t, call.ctx) : null;
    if (!state) {
      call.findings.obscure('env -S string cannot be read');
      return;
    }
  }
  inner(call, state.args.slice(state.i));
}

function watchHandler(call: Call): void {
  const parsed = parseOptions(call.args, { short: 'nq', long: ['--interval'] }, true);
  const rest = call.args.slice(parsed.end);
  if (anyOf(parsed, ['-x', '--exec'])) {
    inner(call, rest);
    return;
  }
  const texts = rest.map(textOf);
  if (texts.includes(null))
    call.findings.obscure('watch runs a command the normaliser cannot read');
  else analyzeScript(texts.join(' '), childCtx(call.ctx));
}

function busyboxHandler(call: Call): void {
  const first = textOf(call.args[0]);
  if (first === null || first.startsWith('-')) return;
  inner(call, call.args);
}

function xargsHandler(call: Call): void {
  const parsed = parseOptions(
    call.args,
    {
      short: 'aEdILnPs',
      long: ['--arg-file', '--delimiter', '--max-args', '--max-procs', '--max-chars', '--replace'],
    },
    true
  );
  const replace = valueOf(parsed, ['-I', '--replace']);
  const rest = call.args
    .slice(parsed.end)
    .map((w) => (replace !== null && textOf(w)?.includes(replace) ? UNKNOWN : w));
  inner(call, rest, { ...call.flow, extraUnknown: replace === null });
}

function parallelHandler(call: Call): void {
  const texts = call.args.map(textOf);
  const sep = texts.findIndex((t) => t === ':::' || t === '::::');
  const start = texts.findIndex((t) => t !== null && !t.startsWith('-'));
  if (start === -1) return;
  const cmd = call.args.slice(start, sep === -1 ? undefined : sep);
  const extra = sep === -1 ? [] : call.args.slice(sep + 1);
  inner(call, [...cmd, ...extra], { ...call.flow, extraUnknown: sep === -1 });
}

const FIND_EXEC = new Set(['-exec', '-execdir', '-ok', '-okdir']);

function findHandler(call: Call): void {
  const args = call.args;
  for (let i = 0; i < args.length; i++) {
    if (!FIND_EXEC.has(textOf(args[i]) ?? '')) continue;
    let end = i + 1;
    while (end < args.length && !/^[;+]$/.test(textOf(args[end]) ?? '')) end++;
    const words = args.slice(i + 1, end).map((w) => (textOf(w) === '{}' ? UNKNOWN : w));
    inner(call, words, { ...call.flow, extraUnknown: false });
    if (call.findings.refusal) return;
    i = end;
  }
}

// ---------------------------------------------------------------------------
// Shells, eval, interpreters

const SHELLS = [
  'sh',
  'bash',
  'dash',
  'zsh',
  'ksh',
  'mksh',
  'ash',
  'hush',
  'posh',
  'yash',
  'rbash',
] as const;

function isShellOption(t: string | null): t is string {
  return t !== null && t !== '-' && t !== '--' && /^[-+]/.test(t);
}

/** `-o NAME`, `--rcfile FILE` and `--init-file FILE` take the next word. */
function shellOptionTakesValue(t: string): boolean {
  return t === '--rcfile' || t === '--init-file' || /^[-+]o$/.test(t);
}

/** Reads a shell's options; returns the index of its first operand and whether `-c` was given. */
function shellOptions(args: RW[]): { end: number; command: boolean } {
  let command = false;
  let i = 0;
  for (let t = textOf(args[0]); isShellOption(t); t = textOf(args[i])) {
    const takesValue = shellOptionTakesValue(t);
    if (!takesValue && !t.startsWith('--') && t.slice(1).includes('c')) command = true;
    i += takesValue ? 2 : 1;
  }
  if (textOf(args[i]) === '--' || textOf(args[i]) === '-') i++;
  return { end: i, command };
}

function scriptFromStdin(call: Call, what: string): void {
  const { stdin } = call;
  if (stdin.kind === 'none') return;
  if (stdin.kind === 'text' && stdin.text !== null) analyzeScript(stdin.text, childCtx(call.ctx));
  else
    call.findings.obscure(`${call.name} reads ${what} from input the normaliser cannot evaluate`);
}

/** `sh -c SCRIPT NAME ARGS...`: the script sees NAME as `$0` and ARGS as `$1`... */
function shellCommandString(call: Call, end: number): void {
  const text = textOf(call.args[end]);
  if (text === null) {
    call.findings.obscure(`${call.name} runs a script the normaliser cannot read`);
    return;
  }
  const ctx = childCtx(call.ctx);
  const [zero, ...rest] = call.args.slice(end + 1);
  if (zero !== undefined) ctx.scope.vars.set('0', textOf(zero));
  ctx.scope.positional = rest.map(textOf);
  analyzeScript(text, ctx);
}

function shellHandler(call: Call): void {
  const { end, command } = shellOptions(call.args);
  if (command) {
    shellCommandString(call, end);
    return;
  }
  if (end < call.args.length) {
    call.findings.obscure(`${call.name} runs a script file the normaliser cannot see`);
    return;
  }
  scriptFromStdin(call, 'a script');
}

function evalHandler(call: Call): void {
  const texts = call.args.map(textOf);
  if (texts.includes(null)) call.findings.obscure('eval runs text the normaliser cannot evaluate');
  // eval runs in the calling shell: its assignments stay visible.
  else
    analyzeScript(texts.join(' '), {
      ...call.ctx,
      depth: call.ctx.depth + 1,
      inSubstitution: false,
    });
}

function sourceHandler(call: Call): void {
  call.findings.obscure(`${call.name} runs a script file the normaliser cannot see`);
}

interface InterpreterSpec {
  /** Options whose value is the script (`-c`, `-e`, `--eval`). */
  scriptFlags: readonly string[];
  /** Single-letter flags that may cluster before the script flag (`perl -lne`). */
  cluster?: string;
  /** Options that run a module or file, not a one-liner (`python -m`). */
  moduleFlags?: readonly string[];
  /** The script opens a named file. */
  opens: RegExp;
  /** The script prints the files named on its command line (`print <>`, ARGF, `-p`). */
  argv?: RegExp;
}

const INTERPRETERS: Record<string, InterpreterSpec> = {
  python: {
    scriptFlags: ['-c'],
    moduleFlags: ['-m'],
    opens: /\bopen\s*\(|\.read_(?:text|bytes)\s*\(|\blinecache\b|copyfileobj/,
    argv: /\bfileinput\b/,
  },
  perl: {
    scriptFlags: ['-e', '-E'],
    cluster: 'nplaswWtT0123456789',
    moduleFlags: ['-M', '-m'],
    opens: /\bopen\s*[(\s]|File::Slurp|\bread_file\b|\bslurp\b/,
    argv: /<\s*>|<<\s*>>|<ARGV>|\b(?:print|say)\b/,
  },
  ruby: {
    scriptFlags: ['-e'],
    cluster: 'nplasw',
    opens: /\b(?:File|IO)\.(?:read|readlines|open|foreach|binread|copy_stream)\b/,
    argv: /\bARGF\b|\$<|\b(?:print|puts)\b/,
  },
  node: {
    scriptFlags: ['-e', '--eval', '-p', '--print'],
    opens: /readFile(?:Sync)?\s*\(|createReadStream|readTextFile|Bun\.file\s*\(/,
  },
  php: {
    scriptFlags: ['-r'],
    opens:
      /\b(?:file_get_contents|readfile|fopen|file|fpassthru|highlight_file|show_source)\s*\(|SplFileObject/,
  },
  lua: { scriptFlags: ['-e'], opens: /\bio\.(?:open|lines|input)\b/ },
};

const INTERPRETER_FAMILY: Record<string, string> = {
  perl: 'perl',
  ruby: 'ruby',
  node: 'node',
  nodejs: 'node',
  bun: 'node',
  php: 'php',
  lua: 'lua',
  luajit: 'lua',
};

/** Encoded or dynamic code: the normaliser cannot follow it. */
const INTERPRETER_OPAQUE =
  /b64decode|base64|fromhex|unhexlify|\bpack\s*\(|\beval\b|\bexec\s*\(|Buffer\.from|atob\s*\(|codecs\.decode|\\x[0-9a-fA-F]{2}|\bchr\s*\(|getattr|__import__|importlib/;
/** A process runner the literal scan could not see a command for. */
const INTERPRETER_RUNNER =
  /\bsystem\b|subprocess|popen|\bexec[lv]p?e?\s*\(|\bspawn|child_process|execSync|`|\bqx\b|shell_exec|passthru|proc_open|os\.execute/;
const ADJACENT_LITERALS = /(['"])([^'"\\]*)\1\s*[+.]?\s*(['"])([^'"\\]*)\3/;

/** Joins `'ca' + 't'`, `"ca" . "t"` and `'ca' 't'` into one literal. */
function mergeLiterals(script: string): string {
  let out = script;
  for (let rounds = 0; rounds < 64; rounds++) {
    const next = out.replace(
      ADJACENT_LITERALS,
      (_m, _q1: string, a: string, _q2: string, b: string) => `'${a}${b}'`
    );
    if (next === out) return out;
    out = next;
  }
  return out;
}

function interpreterFamily(name: string): string | null {
  if (/^python[0-9.]*$/.test(name)) return 'python';
  return Object.hasOwn(INTERPRETER_FAMILY, name) ? INTERPRETER_FAMILY[name] : null;
}

interface InterpreterLine {
  script: RW | null;
  flags: Set<string>;
  operands: RW[];
  runsFile: boolean;
}

/** One clustered option word (`-lne`, `-0777pe`); returns the script when the cluster ends in a script flag. */
function interpreterCluster(
  t: string,
  spec: InterpreterSpec,
  flags: Set<string>
): { script?: string; wantsNext?: boolean } {
  for (let k = 1; k < t.length; k++) {
    const flag = `-${t[k]}`;
    if (spec.scriptFlags.includes(flag)) {
      const rest = t.slice(k + 1);
      return rest === '' ? { wantsNext: true } : { script: rest };
    }
    if (!spec.cluster?.includes(t[k])) return {};
    flags.add(t[k]);
  }
  return {};
}

function interpreterOption(
  t: string,
  spec: InterpreterSpec,
  line: InterpreterLine,
  next: () => RW
): boolean {
  const eq = t.indexOf('=');
  const name = eq === -1 ? t : t.slice(0, eq);
  if (spec.moduleFlags?.some((m) => t.startsWith(m))) {
    line.runsFile = true;
    return true;
  }
  if (spec.scriptFlags.includes(name)) {
    line.script = eq === -1 ? next() : rw(t.slice(eq + 1));
    return false;
  }
  if (t.startsWith('--')) return false;
  const c = interpreterCluster(t, spec, line.flags);
  if (c.script !== undefined) line.script = rw(c.script);
  else if (c.wantsNext) line.script = next();
  return false;
}

/** Reads the interpreter's options into `line`; the index after them, or -1 when it runs a module. */
function interpreterOptions(args: RW[], spec: InterpreterSpec, line: InterpreterLine): number {
  let i = 0;
  const next = (): RW => args[++i] ?? UNKNOWN;
  for (; i < args.length; i++) {
    const t = textOf(args[i]);
    if (t === null || t === '--' || t === '-' || !t.startsWith('-')) break;
    if (interpreterOption(t, spec, line, next)) return -1;
  }
  return textOf(args[i]) === '--' ? i + 1 : i;
}

function parseInterpreter(args: RW[], spec: InterpreterSpec): InterpreterLine {
  const line: InterpreterLine = { script: null, flags: new Set(), operands: [], runsFile: false };
  const end = interpreterOptions(args, spec, line);
  if (end === -1) return line;
  // `-` reads the script from stdin; the words after it are the script's arguments.
  const fromStdin = line.script === null && textOf(args[end]) === '-';
  const rest = args.slice(fromStdin ? end + 1 : end);
  if (line.script === null && rest.length > 0 && !fromStdin) line.runsFile = true;
  else line.operands = rest;
  return line;
}

const STRING_LITERAL = /'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g;
const LIST_LITERAL = /\[\s*(?:(['"])[^'"]*\1\s*,\s*)+(['"])[^'"]*\2\s*\]/g;

function stringLiterals(script: string): string[] {
  return [...script.matchAll(STRING_LITERAL)].map((m) => m[1] ?? m[2] ?? '');
}

function pathLiterals(script: string): RW[] {
  return stringLiterals(script)
    .filter((s) => /^[^\s'"%{}<>|;&$*]+$/.test(s) && /[/.]/.test(s) && !s.startsWith('-'))
    .map((s) => rw(s));
}

/** Shell strings inside a script: literals with a space, and lists of literals joined. */
function shellLiterals(script: string): string[] {
  const lists = [...script.matchAll(LIST_LITERAL)].map((m) => stringLiterals(m[0]).join(' '));
  return [...stringLiterals(script).filter((s) => /\s/.test(s)), ...lists];
}

function refuseShellString(call: Call, src: string): boolean {
  const probe = new Findings();
  analyzeScript(src, { ...childCtx(call.ctx), findings: probe });
  if (!probe.refusal) return false;
  call.findings.refuse(probe.refusal.program, probe.refusal.dedicated, call.ctx.depth);
  return true;
}

function interpreterReads(
  call: Call,
  spec: InterpreterSpec,
  line: InterpreterLine,
  script: string
): boolean {
  const printLoop = line.flags.has('p') || line.flags.has('n');
  const argvRead =
    line.operands.length > 0 &&
    (line.flags.has('p') ||
      ((printLoop || spec.argv !== undefined) && (spec.argv?.test(script) ?? false)));
  if (argvRead) return refuseRead(call, line.operands);
  if (!spec.opens.test(script)) return false;
  const literals = pathLiterals(script);
  const paths = [...line.operands, ...literals];
  return refuseRead(call, paths.length > 0 ? paths : readPaths(call, [UNKNOWN]));
}

/** The one-liner's text: `undefined` when there is none to judge, `null` when it cannot be read. */
function interpreterScript(call: Call, line: InterpreterLine): string | null | undefined {
  if (line.runsFile) return undefined;
  if (line.script !== null) return textOf(line.script);
  return call.stdin.kind === 'text' && call.stdin.text !== null ? call.stdin.text : undefined;
}

function interpreterHandler(call: Call): void {
  const spec = INTERPRETERS[interpreterFamily(call.name) as string];
  const line = parseInterpreter(call.args, spec);
  const script = interpreterScript(call, line);
  if (script === undefined) return;
  if (script === null) {
    call.findings.obscure(`${call.name} runs a script the normaliser cannot read`);
    return;
  }
  if (interpreterReads(call, spec, line, script)) return;
  if (shellLiterals(mergeLiterals(script)).some((literal) => refuseShellString(call, literal)))
    return;
  if (INTERPRETER_OPAQUE.test(script) || INTERPRETER_RUNNER.test(script)) {
    call.findings.obscure(`${call.name} runs encoded, dynamic or external code`);
  }
}

function denoHandler(call: Call): void {
  if (textOf(call.args[0]) !== 'eval') return;
  interpreterHandler({ ...call, name: 'node', args: [rw('-e'), ...call.args.slice(1)] });
}

// ---------------------------------------------------------------------------
// Containers, kubernetes, machine listings

interface LogsStyle {
  spec: OptSpec;
  /** The container comes from this option rather than the first positional. */
  containerFlag?: string;
}

const LOGS_STYLES: Record<'docker' | 'compose' | 'kubectl', LogsStyle> = {
  docker: { spec: { short: 'n', long: ['--tail', '--since', '--until'] } },
  compose: { spec: { short: 'n', long: ['--tail', '--since', '--until', '--index'] } },
  kubectl: {
    spec: {
      short: 'cnl',
      long: [
        '--container',
        '--namespace',
        '--tail',
        '--since',
        '--since-time',
        '--selector',
        '--limit-bytes',
      ],
    },
    containerFlag: '-c',
  },
};

function logsDedicated(args: RW[], style: LogsStyle): string {
  const parsed = parseOptions(args, style.spec, false);
  const container = style.containerFlag
    ? valueOf(parsed, [style.containerFlag, '--container'])
    : textOf(parsed.operands[0]);
  const lines = valueOf(parsed, style.containerFlag ? ['--tail'] : ['-n', '--tail']);
  let out = REPO_LOGS;
  if (container !== null) out += ` --container ${container}`;
  if (anyOf(parsed, ['-f', '--follow'])) out += ' --follow';
  if (lines !== null && /^\d+$/.test(lines)) out += ` --lines ${lines}`;
  if (anyOf(parsed, ['-t', '--timestamps'])) out += ' --timestamps';
  return out;
}

function refuseLogs(call: Call, args: RW[], style: LogsStyle): void {
  call.findings.refuse(call.name, logsDedicated(args, style), call.ctx.depth);
}

function refuseStatus(call: Call, section: string): void {
  call.findings.refuse(call.name, `${MACHINE_STATUS} --${section}`, call.ctx.depth);
}

const DOCKER_GLOBAL: OptSpec = {
  short: 'Hcl',
  long: ['--host', '--context', '--log-level', '--config', '--tlscacert', '--tlscert', '--tlskey'],
};
const COMPOSE_GLOBAL: OptSpec = {
  short: 'fp',
  long: [
    '--file',
    '--project-name',
    '--project-directory',
    '--env-file',
    '--profile',
    '--ansi',
    '--progress',
    '--parallel',
  ],
};
const DOCKER_EXEC: OptSpec = {
  short: 'uwe',
  long: ['--user', '--workdir', '--env', '--env-file', '--detach-keys'],
};
const COMPOSE_EXEC: OptSpec = { short: 'uwe', long: ['--user', '--workdir', '--env', '--index'] };

/** `docker exec CONTAINER CMD...`: the inner command runs inside the container. */
function containerExec(call: Call, args: RW[], spec: OptSpec): void {
  const parsed = parseOptions(args, spec, true);
  inner(call, args.slice(parsed.end + 1), call.flow, childCtx(call.ctx, 'container'));
}

function composeSub(call: Call, args: RW[]): void {
  const parsed = parseOptions(args, COMPOSE_GLOBAL, true);
  const sub = textOf(args[parsed.end]);
  const rest = args.slice(parsed.end + 1);
  if (sub === 'logs') refuseLogs(call, rest, LOGS_STYLES.compose);
  else if (sub === 'ps') refuseStatus(call, 'containers');
  else if (sub === 'exec') containerExec(call, rest, COMPOSE_EXEC);
}

function dockerContainerSub(call: Call, args: RW[]): void {
  const sub = textOf(args[0]);
  const rest = args.slice(1);
  if (sub === 'logs') refuseLogs(call, rest, LOGS_STYLES.docker);
  else if (sub === 'ls' || sub === 'list' || sub === 'ps') refuseStatus(call, 'containers');
  else if (sub === 'exec') containerExec(call, rest, DOCKER_EXEC);
}

function dockerHandler(call: Call): void {
  const parsed = parseOptions(call.args, DOCKER_GLOBAL, true);
  const sub = textOf(call.args[parsed.end]);
  const rest = call.args.slice(parsed.end + 1);
  if (sub === 'logs') refuseLogs(call, rest, LOGS_STYLES.docker);
  else if (sub === 'ps' || sub === 'stats') refuseStatus(call, 'containers');
  else if (sub === 'container' || sub === 'service') dockerContainerSub(call, rest);
  else if (sub === 'compose') composeSub(call, rest);
  else if (sub === 'exec') containerExec(call, rest, DOCKER_EXEC);
}

const KUBECTL_GLOBAL: OptSpec = {
  short: 'ns',
  long: [
    '--namespace',
    '--context',
    '--kubeconfig',
    '--server',
    '--cluster',
    '--user',
    '--token',
    '--as',
  ],
};

function kubectlHandler(call: Call): void {
  const parsed = parseOptions(call.args, KUBECTL_GLOBAL, true);
  const sub = textOf(call.args[parsed.end]);
  const rest = call.args.slice(parsed.end + 1);
  if (sub === 'logs') {
    refuseLogs(call, rest, LOGS_STYLES.kubectl);
    return;
  }
  if (sub !== 'exec') return;
  const dash = rest.findIndex((w) => textOf(w) === '--');
  if (dash !== -1) inner(call, rest.slice(dash + 1), call.flow, childCtx(call.ctx, 'container'));
}

function k3sHandler(call: Call): void {
  const sub = textOf(call.args[0]);
  if (sub === 'kubectl' || sub === 'crictl') inner(call, call.args);
}

function crictlHandler(call: Call): void {
  const parsed = parseOptions(call.args, {}, true);
  if (textOf(call.args[parsed.end]) === 'logs')
    refuseLogs(call, call.args.slice(parsed.end + 1), LOGS_STYLES.docker);
}

function renetHandler(call: Call): void {
  const texts = call.args.map(textOf);
  const sub = texts.find((t) => t !== null && !t.startsWith('-'));
  if (sub === 'list') {
    refuseStatus(call, 'repositories');
    return;
  }
  if (sub !== 'compose') return;
  const dash = texts.indexOf('--');
  if (dash !== -1) composeSub(call, call.args.slice(dash + 1));
}

const JOURNAL_CONTAINER = /^(?:CONTAINER_NAME|CONTAINER_ID|CONTAINER_ID_FULL|CONTAINER_TAG)=(.*)$/;

function journalctlHandler(call: Call): void {
  const texts = call.args.map(textOf);
  const match = texts.map((t) => (t === null ? null : JOURNAL_CONTAINER.exec(t))).find((m) => m);
  if (!match) return;
  let dedicated = REPO_LOGS;
  if (match[0].startsWith('CONTAINER_NAME=')) dedicated += ` --container ${match[1]}`;
  if (texts.some((t) => t === '-f' || t === '--follow')) dedicated += ' --follow';
  call.findings.refuse(call.name, dedicated, call.ctx.depth);
}

function systemctlHandler(call: Call): void {
  const parsed = parseOptions(
    call.args,
    { short: 'tpHMn', long: ['--type', '--property', '--host', '--machine', '--lines', '--state'] },
    false
  );
  const verb = textOf(parsed.operands[0]);
  if (verb === 'list-units' || parsed.operands.length === 0) refuseStatus(call, 'services');
}

// ---------------------------------------------------------------------------
// Builtins that change state

function aliasBuiltin(call: Call): void {
  for (const arg of call.args) {
    const t = textOf(arg);
    const eq = t?.indexOf('=') ?? -1;
    if (t !== null && eq > 0) call.ctx.scope.aliases.set(t.slice(0, eq), t.slice(eq + 1));
  }
}

function declareOne(vars: Map<string, string | null>, t: string, nameref: boolean): void {
  const eq = t.indexOf('=');
  const name = eq > 0 ? t.slice(0, eq) : t;
  const value = eq > 0 ? t.slice(eq + 1) : (vars.get(t) ?? null);
  vars.set(name, nameref && value !== null ? (vars.get(value) ?? null) : value);
}

function declareBuiltin(call: Call): void {
  const { vars } = call.ctx.scope;
  // `declare -n r=c` makes r another name for c.
  const nameref = call.args.some((a) => /^-[a-zA-Z]*n/.test(textOf(a) ?? ''));
  for (const arg of call.args) {
    const t = textOf(arg);
    if (t !== null && !t.startsWith('-')) declareOne(vars, t, nameref);
  }
}

/** `read a b c`: each name takes a field, the last one takes the rest of the line. */
function readField(fields: string[] | null, k: number, last: boolean): string | null {
  if (fields === null) return null;
  return last ? fields.slice(k).join(' ') : (fields[k] ?? '');
}

function readBuiltin(call: Call): void {
  const parsed = parseOptions(call.args, { short: 'adpntu' }, false);
  const names = parsed.operands.map(textOf).filter((n): n is string => n !== null);
  const text = call.stdin.kind === 'text' ? call.stdin.text : null;
  const fields = text === null ? null : (text.split('\n')[0] ?? '').trim().split(/\s+/);
  names.forEach((name, k) => {
    call.ctx.scope.vars.set(name, readField(fields, k, k === names.length - 1));
  });
}

function printfBuiltin(call: Call): void {
  if (textOf(call.args[0]) !== '-v') return;
  const name = textOf(call.args[1]);
  if (name === null) return;
  const texts = call.args.slice(2).map(textOf);
  call.ctx.scope.vars.set(name, texts.includes(null) ? null : printfText(texts as string[]));
}

function setBuiltin(call: Call): void {
  const dash = call.args.findIndex((a) => textOf(a) === '--');
  if (dash !== -1) call.ctx.scope.positional = call.args.slice(dash + 1).map(textOf);
}

function cwdForAbsolute(path: string): Cwd {
  const mount = MOUNT_PREFIX.exec(normalizePath(path));
  return mount ? { kind: 'repo', sub: mount[1] ?? '' } : { kind: 'abs', path: normalizePath(path) };
}

function cwdForRelative(cwd: Cwd, t: string): Cwd {
  if (cwd.kind === 'abs') return cwdForAbsolute(joinPath(cwd.path, t));
  if (cwd.kind === 'outside' || cwd.sub === null) return cwd;
  const sub = joinPath(cwd.sub, t);
  return sub === '..' || sub.startsWith('../') ? { kind: 'outside' } : { kind: 'repo', sub };
}

function nextCwd(cwd: Cwd, target: RW | undefined): Cwd {
  if (target === undefined) return { kind: 'outside' };
  if (target.unknown || target.text === '-') return { kind: 'repo', sub: null };
  if (target.tilde) return { kind: 'outside' };
  return target.text.startsWith('/')
    ? cwdForAbsolute(target.text)
    : cwdForRelative(cwd, target.text);
}

function cdBuiltin(call: Call): void {
  const { scope } = call.ctx;
  if (call.name === 'popd') {
    scope.cwd = { kind: 'repo', sub: null };
    return;
  }
  scope.cwd = nextCwd(
    scope.cwd,
    call.args.find((a) => a.unknown || !a.text.startsWith('-') || a.text === '-')
  );
}

// ---------------------------------------------------------------------------
// Dispatch

type Handler = (call: Call) => void;

const HANDLERS: Record<string, Handler> = {
  ...Object.fromEntries(Object.keys(READERS).map((n) => [n, readerHandler])),
  ...Object.fromEntries(Object.keys(WRAPPERS).map((n) => [n, wrapperHandler])),
  ...Object.fromEntries(SHELLS.map((n) => [n, shellHandler])),
  ...Object.fromEntries(
    ['gzip', 'gunzip', 'bzip2', 'bunzip2', 'xz', 'unxz', 'zstd', 'unzstd', 'lz4'].map((n) => [
      n,
      decompressHandler,
    ])
  ),
  ...Object.fromEntries(
    [
      'grep',
      'egrep',
      'fgrep',
      'rg',
      'ag',
      'ack',
      'zgrep',
      'zegrep',
      'zfgrep',
      'bzgrep',
      'xzgrep',
      'zstdgrep',
      'lzgrep',
    ].map((n) => [n, grepHandler])
  ),
  ...Object.fromEntries(['vim', 'vi', 'nvim', 'gvim', 'ex'].map((n) => [n, vimHandler])),
  ...Object.fromEntries(['jq', 'gojq', 'yq'].map((n) => [n, jqHandler])),
  ...Object.fromEntries(['mapfile', 'readarray'].map((n) => [n, mapfileHandler])),
  ...Object.fromEntries(['awk', 'gawk', 'mawk', 'nawk'].map((n) => [n, awkHandler])),
  ...Object.fromEntries(['docker', 'podman', 'nerdctl'].map((n) => [n, dockerHandler])),
  ...Object.fromEntries(
    ['docker-compose', 'podman-compose'].map((n) => [n, (c: Call) => composeSub(c, c.args)])
  ),
  ...Object.fromEntries(['kubectl', 'oc'].map((n) => [n, kubectlHandler])),
  ...Object.fromEntries(['busybox', 'toybox'].map((n) => [n, busyboxHandler])),
  dd: ddHandler,
  tee: teeHandler,
  paste: pasteHandler,
  diff: nullPairHandler,
  comm: nullPairHandler,
  iconv: iconvHandler,
  cut: cutHandler,
  cp: copyHandler,
  mv: copyHandler,
  ln: copyHandler,
  install: copyHandler,
  curl: curlHandler,
  tmux: tmuxHandler,
  sed: sedHandler,
  env: envHandler,
  watch: watchHandler,
  xargs: xargsHandler,
  parallel: parallelHandler,
  find: findHandler,
  eval: evalHandler,
  source: sourceHandler,
  '.': sourceHandler,
  deno: denoHandler,
  k3s: k3sHandler,
  crictl: crictlHandler,
  renet: renetHandler,
  journalctl: journalctlHandler,
  systemctl: systemctlHandler,
  lsblk: (call) => refuseStatus(call, 'block-devices'),
  df: (call) => refuseStatus(call, 'system'),
  free: (call) => refuseStatus(call, 'system'),
  alias: aliasBuiltin,
  export: declareBuiltin,
  declare: declareBuiltin,
  typeset: declareBuiltin,
  local: declareBuiltin,
  readonly: declareBuiltin,
  read: readBuiltin,
  printf: printfBuiltin,
  set: setBuiltin,
  cd: cdBuiltin,
  pushd: cdBuiltin,
  popd: cdBuiltin,
};

const INTERPRETER_NAMES = ['python', 'python2', 'python3', ...Object.keys(INTERPRETER_FAMILY)];

/** Every program name a globbed program word is matched against. */
const KNOWN_PROGRAMS: readonly string[] = [...Object.keys(HANDLERS), ...INTERPRETER_NAMES].sort(
  (a, b) => a.localeCompare(b)
);

function dispatch(call: Call): void {
  const handler = Object.hasOwn(HANDLERS, call.name) ? HANDLERS[call.name] : undefined;
  if (handler) handler(call);
  else if (interpreterFamily(call.name)) interpreterHandler(call);
}

// ---------------------------------------------------------------------------
// Public API

/**
 * Detects a command that wraps a read with a dedicated rdc command (R18, R19).
 * `refused` names the dedicated command; `opaque` means the normaliser could
 * not reduce the command, which the caller must treat as read-write.
 */
export function detectDedicated(command: string, options: DedicatedOptions = {}): DedicatedVerdict {
  const findings = new Findings();
  analyzeScript(command, {
    scope: new Scope(),
    findings,
    depth: 0,
    context: options.context ?? DEFAULT_CONTEXT,
    inSubstitution: false,
  });
  if (findings.refusal) return { kind: 'refused', ...findings.refusal };
  if (findings.opaque) return { kind: 'opaque', reason: findings.opaque };
  return { kind: 'clear' };
}

/**
 * The detector first, then the R17 allow-list: a wrapper is refused, an
 * opaque command is read-write, and everything else is judged read-only or
 * read-write by `judgeReadOnly`.
 */
export function classifyShellCommand(
  command: string,
  options: DedicatedOptions = {}
): ShellClassification {
  const verdict = detectDedicated(command, options);
  if (verdict.kind === 'refused') {
    return {
      class: 'refused',
      program: verdict.program,
      dedicated: verdict.dedicated,
      reason: verdict.reason,
    };
  }
  if (verdict.kind === 'opaque')
    return { class: 'read-write', reason: `cannot normalise: ${verdict.reason}` };
  const ro = judgeReadOnly(command);
  return ro.readOnly
    ? { class: 'read-only', programs: ro.programs }
    : { class: 'read-write', reason: ro.reason };
}
