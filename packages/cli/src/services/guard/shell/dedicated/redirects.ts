import { tokenize, type WordToken } from '../tokenize.js';
import { dispatch, KNOWN_PROGRAMS } from './dispatch.js';
import { refuseRead } from './readers.js';
import {
  basename,
  type Call,
  type Cmd,
  type Ctx,
  type DedicatedContext,
  Findings,
  type Flow,
  globToRegExp,
  hasGlobChars,
  MAX_DEPTH,
  type ParsedScript,
  parsePipelines,
  type Redir,
  type RW,
  rw,
  Scope,
  type Stdin,
  textOf,
  UNKNOWN,
} from './state.js';
import { produceText, resolveSingle, resolveWord, wordsOfString } from './words.js';
// Command words, assignments, stdin

export function isAssignmentText(word: RW | undefined): boolean {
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
export function commandWords(cmd: Cmd, ctx: Ctx): RW[] {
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
export function stdinOf(cmd: Cmd, piped: Stdin, ctx: Ctx, fds = new Map(ctx.scope.fds)): Stdin {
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

export function analyzeScript(src: string, ctx: Ctx): void {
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

export function childCtx(ctx: Ctx, context: DedicatedContext = ctx.context): Ctx {
  return { ...ctx, scope: ctx.scope.child(), depth: ctx.depth + 1, context, inSubstitution: false };
}

export function analyzeScriptWord(call: Call, script: RW | undefined): void {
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

export function inner(call: Call, words: RW[], flow: Flow = call.flow, ctx: Ctx = call.ctx): void {
  if (words.length > 0) analyzeWords(words, call.stdin, ctx, flow);
}

// ---------------------------------------------------------------------------
// Option parsing

export interface OptSpec {
  /** Short options that take a value. */
  short?: string;
  /** Long options that take a value as the next word (`--opt=v` always works). */
  long?: readonly string[];
  /** `-5` style numeric options. */
  numeric?: boolean;
}

export interface Parsed {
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

export function parseOptions(args: RW[], spec: OptSpec, stopAtOperand: boolean): Parsed {
  return new OptionParser(args, spec, stopAtOperand).run();
}

export function anyOf(parsed: Parsed, names: readonly string[]): boolean {
  return names.some((n) => parsed.flags.has(n) || parsed.values.has(n));
}

export function valueOf(parsed: Parsed, names: readonly string[]): string | null {
  for (const n of names) {
    const v = textOf(parsed.values.get(n));
    if (v !== null) return v;
  }
  return null;
}

// ---------------------------------------------------------------------------
