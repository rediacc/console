import { type ShellToken, type WordToken } from '../tokenize.js';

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
export const MAX_DEPTH = 10;
/** Brace expansion past this many words is opaque. */
const MAX_BRACE_WORDS = 256;

export const REPO_CAT = 'rdc repo cat <ref>';
export const REPO_LOGS = 'rdc repo logs <ref>';
export const MACHINE_STATUS = 'rdc machine status';
export const MOUNT_PREFIX = /^\/mnt\/rediacc\/mounts\/[^/]+(?:\/(.*))?$/;
export const PSEUDO_PREFIX = /^\/(?:dev|proc|sys|run)(?:\/|$)/;
export const CONTAINER_LOG =
  /(?:^|\/)containers\/[^/]+\/[^/]+-json\.log(?:\.\d+)?$|^\/var\/log\/(?:pods|containers)\//;
export const STDOUT_FILES = new Set([
  '/dev/stdout',
  '/dev/fd/1',
  '/proc/self/fd/1',
  '/dev/tty',
  '-',
]);

// ---------------------------------------------------------------------------
// Resolved words and analysis state

/** A word after quote removal and the expansions the detector could evaluate. */
export type RW =
  | { unknown: false; text: string; glob: boolean; tilde: boolean }
  | { unknown: true };

export const UNKNOWN: RW = { unknown: true };

export function rw(text: string, glob = false, tilde = false): RW {
  return { unknown: false, text, glob, tilde };
}

export function textOf(word: RW | undefined): string | null {
  return word && !word.unknown ? word.text : null;
}

interface Refusal {
  program: string;
  dedicated: string;
  reason: string;
}

export class Findings {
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
export type Cwd =
  | { kind: 'repo'; sub: string | null }
  | { kind: 'abs'; path: string }
  | { kind: 'outside' };

export class Scope {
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

export interface Ctx {
  scope: Scope;
  /** `null` in pure evaluation: substitution bodies are evaluated for text, not judged. */
  findings: Findings | null;
  depth: number;
  context: DedicatedContext;
  inSubstitution: boolean;
}

export type Stdin =
  | { kind: 'none' }
  | { kind: 'text'; text: string | null }
  | { kind: 'file'; path: RW };

export interface Flow {
  /** xargs, find -exec and parallel add arguments the detector cannot see. */
  extraUnknown: boolean;
  aliasSeen: ReadonlySet<string>;
}

export interface Call {
  name: string;
  args: RW[];
  stdin: Stdin;
  ctx: Ctx;
  flow: Flow;
  findings: Findings;
}

// ---------------------------------------------------------------------------
// Parsing the token stream into pipelines

export interface Redir {
  op: string;
  fd?: string;
  target?: WordToken;
  heredoc?: string;
}

export interface Cmd {
  words: WordToken[];
  redirects: Redir[];
}

/** A `(` opens a subshell before pipeline `at`; a `)` closes the one that ends before `at`. */
interface ParenEvent {
  type: 'open' | 'close';
  at: number;
}

export interface ParsedScript {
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

export function parsePipelines(tokens: ShellToken[]): ParsedScript {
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

export function decodeEscapes(s: string, mode: EscapeMode): string {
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
export function expandBraces(s: string, budget = { left: MAX_BRACE_WORDS }): string[] | null {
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

export function globToRegExp(pattern: string): RegExp {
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

export function hasGlobChars(s: string): boolean {
  return /[*?[]/.test(s);
}

export function basename(path: string): string {
  const trimmed = path.replace(/\/+$/, '');
  return trimmed.slice(trimmed.lastIndexOf('/') + 1);
}

// ---------------------------------------------------------------------------
